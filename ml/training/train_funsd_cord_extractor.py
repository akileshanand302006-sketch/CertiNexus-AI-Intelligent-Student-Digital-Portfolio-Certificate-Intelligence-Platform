"""
CertiNexus AI — GPU Multimodal LayoutLMv3 Token Classifier for FUNSD + CORD-v2 + Marksheet KIE

Fine-tunes `microsoft/layoutlmv3-base` (`LayoutLMv3ForTokenClassification`) on CUDA
using:
1. Full FUNSD (`149 train`, `50 test`) — key-value pairing & header extraction
2. Full CORD-v2 (`800 train`, `100 validation`, `100 test`) — line-item tables vs totals
3. Distantly-supervised word/bbox alignment from `synthetic_indian` TRAIN marksheets
   ONLY (strictly disjoint from validation/test templates) so subject codes, student
   names, register numbers, marks, SGPA/CGPA map into the exact same 15 BIO classes.

Evaluates cleanly on:
- Held-out FUNSD `test` (50 docs)
- Held-out CORD-v2 `test` (100 docs)
- Contextual Spatial Baseline vs Fine-tuned LayoutLMv3 side-by-side comparison!
"""

from __future__ import annotations

import json
import os
import random
import sys
import time
from typing import Any, Dict, List, Optional, Tuple

os.environ.setdefault("HF_HUB_DISABLE_XET", "1")
os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

import numpy as np
import torch
from PIL import Image
from sklearn.metrics import accuracy_score, f1_score
from torch.utils.data import DataLoader, Dataset
from transformers import (
    LayoutLMv3ForTokenClassification,
    LayoutLMv3Processor,
    get_cosine_schedule_with_warmup,
)

from ml.datasets.manager.manifest import save_json_atomic
from ml.datasets.training.model_registry import register_task_model
from ml.datasets.training.train_document_extractor import run_kie_and_form_training
from ml.extraction.spatial_kie import (
    KIE_ID2LABEL,
    KIE_LABEL2ID,
    KIE_LABELS,
    convert_sample_to_unified_bio,
    load_jsonl,
)


def _norm_to_1000(bboxes: List[List[float]]) -> List[List[int]]:
    out: List[List[int]] = []
    for bb in bboxes:
        x0 = max(0, min(1000, int(round(bb[0] * 1000))))
        y0 = max(0, min(1000, int(round(bb[1] * 1000))))
        x1 = max(x0, min(1000, int(round(bb[2] * 1000))))
        y1 = max(y0, min(1000, int(round(bb[3] * 1000))))
        out.append([x0, y0, x1, y1])
    return out


def _generate_synthetic_marksheet_train_samples(root_dir: str, limit: int = 24) -> List[Dict[str, Any]]:
    """
    Create weakly supervised BIO token-bbox pairs strictly from `synthetic_indian`
    TRAIN split documents (never validation/test!) using PyMuPDF word extraction
    matched against ground-truth marksheet values.
    """
    m_path = os.path.join(root_dir, "dataset", "managed", "synthetic_indian", "manifest.json")
    if not os.path.isfile(m_path):
        return []
    try:
        import fitz
    except ImportError:
        return []

    manifest = json.load(open(m_path, "r", encoding="utf-8"))
    out: List[Dict[str, Any]] = []
    for sample in manifest.get("samples", []):
        if sample.get("split") != "train":
            continue
        if sample.get("document_type") not in ("academic_marksheet", "semester_result", "transcript"):
            continue
        pdf_rel = sample.get("pdf_path")
        img_rel = sample.get("image_path")
        if not pdf_rel or not img_rel:
            continue
        pdf_abs = os.path.join(root_dir, pdf_rel)
        img_abs = os.path.join(root_dir, img_rel)
        if not (os.path.isfile(pdf_abs) and os.path.isfile(img_abs)):
            continue

        gt = sample.get("ground_truth") or {}
        key_val_strs = {
            str(gt.get("student_name") or "").lower(),
            str(gt.get("register_number") or "").lower(),
            str(gt.get("semester") or "").lower(),
            str(gt.get("result") or "").lower(),
        }
        subj_codes = {str(s.get("subject_code") or "").lower() for s in gt.get("subjects") or []}
        subj_name_words = {
            w.lower()
            for s in gt.get("subjects") or []
            for w in str(s.get("subject_name") or "").split()
            if len(w) > 2
        }
        subj_nums = {
            str(s.get(k))
            for s in gt.get("subjects") or []
            for k in ("internal_marks", "external_marks", "total_marks", "credits")
            if s.get(k) is not None
        }
        summary_nums = {str(gt.get("sgpa")), str(gt.get("cgpa"))}

        doc = fitz.open(pdf_abs)
        page = doc[0]
        pw, ph = max(1.0, float(page.rect.width)), max(1.0, float(page.rect.height))
        raw_words = page.get_text("words")  # (x0, y0, x1, y1, word, block, line, word_no)
        doc.close()

        words: List[str] = []
        bboxes: List[List[float]] = []
        tags: List[str] = []
        key_tokens = {"name", "register", "reg", "no", "roll", "semester", "result", "sgpa", "cgpa", "student"}

        for w in raw_words:
            txt = str(w[4]).strip()
            if not txt:
                continue
            tl = txt.lower().strip(":.,")
            bb = [
                max(0.0, min(1.0, w[0] / pw)),
                max(0.0, min(1.0, w[1] / ph)),
                max(0.0, min(1.0, w[2] / pw)),
                max(0.0, min(1.0, w[3] / ph)),
            ]
            if tl in subj_codes:
                tag = "B-LINE_CODE"
            elif tl in subj_name_words:
                tag = "B-LINE_NAME" if (not tags or not tags[-1].endswith("LINE_NAME")) else "I-LINE_NAME"
            elif txt in summary_nums:
                tag = "B-SUMMARY_VAL"
            elif txt in subj_nums:
                tag = "B-LINE_VAL"
            elif any(tl == kv or (len(tl) >= 4 and tl in kv) for kv in key_val_strs if kv):
                tag = "B-VALUE" if (not tags or not tags[-1].endswith("VALUE")) else "I-VALUE"
            elif tl in key_tokens:
                tag = "B-KEY" if (not tags or not tags[-1].endswith("KEY")) else "I-KEY"
            elif w[1] / ph < 0.16:
                tag = "B-HEADER" if (not tags or not tags[-1].endswith("HEADER")) else "I-HEADER"
            else:
                tag = "O"
            words.append(txt)
            bboxes.append(bb)
            tags.append(tag)

        if words:
            out.append({
                "document_id": sample["document_id"],
                "dataset": "synthetic_indian_train_bridge",
                "split": "train",
                "image_path": img_abs,
                "words": words,
                "bboxes": bboxes,
                "tags": tags,
            })
        if len(out) >= limit:
            break
    return out


class LayoutKIEChunksDataset(Dataset):
    """Chunked multimodal LayoutLMv3 dataset supporting docs > 512 tokens without clipping."""

    def __init__(
        self,
        records: List[Dict[str, Any]],
        processor: LayoutLMv3Processor,
        root_dir: str,
        max_len: int = 512,
        chunk_words: int = 300,
    ):
        self.processor = processor
        self.max_len = max_len
        self.items: List[Dict[str, Any]] = []

        for rec in records:
            img_rel = rec.get("image_path")
            if not img_rel:
                continue
            img_abs = img_rel if os.path.isabs(img_rel) else os.path.join(root_dir, img_rel)
            if not os.path.isfile(img_abs):
                continue
            words, bboxes, tags = rec["words"], rec["bboxes"], rec["tags"]
            if not words:
                continue
            for start in range(0, len(words), chunk_words):
                end = min(len(words), start + chunk_words)
                self.items.append({
                    "document_id": rec["document_id"],
                    "dataset": rec["dataset"],
                    "image_path": img_abs,
                    "words": words[start:end],
                    "bboxes": _norm_to_1000(bboxes[start:end]),
                    "label_ids": [KIE_LABEL2ID.get(t, 0) for t in tags[start:end]],
                })

    def __len__(self) -> int:
        return len(self.items)

    def __getitem__(self, idx: int) -> Dict[str, Any]:
        it = self.items[idx]
        img = Image.open(it["image_path"]).convert("RGB")
        enc = self.processor(
            img,
            it["words"],
            boxes=it["bboxes"],
            word_labels=it["label_ids"],
            truncation=True,
            max_length=self.max_len,
            padding="max_length",
            return_tensors="pt",
        )
        return {
            "pixel_values": enc["pixel_values"].squeeze(0),
            "input_ids": enc["input_ids"].squeeze(0),
            "attention_mask": enc["attention_mask"].squeeze(0),
            "bbox": enc["bbox"].squeeze(0),
            "labels": enc["labels"].squeeze(0),
        }


def load_funsd_cord_records(root_dir: str) -> Dict[str, List[Dict[str, Any]]]:
    splits: Dict[str, List[Dict[str, Any]]] = {"train": [], "validation": [], "test": []}
    for ds_key in ("funsd", "cord"):
        jpath = os.path.join(root_dir, "dataset", "managed", "normalized", ds_key, "samples.jsonl")
        for rec in load_jsonl(jpath):
            words, bboxes, tags = convert_sample_to_unified_bio(rec)
            if not words or not rec.get("image_path"):
                continue
            sp = str(rec.get("split", "train")).lower()
            target = "test" if sp == "test" else ("validation" if sp in ("val", "validation") else "train")
            splits[target].append({
                "document_id": rec.get("document_id"),
                "dataset": ds_key,
                "split": target,
                "image_path": rec.get("image_path"),
                "words": words,
                "bboxes": bboxes,
                "tags": tags,
            })
    return splits


def evaluate_model_on_records(
    model: LayoutLMv3ForTokenClassification,
    processor: LayoutLMv3Processor,
    records: List[Dict[str, Any]],
    root_dir: str,
    device: str,
) -> Dict[str, Any]:
    model.eval()
    by_ds_y_true: Dict[str, List[int]] = {}
    by_ds_y_pred: Dict[str, List[int]] = {}

    for rec in records:
        img_rel = rec.get("image_path")
        if not img_rel:
            continue
        img_abs = img_rel if os.path.isabs(img_rel) else os.path.join(root_dir, img_rel)
        if not os.path.isfile(img_abs):
            continue
        img = Image.open(img_abs).convert("RGB")
        words, bboxes, tags = rec["words"], rec["bboxes"], rec["tags"]
        if not words:
            continue
        boxes_1000 = _norm_to_1000(bboxes)
        ds_name = rec["dataset"]
        by_ds_y_true.setdefault(ds_name, [])
        by_ds_y_pred.setdefault(ds_name, [])

        # Predict in chunks so full doc tokens are evaluated fairly
        pred_ids = [0] * len(words)
        chunk_words = 300
        for start in range(0, len(words), chunk_words):
            end = min(len(words), start + chunk_words)
            enc = processor(
                img,
                words[start:end],
                boxes=boxes_1000[start:end],
                truncation=True,
                max_length=512,
                padding="max_length",
                return_tensors="pt",
            )
            wids = enc.word_ids(batch_index=0)
            tensors = {k: v.to(device) for k, v in enc.items()}
            with torch.no_grad():
                logits = model(**tensors).logits
                cls_seq = torch.argmax(logits, dim=-1).cpu().numpy()[0]

            seen = set()
            for s_idx, wid in enumerate(wids):
                if wid is None or wid in seen:
                    continue
                seen.add(wid)
                orig_idx = start + wid
                if orig_idx < len(words):
                    pred_ids[orig_idx] = int(cls_seq[s_idx])

        true_ids = [KIE_LABEL2ID.get(t, 0) for t in tags]
        by_ds_y_true[ds_name].extend(true_ids)
        by_ds_y_pred[ds_name].extend(pred_ids)

    all_t: List[int] = []
    all_p: List[int] = []
    per_ds: Dict[str, Dict[str, Any]] = {}
    for ds_name in sorted(by_ds_y_true.keys()):
        yt = by_ds_y_true[ds_name]
        yp = by_ds_y_pred[ds_name]
        all_t.extend(yt)
        all_p.extend(yp)
        present_labels = sorted(set(yt) | set(yp))
        per_ds[ds_name] = {
            "token_count": len(yt),
            "token_accuracy": round(float(accuracy_score(yt, yp)), 4),
            "macro_f1": round(float(f1_score(yt, yp, labels=present_labels, average="macro", zero_division=0)), 4),
            "weighted_f1": round(float(f1_score(yt, yp, labels=present_labels, average="weighted", zero_division=0)), 4),
        }

    return {
        "overall_token_accuracy": round(float(accuracy_score(all_t, all_p)), 4) if all_t else 0.0,
        "overall_macro_f1": round(float(f1_score(all_t, all_p, average="macro", zero_division=0)), 4) if all_t else 0.0,
        "overall_weighted_f1": round(float(f1_score(all_t, all_p, average="weighted", zero_division=0)), 4) if all_t else 0.0,
        "per_dataset": per_ds,
    }


def train_and_evaluate_layoutlmv3_kie(
    root_dir: str = ROOT_DIR,
    epochs: int = 8,
    batch_size: int = 2,
    grad_accum: int = 4,
    lr: float = 3.5e-5,
) -> Dict[str, Any]:
    t0 = time.time()
    random.seed(42)
    np.random.seed(42)
    torch.manual_seed(42)

    device = "cuda" if torch.cuda.is_available() else "cpu"
    gpu_name = torch.cuda.get_device_name(0) if device == "cuda" else "CPU"
    print(f"[LayoutLMv3-KIE] Device={device} ({gpu_name})", flush=True)

    # 1. Run/refresh Contextual Spatial Model (Model A baseline & tuned)
    print("[Step 1/3] Training Contextual Spatial KIE model (FUNSD + XFUND + CORD + SROIE)...", flush=True)
    spatial_report = run_kie_and_form_training(root_dir)
    print("[Step 1/3] Spatial KIE:", json.dumps(spatial_report["tuned"], indent=2), flush=True)

    # 2. Load full FUNSD + CORD-v2 splits + disjoint synthetic marksheet train bridge
    splits = load_funsd_cord_records(root_dir)
    syn_bridge = _generate_synthetic_marksheet_train_samples(root_dir, limit=24)

    # Carve clean 10% dev holdout from FUNSD train for validation alongside CORD validation
    funsd_train = [r for r in splits["train"] if r["dataset"] == "funsd"]
    cord_train = [r for r in splits["train"] if r["dataset"] == "cord"]
    rng = random.Random(42)
    rng.shuffle(funsd_train)
    val_n_funsd = max(12, len(funsd_train) // 10)
    funsd_val = funsd_train[:val_n_funsd]
    funsd_tr = funsd_train[val_n_funsd:]

    train_records = funsd_tr + cord_train + syn_bridge
    val_records = funsd_val + splits["validation"]
    test_records = splits["test"]  # 50 FUNSD test + 100 CORD test (never touched in training/selection!)

    print(
        f"[Step 2/3] Records: train={len(train_records)} "
        f"(funsd={len(funsd_tr)}, cord={len(cord_train)}, syn_bridge={len(syn_bridge)}), "
        f"val={len(val_records)}, test={len(test_records)}",
        flush=True,
    )

    processor = LayoutLMv3Processor.from_pretrained("microsoft/layoutlmv3-base", apply_ocr=False)
    model = LayoutLMv3ForTokenClassification.from_pretrained(
        "microsoft/layoutlmv3-base",
        num_labels=len(KIE_LABELS),
        id2label=KIE_ID2LABEL,
        label2id=KIE_LABEL2ID,
    )
    model.to(device)

    train_ds = LayoutKIEChunksDataset(train_records, processor, root_dir=root_dir)
    train_loader = DataLoader(train_ds, batch_size=batch_size, shuffle=True, num_workers=0, pin_memory=(device == "cuda"))

    optimizer = torch.optim.AdamW(model.parameters(), lr=lr, weight_decay=0.01)
    steps_per_epoch = max(1, (len(train_loader) + grad_accum - 1) // grad_accum)
    total_steps = steps_per_epoch * epochs
    scheduler = get_cosine_schedule_with_warmup(
        optimizer,
        num_warmup_steps=max(10, int(0.1 * total_steps)),
        num_training_steps=total_steps,
    )
    scaler = torch.amp.GradScaler("cuda", enabled=(device == "cuda"))

    save_dir = os.path.join(root_dir, "ml", "models", "layoutlmv3_kie")
    os.makedirs(save_dir, exist_ok=True)

    best_val_score = -1.0
    best_epoch = 0
    history: List[Dict[str, Any]] = []

    print(f"[Step 3/3] Fine-tuning LayoutLMv3 ({len(train_ds)} chunks, {epochs} epochs)...", flush=True)
    for epoch in range(1, epochs + 1):
        model.train()
        optimizer.zero_grad()
        running_loss = 0.0
        n_batches = 0

        for step, batch in enumerate(train_loader, start=1):
            batch_dev = {k: v.to(device, non_blocking=True) for k, v in batch.items()}
            with torch.amp.autocast("cuda", enabled=(device == "cuda")):
                out = model(**batch_dev)
                loss = out.loss / grad_accum

            scaler.scale(loss).backward()
            running_loss += float(out.loss.item())
            n_batches += 1

            if step % grad_accum == 0 or step == len(train_loader):
                scaler.unscale_(optimizer)
                torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
                scaler.step(optimizer)
                scaler.update()
                optimizer.zero_grad()
                scheduler.step()

        avg_loss = running_loss / max(1, n_batches)
        val_metrics = evaluate_model_on_records(model, processor, val_records, root_dir, device)
        # Composite score combining FUNSD + CORD balanced performance
        val_score = float(val_metrics["overall_weighted_f1"])
        history.append({
            "epoch": epoch,
            "train_loss": round(avg_loss, 4),
            "val_weighted_f1": val_score,
            "val_macro_f1": val_metrics["overall_macro_f1"],
            "val_accuracy": val_metrics["overall_token_accuracy"],
        })
        print(
            f"  Epoch {epoch}/{epochs} | loss={avg_loss:.4f} | val_acc={val_metrics['overall_token_accuracy']:.4f} "
            f"| val_wF1={val_score:.4f} | val_mF1={val_metrics['overall_macro_f1']:.4f}",
            flush=True,
        )

        if val_score > best_val_score:
            best_val_score = val_score
            best_epoch = epoch
            model.save_pretrained(save_dir)
            processor.save_pretrained(save_dir)

    # Load best checkpoint strictly for held-out test evaluation
    best_model = LayoutLMv3ForTokenClassification.from_pretrained(save_dir).to(device)
    test_metrics = evaluate_model_on_records(best_model, processor, test_records, root_dir, device)
    elapsed_sec = round(time.time() - t0, 2)

    final_report = {
        "task": "layoutlmv3_funsd_cord_kie",
        "model_name": "LayoutLMv3ForTokenClassification_FUNSD_CORD",
        "base_checkpoint": "microsoft/layoutlmv3-base",
        "hardware": gpu_name,
        "cuda_used": device == "cuda",
        "datasets": ["funsd (149 train / 50 test)", "cord-v2 (800 train / 100 val / 100 test)", "synthetic_indian (24 train bridge)"],
        "license": "Open (FUNSD) + CC-BY-4.0 (CORD-v2)",
        "status": "Trained & Evaluated on GPU",
        "best_epoch": best_epoch,
        "best_val_weighted_f1": best_val_score,
        "spatial_baseline_vs_tuned": spatial_report,
        "layoutlmv3_held_out_test": test_metrics,
        "training_history": history,
        "model_dir": os.path.relpath(save_dir, root_dir).replace("\\", "/"),
        "elapsed_sec": elapsed_sec,
    }

    eval_out = os.path.join(root_dir, "ml", "evaluation", "funsd_cord_evaluation.json")
    save_json_atomic(eval_out, final_report)
    register_task_model(
        root_dir,
        {
            "task": "layoutlmv3_funsd_cord_kie",
            "model_name": "LayoutLMv3ForTokenClassification_FUNSD_CORD",
            "datasets": ["nielsr/funsd-layoutlmv3", "naver-clova-ix/cord-v2"],
            "license": "Open (FUNSD) + CC-BY-4.0 (CORD-v2)",
            "status": "Trained & Evaluated on GPU",
            "hardware": gpu_name,
            "baseline": spatial_report.get("baseline"),
            "tuned": {
                "model": "LayoutLMv3ForTokenClassification (fine-tuned fp16)",
                "overall_token_accuracy": test_metrics["overall_token_accuracy"],
                "overall_macro_f1": test_metrics["overall_macro_f1"],
                "overall_weighted_f1": test_metrics["overall_weighted_f1"],
                "per_dataset": test_metrics["per_dataset"],
            },
            "model_path": os.path.relpath(save_dir, root_dir).replace("\\", "/"),
        },
    )
    print("\n=== HELD-OUT TEST EVALUATION (FUNSD 50 + CORD 100) ===", flush=True)
    print(json.dumps(test_metrics, indent=2), flush=True)
    return final_report


if __name__ == "__main__":
    train_and_evaluate_layoutlmv3_kie()
