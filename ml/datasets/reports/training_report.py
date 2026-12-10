"""
CertiNexus AI — Task-Specific Training Report Aggregator
"""

from __future__ import annotations

import os
from typing import Any, Dict

from ml.datasets.manager.manifest import load_json_safe


def get_task_training_summary(root_dir: str) -> Dict[str, Any]:
    task_reg_path = os.path.join(root_dir, "ml", "models", "task_registry.json")
    return load_json_safe(task_reg_path, {"models": [], "updated_at": None})
