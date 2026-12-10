"""
CertiNexus AI — Baseline vs Fine-Tuned Evaluation Report Aggregator
"""

from __future__ import annotations

import os
from typing import Any, Dict

from ml.datasets.manager.manifest import load_json_safe


def get_task_evaluation_report(root_dir: str) -> Dict[str, Any]:
    eval_path = os.path.join(root_dir, "ml", "evaluation", "task_pipelines_evaluation.json")
    return load_json_safe(eval_path, {"tasks": {}, "evaluated_at": None})
