"""
CertiNexus AI — Dataset Annotation Validation
Ensures strict coordinate integrity, split validity, and zero empty/corrupted training items.
"""

from __future__ import annotations

from typing import Any, Dict, List

from ml.datasets.manager.integrity_checker import IntegrityChecker


def validate_dataset_records(
    records: List[Dict[str, Any]],
    dataset_root: str = "",
    check_images: bool = True,
) -> Dict[str, Any]:
    valid_records: List[Dict[str, Any]] = []
    rejected: List[Dict[str, Any]] = []

    for rec in records:
        chk = IntegrityChecker.validate_canonical_sample(rec, dataset_root=dataset_root, check_image_file=check_images)
        if chk["valid"]:
            valid_records.append(rec)
        else:
            rejected.append({
                "document_id": rec.get("document_id"),
                "errors": chk["errors"],
            })

    return {
        "total": len(records),
        "valid_count": len(valid_records),
        "rejected_count": len(rejected),
        "rejected_samples": rejected[:25],
        "valid_records": valid_records,
    }
