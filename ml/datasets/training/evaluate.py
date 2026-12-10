"""
CertiNexus AI — Unified Task-Specific Baseline & Fine-Tuning Orchestrator
Runs independent task pipelines and records honest metrics into:
  - ml/evaluation/task_pipelines_evaluation.json
  - ml/models/task_registry.json
"""

from __future__ import annotations

import json
import os
import sys
import time
from typing import Any, Dict

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)

from ml.datasets.manager.manifest import save_json_atomic
from ml.datasets.training.train_classifier import run_visual_and_app_classification
from ml.datasets.training.train_document_extractor import run_kie_and_form_training
from ml.datasets.training.train_layout import run_layout_training
from ml.datasets.training.train_resume_ner import run_resume_ner_pipeline
from ml.datasets.training.train_table import run_table_evaluation_and_training


def run_all_task_evaluations(root_dir: str = PROJECT_ROOT) -> Dict[str, Any]:
    tasks: Dict[str, Any] = {
        "layout_detection": run_layout_training(root_dir),
        "table_structure": run_table_evaluation_and_training(root_dir),
        "document_classification": run_visual_and_app_classification(root_dir),
        "forms_and_kie": run_kie_and_form_training(root_dir),
        "resume_ner": run_resume_ner_pipeline(root_dir),
        "indic_handwriting": {
            "task": "indic_handwriting_recognition",
            "status": "Blocked by data",
            "note": "IIIT-INDIC-HW source unavailable offline and CertiNexus initially targets printed English documents.",
        },
    }

    report = {
        "evaluated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "hardware": "CPU-only host (PyTorch CPU; RTX 3050 / T4 Colab script provided for transformer fine-tuning)",
        "tasks": tasks,
    }
    out_path = os.path.join(root_dir, "ml", "evaluation", "task_pipelines_evaluation.json")
    save_json_atomic(out_path, report)
    return report


if __name__ == "__main__":
    print(json.dumps(run_all_task_evaluations(), indent=2))
