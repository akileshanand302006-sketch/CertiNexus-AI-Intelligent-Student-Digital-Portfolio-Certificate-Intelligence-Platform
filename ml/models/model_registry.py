"""
CertiNexus AI — Model Registry

Tracks versioned model artifacts, training datasets, hyperparameters,
measured evaluation metrics, and approval status in `ml/models/registry.json`.
"""

from __future__ import annotations

import json
import os
import time
from typing import Any, Dict, List, Optional


PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
REGISTRY_PATH = os.path.join(PROJECT_ROOT, "ml", "models", "registry.json")


class ModelRegistry:
    """Persistent JSON model registry for reproducible ML governance."""

    def __init__(self, registry_path: Optional[str] = None):
        self.registry_path = registry_path or REGISTRY_PATH

    def load(self) -> Dict[str, Any]:
        if not os.path.exists(self.registry_path):
            return {"models": [], "updated_at": None}
        with open(self.registry_path, "r", encoding="utf-8") as f:
            return json.load(f)

    def register_model(
        self,
        model_name: str,
        model_version: str,
        architecture: str,
        training_datasets: List[str],
        hyperparameters: Dict[str, Any],
        metrics: Dict[str, Any],
        artifact_location: str,
        evaluation_status: str = "evaluated",
        notes: str = "",
    ) -> Dict[str, Any]:
        os.makedirs(os.path.dirname(self.registry_path), exist_ok=True)
        reg = self.load()
        entry = {
            "model_name": model_name,
            "model_version": model_version,
            "architecture": architecture,
            "training_datasets": training_datasets,
            "hyperparameters": hyperparameters,
            "metrics": metrics,
            "artifact_location": artifact_location,
            "training_timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "evaluation_status": evaluation_status,
            "notes": notes,
        }
        # Replace if same name + version exists
        reg["models"] = [
            m for m in reg.get("models", [])
            if not (m.get("model_name") == model_name and m.get("model_version") == model_version)
        ]
        reg["models"].append(entry)
        reg["updated_at"] = entry["training_timestamp"]
        with open(self.registry_path, "w", encoding="utf-8") as f:
            json.dump(reg, f, indent=2)
        return entry

    def list_models(self) -> List[Dict[str, Any]]:
        return self.load().get("models", [])
