"""
CertiNexus AI — RVL-CDIP Evaluation, Calibration, Visualization & Performance Diagnosis

Computes all required classification metrics on `validation` or untouched `test` splits,
generates diagnostic charts (`training_curves.png`, `confusion_matrix.png`,
`per_class_f1.png`, `per_class_pr.png`, `confidence_distribution.png`,
`misclassified_gallery.png`), and performs automated bottleneck diagnosis.
"""

from __future__ import annotations

import os
import time
from typing import Any, Dict, List, Optional

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import torch
import torch.nn as nn
from PIL import Image
from sklearn.metrics import (
    accuracy_score,
    balanced_accuracy_score,
    confusion_matrix,
    precision_recall_fscore_support,
    top_k_accuracy_score,
)
from torch.utils.data import DataLoader

from ml.datasets.manager.manifest import load_json_safe, save_json_atomic
from ml.rvl_cdip.preprocessing import RVLCDIPDataset, build_transforms
from ml.rvl_cdip.trainer import build_rvl_model


def _compute_ece(probs: np.ndarray, targets: np.ndarray, n_bins: int = 10) -> float:
    confs = probs.max(axis=1)
    preds = probs.argmax(axis=1)
    accs = (preds == targets).astype(np.float32)
    bins = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    n = len(targets)
    if n == 0:
        return 0.0
    for i in range(n_bins):
        mask = (confs > bins[i]) & (confs <= bins[i + 1]) if i > 0 else (confs >= bins[i]) & (confs <= bins[i + 1])
        cnt = int(mask.sum())
        if cnt > 0:
            ece += (cnt / n) * abs(float(accs[mask].mean()) - float(confs[mask].mean()))
    return round(float(ece), 4)


def evaluate_checkpoint(
    root_dir: str,
    checkpoint_path: str,
    split: str = "validation",
    experiment_id: Optional[str] = None,
    batch_size: int = 32,
) -> Dict[str, Any]:
    """Evaluate a saved checkpoint on `validation` or untouched `test` split."""
    full_ckpt = checkpoint_path if os.path.isabs(checkpoint_path) else os.path.join(root_dir, checkpoint_path)
    ckpt = torch.load(full_ckpt, map_location="cpu", weights_only=False)
    arch = ckpt["architecture"]
    num_classes = int(ckpt["num_classes"])
    class_names: List[str] = list(ckpt["class_names"])
    image_size = int(ckpt.get("image_size", 224))
    exp_id = experiment_id or ckpt.get("experiment_id", "exp_eval")

    exp_eval_dir = os.path.join(root_dir, "ml", "evaluation", "rvl_cdip", exp_id)
    os.makedirs(exp_eval_dir, exist_ok=True)

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    model, _, _ = build_rvl_model(arch, num_classes=num_classes, pretrained=False)
    model.load_state_dict(ckpt["model_state_dict"])
    model.to(device)
    model.eval()

    ds = RVLCDIPDataset(root_dir, split, build_transforms(image_size=image_size, is_train=False))
    loader = DataLoader(ds, batch_size=batch_size, shuffle=False, num_workers=0)
    criterion = nn.CrossEntropyLoss()

    all_probs, all_targets, all_ids = [], [], []
    loss_sum, total = 0.0, 0

    t0 = time.time()
    with torch.no_grad():
        for x, y, sids in loader:
            x = x.to(device)
            y = y.to(device)
            logits = model(x)
            loss = criterion(logits, y)
            probs = torch.softmax(logits, dim=1)
            bs = x.size(0)
            loss_sum += float(loss.item()) * bs
            total += bs
            all_probs.append(probs.cpu().numpy())
            all_targets.extend(y.cpu().tolist())
            all_ids.extend(list(sids))
    elapsed = max(1e-6, time.time() - t0)

    probs_np = np.concatenate(all_probs, axis=0) if all_probs else np.zeros((0, num_classes), dtype=np.float32)
    targets_np = np.array(all_targets, dtype=np.int64)
    preds_np = probs_np.argmax(axis=1) if len(probs_np) else np.zeros((0,), dtype=np.int64)

    acc = float(accuracy_score(targets_np, preds_np)) if total else 0.0
    bal_acc = float(balanced_accuracy_score(targets_np, preds_np)) if total else 0.0
    m_p, m_r, m_f1, _ = precision_recall_fscore_support(targets_np, preds_np, average="macro", zero_division=0)
    w_p, w_r, w_f1, _ = precision_recall_fscore_support(targets_np, preds_np, average="weighted", zero_division=0)
    pc_p, pc_r, pc_f1, pc_sup = precision_recall_fscore_support(targets_np, preds_np, labels=list(range(num_classes)), average=None, zero_division=0)

    labels_list = list(range(num_classes))
    top2 = float(top_k_accuracy_score(targets_np, probs_np, k=min(2, num_classes), labels=labels_list)) if total else 0.0
    top3 = float(top_k_accuracy_score(targets_np, probs_np, k=min(3, num_classes), labels=labels_list)) if total else 0.0
    cm = confusion_matrix(targets_np, preds_np, labels=labels_list)
    ece = _compute_ece(probs_np, targets_np)

    # Top confused off-diagonal pairs
    confused_pairs = []
    for i in range(num_classes):
        for j in range(num_classes):
            if i != j and cm[i, j] > 0:
                confused_pairs.append({
                    "true_class": class_names[i],
                    "predicted_class": class_names[j],
                    "count": int(cm[i, j]),
                })
    confused_pairs.sort(key=lambda d: d["count"], reverse=True)

    per_class = {}
    for idx_c, cname in enumerate(class_names):
        sup = int(pc_sup[idx_c])
        per_class[cname] = {
            "precision": round(float(pc_p[idx_c]), 4),
            "recall": round(float(pc_r[idx_c]), 4),
            "f1": round(float(pc_f1[idx_c]), 4),
            "support": sup,
            "error_rate": round(1.0 - float(pc_r[idx_c]), 4),
        }

    # Misclassified samples list
    sample_by_id = {s["sample_id"]: s for s in ds.samples}
    misclassified = []
    for k in range(total):
        if preds_np[k] != targets_np[k]:
            sid = all_ids[k]
            misclassified.append({
                "sample_id": sid,
                "true_class": class_names[targets_np[k]],
                "predicted_class": class_names[preds_np[k]],
                "confidence": round(float(probs_np[k, preds_np[k]]), 4),
                "image_path": sample_by_id.get(sid, {}).get("image_path"),
            })
    misclassified.sort(key=lambda x: x["confidence"], reverse=True)

    # Generate visualizations
    _generate_eval_charts(
        root_dir=root_dir,
        exp_eval_dir=exp_eval_dir,
        class_names=class_names,
        cm=cm,
        per_class=per_class,
        probs_np=probs_np,
        targets_np=targets_np,
        preds_np=preds_np,
        misclassified=misclassified[:12],
        split=split,
    )

    train_hist = load_json_safe(os.path.join(exp_eval_dir, "train_history.json"), {})
    hist_list = train_hist.get("history") or []
    best_ep_rec = next((h for h in hist_list if h.get("epoch") == train_hist.get("best_epoch")), {})
    gen_gap = round(float(best_ep_rec.get("train_accuracy", acc) - acc), 4) if best_ep_rec else None

    result = {
        "experiment_id": exp_id,
        "split": split,
        "architecture": arch,
        "device_used": str(device),
        "samples_evaluated": total,
        "loss": round(loss_sum / max(1, total), 4),
        "accuracy": round(acc, 4),
        "balanced_accuracy": round(bal_acc, 4),
        "macro_precision": round(float(m_p), 4),
        "macro_recall": round(float(m_r), 4),
        "macro_f1": round(float(m_f1), 4),
        "weighted_f1": round(float(w_f1), 4),
        "averaging": "macro and support-weighted across all 16 classes",
        "top2_accuracy": round(top2, 4),
        "top3_accuracy": round(top3, 4),
        "expected_calibration_error": ece,
        "generalization_gap": gen_gap,
        "inference_ms_per_image": round((elapsed / max(1, total)) * 1000.0, 2),
        "images_per_second": round(total / elapsed, 2),
        "classes": class_names,
        "confusion_matrix": cm.tolist(),
        "per_class": per_class,
        "top_confused_pairs": confused_pairs[:12],
        "misclassified_count": len(misclassified),
        "misclassified_samples": misclassified[:30],
    }

    result["diagnosis"] = diagnose_experiment(result, train_hist)
    save_json_atomic(os.path.join(exp_eval_dir, f"{split}_evaluation.json"), result)
    return result


def diagnose_experiment(eval_res: Dict[str, Any], train_hist: Dict[str, Any]) -> Dict[str, Any]:
    """Automatic Section 12 performance diagnosis without modifying splits."""
    weak_classes = [
        {"class": c, **vals}
        for c, vals in eval_res.get("per_class", {}).items()
        if vals.get("f1", 0.0) < 0.80
    ]
    weak_classes.sort(key=lambda x: x["f1"])

    issues: List[str] = []
    actions: List[str] = []
    gap = eval_res.get("generalization_gap")
    acc = eval_res.get("accuracy", 0.0)
    mf1 = eval_res.get("macro_f1", 0.0)

    if acc < 0.85 and (gap is not None and gap < 0.04):
        issues.append("Underfitting / limited visual feature separation at current resolution or epochs.")
        actions.append("Increase resolution (e.g. 224->320/384), train longer, or unfreeze stronger backbone (ConvNeXt-Tiny).")
    if gap is not None and gap > 0.12:
        issues.append(f"Overfitting detected (generalization gap={gap:.3f}).")
        actions.append("Expand balanced RVL-CDIP training samples cleanly and tune weight_decay / augmentation / label_smoothing.")
    if weak_classes:
        weak_names = ", ".join(w["class"] for w in weak_classes[:5])
        issues.append(f"{len(weak_classes)} classes below 0.80 F1 target (weakest: {weak_names}).")
        actions.append("Inspect top confused pairs and run controlled training-split expansion for weak & overall balanced classes.")
    if eval_res.get("expected_calibration_error", 0.0) > 0.08:
        issues.append(f"Confidence calibration ECE={eval_res['expected_calibration_error']} > 0.08.")
        actions.append("Adjust label smoothing or temperature scaling.")

    meets_targets = (
        acc >= 0.90
        and mf1 >= 0.88
        and eval_res.get("weighted_f1", 0.0) >= 0.90
        and eval_res.get("balanced_accuracy", 0.0) >= 0.88
        and eval_res.get("top2_accuracy", 0.0) >= 0.95
        and len(weak_classes) == 0
    )

    return {
        "meets_initial_targets": meets_targets,
        "weak_classes_below_0_80": weak_classes,
        "identified_issues": issues,
        "recommended_actions": actions,
    }


def _generate_eval_charts(
    root_dir: str,
    exp_eval_dir: str,
    class_names: List[str],
    cm: np.ndarray,
    per_class: Dict[str, Dict[str, Any]],
    probs_np: np.ndarray,
    targets_np: np.ndarray,
    preds_np: np.ndarray,
    misclassified: List[Dict[str, Any]],
    split: str,
) -> None:
    # 1. Training curves if train_history.json exists
    hist_obj = load_json_safe(os.path.join(exp_eval_dir, "train_history.json"), {})
    hist = hist_obj.get("history") or []
    if hist:
        eps = [h["epoch"] for h in hist]
        fig, axes = plt.subplots(1, 3, figsize=(14, 4))
        axes[0].plot(eps, [h["train_loss"] for h in hist], label="Train Loss", marker="o")
        axes[0].plot(eps, [h["val_loss"] for h in hist], label="Val Loss", marker="s")
        axes[0].set_title("Loss vs Epochs"); axes[0].legend()
        axes[1].plot(eps, [h["train_accuracy"] for h in hist], label="Train Acc", marker="o")
        axes[1].plot(eps, [h["val_accuracy"] for h in hist], label="Val Acc", marker="s")
        axes[1].set_title("Accuracy vs Epochs"); axes[1].legend()
        axes[2].plot(eps, [h["val_macro_f1"] for h in hist], label="Val Macro-F1", color="#10b981", marker="^")
        axes[2].set_title("Macro-F1 vs Epochs"); axes[2].legend()
        plt.tight_layout()
        plt.savefig(os.path.join(exp_eval_dir, "training_curves.png"), dpi=130)
        plt.close(fig)

    # 2. Confusion matrix heatmap
    fig, ax = plt.subplots(figsize=(10, 8.5))
    im = ax.imshow(cm, cmap="Blues")
    fig.colorbar(im, ax=ax, fraction=0.046)
    ax.set_xticks(np.arange(len(class_names)))
    ax.set_yticks(np.arange(len(class_names)))
    ax.set_xticklabels(class_names, rotation=45, ha="right", fontsize=7.5)
    ax.set_yticklabels(class_names, fontsize=7.5)
    ax.set_xlabel("Predicted Class"); ax.set_ylabel("True Class")
    ax.set_title(f"RVL-CDIP Confusion Matrix ({split})")
    thresh = cm.max() / 2.0 if cm.size else 1
    for i in range(len(class_names)):
        for j in range(len(class_names)):
            ax.text(j, i, str(cm[i, j]), ha="center", va="center",
                    color="white" if cm[i, j] > thresh else "black", fontsize=6.5)
    plt.tight_layout()
    plt.savefig(os.path.join(exp_eval_dir, f"{split}_confusion_matrix.png"), dpi=140)
    plt.close(fig)

    # 3. Per-class F1 & Precision/Recall
    f1s = [per_class[c]["f1"] for c in class_names]
    precs = [per_class[c]["precision"] for c in class_names]
    recs = [per_class[c]["recall"] for c in class_names]
    x = np.arange(len(class_names))

    fig, ax = plt.subplots(figsize=(12, 4.5))
    ax.bar(x, f1s, color=["#10b981" if v >= 0.80 else "#f59e0b" for v in f1s])
    ax.axhline(0.80, color="red", linestyle="--", linewidth=1, label="Target (0.80)")
    ax.set_xticks(x); ax.set_xticklabels(class_names, rotation=40, ha="right", fontsize=8)
    ax.set_ylim(0, 1.05); ax.set_title(f"Per-Class F1 ({split})"); ax.legend()
    plt.tight_layout()
    plt.savefig(os.path.join(exp_eval_dir, f"{split}_per_class_f1.png"), dpi=130)
    plt.close(fig)

    fig, ax = plt.subplots(figsize=(12, 4.5))
    ax.bar(x - 0.18, precs, width=0.36, label="Precision", color="#3b82f6")
    ax.bar(x + 0.18, recs, width=0.36, label="Recall", color="#06b6d4")
    ax.set_xticks(x); ax.set_xticklabels(class_names, rotation=40, ha="right", fontsize=8)
    ax.set_ylim(0, 1.05); ax.set_title(f"Per-Class Precision & Recall ({split})"); ax.legend()
    plt.tight_layout()
    plt.savefig(os.path.join(exp_eval_dir, f"{split}_per_class_pr.png"), dpi=130)
    plt.close(fig)

    # 4. Confidence distribution (Correct vs Incorrect)
    if len(probs_np):
        confs = probs_np.max(axis=1)
        correct_mask = (preds_np == targets_np)
        fig, ax = plt.subplots(figsize=(8, 4))
        if correct_mask.any():
            ax.hist(confs[correct_mask], bins=15, alpha=0.7, label="Correct", color="#10b981")
        if (~correct_mask).any():
            ax.hist(confs[~correct_mask], bins=15, alpha=0.7, label="Misclassified", color="#ef4444")
        ax.set_xlabel("Max Softmax Confidence"); ax.set_ylabel("Count")
        ax.set_title(f"Prediction Confidence Distribution ({split})"); ax.legend()
        plt.tight_layout()
        plt.savefig(os.path.join(exp_eval_dir, f"{split}_confidence_distribution.png"), dpi=130)
        plt.close(fig)

    # 5. Misclassified image gallery
    if misclassified:
        cols = 4
        rows = max(1, (len(misclassified) + cols - 1) // cols)
        fig, axes = plt.subplots(rows, cols, figsize=(12, 3.2 * rows))
        axes_flat = np.array(axes).reshape(-1)
        for i, ax in enumerate(axes_flat):
            ax.axis("off")
            if i < len(misclassified):
                m = misclassified[i]
                ip = os.path.join(root_dir, m["image_path"]) if m.get("image_path") else None
                if ip and os.path.isfile(ip):
                    try:
                        with Image.open(ip) as im:
                            ax.imshow(im.convert("L"), cmap="gray")
                    except Exception:
                        pass
                ax.set_title(f"T:{m['true_class']}\nP:{m['predicted_class']} ({m['confidence']:.2f})", fontsize=7.5)
        plt.suptitle(f"Top Misclassified Samples ({split})", fontsize=11)
        plt.tight_layout()
        plt.savefig(os.path.join(exp_eval_dir, f"{split}_misclassified_gallery.png"), dpi=120)
        plt.close(fig)
