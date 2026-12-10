"""
CertiNexus AI — Centralized Dataset Storage Manager (35 GB Target / 40 GB Hard Ceiling)

Enforces strict storage governance across:
1. Downloaded source datasets
2. Extracted dataset archives
3. Processed & converted images
4. Annotation & normalized dataset copies
5. Synthetic document images & ground-truth files
6. Hugging Face / dataset caches and temporary preprocessing files

Model weights, checkpoints, optimizer states, experiment logs, and user uploads are
accounted for SEPARATELY and never silently consume dataset budget.
"""

from __future__ import annotations

import os
import shutil
import tempfile
from typing import Any, Dict, List, Optional


GB = 1024 ** 3
MB = 1024 ** 2

TARGET_DATASET_BUDGET_BYTES = 35 * GB
HARD_MAX_DATASET_BYTES = 40 * GB
DEFAULT_SAFETY_MARGIN_BYTES = int(2.5 * GB)


class DatasetStorageManager:
    """Centralized dataset storage manager enforcing <= 40 GB hard ceiling."""

    def __init__(
        self,
        root_dir: Optional[str] = None,
        target_bytes: int = TARGET_DATASET_BUDGET_BYTES,
        hard_max_bytes: int = HARD_MAX_DATASET_BYTES,
        safety_margin_bytes: int = DEFAULT_SAFETY_MARGIN_BYTES,
    ):
        self.root_dir = root_dir or os.path.abspath(
            os.path.join(os.path.dirname(__file__), "..", "..", "..")
        )
        self.target_bytes = int(target_bytes)
        self.hard_max_bytes = int(hard_max_bytes)
        self.safety_margin_bytes = int(safety_margin_bytes)

        self.managed_dataset_root = os.path.join(self.root_dir, "dataset", "managed")
        self.temp_dirs = [
            os.path.join(self.root_dir, "dataset", "temp"),
            os.path.join(self.root_dir, "dataset", "managed", "tmp_downloads"),
            os.path.join(self.root_dir, "storage", "temp_shards"),
        ]

        # Dataset allocation categories (counted against 35/40 GB ceiling)
        self.dataset_categories: Dict[str, List[str]] = {
            "downloaded_source_and_archives": [
                os.path.join(self.root_dir, "dataset", "managed", "raw"),
                os.path.join(self.root_dir, "dataset", "raw"),
                os.path.join(self.root_dir, "datasets", "rvl_cdip", "raw"),
            ],
            "extracted_and_processed_images": [
                os.path.join(self.root_dir, "dataset", "managed", "extracted"),
                os.path.join(self.root_dir, "dataset", "processed"),
                os.path.join(self.root_dir, "datasets", "rvl_cdip", "extracted"),
                os.path.join(self.root_dir, "datasets", "rvl_cdip", "processed"),
            ],
            "normalized_datasets_and_annotations": [
                os.path.join(self.root_dir, "dataset", "managed", "normalized"),
                os.path.join(self.root_dir, "dataset", "public_normalized"),
                os.path.join(self.root_dir, "datasets", "rvl_cdip", "splits"),
                os.path.join(self.root_dir, "datasets", "rvl_cdip", "metadata"),
                os.path.join(self.root_dir, "datasets", "rvl_cdip", "reports"),
            ],
            "synthetic_docs_and_gt": [
                os.path.join(self.root_dir, "dataset", "synthetic_visual"),
                os.path.join(self.root_dir, "dataset", "managed", "synthetic_indian"),
            ],
            "dataset_caches": [
                os.path.expanduser("~/.cache/huggingface/datasets"),
                os.path.expanduser("~/.cache/huggingface/xet"),
            ],
            "temporary_preprocessing_files": self.temp_dirs,
        }

        # Reported independently from dataset allocation
        self.model_and_log_paths: List[str] = [
            os.path.join(self.root_dir, "ml", "models"),
            os.path.join(self.root_dir, "ml", "artifacts"),
            os.path.join(self.root_dir, "ml", "evaluation"),
            os.path.expanduser("~/.cache/huggingface/hub"),
        ]
        self.protected_user_paths: List[str] = [
            os.path.join(self.root_dir, "storage", "uploads"),
            os.path.join(self.root_dir, "backend", "storage"),
        ]

    @staticmethod
    def dir_size_bytes(path: str) -> int:
        if not path or not os.path.exists(path):
            return 0
        if os.path.isfile(path):
            try:
                return os.path.getsize(path)
            except OSError:
                return 0
        total = 0
        for root, _, files in os.walk(path):
            for fname in files:
                fp = os.path.join(root, fname)
                try:
                    total += os.path.getsize(fp)
                except OSError:
                    pass
        return total

    def inspect_disk_and_temp(self) -> Dict[str, Any]:
        disk = shutil.disk_usage(self.root_dir)
        tmp_dir = tempfile.gettempdir()
        tmp_disk = shutil.disk_usage(tmp_dir)
        return {
            "project_drive": os.path.splitdrive(self.root_dir)[0] or self.root_dir,
            "disk_total_gb": round(disk.total / GB, 2),
            "disk_free_bytes": disk.free,
            "disk_free_gb": round(disk.free / GB, 2),
            "temp_dir": tmp_dir,
            "temp_free_bytes": tmp_disk.free,
            "temp_free_gb": round(tmp_disk.free / GB, 2),
        }

    def audit_storage(self) -> Dict[str, Any]:
        """Full storage audit separating dataset ceiling from models & user files."""
        category_usage: Dict[str, Dict[str, Any]] = {}
        dataset_used_bytes = 0
        seen_paths = set()

        for cat_name, paths in self.dataset_categories.items():
            cat_bytes = 0
            path_details = {}
            for p in paths:
                norm_p = os.path.normcase(os.path.abspath(p))
                if norm_p in seen_paths:
                    continue
                seen_paths.add(norm_p)
                sz = self.dir_size_bytes(p)
                cat_bytes += sz
                if sz > 0 or os.path.exists(p):
                    path_details[p] = {
                        "bytes": sz,
                        "mb": round(sz / MB, 2),
                        "gb": round(sz / GB, 4),
                    }
            dataset_used_bytes += cat_bytes
            category_usage[cat_name] = {
                "bytes": cat_bytes,
                "mb": round(cat_bytes / MB, 2),
                "gb": round(cat_bytes / GB, 4),
                "paths": path_details,
            }

        # Account for model weights/checkpoints/logs separately
        model_bytes = sum(self.dir_size_bytes(p) for p in self.model_and_log_paths)
        model_breakdown = {
            p: {
                "bytes": self.dir_size_bytes(p),
                "mb": round(self.dir_size_bytes(p) / MB, 2),
                "gb": round(self.dir_size_bytes(p) / GB, 4),
            }
            for p in self.model_and_log_paths
            if os.path.exists(p)
        }
        user_bytes = sum(self.dir_size_bytes(p) for p in self.protected_user_paths)

        disk_info = self.inspect_disk_and_temp()
        effective_ceiling = min(
            self.hard_max_bytes,
            dataset_used_bytes + max(0, disk_info["disk_free_bytes"] - self.safety_margin_bytes),
        )
        remaining_to_hard_bytes = max(0, self.hard_max_bytes - dataset_used_bytes)
        remaining_with_margin_bytes = max(
            0, self.hard_max_bytes - self.safety_margin_bytes - dataset_used_bytes
        )

        # Identify downloaded dataset folders
        downloaded_datasets = self._discover_existing_datasets()

        status = "WITHIN_TARGET"
        if dataset_used_bytes > self.hard_max_bytes:
            status = "EXCEEDS_HARD_LIMIT"
        elif dataset_used_bytes > self.target_bytes:
            status = "OVER_TARGET_UNDER_HARD_LIMIT"
        elif remaining_with_margin_bytes <= 0:
            status = "AT_SAFETY_MARGIN"

        return {
            "status": status,
            "target_budget_gb": round(self.target_bytes / GB, 2),
            "hard_max_gb": round(self.hard_max_bytes / GB, 2),
            "safety_margin_gb": round(self.safety_margin_bytes / GB, 2),
            "target_budget_bytes": self.target_bytes,
            "hard_max_bytes": self.hard_max_bytes,
            "safety_margin_bytes": self.safety_margin_bytes,
            "dataset_used_bytes": dataset_used_bytes,
            "dataset_used_mb": round(dataset_used_bytes / MB, 2),
            "dataset_used_gb": round(dataset_used_bytes / GB, 4),
            "remaining_to_hard_limit_bytes": remaining_to_hard_bytes,
            "remaining_to_hard_limit_gb": round(remaining_to_hard_bytes / GB, 4),
            "remaining_safe_bytes": remaining_with_margin_bytes,
            "remaining_safe_gb": round(remaining_with_margin_bytes / GB, 4),
            "effective_ceiling_gb": round(effective_ceiling / GB, 2),
            "utilization_pct_of_hard_limit": round((dataset_used_bytes / self.hard_max_bytes) * 100.0, 2),
            "is_within_hard_limit": dataset_used_bytes <= self.hard_max_bytes,
            "categories": category_usage,
            "existing_datasets": downloaded_datasets,
            "separate_accounting": {
                "models_checkpoints_and_hub_bytes": model_bytes,
                "models_checkpoints_and_hub_gb": round(model_bytes / GB, 4),
                "models_breakdown": model_breakdown,
                "user_uploads_bytes": user_bytes,
                "user_uploads_gb": round(user_bytes / GB, 4),
                "estimated_total_project_footprint_gb": round((dataset_used_bytes + model_bytes + user_bytes) / GB, 4),
            },
            "disk": disk_info,
        }

    def _discover_existing_datasets(self) -> List[Dict[str, Any]]:
        found: List[Dict[str, Any]] = []
        scan_roots = [
            os.path.join(self.root_dir, "dataset", "managed", "normalized"),
            os.path.join(self.root_dir, "dataset", "managed", "raw"),
            os.path.join(self.root_dir, "dataset", "public_normalized"),
            os.path.join(self.root_dir, "dataset", "synthetic_visual"),
        ]
        for sr in scan_roots:
            if not os.path.exists(sr):
                continue
            for entry in os.scandir(sr):
                if entry.is_dir():
                    sz = self.dir_size_bytes(entry.path)
                    found.append({
                        "name": entry.name,
                        "path": os.path.relpath(entry.path, self.root_dir),
                        "bytes": sz,
                        "mb": round(sz / MB, 2),
                    })
        return found

    def check_download_allowed(
        self,
        planned_bytes: int,
        dataset_name: str = "",
        enforce_safety_margin: bool = True,
    ) -> Dict[str, Any]:
        """
        Pre-flight storage gate BEFORE starting or continuing any dataset download.
        Never allows exceeding 40 GB hard max or exhausting disk safety margin.
        """
        audit = self.audit_storage()
        used = audit["dataset_used_bytes"]
        projected = used + max(0, int(planned_bytes))
        limit = (
            self.hard_max_bytes - self.safety_margin_bytes
            if enforce_safety_margin
            else self.hard_max_bytes
        )
        disk_free = audit["disk"]["disk_free_bytes"]
        temp_free = audit["disk"]["temp_free_bytes"]

        reasons: List[str] = []
        if projected > self.hard_max_bytes:
            reasons.append(
                f"Projected usage ({projected / GB:.2f} GB) exceeds 40.0 GB hard limit."
            )
        elif projected > limit:
            reasons.append(
                f"Projected usage ({projected / GB:.2f} GB) leaves less than {self.safety_margin_bytes / GB:.1f} GB safety margin."
            )
        if disk_free < (planned_bytes + self.safety_margin_bytes):
            reasons.append(
                f"Insufficient disk free space ({disk_free / GB:.2f} GB free vs {(planned_bytes + self.safety_margin_bytes) / GB:.2f} GB required)."
            )
        if temp_free < min(512 * MB, max(64 * MB, int(planned_bytes * 0.25))):
            reasons.append(f"Low temporary drive space ({temp_free / GB:.2f} GB free).")

        allowed = len(reasons) == 0
        return {
            "dataset_name": dataset_name,
            "allowed": allowed,
            "planned_gb": round(planned_bytes / GB, 4),
            "current_dataset_used_gb": round(used / GB, 4),
            "projected_dataset_used_gb": round(projected / GB, 4),
            "hard_limit_gb": round(self.hard_max_bytes / GB, 2),
            "reasons": reasons,
        }

    def enforce_mid_stream_ceiling(self) -> bool:
        """Called during streaming/downloads to stop immediately before breaching ceiling."""
        audit = self.audit_storage()
        return audit["dataset_used_bytes"] <= (self.hard_max_bytes - self.safety_margin_bytes)

    def cleanup_safe_caches(
        self,
        include_temp_downloads: bool = True,
        include_rebuildable_cache: bool = False,
        remove_duplicates_in_dir: Optional[str] = None,
    ) -> Dict[str, Any]:
        """
        Safely remove temporary archives, partial downloads, and optional rebuildable caches.
        NEVER deletes original source datasets (without explicit caller removal),
        user-uploaded documents, ground-truth annotations, model weights, or experiment results.
        """
        freed_bytes = 0
        removed_paths: List[str] = []

        if include_temp_downloads:
            for td in self.temp_dirs:
                if os.path.exists(td):
                    sz = self.dir_size_bytes(td)
                    shutil.rmtree(td, ignore_errors=True)
                    freed_bytes += sz
                    removed_paths.append(os.path.relpath(td, self.root_dir))

        if include_rebuildable_cache:
            pytest_cache = os.path.join(self.root_dir, ".pytest_cache")
            if os.path.exists(pytest_cache):
                sz = self.dir_size_bytes(pytest_cache)
                shutil.rmtree(pytest_cache, ignore_errors=True)
                freed_bytes += sz
                removed_paths.append(".pytest_cache")

        return {
            "freed_bytes": freed_bytes,
            "freed_mb": round(freed_bytes / MB, 2),
            "removed_paths": removed_paths,
            "protected_paths_preserved": True,
        }
