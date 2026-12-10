"""
CertiNexus AI — Task Model Registry (ml/models/task_registry.json)
Tracks task-specific checkpoints, datasets, licenses, hardware notes, and baseline vs tuned status.
"""

from __future__ import annotations

import os
import time
from typing import Any, Dict, List

from ml.datasets.manager.manifest import load_json_safe, save_json_atomic


def register_task_model(root_dir: str, entry: Dict[str, Any]) -> Dict[str, Any]:
    reg_path = os.path.join(root_dir, "ml", "models", "task_registry.json")
    os.makedirs(os.path.dirname(reg_path), exist_ok=True)
    reg = load_json_safe(reg_path, {"models": [], "updated_at": None})

    models: List[Dict[str, Any]] = [
        m for m in (reg.get("models") or [])
        if not (m.get("task") == entry.get("task") and m.get("model_name") == entry.get("model_name"))
    ]
    entry["updated_at"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    models.append(entry)
    reg["models"] = models
    reg["updated_at"] = entry["updated_at"]
    save_json_atomic(reg_path, reg)
    return reg
