"""
CertiNexus AI — Task A: Document Layout Region Classifier (DocLayNet + PubLayNet)

Baseline: Geometric block heuristics (position + aspect ratio).
Tuned Model: Gradient-boosted / HistGradientBoosting spatial+geometric classifier over
[x0, y0, x1, y1, width, height, area, aspect_ratio, center_x, center_y, source_id].
Colab GPU Path: Fine-tuning LayoutLMv3 / YOLO-DocLayNet (see COLAB_TRAINING_GUIDE.md).
"""

from __future__ import annotations

import json
import os
from typing import Any, Dict, List, Tuple

import joblib
import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.metrics import accuracy_score, f1_score, precision_recall_fscore_support

from ml.datasets.preprocessing.layout_normalization import normalize_layout_blocks
from ml.datasets.training.model_registry import register_task_model


def _extract_block_features(records: List[Dict[str, Any]]) -> Tuple[np.ndarray, List[str]]:
    feats: List[List[float]] = []
    labels: List[str] = []
    for rec in records:
        blocks = normalize_layout_blocks(rec.get("layout_blocks") or [])
        for b in blocks:
            nb = b.get("norm_bbox") or [0, 0, 0, 0]
            x0, y0, x1, y1 = [float(v) for v in nb[:4]]
            w = max(1e-4, x1 - x0)
            h = max(1e-4, y1 - y0)
            feats.append([x0, y0, x1, y1, w, h, w * h, w / h, (x0 + x1) / 2.0, (y0 + y1) / 2.0])
            labels.append(str(b.get("canonical_label") or "paragraph"))
    return np.array(feats, dtype=np.float32) if feats else np.empty((0, 10), dtype=np.float32), labels


def _baseline_predict(X: np.ndarray) -> List[str]:
    preds: List[str] = []
    for row in X:
        x0, y0, x1, y1, w, h, area, aspect, cx, cy = row
        if y0 < 0.08 and h < 0.06:
            preds.append("header")
        elif y1 > 0.90 and h < 0.06:
            preds.append("footer")
        elif area > 0.12 and aspect > 0.8:
            preds.append("table")
        elif h < 0.045 and w < 0.65 and y0 < 0.25:
            preds.append("title")
        else:
            preds.append("paragraph")
    return preds


def run_layout_training(root_dir: str) -> Dict[str, Any]:
    norm_dir = os.path.join(root_dir, "dataset", "managed", "normalized")
    train_recs, eval_recs = [], []
    for ds in ("doclaynet", "publaynet"):
        jpath = os.path.join(norm_dir, ds, "samples.jsonl")
        if os.path.isfile(jpath):
            with open(jpath, "r", encoding="utf-8") as f:
                for line in f:
                    if not line.strip():
                        continue
                    r = json.loads(line)
                    if r.get("split") == "train":
                        train_recs.append(r)
                    else:
                        eval_recs.append(r)

    if not eval_recs and len(train_recs) >= 6:
        cut = max(1, int(len(train_recs) * 0.8))
        eval_recs = train_recs[cut:]
        train_recs = train_recs[:cut]

    X_train, y_train = _extract_block_features(train_recs)
    X_eval, y_eval = _extract_block_features(eval_recs)

    if len(X_train) < 10 or len(X_eval) < 5 or len(set(y_train)) < 2:
        res = {
            "task": "layout_detection",
            "status": "Blocked by data",
            "reason": f"Insufficient layout block annotations (train_blocks={len(X_train)}, eval_blocks={len(X_eval)}).",
        }
        register_task_model(root_dir, {
            "task": "layout_detection",
            "model_name": "layout_block_classifier",
            "model_version": "2.0.0",
            "status": "Blocked by data",
            "notes": res["reason"],
        })
        return res

    base_preds = _baseline_predict(X_eval)
    base_acc = round(float(accuracy_score(y_eval, base_preds)), 4)
    base_f1 = round(float(f1_score(y_eval, base_preds, average="macro", zero_division=0)), 4)

    clf = HistGradientBoostingClassifier(max_depth=6, max_iter=120, random_state=42)
    clf.fit(X_train, y_train)
    tuned_preds = clf.predict(X_eval)
    tuned_acc = round(float(accuracy_score(y_eval, tuned_preds)), 4)
    prec, rec, mf1, _ = precision_recall_fscore_support(y_eval, tuned_preds, average="macro", zero_division=0)

    out_model = os.path.join(root_dir, "ml", "models", "production", "task_layout_classifier.joblib")
    os.makedirs(os.path.dirname(out_model), exist_ok=True)
    joblib.dump({"model": clf, "classes": sorted(set(y_train))}, out_model)

    metrics = {
        "train_blocks": int(len(X_train)),
        "eval_blocks": int(len(X_eval)),
        "baseline_geometric": {"accuracy": base_acc, "macro_f1": base_f1},
        "tuned_hist_gb": {
            "accuracy": tuned_acc,
            "macro_precision": round(float(prec), 4),
            "macro_recall": round(float(rec), 4),
            "macro_f1": round(float(mf1), 4),
        },
        "object_detection_nn_status": "Blocked by hardware (CPU-only PyTorch; Colab GPU guide provided for LayoutLMv3/YOLO)",
    }

    register_task_model(root_dir, {
        "task": "layout_detection",
        "model_name": "task_layout_classifier",
        "model_version": "2.0.0",
        "architecture": "HistGradientBoostingClassifier on [x0,y0,x1,y1,w,h,area,aspect,cx,cy]",
        "datasets": ["docling-project/DocLayNet-v1.2", "creative-graphic-design/PubLayNet"],
        "status": "Evaluation completed",
        "artifact_path": os.path.relpath(out_model, root_dir).replace("\\", "/"),
        "metrics": metrics,
    })
    return {"task": "layout_detection", "status": "Evaluation completed", "metrics": metrics}
