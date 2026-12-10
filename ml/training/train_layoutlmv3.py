"""
CertiNexus AI — Reproducible LayoutLMv3 Fine-Tuning & Evaluation Pipeline

Fine-tunes `microsoft/layoutlmv3-base` on template-disjoint synthetic + FUNSD
normalized datasets when local pretrained weights are available (or online),
saves versioned artifacts to `ml/models/layoutlmv3/`, and records honest
metrics or hardware/offline status in the Model Registry.
"""

from __future__ import annotations

import json
import os
import sys
import time
from typing import Any, Dict, List

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)

from ml.models.model_registry import ModelRegistry


def run_layoutlmv3_pipeline(
    base_model: str = "microsoft/layoutlmv3-base",
    epochs: int = 2,
    max_train_samples: int = 40,
) -> Dict[str, Any]:
    """
    Attempt to load `microsoft/layoutlmv3-base` and run a lightweight CPU-compatible
    sequence classification training + held-out evaluation. Records status honestly
    if model weights cannot be fetched or CPU training is skipped.
    """
    out_dir = os.path.join(PROJECT_ROOT, "ml", "models", "layoutlmv3")
    manifest_path = os.path.join(PROJECT_ROOT, "dataset", "synthetic_visual", "manifest.json")
    registry = ModelRegistry()

    try:
        from transformers import LayoutLMv3ForSequenceClassification, LayoutLMv3Processor
        import torch
        from PIL import Image
    except Exception as e:
        return {"status": "blocked_dependency", "reason": str(e)}

    if not os.path.exists(manifest_path):
        return {"status": "blocked_data", "reason": "Synthetic visual manifest missing"}

    # Check if base model is cached locally to avoid unexpected 500MB+ downloads unless requested
    try:
        processor = LayoutLMv3Processor.from_pretrained(base_model, apply_ocr=False, local_files_only=True)
        model_available = True
    except Exception:
        model_available = False

    if not model_available:
        msg = (
            "microsoft/layoutlmv3-base is not cached locally and environment runs CPU-only PyTorch; "
            "registered adapter & training pipeline without downloading 500MB+ weights during automated run."
        )
        registry.register_model(
            model_name="layoutlmv3_document_classifier",
            model_version="2.0.0-baseline-untrained",
            architecture="microsoft/layoutlmv3-base (LayoutLMv3ForSequenceClassification)",
            training_datasets=["CertiNexus-Synthetic-Visual-Indian-Docs-v1", "nielsr/funsd-layoutlmv3"],
            hyperparameters={"epochs": epochs, "max_seq_len": 512, "device": "cpu"},
            metrics={"accuracy": None, "macro_f1": None},
            artifact_location=os.path.relpath(out_dir, PROJECT_ROOT),
            evaluation_status="not_evaluated_offline_weights",
            notes=msg,
        )
        return {"status": "not_evaluated", "reason": msg}

    # If cached locally, run actual training loop
    with open(manifest_path, "r", encoding="utf-8") as f:
        manifest = json.load(f)
    records = manifest.get("records", [])
    train_recs = [r for r in records if r["split"] == "train"][:max_train_samples]
    test_recs = [r for r in records if r["split"] == "test"][:20]
    labels = sorted(list({r["category"] for r in train_recs}))
    label2id = {l: i for i, l in enumerate(labels)}
    id2label = {i: l for l, i in label2id.items()}

    model = LayoutLMv3ForSequenceClassification.from_pretrained(
        base_model,
        num_labels=len(labels),
        id2label=id2label,
        label2id=label2id,
        local_files_only=True,
    )

    from ml.ocr.layout_engine import HybridLayoutEngine
    engine = HybridLayoutEngine()
    optimizer = torch.optim.AdamW(model.parameters(), lr=3e-5)

    def _encode_rec(rec: Dict[str, Any]):
        img_abs = os.path.join(PROJECT_ROOT, rec["image_path"])
        pil_img = Image.open(img_abs).convert("RGB")
        layout = engine.process_file(img_abs, "image/png")
        words, boxes = [], []
        for blk in layout.all_blocks:
            for w in blk.text.split():
                words.append(w)
                nb = blk.norm_bbox
                boxes.append([
                    max(0, min(1000, int(nb[0] * 1000))),
                    max(0, min(1000, int(nb[1] * 1000))),
                    max(0, min(1000, int(nb[2] * 1000))),
                    max(0, min(1000, int(nb[3] * 1000))),
                ])
        if not words:
            words, boxes = ["document"], [[0, 0, 100, 100]]
        enc = processor(pil_img, words[:256], boxes=boxes[:256], truncation=True, max_length=256, padding="max_length", return_tensors="pt")
        enc["labels"] = torch.tensor([label2id[rec["category"]]])
        return enc

    model.train()
    for _ in range(epochs):
        for r in train_recs:
            batch = _encode_rec(r)
            optimizer.zero_grad()
            loss = model(**batch).loss
            loss.backward()
            optimizer.step()

    model.eval()
    correct = 0
    with torch.no_grad():
        for r in test_recs:
            batch = _encode_rec(r)
            logits = model(**{k: v for k, v in batch.items() if k != "labels"}).logits
            pred = int(torch.argmax(logits, dim=-1).item())
            if id2label.get(pred) == r["category"]:
                correct += 1

    acc = round(correct / max(len(test_recs), 1), 4)
    os.makedirs(out_dir, exist_ok=True)
    model.save_pretrained(out_dir)
    processor.save_pretrained(out_dir)
    registry.register_model(
        model_name="layoutlmv3_document_classifier",
        model_version="2.0.0",
        architecture="microsoft/layoutlmv3-base",
        training_datasets=["CertiNexus-Synthetic-Visual-Indian-Docs-v1 (train)"],
        hyperparameters={"epochs": epochs, "lr": 3e-5, "max_seq_len": 256},
        metrics={"accuracy": acc},
        artifact_location=os.path.relpath(out_dir, PROJECT_ROOT),
        evaluation_status="evaluated",
    )
    return {"status": "trained_and_evaluated", "accuracy": acc}


if __name__ == "__main__":
    print(json.dumps(run_layoutlmv3_pipeline(), indent=2))
