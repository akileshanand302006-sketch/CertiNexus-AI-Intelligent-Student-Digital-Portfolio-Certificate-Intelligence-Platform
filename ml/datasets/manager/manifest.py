"""
CertiNexus AI — Atomic Dataset Manifest Store
Tracks verified sources, storage allocations, dataset records, and validation states.
"""

from __future__ import annotations

import json
import os
import tempfile
import time
from typing import Any, Dict


def load_json_safe(path: str, default: Any = None) -> Any:
    if not path or not os.path.isfile(path):
        return default if default is not None else {}
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return default if default is not None else {}


def save_json_atomic(path: str, data: Any) -> str:
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    fd, tmp_path = tempfile.mkstemp(prefix=".tmp_manifest_", suffix=".json", dir=os.path.dirname(os.path.abspath(path)))
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=2, default=str)
        os.replace(tmp_path, path)
    finally:
        if os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except OSError:
                pass
    return path


class DatasetManifestStore:
    """Manages `dataset/managed/dataset_manifest.json`."""

    def __init__(self, root_dir: str):
        self.root_dir = root_dir
        self.managed_dir = os.path.join(root_dir, "dataset", "managed")
        self.manifest_path = os.path.join(self.managed_dir, "dataset_manifest.json")
        self.verification_path = os.path.join(self.managed_dir, "verification_report.json")
        self.split_manifest_path = os.path.join(self.managed_dir, "split_manifest.json")

    def load(self) -> Dict[str, Any]:
        return load_json_safe(self.manifest_path, {
            "version": "2.0",
            "updated_at": None,
            "datasets": {},
            "synthetic_corpus": {},
        })

    def save(self, data: Dict[str, Any]) -> str:
        data["updated_at"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        return save_json_atomic(self.manifest_path, data)

    def update_dataset_entry(self, key: str, entry: Dict[str, Any]) -> Dict[str, Any]:
        manifest = self.load()
        datasets = manifest.setdefault("datasets", {})
        datasets[key] = entry
        self.save(manifest)
        return manifest
