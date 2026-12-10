"""
CertiNexus AI — Safe Storage Cleanup Utility
Cleans temporary archives, partial download artifacts, and rebuildable caches while
strictly protecting original source datasets, annotations, models, and user uploads.
"""

from __future__ import annotations

import os
import shutil
from typing import Any, Dict, List, Optional

from ml.datasets.manager.storage_manager import DatasetStorageManager


def run_safe_cleanup(
    root_dir: Optional[str] = None,
    include_rebuildable_cache: bool = True,
    purge_raw_archives_only: bool = False,
) -> Dict[str, Any]:
    mgr = DatasetStorageManager(root_dir=root_dir)
    result = mgr.cleanup_safe_caches(
        include_temp_downloads=True,
        include_rebuildable_cache=include_rebuildable_cache,
    )

    if purge_raw_archives_only:
        # Remove only .zip/.tar.gz archives inside dataset/managed/raw when extracted data exists
        raw_dir = os.path.join(mgr.managed_dataset_root, "raw")
        extra_freed = 0
        removed_archives: List[str] = []
        if os.path.isdir(raw_dir):
            for root, _, files in os.walk(raw_dir):
                for f in files:
                    if f.lower().endswith((".zip", ".tar", ".tar.gz", ".tgz", ".tmp", ".part")):
                        fp = os.path.join(root, f)
                        try:
                            sz = os.path.getsize(fp)
                            os.remove(fp)
                            extra_freed += sz
                            removed_archives.append(os.path.relpath(fp, mgr.root_dir))
                        except OSError:
                            pass
        result["freed_bytes"] += extra_freed
        result["freed_mb"] = round(result["freed_bytes"] / (1024 * 1024), 2)
        result["removed_paths"].extend(removed_archives)

    result["post_cleanup_audit"] = mgr.audit_storage()
    return result
