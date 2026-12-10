"""
CertiNexus AI — Dataset, Storage Allocation & Quality Reports Generator
"""

from __future__ import annotations

import os
import time
from typing import Any, Dict

from ml.datasets.manager.dataset_registry import get_planned_allocation_summary
from ml.datasets.manager.manifest import DatasetManifestStore, load_json_safe, save_json_atomic
from ml.datasets.manager.storage_manager import DatasetStorageManager


def generate_all_dataset_reports(root_dir: str) -> Dict[str, Any]:
    storage = DatasetStorageManager(root_dir=root_dir)
    audit = storage.audit_storage()
    planned = get_planned_allocation_summary()
    mstore = DatasetManifestStore(root_dir)
    manifest = mstore.load()
    validation = load_json_safe(os.path.join(storage.managed_dataset_root, "validation_report.json"), {"datasets": {}})
    verification = load_json_safe(mstore.verification_path, {"results": []})
    splits = load_json_safe(mstore.split_manifest_path, {})
    syn_manifest = load_json_safe(os.path.join(storage.managed_dataset_root, "synthetic_indian", "manifest.json"), {})

    consolidated = {
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "storage_audit": audit,
        "planned_allocation": planned,
        "verification": verification,
        "acquired_datasets": manifest.get("datasets", {}),
        "validation": validation.get("datasets", {}),
        "synthetic_corpus": {
            "dataset_name": syn_manifest.get("dataset_name"),
            "total_samples": syn_manifest.get("total_samples", 0),
            "disk_mb": syn_manifest.get("disk_mb", 0.0),
            "splits": syn_manifest.get("splits", {}),
            "categories": syn_manifest.get("categories", []),
            "leakage_audit": syn_manifest.get("leakage_audit"),
        },
        "split_manifest": splits,
    }

    report_json = os.path.join(storage.managed_dataset_root, "dataset_quality_report.json")
    save_json_atomic(report_json, consolidated)

    # Write updated root storage report
    md_lines = [
        "# CertiNexus AI — Dataset Storage Allocation & Quality Report",
        "",
        f"- **Generated At**: {consolidated['generated_at']}",
        f"- **Target Dataset Limit**: {audit['target_budget_gb']} GB | **Hard Maximum**: {audit['hard_max_gb']} GB | **Safety Margin**: {audit['safety_margin_gb']} GB",
        f"- **Actual Dataset Storage Used**: **{audit['dataset_used_gb']} GB** ({audit['dataset_used_mb']} MB) — `{audit['utilization_pct_of_hard_limit']}%` of 40 GB ceiling",
        f"- **Remaining Safe Headroom**: **{audit['remaining_safe_gb']} GB** (Hard remaining: {audit['remaining_to_hard_limit_gb']} GB)",
        f"- **Storage Status**: **{audit['status']}**",
        f"- **Disk Free Space**: {audit['disk']['disk_free_gb']} GB | **Temp Free**: {audit['disk']['temp_free_gb']} GB",
        "",
        "## Separate Storage Accounting (Not Counted Against Dataset Budget)",
        f"- **Models, Checkpoints, Evaluation & Hub Model Cache**: {audit['separate_accounting']['models_checkpoints_and_hub_gb']} GB",
        f"- **Protected User Uploads**: {audit['separate_accounting']['user_uploads_gb']} GB",
        f"- **Total Estimated Project Footprint**: {audit['separate_accounting']['estimated_total_project_footprint_gb']} GB",
        "",
        "## Dataset Categories Used",
        "| Category | Used (MB) | Used (GB) |",
        "| :--- | ---: | ---: |",
    ]
    for cat, info in audit["categories"].items():
        md_lines.append(f"| `{cat}` | {info['mb']} MB | {info['gb']} GB |")

    if manifest.get("datasets"):
        md_lines.extend([
            "",
            "## Managed Public & Normalized Datasets",
            "| Dataset | Source | License | Samples | Processed (MB) | Status | Validation |",
            "| :--- | :--- | :--- | ---: | ---: | :--- | :--- |",
        ])
        for k, d in manifest["datasets"].items():
            val_st = validation.get("datasets", {}).get(k, {}).get("validation_status", "Not run")
            md_lines.append(
                f"| {d.get('display_name', k)} | `{d.get('source', '')}` | {d.get('license', '')} | {d.get('sample_count', 0)} | {d.get('processed_mb', 0.0)} | {d.get('download_status')} | {val_st} |"
            )

    md_path = os.path.join(root_dir, "DATA_STORAGE_REPORT.md")
    with open(md_path, "w", encoding="utf-8") as f:
        f.write("\n".join(md_lines) + "\n")

    return consolidated
