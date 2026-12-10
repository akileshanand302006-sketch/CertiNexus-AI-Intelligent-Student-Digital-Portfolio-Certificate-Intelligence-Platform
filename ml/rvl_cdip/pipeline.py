"""
CertiNexus AI — End-to-End RVL-CDIP Experiment Pipeline Orchestrator

Implements Phases A -> B -> Diagnosis -> Controlled Data Expansion -> Phase C Fine-Tuning ->
Phase D Selection -> Section 14 Untouched Test Evaluation -> Registry Promotion.
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import sys
import time
from typing import Any, Dict, List

import torch
import torchvision

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)

from ml.datasets.manager.manifest import save_json_atomic
from ml.datasets.manager.storage_manager import DatasetStorageManager
from ml.models.model_registry import ModelRegistry
from ml.rvl_cdip.acquisition import acquire_stratified_rvl_cdip, get_rvl_dirs
from ml.rvl_cdip.audit import run_rvl_cdip_quality_audit
from ml.rvl_cdip.evaluator import evaluate_checkpoint
from ml.rvl_cdip.trainer import train_rvl_experiment


def promote_checkpoint_with_rollback(
    root_dir: str,
    selected_exp: Dict[str, Any],
    final_test_eval: Dict[str, Any],
    dataset_manifest: Dict[str, Any],
) -> Dict[str, Any]:
    prod_dir = os.path.join(root_dir, "ml", "models", "rvl_cdip", "production")
    rollback_dir = os.path.join(root_dir, "ml", "models", "rvl_cdip", "rollback")
    os.makedirs(prod_dir, exist_ok=True)
    os.makedirs(rollback_dir, exist_ok=True)

    prod_ckpt = os.path.join(prod_dir, "best_model.pt")
    if os.path.isfile(prod_ckpt):
        ts = time.strftime("%Y%m%d_%H%M%S", time.gmtime())
        shutil.copy2(prod_ckpt, os.path.join(rollback_dir, f"prev_model_{ts}.pt"))
        prev_meta = os.path.join(prod_dir, "production_meta.json")
        if os.path.isfile(prev_meta):
            shutil.copy2(prev_meta, os.path.join(rollback_dir, f"prev_meta_{ts}.json"))

    src_ckpt = os.path.join(root_dir, selected_exp["checkpoint_path"])
    shutil.copy2(src_ckpt, prod_ckpt)

    prod_meta = {
        "model_name": "rvl_cdip_visual_classifier",
        "model_version": f"rvl-cdip-{selected_exp['experiment_id']}",
        "experiment_id": selected_exp["experiment_id"],
        "architecture": selected_exp["architecture"],
        "checkpoint_path": os.path.relpath(prod_ckpt, root_dir).replace("\\", "/"),
        "dataset_source": dataset_manifest.get("source"),
        "dataset_version": dataset_manifest.get("version"),
        "seed": selected_exp.get("seed", 42),
        "promoted_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "hyperparameters": selected_exp.get("hyperparameters", {}),
        "classes": final_test_eval.get("classes", []),
        "validation_metrics": {
            "accuracy": selected_exp.get("best_val_accuracy"),
            "macro_f1": selected_exp.get("val_macro_f1") or selected_exp.get("best_val_macro_f1"),
        },
        "final_test_metrics": {
            "accuracy": final_test_eval.get("accuracy"),
            "balanced_accuracy": final_test_eval.get("balanced_accuracy"),
            "macro_precision": final_test_eval.get("macro_precision"),
            "macro_recall": final_test_eval.get("macro_recall"),
            "macro_f1": final_test_eval.get("macro_f1"),
            "weighted_f1": final_test_eval.get("weighted_f1"),
            "top2_accuracy": final_test_eval.get("top2_accuracy"),
            "top3_accuracy": final_test_eval.get("top3_accuracy"),
            "expected_calibration_error": final_test_eval.get("expected_calibration_error"),
            "inference_ms_per_image": final_test_eval.get("inference_ms_per_image"),
            "images_per_second": final_test_eval.get("images_per_second"),
        },
        "dependencies": {
            "torch": torch.__version__,
            "torchvision": torchvision.__version__,
            "cuda_used": "RTX" in str(selected_exp.get("device", "")) or "cuda" in str(selected_exp.get("device_used", "")).lower(),
            "gpu_name": selected_exp.get("gpu_name") or selected_exp.get("device"),
        },
    }
    save_json_atomic(os.path.join(prod_dir, "production_meta.json"), prod_meta)

    ModelRegistry().register_model(
        model_name="rvl_cdip_visual_classifier",
        model_version=prod_meta["model_version"],
        architecture=selected_exp["architecture"],
        training_datasets=[f"chainyo/rvl-cdip ({dataset_manifest.get('total_samples')} stratified samples)"],
        hyperparameters=selected_exp.get("hyperparameters", {}),
        metrics=prod_meta["final_test_metrics"],
        artifact_location=prod_meta["checkpoint_path"],
        evaluation_status="evaluated",
        notes=f"Untouched official test split (n={final_test_eval.get('samples_evaluated')}) using {selected_exp.get('gpu_name') or selected_exp.get('device')}",
    )
    return prod_meta


def run_full_rvl_pipeline(
    root_dir: str = PROJECT_ROOT,
    initial_train_per_class: int = 250,
    expanded_train_per_class: int = 500,
    val_per_class: int = 50,
    test_per_class: int = 50,
    epochs_baseline: int = 6,
    epochs_candidate: int = 6,
    epochs_finetune: int = 7,
) -> Dict[str, Any]:
    eval_root = os.path.join(root_dir, "ml", "evaluation", "rvl_cdip")
    os.makedirs(eval_root, exist_ok=True)
    experiments_table: List[Dict[str, Any]] = []

    # Step 1: Acquire initial balanced subset (v1) + Quality Audit
    manifest_v1 = acquire_stratified_rvl_cdip(
        root_dir=root_dir,
        train_per_class=initial_train_per_class,
        val_per_class=val_per_class,
        test_per_class=test_per_class,
    )
    audit_v1 = run_rvl_cdip_quality_audit(root_dir)
    if not audit_v1.get("leakage_free"):
        raise RuntimeError(f"Cross-split leakage detected in RVL-CDIP audit: {audit_v1}")

    def _record_exp(train_res: Dict[str, Any], val_eval: Dict[str, Any], ds_ver: str) -> Dict[str, Any]:
        row = {
            "experiment_id": train_res["experiment_id"],
            "dataset_version": ds_ver,
            "train_images": train_res["train_samples"],
            "val_images": train_res["val_samples"],
            "architecture": train_res["architecture"],
            "device": train_res["gpu_name"],
            "hyperparameters": train_res["hyperparameters"],
            "best_val_accuracy": val_eval["accuracy"],
            "val_balanced_accuracy": val_eval["balanced_accuracy"],
            "val_macro_f1": val_eval["macro_f1"],
            "val_weighted_f1": val_eval["weighted_f1"],
            "val_top2_accuracy": val_eval["top2_accuracy"],
            "training_duration_sec": train_res["training_duration_sec"],
            "inference_ms_per_image": val_eval["inference_ms_per_image"],
            "checkpoint_size_mb": train_res["checkpoint_size_mb"],
            "peak_vram_mb": train_res["peak_vram_mb"],
            "checkpoint_path": train_res["checkpoint_path"],
            "seed": train_res["seed"],
            "diagnosis": val_eval["diagnosis"],
        }
        experiments_table.append(row)
        save_json_atomic(os.path.join(eval_root, "experiments_comparison.json"), {
            "updated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "experiments": experiments_table,
        })
        return row

    # Phase A: ResNet50 Baseline
    tr_a = train_rvl_experiment(
        root_dir=root_dir,
        experiment_id="exp_01_resnet50_baseline",
        arch="resnet50",
        image_size=224,
        batch_size=16,
        grad_accum_steps=2,
        epochs=epochs_baseline,
        lr=3e-4,
        unfreeze_epoch=1,
        seed=42,
    )
    val_a = evaluate_checkpoint(root_dir, tr_a["checkpoint_path"], split="validation", experiment_id=tr_a["experiment_id"])
    row_a = _record_exp(tr_a, val_a, "rvl_v1_stratified")

    # Phase B1: EfficientNet-B0 Lightweight Candidate
    tr_b1 = train_rvl_experiment(
        root_dir=root_dir,
        experiment_id="exp_02_efficientnet_b0",
        arch="efficientnet_b0",
        image_size=224,
        batch_size=16,
        grad_accum_steps=2,
        epochs=epochs_candidate,
        lr=4e-4,
        unfreeze_epoch=1,
        seed=42,
    )
    val_b1 = evaluate_checkpoint(root_dir, tr_b1["checkpoint_path"], split="validation", experiment_id=tr_b1["experiment_id"])
    row_b1 = _record_exp(tr_b1, val_b1, "rvl_v1_stratified")

    # Phase B2: ConvNeXt-Tiny Stronger Candidate
    tr_b2 = train_rvl_experiment(
        root_dir=root_dir,
        experiment_id="exp_03_convnext_tiny",
        arch="convnext_tiny",
        image_size=224,
        batch_size=16,
        grad_accum_steps=2,
        epochs=epochs_candidate,
        lr=2e-4,
        unfreeze_epoch=0,
        seed=42,
    )
    val_b2 = evaluate_checkpoint(root_dir, tr_b2["checkpoint_path"], split="validation", experiment_id=tr_b2["experiment_id"])
    row_b2 = _record_exp(tr_b2, val_b2, "rvl_v1_stratified")

    best_pre_exp = max([row_a, row_b1, row_b2], key=lambda r: (r["val_macro_f1"], r["best_val_accuracy"]))

    # Section 13: Controlled Data Expansion + Phase C Fine-Tuning if diagnosis warrants & budget permits
    manifest_final = manifest_v1
    audit_final = audit_v1
    storage = DatasetStorageManager(root_dir=root_dir)
    if (
        not best_pre_exp["diagnosis"]["meets_initial_targets"]
        and expanded_train_per_class > initial_train_per_class
        and storage.enforce_mid_stream_ceiling()
    ):
        manifest_final = acquire_stratified_rvl_cdip(
            root_dir=root_dir,
            train_per_class=expanded_train_per_class,
            val_per_class=val_per_class,
            test_per_class=test_per_class,
        )
        audit_final = run_rvl_cdip_quality_audit(root_dir)

        tr_c = train_rvl_experiment(
            root_dir=root_dir,
            experiment_id=f"exp_04_{best_pre_exp['architecture']}_expanded_ft_res288",
            arch=best_pre_exp["architecture"],
            image_size=288,
            batch_size=12,
            grad_accum_steps=3,
            epochs=epochs_finetune,
            lr=1.5e-4,
            backbone_lr_mult=0.25,
            label_smoothing=0.05,
            unfreeze_epoch=0,
            use_class_weights=True,
            init_checkpoint=os.path.join(root_dir, best_pre_exp["checkpoint_path"]),
            seed=42,
        )
        val_c = evaluate_checkpoint(root_dir, tr_c["checkpoint_path"], split="validation", experiment_id=tr_c["experiment_id"])
        _record_exp(tr_c, val_c, "rvl_v2_expanded_train")

    # Phase D: Select winner strictly by validation Macro-F1 & Accuracy
    winner = max(experiments_table, key=lambda r: (r["val_macro_f1"], r["best_val_accuracy"]))

    # Section 14: Final Single-Pass Evaluation on Untouched Official Test Split
    final_test_eval = evaluate_checkpoint(
        root_dir=root_dir,
        checkpoint_path=winner["checkpoint_path"],
        split="test",
        experiment_id=winner["experiment_id"],
    )
    prod_meta = promote_checkpoint_with_rollback(root_dir, winner, final_test_eval, manifest_final)

    final_summary = {
        "completed_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "dataset_manifest": manifest_final,
        "dataset_quality_audit": audit_final,
        "experiments": experiments_table,
        "selected_experiment": winner["experiment_id"],
        "production_meta": prod_meta,
        "final_test_evaluation": final_test_eval,
    }
    save_json_atomic(os.path.join(eval_root, "final_rvl_report.json"), final_summary)
    save_json_atomic(os.path.join(eval_root, "experiments_comparison.json"), {
        "updated_at": final_summary["completed_at"],
        "selected_experiment": winner["experiment_id"],
        "experiments": experiments_table,
    })
    return final_summary


if __name__ == "__main__":
    p = argparse.ArgumentParser(description="Run CertiNexus RVL-CDIP End-to-End Pipeline")
    p.add_argument("--train-per-class", type=int, default=250)
    p.add_argument("--expand-per-class", type=int, default=500)
    p.add_argument("--val-per-class", type=int, default=50)
    p.add_argument("--test-per-class", type=int, default=50)
    args = p.parse_args()
    out = run_full_rvl_pipeline(
        initial_train_per_class=args.train_per_class,
        expanded_train_per_class=args.expand_per_class,
        val_per_class=args.val_per_class,
        test_per_class=args.test_per_class,
    )
    print(json.dumps({
        "selected_experiment": out["selected_experiment"],
        "final_test_accuracy": out["final_test_evaluation"]["accuracy"],
        "final_test_macro_f1": out["final_test_evaluation"]["macro_f1"],
        "storage_used_gb": out["dataset_manifest"]["storage_used_gb"],
    }, indent=2))
