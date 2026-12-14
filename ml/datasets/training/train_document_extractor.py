"""
CertiNexus AI — Forms & Structured Key-Value Extraction Trainer (FUNSD / XFUND / CORD / SROIE)

Trains and evaluates:
1. Baseline: 11-feature single-token LogisticRegression (original weak model)
2. Tuned: 28-feature contextual spatial HistGradientBoostingClassifier using 2D
   row/column neighbor alignment, lexical cues, and cross-dataset unified BIO
   tags (`ml/extraction/spatial_kie.py`).
"""

from __future__ import annotations

import os
from collections import Counter
from typing import Any, Dict, List, Tuple

import joblib
import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, classification_report, f1_score

from ml.datasets.training.model_registry import register_task_model
from ml.extraction.spatial_kie import (
    KIE_ID2LABEL,
    KIE_LABEL2ID,
    KIE_LABELS,
    convert_sample_to_unified_bio,
    extract_contextual_token_features,
    load_jsonl,
)


def _extract_baseline_11_features(words: List[str], bboxes: List[List[float]]) -> np.ndarray:
    """Original 11-feature per-token baseline for honest ablation comparison."""
    feats = []
    for tok, nb in zip(words, bboxes):
        x0, y0, x1, y1 = nb[:4]
        length = max(len(tok), 1)
        feats.append([
            x0,
            y0,
            x1 - x0,
            y1 - y0,
            0.5 * (x0 + x1),
            0.5 * (y0 + y1),
            length / 30.0,
            sum(c.isdigit() for c in tok) / length,
            sum(c.isalpha() for c in tok) / length,
            sum(c.isupper() for c in tok) / length,
            1.0 if ":" in tok else 0.0,
        ])
    return np.array(feats, dtype=np.float32)


def _load_unified_samples(root_dir: str) -> Dict[str, List[Dict[str, Any]]]:
    by_split: Dict[str, List[Dict[str, Any]]] = {"train": [], "validation": [], "test": []}
    for ds_key in ("funsd", "xfund", "cord", "sroie"):
        jpath = os.path.join(root_dir, "dataset", "managed", "normalized", ds_key, "samples.jsonl")
        for rec in load_jsonl(jpath):
            words, bboxes, tags = convert_sample_to_unified_bio(rec)
            if not words:
                continue
            sp = str(rec.get("split", "train")).lower()
            target = "test" if sp == "test" else ("validation" if sp in ("val", "validation") else "train")
            by_split[target].append({
                "document_id": rec.get("document_id"),
                "dataset": ds_key,
                "split": target,
                "words": words,
                "bboxes": bboxes,
                "tags": tags,
            })
    return by_split


def _build_feature_matrices(samples: List[Dict[str, Any]]) -> Tuple[np.ndarray, np.ndarray, np.ndarray, List[str]]:
    x11_list: List[np.ndarray] = []
    x28_list: List[np.ndarray] = []
    y_list: List[int] = []
    ds_tags: List[str] = []

    for s in samples:
        words, bboxes, tags = s["words"], s["bboxes"], s["tags"]
        x11_list.append(_extract_baseline_11_features(words, bboxes))
        x28_list.append(extract_contextual_token_features(words, bboxes))
        y_list.extend(KIE_LABEL2ID.get(t, 0) for t in tags)
        ds_tags.extend([s["dataset"]] * len(tags))

    if not x28_list:
        return (
            np.zeros((0, 11), dtype=np.float32),
            np.zeros((0, 28), dtype=np.float32),
            np.zeros((0,), dtype=np.int64),
            [],
        )
    return (
        np.vstack(x11_list),
        np.vstack(x28_list),
        np.array(y_list, dtype=np.int64),
        ds_tags,
    )


def run_kie_and_form_training(root_dir: str) -> Dict[str, Any]:
    by_split = _load_unified_samples(root_dir)
    train_docs = by_split["train"]
    eval_docs = by_split["test"] if by_split["test"] else by_split["validation"]

    if not train_docs or not eval_docs:
        return {
            "task": "forms_and_structured_kie",
            "status": "Blocked by data",
            "note": "Need both train and held-out test/validation splits for FUNSD/CORD KIE.",
        }

    x_tr_11, x_tr_28, y_tr, _ = _build_feature_matrices(train_docs)
    x_ev_11, x_ev_28, y_ev, ev_ds = _build_feature_matrices(eval_docs)

    # 1. Baseline: 11-feature single-token LogisticRegression
    base_clf = LogisticRegression(max_iter=500, class_weight="balanced")
    base_clf.fit(x_tr_11, y_tr)
    pred_base = base_clf.predict(x_ev_11)
    base_acc = float(accuracy_score(y_ev, pred_base))
    base_f1 = float(f1_score(y_ev, pred_base, average="macro", zero_division=0))

    # 2. Tuned: 28-feature contextual spatial HistGradientBoostingClassifier
    # Compute mild inverse-sqrt class weights so rare B-KEY/B-LINE_CODE/B-SUMMARY_VAL tags excel
    counts = Counter(y_tr.tolist())
    max_c = max(counts.values())
    sample_weights = np.array(
        [min(6.0, (max_c / max(counts[int(yi)], 1)) ** 0.35) for yi in y_tr],
        dtype=np.float32,
    )

    tuned_clf = HistGradientBoostingClassifier(
        max_iter=220,
        max_depth=8,
        learning_rate=0.07,
        min_samples_leaf=20,
        l2_regularization=0.1,
        random_state=42,
    )
    tuned_clf.fit(x_tr_28, y_tr, sample_weight=sample_weights)
    pred_tuned = tuned_clf.predict(x_ev_28)
    tuned_acc = float(accuracy_score(y_ev, pred_tuned))
    tuned_f1 = float(f1_score(y_ev, pred_tuned, average="macro", zero_division=0))

    # Per-dataset held-out metrics (e.g. FUNSD test vs CORD test)
    per_dataset_metrics: Dict[str, Dict[str, Any]] = {}
    ev_ds_arr = np.array(ev_ds)
    for ds_name in sorted(set(ev_ds)):
        mask = ev_ds_arr == ds_name
        per_dataset_metrics[ds_name] = {
            "token_count": int(np.sum(mask)),
            "baseline_accuracy": round(float(accuracy_score(y_ev[mask], pred_base[mask])), 4),
            "baseline_macro_f1": round(float(f1_score(y_ev[mask], pred_base[mask], average="macro", zero_division=0)), 4),
            "tuned_accuracy": round(float(accuracy_score(y_ev[mask], pred_tuned[mask])), 4),
            "tuned_macro_f1": round(float(f1_score(y_ev[mask], pred_tuned[mask], average="macro", zero_division=0)), 4),
        }

    model_dir = os.path.join(root_dir, "ml", "models", "production")
    os.makedirs(model_dir, exist_ok=True)
    model_path = os.path.join(model_dir, "form_spatial_kv_tagger.joblib")
    joblib.dump(
        {
            "feature_version": 2,
            "model": tuned_clf,
            "labels": KIE_LABELS,
            "label2id": KIE_LABEL2ID,
            "id2label": KIE_ID2LABEL,
            "per_dataset_metrics": per_dataset_metrics,
        },
        model_path,
    )

    cls_rep = classification_report(
        y_ev,
        pred_tuned,
        labels=list(range(len(KIE_LABELS))),
        target_names=KIE_LABELS,
        output_dict=True,
        zero_division=0,
    )

    out = {
        "task": "forms_and_structured_kie",
        "model_name": "ContextualSpatialHGBT_KIE_v2",
        "datasets": sorted({s["dataset"] for s in train_docs + eval_docs}),
        "train_docs": len(train_docs),
        "eval_docs": len(eval_docs),
        "train_tokens": int(len(y_tr)),
        "eval_tokens": int(len(y_ev)),
        "license": "Academic/Open (FUNSD) + CC-BY-4.0 (CORD-v2, SROIE) + MIT (XFUND)",
        "status": "Trained & Evaluated",
        "baseline": {
            "model": "LogisticRegression (11 single-token geometric features)",
            "token_accuracy": round(base_acc, 4),
            "macro_f1": round(base_f1, 4),
        },
        "tuned": {
            "model": "HistGradientBoostingClassifier (28 contextual spatial+neighbor features)",
            "token_accuracy": round(tuned_acc, 4),
            "macro_f1": round(tuned_f1, 4),
            "per_dataset": per_dataset_metrics,
            "entity_weighted_f1": round(float(cls_rep.get("weighted avg", {}).get("f1-score", tuned_f1)), 4),
        },
        "model_path": os.path.relpath(model_path, root_dir).replace("\\", "/"),
    }
    register_task_model(root_dir, out)
    return out
