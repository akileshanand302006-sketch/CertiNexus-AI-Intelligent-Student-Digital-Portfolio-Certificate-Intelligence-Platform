"""
CertiNexus AI — Programmatic Dataset Verification, Bounded Import & Normalization

Verifies all candidate Hugging Face datasets, imports bounded subsets strictly
within the 10 GB storage budget, normalizes samples into a common Document AI schema,
and writes `dataset/public_manifest.json` and `DATASET_ACQUISITION_REPORT.md`.
"""

from __future__ import annotations

import json
import os
import sys
import time
from typing import Any, Dict, List, Optional

from datasets import load_dataset, load_dataset_builder
from huggingface_hub import HfApi

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)

from ml.data_sources.budget import StorageBudgetManager

PUBLIC_CACHE_DIR = os.path.join(PROJECT_ROOT, "dataset", "public_normalized")
MANIFEST_PATH = os.path.join(PUBLIC_CACHE_DIR, "public_manifest.json")


CANDIDATE_SPECS = [
    {
        "name": "funsd_layoutlmv3",
        "repo_id": "nielsr/funsd-layoutlmv3",
        "config": "funsd",
        "split": "train",
        "eval_split": "test",
        "streaming": False,  # 35 MB total — safe to materialize locally
        "max_samples": 149,
        "max_eval_samples": 50,
        "task": "form_understanding_layout_ner",
        "license_fallback": "Open / Academic Research (FUNSD)",
    },
    {
        "name": "cord_v2",
        "repo_id": "naver-clova-ix/cord-v2",
        "config": "default",
        "split": "validation",
        "eval_split": "test",
        "streaming": True,  # 2.2 GB repo -> stream bounded subset
        "max_samples": 30,
        "max_eval_samples": 20,
        "task": "receipt_kie_line_items",
        "license_fallback": "CC-BY-4.0",
    },
    {
        "name": "doclaynet_bench",
        "repo_id": "wizenheimer/doclaynet_bench",
        "config": "default",
        "split": "train",
        "eval_split": None,
        "streaming": True,
        "max_samples": 20,
        "max_eval_samples": 0,
        "task": "document_layout_analysis",
        "license_fallback": "See Hub repository card",
    },
    {
        "name": "resume_ner",
        "repo_id": "yashpwr/resume-ner-training-data",
        "config": "default",
        "split": "train",
        "eval_split": None,
        "streaming": True,
        "max_samples": 150,
        "max_eval_samples": 0,
        "task": "resume_ner_extraction",
        "license_fallback": "MIT",
    },
    {
        "name": "thoughtworks_doc_bench",
        "repo_id": "thoughtworks/document-processing-benchmark",
        "config": "test",  # Full repo is 16.27 GB; stream 'test' config only
        "split": "test",
        "eval_split": None,
        "streaming": True,
        "max_samples": 5,
        "max_eval_samples": 0,
        "task": "multi_class_document_processing",
        "license_fallback": "Other (see Hub repository card)",
    },
]


def _normalize_sample(source_name: str, split_name: str, idx: int, row: Dict[str, Any], img_out_dir: str) -> Dict[str, Any]:
    """Normalize heterogeneous Hugging Face sample formats into a common representation."""
    doc_id = f"{source_name}_{split_name}_{idx:04d}"
    img_rel_path: Optional[str] = None

    img = row.get("image")
    if img is not None and hasattr(img, "save"):
        os.makedirs(img_out_dir, exist_ok=True)
        img_abs = os.path.join(img_out_dir, f"{doc_id}.png")
        try:
            img.convert("RGB").save(img_abs, format="PNG")
            img_rel_path = os.path.relpath(img_abs, PROJECT_ROOT)
        except Exception:
            img_rel_path = None

    if source_name == "funsd_layoutlmv3":
        tokens = list(row.get("tokens") or [])
        bboxes = list(row.get("bboxes") or [])
        ner_tags = list(row.get("ner_tags") or [])
        return {
            "document_id": doc_id,
            "source": source_name,
            "split": split_name,
            "category": "administrative_form",
            "image_path": img_rel_path,
            "words": tokens,
            "bboxes": bboxes,
            "entity_labels": ner_tags,
            "text": " ".join(tokens),
            "ground_truth": {"num_tokens": len(tokens)},
        }

    if source_name == "cord_v2":
        gt_raw = row.get("ground_truth", "{}")
        try:
            gt_obj = json.loads(gt_raw) if isinstance(gt_raw, str) else gt_raw
        except Exception:
            gt_obj = {"raw": str(gt_raw)}
        return {
            "document_id": doc_id,
            "source": source_name,
            "split": split_name,
            "category": "receipt",
            "image_path": img_rel_path,
            "words": [],
            "bboxes": [],
            "entity_labels": [],
            "text": "",
            "ground_truth": gt_obj,
        }

    if source_name == "resume_ner":
        msgs = row.get("messages") or []
        user_txt = ""
        asst_txt = ""
        for m in msgs:
            role = m.get("role")
            if role == "user":
                user_txt = str(m.get("content", ""))
            elif role == "assistant":
                asst_txt = str(m.get("content", ""))
        parsed_gt: Any = asst_txt
        try:
            parsed_gt = json.loads(asst_txt)
        except Exception:
            pass
        return {
            "document_id": doc_id,
            "source": source_name,
            "split": split_name,
            "category": "resume",
            "image_path": None,
            "words": [],
            "bboxes": [],
            "entity_labels": [],
            "text": user_txt,
            "ground_truth": parsed_gt,
        }

    # Generic fallback for doclaynet_bench / thoughtworks_doc_bench
    safe_meta = {k: str(v)[:300] for k, v in row.items() if k != "image"}
    return {
        "document_id": doc_id,
        "source": source_name,
        "split": split_name,
        "category": safe_meta.get("doc_category") or safe_meta.get("category") or "general_document",
        "image_path": img_rel_path,
        "words": [],
        "bboxes": [],
        "entity_labels": [],
        "text": safe_meta.get("text", ""),
        "ground_truth": safe_meta,
    }


def verify_and_import_datasets() -> Dict[str, Any]:
    os.makedirs(PUBLIC_CACHE_DIR, exist_ok=True)
    budget_mgr = StorageBudgetManager(root_dir=PROJECT_ROOT)
    audit_before = budget_mgr.audit_storage()
    if not audit_before["is_within_budget"]:
        raise RuntimeError(f"Storage budget exceeded before import: {audit_before['total_used_gb']} GB")

    api = HfApi()
    verification_results: List[Dict[str, Any]] = []
    normalized_records: List[Dict[str, Any]] = []

    for spec in CANDIDATE_SPECS:
        t0 = time.time()
        repo_id = spec["repo_id"]
        entry: Dict[str, Any] = {
            "name": spec["name"],
            "repo_id": repo_id,
            "config": spec["config"],
            "task": spec["task"],
            "streaming": spec["streaming"],
        }
        try:
            info = api.dataset_info(repo_id, files_metadata=True)
            total_bytes = sum(s.size for s in (info.siblings or []) if s.size)
            entry["repo_size_mb"] = round(total_bytes / (1024 * 1024), 2)
            card_lic = getattr(info.card_data, "license", None) if info.card_data else None
            entry["license"] = str(card_lic or spec["license_fallback"])

            builder = load_dataset_builder(repo_id, name=spec["config"] if spec["config"] != "default" else None)
            entry["available_splits"] = {k: v.num_examples for k, v in builder.info.splits.items()} if builder.info.splits else {}
            entry["features"] = list(builder.info.features.keys()) if builder.info.features else []

            # Bounded import respecting 10 GB budget
            if not budget_mgr.is_within_budget(extra_bytes=250 * 1024 * 1024):
                entry["import_status"] = "SKIPPED_BUDGET"
                verification_results.append(entry)
                continue

            imported_counts: Dict[str, int] = {}
            img_dir = os.path.join(PUBLIC_CACHE_DIR, "images", spec["name"])

            for sp_key, max_k in [(spec["split"], spec["max_samples"]), (spec.get("eval_split"), spec.get("max_eval_samples", 0))]:
                if not sp_key or max_k <= 0:
                    continue
                print(f"Importing {repo_id} ({spec['config']}/{sp_key}, max={max_k}, streaming={spec['streaming']})...", flush=True)
                try:
                    ds = load_dataset(
                        repo_id,
                        name=spec["config"] if spec["config"] != "default" else None,
                        split=sp_key,
                        streaming=spec["streaming"],
                    )
                    cnt = 0
                    for idx, row in enumerate(ds):
                        if idx >= max_k:
                            break
                        norm_rec = _normalize_sample(spec["name"], sp_key, idx, row, img_dir)
                        normalized_records.append(norm_rec)
                        cnt += 1
                    imported_counts[sp_key] = cnt
                except Exception as sp_err:
                    entry.setdefault("split_errors", {})[sp_key] = f"{type(sp_err).__name__}: {str(sp_err)[:180]}"

            entry["imported_counts"] = imported_counts
            entry["import_status"] = "IMPORTED" if sum(imported_counts.values()) > 0 else "VERIFIED_NO_ROWS"
        except Exception as e:
            entry["import_status"] = "UNAVAILABLE_OR_ERROR"
            entry["error"] = f"{type(e).__name__}: {str(e)[:220]}"

        entry["elapsed_sec"] = round(time.time() - t0, 2)
        verification_results.append(entry)

    audit_after = budget_mgr.audit_storage()
    budget_mgr.generate_storage_report()

    manifest = {
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "storage_audit": audit_after,
        "candidates": verification_results,
        "total_normalized_records": len(normalized_records),
        "records": normalized_records,
    }
    with open(MANIFEST_PATH, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)

    return manifest


if __name__ == "__main__":
    res = verify_and_import_datasets()
    print("Total normalized public records:", res["total_normalized_records"])
    print("Storage used (GB):", res["storage_audit"]["total_used_gb"], "/ Budget:", res["storage_audit"]["budget_gb"])
    for c in res["candidates"]:
        print(f" - {c['repo_id']} ({c['config']}): {c['import_status']} | counts={c.get('imported_counts')} | size_mb={c.get('repo_size_mb')}")
