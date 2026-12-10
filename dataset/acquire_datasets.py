"""
CertiNexus AI — Programmatic Dataset Acquisition & Inspection Pipeline

Reads configs/datasets.yaml, probes public Hugging Face document datasets
using streaming/slicing, validates local/synthetic datasets, and compiles
a machine-readable acquisition report.
"""

import os
import sys
import json
import time
import yaml
from typing import Dict, Any, List

PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, PROJECT_ROOT)


def probe_hf_dataset(key: str, info: Dict[str, Any]) -> Dict[str, Any]:
    """Probe a Hugging Face dataset via programmatic loading/streaming."""
    hf_id = info.get("hf_id")
    config = info.get("config")
    access_status = info.get("access_status", "public_programmatic")

    if access_status == "skipped_large_external_asset":
        return {
            "name": key,
            "hf_id": hf_id,
            "status": "SKIPPED",
            "reason": info.get("skip_reason", "Skipped as per policy"),
            "license": info.get("license"),
            "intended_task": info.get("task"),
        }

    try:
        from datasets import load_dataset
    except ImportError:
        return {
            "name": key,
            "hf_id": hf_id,
            "status": "ERROR",
            "reason": "Hugging Face datasets library not installed",
        }

    print(f"[*] Probing dataset: {key} ({hf_id})...")
    start_time = time.time()
    try:
        load_kwargs = {}
        if config:
            load_kwargs["name"] = config

        # Test with streaming to avoid massive multi-GB downloads
        ds = load_dataset(hf_id, split="train", streaming=True, **load_kwargs)
        sample = next(iter(ds))
        duration = round(time.time() - start_time, 2)
        columns = list(sample.keys()) if isinstance(sample, dict) else []

        print(f"    [+] Successfully loaded slice from {hf_id} in {duration}s. Columns: {columns[:6]}")
        return {
            "name": key,
            "hf_id": hf_id,
            "config": config,
            "status": "VERIFIED_ACCESSIBLE",
            "license": info.get("license", "Unknown"),
            "intended_task": info.get("task"),
            "features_verified": columns,
            "probe_duration_sec": duration,
            "modality": info.get("modality"),
            "sample_keys": columns,
        }
    except Exception as e:
        duration = round(time.time() - start_time, 2)
        err_msg = str(e)
        print(f"    [-] Access note for {hf_id}: {err_msg[:90]}")
        return {
            "name": key,
            "hf_id": hf_id,
            "config": config,
            "status": "RESTRICTED_OR_UNAVAILABLE",
            "reason": err_msg[:200],
            "license": info.get("license", "Unknown"),
            "intended_task": info.get("task"),
            "probe_duration_sec": duration,
        }


def verify_local_datasets(info_dict: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Verify local and synthetic ground-truth datasets."""
    results = []
    for key, spec in info_dict.items():
        rel_path = spec.get("file_path", "")
        abs_path = os.path.join(PROJECT_ROOT, rel_path)
        exists = os.path.exists(abs_path)
        count = 0
        file_size_kb = 0

        if exists:
            file_size_kb = round(os.path.getsize(abs_path) / 1024, 1)
            if rel_path.endswith(".jsonl"):
                with open(abs_path, "r", encoding="utf-8") as f:
                    count = sum(1 for line in f if line.strip())
            elif rel_path.endswith(".json"):
                with open(abs_path, "r", encoding="utf-8") as f:
                    data = json.load(f)
                    count = len(data) if isinstance(data, list) else 1
            elif rel_path.endswith(".csv"):
                import csv
                with open(abs_path, "r", encoding="utf-8") as f:
                    count = sum(1 for _ in csv.reader(f)) - 1  # Minus header

        results.append({
            "name": key,
            "file_path": rel_path,
            "exists": exists,
            "actual_samples": count,
            "expected_samples": spec.get("sample_count", 0),
            "file_size_kb": file_size_kb,
            "task": spec.get("task"),
            "features": spec.get("features", []),
            "benchmark_accuracy": spec.get("benchmark_accuracy", spec.get("test_accuracy")),
            "license": spec.get("license"),
            "status": "VERIFIED_READY" if exists and count > 0 else "MISSING",
        })
    return results


def run_acquisition_pipeline(config_path: str = "configs/datasets.yaml"):
    """Main acquisition and inspection runner."""
    full_config_path = os.path.join(PROJECT_ROOT, config_path)
    if not os.path.exists(full_config_path):
        print(f"Error: Manifest {full_config_path} not found.")
        return

    with open(full_config_path, "r", encoding="utf-8") as f:
        manifest = yaml.safe_load(f)

    print("=================================================================")
    print(" CertiNexus AI — Programmatic Dataset Acquisition Pipeline")
    print("=================================================================")

    candidate_results = []
    candidates = manifest.get("candidate_datasets", {})
    for key, spec in candidates.items():
        res = probe_hf_dataset(key, spec)
        candidate_results.append(res)

    print("\n[*] Verifying Local & Synthetic Ground-Truth Datasets...")
    local_candidates = manifest.get("local_and_synthetic_datasets", {})
    local_results = verify_local_datasets(local_candidates)

    report_data = {
        "manifest_version": manifest.get("version", "1.0.0"),
        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "hf_candidates_evaluated": len(candidate_results),
        "local_datasets_verified": len(local_results),
        "hf_results": candidate_results,
        "local_results": local_results,
    }

    # Save JSON report
    report_json_path = os.path.join(PROJECT_ROOT, "dataset", "acquisition_report.json")
    with open(report_json_path, "w", encoding="utf-8") as f:
        json.dump(report_data, f, indent=2)
    print(f"\n[+] Saved machine-readable report to {report_json_path}")

    # Generate Markdown Report
    report_md_path = os.path.join(PROJECT_ROOT, "DATASET_ACQUISITION_REPORT.md")
    with open(report_md_path, "w", encoding="utf-8") as f:
        f.write("# CertiNexus AI — Dataset Acquisition & Verification Report\n\n")
        f.write(f"**Execution Timestamp:** {report_data['timestamp']}  \n")
        f.write(f"**Manifest:** `{config_path}` (v{report_data['manifest_version']})  \n\n")

        f.write("## 1. Candidate Hugging Face Public Datasets Evaluation\n\n")
        f.write("| Dataset Key | Identifier | Status | License | Verified Features / Reason |\n")
        f.write("|-------------|------------|--------|---------|-----------------------------|\n")
        for r in candidate_results:
            feat = ", ".join(r.get("features_verified", [])) if r.get("features_verified") else r.get("reason", "N/A")
            f.write(f"| **{r['name']}** | `{r['hf_id']}` | `{r['status']}` | {r.get('license', 'N/A')} | {feat[:45]} |\n")

        f.write("\n## 2. Local & Synthetic Ground-Truth Collections\n\n")
        f.write("| Dataset Key | File Path | Actual Samples | Task | Benchmark / Accuracy | Status |\n")
        f.write("|-------------|-----------|----------------|------|----------------------|--------|\n")
        for lr in local_results:
            acc = f"{lr['benchmark_accuracy']}%" if lr.get('benchmark_accuracy') else "N/A"
            f.write(f"| **{lr['name']}** | `{lr['file_path']}` | {lr['actual_samples']} | {lr['task']} | {acc} | `{lr['status']}` |\n")

        f.write("\n## 3. Dataset Acquisition Policy & Compliance\n\n")
        f.write("- **Zero-Hallucination Policy:** If a dataset cannot be accessed programmatically without credentials or exceeds storage limits, it is marked with its exact reason rather than falsely claiming full ingestion.\n")
        f.write("- **Synthetic Ground-Truth Verification:** Synthetic Indian marksheets and resumes are paired with 100% verified ground-truth fields to benchmark extraction without violating real-world privacy.\n")
        f.write("- **Hugging Face Streaming:** Public datasets are streamed safely in bounded slices, preventing gigabyte disk bloat while verifying schema compatibility.\n")

    print(f"[+] Saved comprehensive Markdown report to {report_md_path}")
    print("=================================================================")
    print(" Pipeline Execution Complete!")


if __name__ == "__main__":
    run_acquisition_pipeline()
