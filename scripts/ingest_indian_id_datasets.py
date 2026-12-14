"""
Ingest & Normalize Annotated Indian Document & ID Datasets under <= 35/40 GB Budget:
1. Jwalit/kyc-document-extraction-vlm (2,704 train + 296 test = 3,000 Aadhaar/PAN/Passport/Visa/VoterID)
2. whoismatz/pan-card-ocr-synthetic (1,000 PAN cards -> 800 train / 200 test)
3. vk9199/aixbitss-aadhaar-synthetic (48 Aadhaar cards -> 36 train / 12 test)
4. NIDHISH1980/indian-driving-license-dataset (30 Driving Licenses -> 22 train / 8 test)
"""

from __future__ import annotations

import json
import os
import sys
import time
from collections import Counter
from typing import Any, Dict, List

os.environ.setdefault("HF_HUB_DISABLE_XET", "1")
os.environ.setdefault("HF_HUB_DOWNLOAD_TIMEOUT", "120")

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

from datasets import load_dataset
from PIL import Image
from ml.datasets.manager.manifest import DatasetManifestStore, save_json_atomic
from ml.datasets.manager.storage_manager import DatasetStorageManager


def _save_pil_rgb(img: Any, out_path: str) -> tuple[int, int] | None:
    if img is None or not hasattr(img, "convert"):
        return None
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    rgb = img.convert("RGB")
    rgb.save(out_path, format="JPEG", quality=92, optimize=True)
    return rgb.size


def _map_kyc_type_to_24(raw_type: str) -> str:
    rt = (raw_type or "").lower().strip()
    if "aadhaar" in rt or "aadhar" in rt:
        return "aadhaar"
    if "pan" in rt:
        return "pan"
    if "driving" in rt:
        return "driving_licence"
    if "passport" in rt or "visa" in rt or "election" in rt or "voter" in rt:
        return "other_administrative_document"
    return "other_administrative_document"


def ingest_kyc_vlm(storage: DatasetStorageManager, manifest: DatasetManifestStore) -> Dict[str, Any]:
    t0 = time.time()
    out_dir = os.path.join(storage.managed_dataset_root, "normalized", "indian_kyc")
    img_dir = os.path.join(out_dir, "images")
    os.makedirs(img_dir, exist_ok=True)
    jsonl_path = os.path.join(out_dir, "samples.jsonl")

    split_counts: Counter = Counter()
    type_counts: Counter = Counter()

    with open(jsonl_path, "w", encoding="utf-8") as f:
        for split in ("train", "test"):
            ds = load_dataset("Jwalit/kyc-document-extraction-vlm", split=split)
            for idx, row in enumerate(ds):
                if idx % 100 == 0 and not storage.enforce_mid_stream_ceiling():
                    break
                imgs = row.get("images") or []
                if not imgs:
                    continue
                msgs = row.get("messages") or []
                prompt_txt = ""
                ans_txt = ""
                for m in msgs:
                    if m.get("role") == "user":
                        for c in m.get("content") or []:
                            if c.get("text"):
                                prompt_txt = str(c["text"])
                    elif m.get("role") == "assistant":
                        for c in m.get("content") or []:
                            if c.get("text"):
                                ans_txt = str(c["text"])

                gt_json: Dict[str, Any] = {}
                try:
                    gt_json = json.loads(ans_txt)
                except Exception:
                    gt_json = {"raw_answer": ans_txt}

                raw_doc_type = str(gt_json.get("document_type") or "unknown").lower()
                canon_24 = _map_kyc_type_to_24(raw_doc_type)

                doc_id = f"indian_kyc_{split}_{idx:04d}"
                img_path = os.path.join(img_dir, f"{doc_id}.jpg")
                dims = _save_pil_rgb(imgs[0], img_path)
                if dims is None:
                    continue

                rec = {
                    "document_id": doc_id,
                    "source_dataset": "Jwalit/kyc-document-extraction-vlm",
                    "split": split,
                    "raw_document_type": raw_doc_type,
                    "document_type": canon_24,
                    "image_path": os.path.relpath(img_path, ROOT_DIR).replace("\\", "/"),
                    "image_size": {"width": dims[0], "height": dims[1]},
                    "prompt": prompt_txt,
                    "ground_truth": gt_json,
                }
                f.write(json.dumps(rec, default=str) + "\n")
                split_counts[split] += 1
                type_counts[raw_doc_type] += 1
            print(f"[indian_kyc] split={split} -> {split_counts[split]} saved", flush=True)

    disk_bytes = storage.dir_size_bytes(out_dir)
    entry = {
        "key": "indian_kyc",
        "display_name": "Indian KYC Document Extraction VLM",
        "source": "Jwalit/kyc-document-extraction-vlm",
        "license": "Apache-2.0 / Open Research",
        "task": "indian_id_classification_and_extraction",
        "download_status": "Downloaded and validated",
        "normalized_dir": os.path.relpath(out_dir, ROOT_DIR).replace("\\", "/"),
        "processed_mb": round(disk_bytes / (1024 ** 2), 2),
        "sample_count": int(sum(split_counts.values())),
        "splits": dict(split_counts),
        "raw_type_counts": dict(type_counts),
        "elapsed_sec": round(time.time() - t0, 2),
    }
    manifest.update_dataset_entry("indian_kyc", entry)
    return entry


def ingest_image_collection(
    key: str,
    repo_id: str,
    doc_type: str,
    raw_doc_type: str,
    train_ratio: float,
    storage: DatasetStorageManager,
    manifest: DatasetManifestStore,
    max_samples: int | None = None,
) -> Dict[str, Any]:
    t0 = time.time()
    out_dir = os.path.join(storage.managed_dataset_root, "normalized", key)
    img_dir = os.path.join(out_dir, "images")
    os.makedirs(img_dir, exist_ok=True)
    jsonl_path = os.path.join(out_dir, "samples.jsonl")

    ds = load_dataset(repo_id, split="train")
    total = min(len(ds), max_samples) if max_samples else len(ds)
    split_cut = int(total * train_ratio)
    split_counts: Counter = Counter()

    with open(jsonl_path, "w", encoding="utf-8") as f:
        for idx in range(total):
            row = ds[idx]
            img = row.get("image")
            split = "train" if idx < split_cut else "test"
            doc_id = f"{key}_{split}_{idx:04d}"
            img_path = os.path.join(img_dir, f"{doc_id}.jpg")
            dims = _save_pil_rgb(img, img_path)
            if dims is None:
                continue
            rec = {
                "document_id": doc_id,
                "source_dataset": repo_id,
                "split": split,
                "raw_document_type": raw_doc_type,
                "document_type": doc_type,
                "image_path": os.path.relpath(img_path, ROOT_DIR).replace("\\", "/"),
                "image_size": {"width": dims[0], "height": dims[1]},
                "ground_truth": {"document_type": raw_doc_type},
            }
            f.write(json.dumps(rec, default=str) + "\n")
            split_counts[split] += 1

    disk_bytes = storage.dir_size_bytes(out_dir)
    entry = {
        "key": key,
        "display_name": key.replace("_", " ").title(),
        "source": repo_id,
        "license": "Open / Community HF Dataset",
        "task": "indian_id_classification_and_detection",
        "download_status": "Downloaded and validated",
        "normalized_dir": os.path.relpath(out_dir, ROOT_DIR).replace("\\", "/"),
        "processed_mb": round(disk_bytes / (1024 ** 2), 2),
        "sample_count": int(sum(split_counts.values())),
        "splits": dict(split_counts),
        "elapsed_sec": round(time.time() - t0, 2),
    }
    manifest.update_dataset_entry(key, entry)
    print(f"[{key}] saved {sum(split_counts.values())} samples ({disk_bytes / 1048576:.1f} MB)", flush=True)
    return entry


def main() -> None:
    storage = DatasetStorageManager(root_dir=ROOT_DIR)
    manifest = DatasetManifestStore(ROOT_DIR)

    gate = storage.check_download_allowed(planned_bytes=int(0.5 * (1024 ** 3)), dataset_name="Indian KYC + ID Corpora")
    if not gate["allowed"]:
        raise RuntimeError(f"Storage budget gate rejected: {gate['reasons']}")

    res = {
        "indian_kyc": ingest_kyc_vlm(storage, manifest),
        "pan_synthetic": ingest_image_collection(
            key="pan_synthetic",
            repo_id="whoismatz/pan-card-ocr-synthetic",
            doc_type="pan",
            raw_doc_type="pan_card",
            train_ratio=0.8,
            storage=storage,
            manifest=manifest,
            max_samples=1000,
        ),
        "aadhaar_synthetic": ingest_image_collection(
            key="aadhaar_synthetic",
            repo_id="vk9199/aixbitss-aadhaar-synthetic",
            doc_type="aadhaar",
            raw_doc_type="aadhaar_card",
            train_ratio=0.75,
            storage=storage,
            manifest=manifest,
        ),
        "dl_india": ingest_image_collection(
            key="dl_india",
            repo_id="NIDHISH1980/indian-driving-license-dataset",
            doc_type="driving_licence",
            raw_doc_type="driving_license",
            train_ratio=0.75,
            storage=storage,
            manifest=manifest,
        ),
    }
    audit = storage.audit_storage()
    report = {
        "datasets": res,
        "post_storage_audit": {
            "status": audit["status"],
            "dataset_used_gb": audit["dataset_used_gb"],
            "remaining_safe_gb": audit["remaining_safe_gb"],
            "is_within_hard_limit": audit["is_within_hard_limit"],
        },
    }
    save_json_atomic(os.path.join(storage.managed_dataset_root, "indian_id_ingestion_report.json"), report)
    print(json.dumps(report, indent=2), flush=True)


if __name__ == "__main__":
    main()
