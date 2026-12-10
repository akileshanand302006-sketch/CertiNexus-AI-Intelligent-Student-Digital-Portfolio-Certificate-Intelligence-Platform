"""
CertiNexus AI — ML System & Model Intelligence API Router
Exposes endpoints for active models, benchmark logs, and experiments under /api/ml.
"""

import csv
import json
import os
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse

from app.api.auth import get_current_user_dep
from app.models.user import User
from app.repositories.experiment_repository import ExperimentRepository

router = APIRouter()
exp_repo = ExperimentRepository()

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
ML_DIR = os.path.join(PROJECT_ROOT, "ml")
EVAL_DIR = os.path.join(ML_DIR, "evaluation")
EXPERIMENTS_FILE = os.path.join(PROJECT_ROOT, "experiments.csv")


@router.get("/models")
async def get_ml_models(user: User = Depends(get_current_user_dep)):
    """
    Get active production model and candidate model configurations.
    GET /api/ml/models
    """
    prod_meta_path = os.path.join(ML_DIR, "models", "production", "model_metadata.json")
    prod_meta = {}
    if os.path.exists(prod_meta_path):
        with open(prod_meta_path, "r", encoding="utf-8") as f:
            prod_meta = json.load(f)

    # Check candidates
    candidates = []
    candidates_dir = os.path.join(ML_DIR, "models", "candidates")
    if os.path.exists(candidates_dir):
        for fname in os.listdir(candidates_dir):
            if fname.endswith(".joblib") or fname.endswith(".json"):
                candidates.append(fname)

    # Check benchmark results
    bench_path = os.path.join(EVAL_DIR, "benchmark_results.json")
    benchmark_summary = {}
    if os.path.exists(bench_path):
        with open(bench_path, "r", encoding="utf-8") as f:
            bdata = json.load(f)
            benchmark_summary = {
                "champion": bdata.get("best_configuration"),
                "num_experiments": bdata.get("num_experiments"),
                "classes": bdata.get("classes"),
            }

    return {
        "production_model": prod_meta,
        "champion_configuration": benchmark_summary.get("champion", "MultinomialNB__tfidf_word"),
        "candidates": candidates,
        "supported_categories": prod_meta.get("classes", []),
        "pipeline_version": "2.0.0",
        "calibration": "Platt Scaling (CalibratedClassifierCV)",
    }


@router.get("/experiments")
async def get_ml_experiments(user: User = Depends(get_current_user_dep)):
    """
    Get experimental benchmark logs across all 9 experimental matrices from MongoDB Atlas.
    GET /api/ml/experiments
    """
    # 1. Check MongoDB Atlas model_experiments collection
    try:
        mongo_exps = exp_repo.get_all_experiments()
        if mongo_exps:
            # Clean MongoDB ObjectId for JSON serialization
            for ex in mongo_exps:
                if "_id" in ex:
                    ex["_id"] = str(ex["_id"])
            return {
                "source": "mongodb_atlas",
                "experiments": mongo_exps,
                "total": len(mongo_exps),
            }
    except Exception as e:
        print(f"Notice: MongoDB Atlas experiment fetch notice: {e}")

    # 2. From benchmark_results.json and seed MongoDB Atlas
    bench_path = os.path.join(EVAL_DIR, "benchmark_results.json")
    if os.path.exists(bench_path):
        with open(bench_path, "r", encoding="utf-8") as f:
            bdata = json.load(f)
            results = bdata.get("results", [])

            # Background sync to MongoDB Atlas
            try:
                for r in results:
                    exp_repo.log_experiment({
                        "experiment_id": f"{r.get('model')}__{r.get('feature_set')}",
                        "classifier": r.get("model"),
                        "feature_representation": r.get("feature_set"),
                        "accuracy": r.get("test_accuracy", 0.0),
                        "macro_precision": r.get("test_macro_precision", 0.0),
                        "macro_recall": r.get("test_macro_recall", 0.0),
                        "macro_f1": r.get("test_macro_f1", 0.0),
                        "weighted_f1": r.get("test_weighted_f1", 0.0),
                        "training_time": r.get("train_time_sec", 0.0),
                        "inference_time": r.get("inference_time_ms", 0.0),
                        "hyperparameters": r.get("best_params", {}),
                    })
            except Exception:
                pass

            return {
                "source": "benchmark_suite",
                "experiments": results,
                "best_configuration": bdata.get("best_configuration"),
            }

    # 3. Fallback to experiments.csv
    if os.path.exists(EXPERIMENTS_FILE):
        rows = []
        with open(EXPERIMENTS_FILE, "r", encoding="utf-8") as f:
            reader = csv.DictReader(f)
            for r in reader:
                rows.append(dict(r))
        return {"source": "experiments_csv", "experiments": rows}

    return {"source": "none", "experiments": []}


@router.get("/benchmark-report")
async def get_benchmark_report(user: User = Depends(get_current_user_dep)):
    """
    Get the full markdown system evaluation report.
    GET /api/ml/benchmark-report
    """
    report_file = os.path.join(EVAL_DIR, "SYSTEM_EVALUATION_REPORT.md")
    if not os.path.exists(report_file):
        raise HTTPException(404, "Benchmark report not found. Run benchmark suite first.")

    with open(report_file, "r", encoding="utf-8") as f:
        content = f.read()

    return {"report_markdown": content}


@router.get("/evaluation-overview")
async def get_evaluation_overview(user: User = Depends(get_current_user_dep)):
    """
    Serve actual measured ML evaluation metrics (classification, OCR CER/WER,
    field extraction, marksheet extraction, end-to-end latency, datasets, storage audit,
    task-specific baselines/tuned models, and model registry).
    Never returns hardcoded sample results.
    """
    from ml.datasets.reports.dataset_report import generate_all_dataset_reports
    from ml.datasets.reports.evaluation_report import get_task_evaluation_report
    from ml.datasets.reports.training_report import get_task_training_summary

    comp_path = os.path.join(EVAL_DIR, "comprehensive_evaluation.json")
    cls24_path = os.path.join(EVAL_DIR, "classification_24_report.json")
    registry_path = os.path.join(ML_DIR, "models", "registry.json")
    pub_manifest_path = os.path.join(PROJECT_ROOT, "dataset", "public_normalized", "public_manifest.json")
    syn_manifest_path = os.path.join(PROJECT_ROOT, "dataset", "synthetic_visual", "manifest.json")
    managed_report_path = os.path.join(PROJECT_ROOT, "dataset", "managed", "dataset_quality_report.json")

    def _read_json(p: str):
        if os.path.exists(p):
            with open(p, "r", encoding="utf-8") as f:
                return json.load(f)
        return None

    comp = _read_json(comp_path)
    cls24 = _read_json(cls24_path)
    reg = _read_json(registry_path)
    pub = _read_json(pub_manifest_path)
    syn = _read_json(syn_manifest_path)
    managed_rep = _read_json(managed_report_path) or generate_all_dataset_reports(PROJECT_ROOT)
    task_eval = get_task_evaluation_report(PROJECT_ROOT)
    task_reg = get_task_training_summary(PROJECT_ROOT)

    return {
        "comprehensive_evaluation": comp,
        "classification_24": cls24,
        "model_registry": reg.get("models", []) if reg else [],
        "public_datasets": {
            "total_records": pub.get("total_normalized_records", 0) if pub else 0,
            "storage_audit": pub.get("storage_audit") if pub else None,
            "candidates": pub.get("candidates", []) if pub else [],
        },
        "synthetic_visual_dataset": {
            "dataset_name": syn.get("dataset_name") if syn else None,
            "total_samples": syn.get("total_samples", 0) if syn else 0,
            "splits": syn.get("splits", {}) if syn else {},
            "template_split_policy": syn.get("template_split_policy", {}) if syn else {},
        },
        "dataset_storage_report": managed_rep,
        "task_evaluations": task_eval,
        "task_registry": task_reg.get("models", []) if task_reg else [],
    }


@router.get("/dataset-storage")
async def get_dataset_storage_dashboard(user: User = Depends(get_current_user_dep)):
    """Return live 35 GB target / 40 GB hard-limit dataset storage audit, verification, and split manifest."""
    from ml.datasets.reports.dataset_report import generate_all_dataset_reports
    return generate_all_dataset_reports(PROJECT_ROOT)


@router.get("/task-evaluations")
async def get_task_evaluations(user: User = Depends(get_current_user_dep)):
    """Return task-specific baseline vs tuned evaluation results and model registry."""
    from ml.datasets.reports.evaluation_report import get_task_evaluation_report
    from ml.datasets.reports.training_report import get_task_training_summary
    return {
        "evaluations": get_task_evaluation_report(PROJECT_ROOT),
        "task_registry": get_task_training_summary(PROJECT_ROOT).get("models", []),
    }


@router.post("/cleanup")
async def cleanup_temporary_dataset_caches(
    include_rebuildable_cache: bool = False,
    user: User = Depends(get_current_user_dep),
):
    """
    Safely clean temporary download shards and optional rebuildable caches.
    Strictly protects original datasets, annotations, user uploads, and trained checkpoints.
    """
    from ml.datasets.manager.cleanup import run_safe_cleanup
    return run_safe_cleanup(
        root_dir=PROJECT_ROOT,
        include_rebuildable_cache=include_rebuildable_cache,
        purge_raw_archives_only=False,
    )


_RVL_CLASSIFIER = None


def _get_rvl_classifier():
    global _RVL_CLASSIFIER
    if _RVL_CLASSIFIER is None:
        from ml.rvl_cdip.inference import RVLCDIPVisualClassifier
        _RVL_CLASSIFIER = RVLCDIPVisualClassifier(root_dir=PROJECT_ROOT)
    return _RVL_CLASSIFIER


@router.get("/rvl-cdip/overview")
async def get_rvl_cdip_overview(user: User = Depends(get_current_user_dep)):
    """Serve live RVL-CDIP manifest, quality audit, experiments table, final test eval, and production meta."""
    from ml.datasets.manager.manifest import load_json_safe

    rvl_base = os.path.join(PROJECT_ROOT, "datasets", "rvl_cdip")
    eval_base = os.path.join(ML_DIR, "evaluation", "rvl_cdip")
    prod_meta_p = os.path.join(ML_DIR, "models", "rvl_cdip", "production", "production_meta.json")

    return {
        "dataset_manifest": load_json_safe(os.path.join(rvl_base, "manifest.json"), None),
        "quality_audit": load_json_safe(os.path.join(rvl_base, "metadata", "audit_report.json"), None),
        "experiments_comparison": load_json_safe(os.path.join(eval_base, "experiments_comparison.json"), None),
        "final_report": load_json_safe(os.path.join(eval_base, "final_rvl_report.json"), None),
        "production_meta": load_json_safe(prod_meta_p, None),
    }


@router.get("/rvl-cdip/chart")
async def get_rvl_cdip_chart(
    scope: str = Query("dataset"),
    name: str = Query("class_distribution.png"),
):
    """Safely serve generated RVL-CDIP diagnostic PNG charts for the ML Research dashboard."""
    safe_name = os.path.basename(name)
    if not safe_name.endswith(".png") or safe_name != name:
        raise HTTPException(400, "Invalid chart filename")
    if scope == "dataset":
        target = os.path.join(PROJECT_ROOT, "datasets", "rvl_cdip", "reports", safe_name)
    else:
        safe_scope = os.path.basename(scope)
        if safe_scope != scope:
            raise HTTPException(400, "Invalid experiment scope")
        target = os.path.join(ML_DIR, "evaluation", "rvl_cdip", safe_scope, safe_name)
    if not os.path.isfile(target):
        raise HTTPException(404, "Chart not generated yet")
    return FileResponse(target, media_type="image/png")


@router.post("/rvl-cdip/predict")
async def predict_rvl_cdip_document(
    file: UploadFile = File(...),
    top_k: int = Query(3, ge=1, le=16),
    user: User = Depends(get_current_user_dep),
):
    """Classify an uploaded document image or PDF page 1 across the 16 RVL-CDIP categories."""
    clf = _get_rvl_classifier()
    if not clf.is_available():
        raise HTTPException(503, "RVL-CDIP production visual classifier has not been trained/promoted yet.")

    content = await file.read()
    if not content or len(content) < 32:
        raise HTTPException(400, "Empty or invalid uploaded file.")

    try:
        return clf.predict(raw_bytes=content, top_k=top_k)
    except Exception as e:
        raise HTTPException(400, f"Could not process document image for RVL-CDIP inference: {e}")
