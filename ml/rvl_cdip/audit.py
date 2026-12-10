"""
CertiNexus AI — RVL-CDIP Dataset Quality Audit & Visualization Generator

Checks:
- Total count, class distribution across splits, missing/corrupt images,
  dimensions/aspect ratios, color channels, exact & perceptual duplicate leakage.
Generates:
1. Class distribution chart (`class_distribution.png`)
2. Image dimension distribution (`dimension_distribution.png`)
3. 16-class representative sample grid (`sample_grid_16_classes.png`)
4. Missing/corrupt report (`missing_corrupt_report.json`)
5. Duplicate leakage report (`duplicate_report.json`)
6. Dataset quality summary (`quality_audit_report.json`)
"""

from __future__ import annotations

import json
import os
from typing import Any, Dict, List

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from PIL import Image

from ml.datasets.manager.integrity_checker import IntegrityChecker
from ml.datasets.manager.manifest import save_json_atomic
from ml.rvl_cdip.acquisition import get_rvl_dirs


def run_rvl_cdip_quality_audit(root_dir: str) -> Dict[str, Any]:
    dirs = get_rvl_dirs(root_dir)
    records_by_split: Dict[str, List[Dict[str, Any]]] = {"train": [], "validation": [], "test": []}
    missing_corrupt: List[Dict[str, Any]] = []
    sha_to_splits: Dict[str, List[str]] = {}
    dhash_to_splits: Dict[str, List[str]] = {}
    widths, heights, aspects, channels = [], [], [], {}
    class_sample_paths: Dict[str, str] = {}

    for sp in ("train", "validation", "test"):
        sp_path = os.path.join(dirs["splits"], f"{sp}.jsonl")
        if not os.path.isfile(sp_path):
            continue
        with open(sp_path, "r", encoding="utf-8") as f:
            for line in f:
                if not line.strip():
                    continue
                rec = json.loads(line)
                img_full = os.path.join(root_dir, rec["image_path"])
                ok, dims, err = IntegrityChecker.verify_image(img_full)
                if not ok:
                    missing_corrupt.append({"sample_id": rec["sample_id"], "split": sp, "error": err})
                    continue

                records_by_split[sp].append(rec)
                widths.append(dims[0])
                heights.append(dims[1])
                aspects.append(round(dims[0] / max(1, dims[1]), 3))
                ch = str(rec.get("orig_mode", "L"))
                channels[ch] = channels.get(ch, 0) + 1
                lbl = rec["label_name"]
                if lbl not in class_sample_paths:
                    class_sample_paths[lbl] = img_full
                if rec.get("sha256"):
                    sha_to_splits.setdefault(rec["sha256"], []).append(f"{sp}:{rec['sample_id']}")
                if rec.get("dhash"):
                    dhash_to_splits.setdefault(rec["dhash"], []).append(f"{sp}:{rec['sample_id']}")

    exact_dupes = {k: v for k, v in sha_to_splits.items() if len(v) > 1}
    near_dupes = {k: v for k, v in dhash_to_splits.items() if len(v) > 1}
    cross_split_leaks = [
        v for v in list(exact_dupes.values()) + list(near_dupes.values())
        if len({x.split(":", 1)[0] for x in v}) > 1
    ]

    # Per-class per-split counts
    per_class: Dict[str, Dict[str, int]] = {}
    for sp, recs in records_by_split.items():
        for r in recs:
            lbl = r["label_name"]
            per_class.setdefault(lbl, {"train": 0, "validation": 0, "test": 0})[sp] += 1

    # 1. Class distribution bar chart
    if per_class:
        classes = sorted(per_class.keys())
        x = np.arange(len(classes))
        tr_vals = [per_class[c]["train"] for c in classes]
        va_vals = [per_class[c]["validation"] for c in classes]
        te_vals = [per_class[c]["test"] for c in classes]

        fig, ax = plt.subplots(figsize=(13, 5.5))
        ax.bar(x, tr_vals, label="Train", color="#3b82f6")
        ax.bar(x, va_vals, bottom=tr_vals, label="Validation", color="#10b981")
        ax.bar(x, te_vals, bottom=np.array(tr_vals) + np.array(va_vals), label="Test", color="#f59e0b")
        ax.set_xticks(x)
        ax.set_xticklabels(classes, rotation=38, ha="right", fontsize=8)
        ax.set_ylabel("Sample Count")
        ax.set_title("RVL-CDIP 16-Class Stratified Distribution Across Splits")
        ax.legend()
        plt.tight_layout()
        plt.savefig(os.path.join(dirs["reports"], "class_distribution.png"), dpi=140)
        plt.close(fig)

    # 2. Dimension & aspect ratio distribution
    if widths:
        fig, axes = plt.subplots(1, 2, figsize=(11, 4))
        axes[0].hist(widths, bins=20, alpha=0.7, label="Width", color="#06b6d4")
        axes[0].hist(heights, bins=20, alpha=0.6, label="Height", color="#6366f1")
        axes[0].set_title("Stored Image Dimensions (px)")
        axes[0].legend()
        axes[1].hist(aspects, bins=20, color="#10b981")
        axes[1].set_title("Aspect Ratio (W / H)")
        plt.tight_layout()
        plt.savefig(os.path.join(dirs["reports"], "dimension_distribution.png"), dpi=140)
        plt.close(fig)

    # 3. 16-Class Representative Sample Grid
    if class_sample_paths:
        cols = 4
        sorted_cls = sorted(class_sample_paths.keys())
        rows = max(1, (len(sorted_cls) + cols - 1) // cols)
        fig, axes = plt.subplots(rows, cols, figsize=(12, 3.2 * rows))
        axes_flat = np.array(axes).reshape(-1)
        for i, ax in enumerate(axes_flat):
            ax.axis("off")
            if i < len(sorted_cls):
                cname = sorted_cls[i]
                try:
                    with Image.open(class_sample_paths[cname]) as im:
                        ax.imshow(im.convert("L"), cmap="gray")
                    ax.set_title(cname, fontsize=9)
                except Exception:
                    ax.set_title(f"{cname} (err)", fontsize=8)
        plt.suptitle("RVL-CDIP Sample Grid Across 16 Document Categories", fontsize=12)
        plt.tight_layout()
        plt.savefig(os.path.join(dirs["reports"], "sample_grid_16_classes.png"), dpi=130)
        plt.close(fig)

    miss_rep = {"corrupt_or_missing_count": len(missing_corrupt), "items": missing_corrupt[:50]}
    dup_rep = {
        "exact_duplicate_groups": len(exact_dupes),
        "near_duplicate_dhash_groups": len(near_dupes),
        "cross_split_leakage_count": len(cross_split_leaks),
        "cross_split_leaks": cross_split_leaks[:20],
    }
    save_json_atomic(os.path.join(dirs["metadata"], "missing_corrupt_report.json"), miss_rep)
    save_json_atomic(os.path.join(dirs["metadata"], "duplicate_report.json"), dup_rep)

    quality_summary = {
        "total_valid_images": sum(len(v) for v in records_by_split.values()),
        "split_counts": {k: len(v) for k, v in records_by_split.items()},
        "num_classes": len(per_class),
        "per_class_counts": per_class,
        "missing_or_corrupt": len(missing_corrupt),
        "cross_split_leakage_count": len(cross_split_leaks),
        "leakage_free": len(cross_split_leaks) == 0,
        "channel_distribution": channels,
        "dimensions": {
            "width_min": min(widths) if widths else 0,
            "width_max": max(widths) if widths else 0,
            "width_mean": round(float(np.mean(widths)), 1) if widths else 0,
            "height_min": min(heights) if heights else 0,
            "height_max": max(heights) if heights else 0,
            "height_mean": round(float(np.mean(heights)), 1) if heights else 0,
            "aspect_mean": round(float(np.mean(aspects)), 3) if aspects else 0,
        },
        "charts": {
            "class_distribution": "datasets/rvl_cdip/reports/class_distribution.png",
            "dimension_distribution": "datasets/rvl_cdip/reports/dimension_distribution.png",
            "sample_grid_16_classes": "datasets/rvl_cdip/reports/sample_grid_16_classes.png",
        },
    }
    save_json_atomic(os.path.join(dirs["metadata"], "audit_report.json"), quality_summary)
    return quality_summary
