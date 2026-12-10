"""
CertiNexus AI — Unified Synthetic Indian Document Corpus Builder

Generates template-disjoint synthetic PDFs, degraded PNG scans, and ground-truth JSON
across all target academic, career, credential, and administrative categories within
the 5.0 GB allocation and overall 40 GB ceiling.
"""

from __future__ import annotations

import json
import os
import sys
import time
from typing import Any, Dict, List

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)

from ml.datasets.manager.manifest import save_json_atomic
from ml.datasets.manager.storage_manager import DatasetStorageManager
from ml.datasets.preprocessing.split_manager import LeakageResistantSplitManager
from ml.datasets.synthetic.certificate_generator import generate_synthetic_certificate
from ml.datasets.synthetic.fee_receipt_generator import generate_synthetic_fee_receipt
from ml.datasets.synthetic.marksheet_generator import generate_synthetic_marksheet
from ml.datasets.synthetic.resume_generator import generate_synthetic_resume
from ml.datasets.synthetic.timetable_generator import generate_synthetic_timetable


def build_synthetic_indian_corpus(
    root_dir: str = PROJECT_ROOT,
    samples_per_category_split: Dict[str, int] | None = None,
) -> Dict[str, Any]:
    """
    Generate template-disjoint synthetic corpus under `dataset/managed/synthetic_indian/`.
    """
    counts_cfg = samples_per_category_split or {"train": 6, "validation": 2, "test": 3}
    storage = DatasetStorageManager(root_dir=root_dir)
    if not storage.check_download_allowed(50 * 1024 * 1024, "Synthetic Indian Corpus")["allowed"]:
        raise RuntimeError("Insufficient storage headroom within 40 GB ceiling for synthetic corpus.")

    out_root = os.path.join(storage.managed_dataset_root, "synthetic_indian")
    os.makedirs(out_root, exist_ok=True)
    records: List[Dict[str, Any]] = []
    seed_counter = 1000

    marksheet_cats = ["academic_marksheet", "semester_result", "transcript", "arrear_marksheet"]
    cert_cats = [
        "degree_certificate", "course_certificate", "internship_certificate",
        "experience_certificate", "workshop_certificate", "hackathon_certificate",
        "other_administrative_document",
    ]
    severities_by_split = {
        "train": ["clean", "light", "medium"],
        "validation": ["light", "medium"],
        "test": ["medium", "heavy", "light"],
    }

    for split_name, per_cat in counts_cfg.items():
        split_dir = os.path.join(out_root, split_name)
        sevs = severities_by_split.get(split_name, ["medium"])

        for cat in marksheet_cats:
            for i in range(per_cat):
                seed_counter += 1
                doc_id = f"syn_{cat}_{split_name}_{i:03d}"
                tmpl_id = f"{cat}_{split_name}_tmpl_{i % 2}"
                rec = generate_synthetic_marksheet(
                    split_dir, doc_id, split_name, doc_category=cat,
                    template_id=tmpl_id, seed=seed_counter, severity=sevs[i % len(sevs)],
                )
                records.append(rec)

        for cat in cert_cats:
            for i in range(per_cat):
                seed_counter += 1
                doc_id = f"syn_{cat}_{split_name}_{i:03d}"
                tmpl_id = f"{cat}_{split_name}_tmpl_{i % 2}"
                rec = generate_synthetic_certificate(
                    split_dir, doc_id, split_name, doc_category=cat,
                    template_id=tmpl_id, seed=seed_counter, severity=sevs[i % len(sevs)],
                )
                records.append(rec)

        for i in range(per_cat):
            seed_counter += 1
            two_col = (i % 2 == 1)
            doc_id = f"syn_resume_{split_name}_{i:03d}"
            tmpl_id = f"resume_{'2col' if two_col else '1col'}_{split_name}"
            records.append(generate_synthetic_resume(
                split_dir, doc_id, split_name, template_id=tmpl_id,
                seed=seed_counter, severity=sevs[i % len(sevs)], two_column=two_col,
            ))

        for i in range(per_cat):
            seed_counter += 1
            records.append(generate_synthetic_timetable(
                split_dir, f"syn_timetable_{split_name}_{i:03d}", split_name,
                template_id=f"timetable_{split_name}_tmpl_{i % 2}", seed=seed_counter, severity=sevs[i % len(sevs)],
            ))

        for i in range(per_cat):
            seed_counter += 1
            records.append(generate_synthetic_fee_receipt(
                split_dir, f"syn_fee_receipt_{split_name}_{i:03d}", split_name,
                template_id=f"fee_receipt_{split_name}_tmpl_{i % 2}", seed=seed_counter, severity=sevs[i % len(sevs)],
            ))

    # Store relative paths & run leakage audit via split_manager
    for r in records:
        if r.get("pdf_path"):
            r["pdf_path"] = os.path.relpath(r["pdf_path"], root_dir).replace("\\", "/")
        if r.get("image_path"):
            r["image_path"] = os.path.relpath(r["image_path"], root_dir).replace("\\", "/")

    split_mgr = LeakageResistantSplitManager(seed=42)
    split_res = split_mgr.assign_splits(
        records,
        respect_existing_official_splits=True,
        out_manifest_path=os.path.join(storage.managed_dataset_root, "split_manifest.json"),
    )

    samples_jsonl = os.path.join(out_root, "samples.jsonl")
    with open(samples_jsonl, "w", encoding="utf-8") as f:
        for r in records:
            f.write(json.dumps(r, default=str) + "\n")

    disk_bytes = storage.dir_size_bytes(out_root)
    manifest_obj = {
        "dataset_name": "CertiNexus-Synthetic-Indian-Corpus-v2",
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "total_samples": len(records),
        "disk_mb": round(disk_bytes / (1024 ** 2), 2),
        "splits": split_res["manifest"]["counts"],
        "leakage_audit": split_res["manifest"]["leakage_audit"],
        "categories": sorted({r["document_type"] for r in records}),
        "samples": records,
    }
    save_json_atomic(os.path.join(out_root, "manifest.json"), manifest_obj)
    return {
        "total_samples": len(records),
        "disk_mb": manifest_obj["disk_mb"],
        "splits": manifest_obj["splits"],
        "leakage_free": split_res["manifest"]["leakage_audit"]["leakage_free"],
    }


if __name__ == "__main__":
    print(json.dumps(build_synthetic_indian_corpus(), indent=2))
