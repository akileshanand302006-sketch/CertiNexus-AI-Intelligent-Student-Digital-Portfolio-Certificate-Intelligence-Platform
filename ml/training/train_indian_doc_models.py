"""
CertiNexus AI — Complete Indian Document Model Training & Evaluation Suite
(GPU RTX 3050 CUDA + Ultralytics YOLO11 + LayoutLMv3 + OpenBharatOCR)

Trains & Evaluates across ALL Indian document types:
1. Stage 1: Fine-tunes `YOLO11-cls` (`logasanjeev/Id_Classifier.pt` -> `id_classifier_tuned.pt`)
   on Indian KYC + synthetic Aadhaar/PAN/Driving License datasets (5 visual ID classes),
   comparing Baseline vs Tuned on strictly held-out test images.
2. Stage 2: Fine-tunes `LayoutLMv3ForSequenceClassification` (`ml/models/layoutlmv3_doc24/`)
   across Indian IDs + academic marksheets + transcripts + degrees + resumes + certificates
   + timetables + fee receipts on RTX 3050 GPU with strict train/val/test isolation.
3. Stage 3: Evaluates End-to-End Indian ID Field Extraction on held-out `indian_kyc/test`
   (Aadhaar, PAN, Voter ID) comparing Text/Regex-Only vs YOLO11/YOLOv8 Crop OCR + OpenBharatOCR.
"""

from __future__ import annotations

import json
import os
import random
import re
import shutil
import sys
import time
from collections import Counter
from typing import Any, Dict, List, Optional, Tuple

os.environ.setdefault("HF_HUB_DISABLE_XET", "1")
os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

import cv2
import numpy as np
import torch
from PIL import Image
from sklearn.metrics import accuracy_score, f1_score
from torch.utils.data import DataLoader, Dataset
from transformers import (
    LayoutLMv3ForSequenceClassification,
    LayoutLMv3Processor,
    get_cosine_schedule_with_warmup,
)

from ml.datasets.manager.manifest import save_json_atomic
from ml.datasets.training.model_registry import register_task_model
from ml.extraction.indian_doc_extractor import IndianDocumentExtractor
from ml.extraction.indian_id_vision import YOLO_ID_CLASS_TO_TAXONOMY, get_indian_id_vision_pipeline
from ml.extraction.schemas import mask_aadhaar, mask_pan
from ml.extraction.spatial_kie import load_jsonl
from ml.extraction.taxonomy import DOCUMENT_CATEGORIES_24
from ml.ocr.layout_engine import HybridLayoutEngine


def _map_id_5class(rec: Dict[str, Any]) -> Optional[str]:
    raw = str(rec.get("raw_document_type") or "").lower()
    dt = str(rec.get("document_type") or "").lower()
    if "aadhaar" in raw or dt == "aadhaar":
        return "aadhaar"
    if "pan" in raw or dt == "pan":
        return "pan"
    if "driving" in raw or dt == "driving_licence":
        return "driving_licence"
    if "passport" in raw:
        return "passport"
    if "election" in raw or "voter" in raw:
        return "voter_id"
    return None


def stage1_train_yolo_id_classifier(root_dir: str) -> Dict[str, Any]:
    """Fine-tune YOLO11-cls (`Id_Classifier.pt`) across 5 Indian ID visual classes."""
    from ultralytics import YOLO

    t0 = time.time()
    tmp_cls_dir = os.path.join(root_dir, "dataset", "managed", "tmp_yolo_cls")
    if os.path.exists(tmp_cls_dir):
        shutil.rmtree(tmp_cls_dir, ignore_errors=True)

    train_items: List[Tuple[str, str]] = []
    test_items: List[Tuple[str, str]] = []

    for ds_key, cap_train in (
        ("indian_kyc", 9999),
        ("pan_synthetic", 300),
        ("aadhaar_synthetic", 100),
        ("dl_india", 100),
    ):
        rows = load_jsonl(os.path.join(root_dir, "dataset", "managed", "normalized", ds_key, "samples.jsonl"))
        seen_tr = 0
        for r in rows:
            cls5 = _map_id_5class(r)
            img_rel = r.get("image_path")
            if not cls5 or not img_rel:
                continue
            img_abs = os.path.join(root_dir, img_rel)
            if not os.path.isfile(img_abs):
                continue
            if r.get("split") == "test":
                test_items.append((img_abs, cls5))
            else:
                if seen_tr < cap_train:
                    train_items.append((img_abs, cls5))
                    seen_tr += 1

    # Split train_items 90% train / 10% val cleanly stratified
    rng = random.Random(42)
    by_cls: Dict[str, List[str]] = {}
    for p, c in train_items:
        by_cls.setdefault(c, []).append(p)
    tr_split: List[Tuple[str, str]] = []
    val_split: List[Tuple[str, str]] = []
    for c, paths in by_cls.items():
        rng.shuffle(paths)
        val_n = max(2, int(0.12 * len(paths)))
        for p in paths[:val_n]:
            val_split.append((p, c))
        for p in paths[val_n:]:
            tr_split.append((p, c))

    for split_name, items in (("train", tr_split), ("val", val_split), ("test", test_items)):
        for i, (src_p, cls5) in enumerate(items):
            dst_dir = os.path.join(tmp_cls_dir, split_name, cls5)
            os.makedirs(dst_dir, exist_ok=True)
            shutil.copy2(src_p, os.path.join(dst_dir, f"{i:05d}.jpg"))

    base_weights = os.path.join(root_dir, "ml", "models", "indian_id_yolo", "models", "Id_Classifier.pt")
    out_tuned = os.path.join(root_dir, "ml", "models", "indian_id_yolo", "id_classifier_tuned.pt")
    runs_dir = os.path.join(root_dir, "ml", "artifacts", "yolo_cls_runs")

    # Baseline evaluation of unmodified Id_Classifier.pt on test_items
    def _eval_cls(model_obj: YOLO, items: List[Tuple[str, str]], map_raw: bool) -> Dict[str, Any]:
        y_true, y_pred = [], []
        for img_p, gt_c in items:
            res = model_obj.predict(img_p, verbose=False)
            pred_c = "unknown"
            if res and getattr(res[0], "probs", None) is not None:
                raw_n = str(res[0].names.get(int(res[0].probs.top1), "")).lower()
                if map_raw:
                    if "aadhar" in raw_n:
                        pred_c = "aadhaar"
                    elif "pan" in raw_n:
                        pred_c = "pan"
                    elif "driving" in raw_n:
                        pred_c = "driving_licence"
                    elif "passport" in raw_n:
                        pred_c = "passport"
                    elif "voter" in raw_n:
                        pred_c = "voter_id"
                else:
                    pred_c = raw_n
            y_true.append(gt_c)
            y_pred.append(pred_c)
        acc = accuracy_score(y_true, y_pred)
        mf1 = f1_score(y_true, y_pred, average="macro", zero_division=0)
        return {"test_samples": len(y_true), "accuracy": round(float(acc), 4), "macro_f1": round(float(mf1), 4)}

    base_model = YOLO(base_weights)
    baseline_metrics = _eval_cls(base_model, test_items, map_raw=True)
    print(f"[Stage 1] Baseline YOLO11 Id_Classifier test={baseline_metrics}", flush=True)

    # Fine-tune YOLO11-cls on GPU
    device = 0 if torch.cuda.is_available() else "cpu"
    tune_model = YOLO(base_weights)
    tune_model.train(
        data=tmp_cls_dir,
        epochs=10,
        imgsz=224,
        batch=32,
        device=device,
        project=runs_dir,
        name="id_cls_v1",
        exist_ok=True,
        verbose=False,
        workers=0,
    )
    best_ckpt = os.path.join(runs_dir, "id_cls_v1", "weights", "best.pt")
    if not os.path.isfile(best_ckpt):
        best_ckpt = os.path.join(runs_dir, "id_cls_v1", "weights", "last.pt")
    shutil.copy2(best_ckpt, out_tuned)

    tuned_model = YOLO(out_tuned)
    tuned_metrics = _eval_cls(tuned_model, test_items, map_raw=False)
    print(f"[Stage 1] Tuned YOLO11 Id_Classifier test={tuned_metrics}", flush=True)

    # Cleanup temporary classification image copies immediately
    shutil.rmtree(tmp_cls_dir, ignore_errors=True)

    return {
        "task": "yolo11_indian_id_classification",
        "train_count": len(tr_split),
        "val_count": len(val_split),
        "test_count": len(test_items),
        "classes": sorted(by_cls.keys()),
        "baseline": baseline_metrics,
        "tuned": tuned_metrics,
        "model_path": os.path.relpath(out_tuned, root_dir).replace("\\", "/"),
        "elapsed_sec": round(time.time() - t0, 2),
    }


def _extract_words_and_boxes_from_layout(layout: Any) -> Tuple[List[str], List[List[int]]]:
    words: List[str] = []
    boxes_1000: List[List[int]] = []
    p0 = layout.pages[0] if getattr(layout, "pages", None) else None
    if p0 is None:
        return words, boxes_1000
    for blk in getattr(p0, "blocks", []) or []:
        bw = getattr(blk, "words", None) or []
        if bw:
            for w in bw:
                wt = str(getattr(w, "text", "") or "").strip()
                nb = getattr(w, "norm_bbox", None)
                if wt and nb and len(nb) >= 4:
                    x0 = max(0, min(1000, int(round(nb[0] * 1000))))
                    y0 = max(0, min(1000, int(round(nb[1] * 1000))))
                    x1 = max(x0, min(1000, int(round(nb[2] * 1000))))
                    y1 = max(y0, min(1000, int(round(nb[3] * 1000))))
                    words.append(wt)
                    boxes_1000.append([x0, y0, x1, y1])
        elif getattr(blk, "text", None) and getattr(blk, "norm_bbox", None):
            nb = blk.norm_bbox
            x0 = max(0, min(1000, int(round(nb[0] * 1000))))
            y0 = max(0, min(1000, int(round(nb[1] * 1000))))
            x1 = max(x0, min(1000, int(round(nb[2] * 1000))))
            y1 = max(y0, min(1000, int(round(nb[3] * 1000))))
            for tok in str(blk.text).split():
                words.append(tok)
                boxes_1000.append([x0, y0, x1, y1])
    if not words:
        words = ["document"]
        boxes_1000 = [[0, 0, 100, 100]]
    return words, boxes_1000


class Doc24LayoutDataset(Dataset):
    def __init__(self, items: List[Dict[str, Any]], processor: LayoutLMv3Processor, label2id: Dict[str, int]):
        self.items = items
        self.processor = processor
        self.label2id = label2id

    def __len__(self) -> int:
        return len(self.items)

    def __getitem__(self, idx: int) -> Dict[str, Any]:
        it = self.items[idx]
        img = Image.open(it["image_path"]).convert("RGB")
        enc = self.processor(
            img,
            it["words"][:450],
            boxes=it["boxes"][:450],
            truncation=True,
            max_length=512,
            padding="max_length",
            return_tensors="pt",
        )
        return {
            "pixel_values": enc["pixel_values"].squeeze(0),
            "input_ids": enc["input_ids"].squeeze(0),
            "attention_mask": enc["attention_mask"].squeeze(0),
            "bbox": enc["bbox"].squeeze(0),
            "labels": torch.tensor(self.label2id[it["label"]], dtype=torch.long),
        }


def stage2_train_layoutlmv3_doc24(root_dir: str) -> Dict[str, Any]:
    """Train & evaluate GPU LayoutLMv3 24-category Indian document classifier."""
    t0 = time.time()
    engine = HybridLayoutEngine()
    rng = random.Random(42)

    records_by_split: Dict[str, List[Dict[str, Any]]] = {"train": [], "val": [], "test": []}

    def _add_sample(img_abs: str, layout_src: str, mime: str, label: str, split: str) -> None:
        if label not in DOCUMENT_CATEGORIES_24 or label == "unknown":
            return
        if not (os.path.isfile(img_abs) and os.path.isfile(layout_src)):
            return
        layout = engine.process_file(layout_src, mime)
        words, boxes = _extract_words_and_boxes_from_layout(layout)
        records_by_split[split].append({
            "image_path": img_abs,
            "words": words,
            "boxes": boxes,
            "label": label,
            "text": layout.reading_order_text or layout.full_text or " ".join(words),
        })

    # 1. synthetic_indian (all academic, degree, internship, resume, timetable, fee receipt, marksheets)
    syn_ind_path = os.path.join(root_dir, "dataset", "managed", "synthetic_indian", "manifest.json")
    if os.path.isfile(syn_ind_path):
        for s in json.load(open(syn_ind_path, "r", encoding="utf-8")).get("samples", []):
            cat = "semester_result" if s.get("document_type") == "arrear_marksheet" else s.get("document_type")
            sp = "val" if s.get("split") == "validation" else s.get("split", "train")
            if sp not in records_by_split:
                continue
            img_abs = os.path.join(root_dir, s.get("image_path") or "")
            pdf_abs = os.path.join(root_dir, s.get("pdf_path") or "")
            _add_sample(img_abs, pdf_abs, "application/pdf", cat, sp)

    # 2. synthetic_visual (multi-template Indian visual docs, PNG already rendered!)
    syn_vis_path = os.path.join(root_dir, "dataset", "synthetic_visual", "manifest.json")
    if os.path.isfile(syn_vis_path):
        for s in json.load(open(syn_vis_path, "r", encoding="utf-8")).get("records", []):
            cat = s.get("category")
            sp = s.get("split", "train")
            if sp not in records_by_split:
                continue
            pdf_abs = os.path.join(root_dir, s.get("pdf_path") or "")
            png_abs = os.path.join(root_dir, s.get("image_path") or "") if s.get("image_path") else None
            if not png_abs or not os.path.isfile(png_abs):
                # Render page 0 PNG into tmp dir if only PDF exists
                try:
                    import pymupdf
                    doc = pymupdf.open(pdf_abs)
                    pix = doc[0].get_pixmap(dpi=120)
                    png_dir = os.path.join(root_dir, "dataset", "synthetic_visual", "rendered_png")
                    os.makedirs(png_dir, exist_ok=True)
                    png_abs = os.path.join(png_dir, os.path.basename(pdf_abs).replace(".pdf", ".png"))
                    if not os.path.isfile(png_abs):
                        pix.save(png_abs)
                    doc.close()
                except Exception:
                    png_abs = None
            if png_abs:
                _add_sample(png_abs, pdf_abs, "application/pdf", cat, sp)

    # 3. indian_kyc (real Aadhaar, PAN, Passport/VoterID/Visa) - balanced subset per split
    kyc_rows = load_jsonl(os.path.join(root_dir, "dataset", "managed", "normalized", "indian_kyc", "samples.jsonl"))
    kyc_train = [r for r in kyc_rows if r.get("split") == "train"]
    kyc_test = [r for r in kyc_rows if r.get("split") == "test"]
    rng.shuffle(kyc_train)
    # Take up to 60 per category from train (with ~15% val) and 30 per category from test
    for cat in ("aadhaar", "pan", "other_administrative_document"):
        c_tr = [r for r in kyc_train if r.get("document_type") == cat][:60]
        for idx, r in enumerate(c_tr):
            img_abs = os.path.join(root_dir, r["image_path"])
            _add_sample(img_abs, img_abs, "image/jpeg", cat, "val" if idx < 9 else "train")
        c_te = [r for r in kyc_test if r.get("document_type") == cat][:30]
        for r in c_te:
            img_abs = os.path.join(root_dir, r["image_path"])
            _add_sample(img_abs, img_abs, "image/jpeg", cat, "test")

    # 4. dl_india (Driving License)
    for r in load_jsonl(os.path.join(root_dir, "dataset", "managed", "normalized", "dl_india", "samples.jsonl")):
        img_abs = os.path.join(root_dir, r["image_path"])
        sp = "test" if r.get("split") == "test" else "train"
        _add_sample(img_abs, img_abs, "image/jpeg", "driving_licence", sp)

    present_labels = sorted({r["label"] for sp_list in records_by_split.values() for r in sp_list})
    label2id = {c: i for i, c in enumerate(present_labels)}
    id2label = {i: c for i, c in enumerate(present_labels)}

    print(
        f"[Stage 2] LayoutLMv3 Doc24 splits: train={len(records_by_split['train'])}, "
        f"val={len(records_by_split['val'])}, test={len(records_by_split['test'])}, "
        f"classes={len(present_labels)}",
        flush=True,
    )

    device = "cuda" if torch.cuda.is_available() else "cpu"
    processor = LayoutLMv3Processor.from_pretrained("microsoft/layoutlmv3-base", apply_ocr=False, local_files_only=True)
    model = LayoutLMv3ForSequenceClassification.from_pretrained(
        "microsoft/layoutlmv3-base",
        num_labels=len(present_labels),
        id2label=id2label,
        label2id=label2id,
        local_files_only=True,
    ).to(device)

    train_loader = DataLoader(Doc24LayoutDataset(records_by_split["train"], processor, label2id), batch_size=4, shuffle=True, num_workers=0)
    val_loader = DataLoader(Doc24LayoutDataset(records_by_split["val"], processor, label2id), batch_size=4, shuffle=False, num_workers=0)
    test_loader = DataLoader(Doc24LayoutDataset(records_by_split["test"], processor, label2id), batch_size=4, shuffle=False, num_workers=0)

    epochs = 12
    grad_accum = 2
    # Mild inverse-sqrt class weights so minority classes (DL, fee_receipt, etc.) learn cleanly
    lbl_counts = Counter(r["label"] for r in records_by_split["train"])
    max_lbl_c = max(lbl_counts.values()) if lbl_counts else 1
    cls_weights = torch.tensor(
        [min(4.0, (max_lbl_c / max(1, lbl_counts.get(id2label[i], 1))) ** 0.4) for i in range(len(present_labels))],
        dtype=torch.float32,
        device=device,
    )
    loss_fn = torch.nn.CrossEntropyLoss(weight=cls_weights)
    optimizer = torch.optim.AdamW(model.parameters(), lr=4e-5, weight_decay=0.01)
    total_steps = max(1, ((len(train_loader) + grad_accum - 1) // grad_accum) * epochs)
    scheduler = get_cosine_schedule_with_warmup(optimizer, max(5, int(0.1 * total_steps)), total_steps)
    scaler = torch.amp.GradScaler("cuda", enabled=(device == "cuda"))

    save_dir = os.path.join(root_dir, "ml", "models", "layoutlmv3_doc24")
    os.makedirs(save_dir, exist_ok=True)
    best_val_f1 = -1.0
    best_ep = 0

    def _eval_loader(m_obj: LayoutLMv3ForSequenceClassification, loader: DataLoader) -> Dict[str, float]:
        m_obj.eval()
        yt, yp = [], []
        with torch.no_grad():
            for batch in loader:
                lbls = batch.pop("labels")
                batch = {k: v.to(device) for k, v in batch.items()}
                logits = m_obj(**batch).logits
                preds = torch.argmax(logits, dim=-1).cpu().numpy().tolist()
                yt.extend(lbls.numpy().tolist())
                yp.extend(preds)
        return {
            "accuracy": round(float(accuracy_score(yt, yp)), 4) if yt else 0.0,
            "macro_f1": round(float(f1_score(yt, yp, average="macro", zero_division=0)), 4) if yt else 0.0,
        }

    for ep in range(1, epochs + 1):
        model.train()
        optimizer.zero_grad()
        r_loss = 0.0
        for step, batch in enumerate(train_loader, start=1):
            labels_dev = batch.pop("labels").to(device)
            batch_dev = {k: v.to(device) for k, v in batch.items()}
            with torch.amp.autocast("cuda", enabled=(device == "cuda")):
                logits = model(**batch_dev).logits
                loss = loss_fn(logits, labels_dev) / grad_accum
            scaler.scale(loss).backward()
            r_loss += float(loss.item()) * grad_accum
            if step % grad_accum == 0 or step == len(train_loader):
                scaler.unscale_(optimizer)
                torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
                scaler.step(optimizer)
                scaler.update()
                optimizer.zero_grad()
                scheduler.step()
        val_m = _eval_loader(model, val_loader)
        print(f"  [Doc24] Ep {ep}/{epochs} | loss={r_loss/max(1,len(train_loader)):.4f} | val_acc={val_m['accuracy']:.4f} | val_mF1={val_m['macro_f1']:.4f}", flush=True)
        if val_m["macro_f1"] > best_val_f1:
            best_val_f1 = val_m["macro_f1"]
            best_ep = ep
            model.save_pretrained(save_dir)
            processor.save_pretrained(save_dir)

    best_m = LayoutLMv3ForSequenceClassification.from_pretrained(save_dir).to(device)
    test_m = _eval_loader(best_m, test_loader)
    print(f"[Stage 2] LayoutLMv3 Doc24 Held-Out Test: {test_m}", flush=True)

    return {
        "task": "layoutlmv3_indian_document_24_classification",
        "classes": present_labels,
        "train_docs": len(records_by_split["train"]),
        "val_docs": len(records_by_split["val"]),
        "test_docs": len(records_by_split["test"]),
        "best_epoch": best_ep,
        "val_macro_f1": best_val_f1,
        "tuned_test": test_m,
        "model_dir": os.path.relpath(save_dir, root_dir).replace("\\", "/"),
        "elapsed_sec": round(time.time() - t0, 2),
    }


def stage3_evaluate_indian_id_extraction(root_dir: str, max_per_type: int = 30) -> Dict[str, Any]:
    """
    Compare Before (OCR + Regex-only) vs After (OCR + YOLO11/YOLOv8 crop + OpenBharatOCR)
    on held-out `indian_kyc/test` cards that contain field-level ground truth JSON!
    """
    t0 = time.time()
    kyc_test = [
        r for r in load_jsonl(os.path.join(root_dir, "dataset", "managed", "normalized", "indian_kyc", "samples.jsonl"))
        if r.get("split") == "test" and (r.get("ground_truth") or {}).get("full_name")
    ]
    selected: List[Dict[str, Any]] = []
    for raw_t in ("aadhaar_card", "pan_card", "election_card"):
        selected.extend([r for r in kyc_test if r.get("raw_document_type") == raw_t][:max_per_type])

    engine = HybridLayoutEngine()
    extractor = IndianDocumentExtractor()

    stats = {
        "before_regex_only": {"id_hits": 0, "id_total": 0, "name_hits": 0, "name_total": 0, "dob_hits": 0, "dob_total": 0},
        "after_yolo_openbharat_hybrid": {"id_hits": 0, "id_total": 0, "name_hits": 0, "name_total": 0, "dob_hits": 0, "dob_total": 0},
    }

    def _norm(s: Any) -> str:
        return re.sub(r"[^a-z0-9]", "", str(s or "").lower())

    for r in selected:
        img_abs = os.path.join(root_dir, r["image_path"])
        gt = r.get("ground_truth") or {}
        raw_t = r.get("raw_document_type")
        target_doc_type = "aadhaar" if raw_t == "aadhaar_card" else ("pan" if raw_t == "pan_card" else "voter_id")
        gt_id = gt.get("aadhaar_number") or gt.get("pan_number") or gt.get("voter_id")
        if raw_t == "aadhaar_card" and gt_id:
            gt_id_masked = mask_aadhaar(str(gt_id))
        elif raw_t == "pan_card" and gt_id:
            gt_id_masked = mask_pan(str(gt_id))
        else:
            gt_id_masked = str(gt_id or "")
        gt_name = _norm(gt.get("full_name"))
        gt_dob = str(gt.get("date_of_birth") or "").strip()

        layout = engine.process_file(img_abs, "image/jpeg")
        ocr_text = layout.reading_order_text or layout.full_text or ""

        res_before = extractor.extract(ocr_text, target_doc_type, os.path.basename(img_abs), document_layout=None)
        res_after = extractor.extract(ocr_text, target_doc_type, os.path.basename(img_abs), document_layout=layout)

        for key, fdict in (("before_regex_only", res_before.get("fields") or {}), ("after_yolo_openbharat_hybrid", res_after.get("fields") or {})):
            st = stats[key]
            if gt_id_masked:
                st["id_total"] += 1
                ext_id = fdict.get("aadhaar_number") or fdict.get("pan_number") or fdict.get("epic_number") or ""
                if ext_id and _norm(ext_id)[-4:] == _norm(gt_id_masked)[-4:]:
                    st["id_hits"] += 1
            if gt_name:
                st["name_total"] += 1
                ext_name = _norm(fdict.get("recipient_name") or fdict.get("voter_name"))
                if ext_name and (gt_name in ext_name or ext_name in gt_name or gt_name[:5] == ext_name[:5]):
                    st["name_hits"] += 1
            if gt_dob:
                st["dob_total"] += 1
                ext_dob = str(fdict.get("dob") or "").strip()
                if ext_dob and (gt_dob in ext_dob or gt_dob[-4:] in ext_dob):
                    st["dob_hits"] += 1

    summary: Dict[str, Any] = {"evaluated_docs": len(selected), "elapsed_sec": round(time.time() - t0, 2)}
    for mode, st in stats.items():
        summary[mode] = {
            "id_number_accuracy": round(st["id_hits"] / max(1, st["id_total"]), 4),
            "name_accuracy": round(st["name_hits"] / max(1, st["name_total"]), 4),
            "dob_accuracy": round(st["dob_hits"] / max(1, st["dob_total"]), 4),
            "counts": st,
        }
    print("[Stage 3] Indian KYC Test Extraction Comparison:", json.dumps(summary, indent=2), flush=True)
    return summary


def main() -> None:
    gpu_name = torch.cuda.get_device_name(0) if torch.cuda.is_available() else "CPU"
    print(f"=== CertiNexus AI Indian Document Training Pipeline ({gpu_name}) ===", flush=True)
    eval_path = os.path.join(ROOT_DIR, "ml", "evaluation", "indian_documents_evaluation.json")
    skip_s1 = "--skip-stage1" in sys.argv and os.path.isfile(eval_path)
    if skip_s1:
        s1 = json.load(open(eval_path, "r", encoding="utf-8")).get("yolo11_indian_id_classifier", {})
        print(f"[Stage 1] Reusing verified YOLO11 Id_Classifier checkpoint ({s1.get('tuned')})", flush=True)
    else:
        s1 = stage1_train_yolo_id_classifier(ROOT_DIR)
    s2 = stage2_train_layoutlmv3_doc24(ROOT_DIR)
    s3 = stage3_evaluate_indian_id_extraction(ROOT_DIR, max_per_type=30)

    report = {
        "hardware": gpu_name,
        "yolo11_indian_id_classifier": s1,
        "layoutlmv3_doc24_classifier": s2,
        "indian_kyc_extraction_eval": s3,
    }
    eval_path = os.path.join(ROOT_DIR, "ml", "evaluation", "indian_documents_evaluation.json")
    save_json_atomic(eval_path, report)

    register_task_model(
        ROOT_DIR,
        {
            "task": "indian_id_visual_classification_yolo11",
            "model_name": "YOLO11_IndianID_Classifier_Tuned",
            "datasets": ["Jwalit/kyc-document-extraction-vlm", "whoismatz/pan-card-ocr-synthetic", "vk9199/aixbitss-aadhaar-synthetic", "NIDHISH1980/indian-driving-license-dataset"],
            "license": "MIT (logasanjeev/indian-id-validator) + Apache-2.0",
            "status": "Trained & Evaluated on GPU",
            "hardware": gpu_name,
            "baseline": s1["baseline"],
            "tuned": s1["tuned"],
            "model_path": s1["model_path"],
        },
    )
    register_task_model(
        ROOT_DIR,
        {
            "task": "indian_document_24_classification_layoutlmv3",
            "model_name": "LayoutLMv3ForSequenceClassification_Doc24",
            "datasets": ["Jwalit/kyc-document-extraction-vlm", "NIDHISH1980/indian-driving-license-dataset", "synthetic_indian", "synthetic_visual"],
            "license": "Apache-2.0 / CC-BY-SA-4.0",
            "status": "Trained & Evaluated on GPU",
            "hardware": gpu_name,
            "tuned": s2["tuned_test"],
            "model_path": s2["model_dir"],
        },
    )
    print("Saved evaluation report:", eval_path, flush=True)


if __name__ == "__main__":
    main()
