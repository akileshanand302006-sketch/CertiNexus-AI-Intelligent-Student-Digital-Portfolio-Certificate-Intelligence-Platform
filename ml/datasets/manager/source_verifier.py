"""
CertiNexus AI — Dataset Verification Engine

Verifies repository existence, accessibility, gated/auth requirements, license metadata,
available configurations/splits, feature schemas, actual size, and alternative replacements
BEFORE any dataset download is attempted.
Produces both JSON and Markdown verification reports.
"""

from __future__ import annotations

import os
import time
import urllib.request
from typing import Any, Dict, List, Optional

from ml.datasets.manager.dataset_registry import APPROVED_DATASETS, DatasetCandidateSpec
from ml.datasets.manager.manifest import save_json_atomic


class DatasetSourceVerifier:
    """Live source verification engine across Hugging Face Hub and HTTP dataset URLs."""

    @staticmethod
    def _verify_hf_candidate(spec: DatasetCandidateSpec, probe_builder: bool = True) -> Dict[str, Any]:
        from datasets import load_dataset_builder
        from huggingface_hub import HfApi

        api = HfApi()
        repo_id = spec.verified_repo_or_url
        record: Dict[str, Any] = {
            "key": spec.key,
            "display_name": spec.display_name,
            "primary_source": spec.primary_repo_or_url,
            "verified_source": repo_id,
            "source_url": f"https://huggingface.co/datasets/{repo_id}",
            "official_publisher": spec.official_publisher,
            "config": spec.config,
            "planned_budget_gb": spec.planned_budget_gb,
            "replacement_reason": spec.replacement_reason,
            "checked_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        }

        try:
            info = api.dataset_info(repo_id, files_metadata=True)
            gated = getattr(info, "gated", False)
            tags = getattr(info, "tags", []) or []
            licenses = [t.split(":", 1)[1] for t in tags if t.startswith("license:")]
            total_bytes = sum((s.size or 0) for s in (getattr(info, "siblings", None) or []))
            actual_gb = round(total_bytes / (1024 ** 3), 3)

            splits_info: Dict[str, int] = {}
            features: List[str] = []
            builder_err: Optional[str] = None
            if probe_builder:
                try:
                    builder = load_dataset_builder(
                        repo_id,
                        name=spec.config if spec.config and spec.config != "default" else None,
                    )
                    if builder.info.splits:
                        splits_info = {
                            k: int(getattr(v, "num_examples", 0) or 0)
                            for k, v in builder.info.splits.items()
                        }
                    if builder.info.features:
                        features = list(builder.info.features.keys())
                except Exception as be:
                    builder_err = str(be)

            has_images = any("image" in f.lower() for f in features)
            has_bbox = any(k in f.lower() for f in features for k in ("bbox", "box", "annotations", "table", "cells"))
            has_entities = any(k in f.lower() for f in features for k in ("ner", "entities", "label", "messages", "ground_truth", "html", "otsl"))

            if gated:
                status = "Verified but requires manual acceptance of terms" if str(gated).lower() == "manual" else "Verified but requires authentication"
            elif builder_err and not splits_info:
                status = "Partially available" if actual_gb > 0 else "Unavailable"
            elif spec.replacement_reason:
                status = "Replaced by an alternative"
            elif actual_gb > spec.planned_budget_gb and not spec.streaming:
                status = "Partially available"
            else:
                status = "Verified and ready"

            record.update({
                "verification_status": status,
                "accessible": not bool(gated) and builder_err is None,
                "requires_authentication": bool(gated),
                "license": licenses[0] if licenses else spec.license_hint,
                "actual_repo_size_gb": actual_gb,
                "exceeds_planned_budget_in_full": actual_gb > spec.planned_budget_gb,
                "streaming_required": actual_gb > spec.planned_budget_gb,
                "available_splits": splits_info,
                "features": features,
                "has_images": has_images,
                "has_bboxes": has_bbox,
                "has_annotations": has_entities,
                "builder_error": builder_err,
            })
        except Exception as e:
            err_msg = str(e)
            status = "Verified but requires authentication" if ("401" in err_msg or "gated" in err_msg.lower()) else "Unavailable"
            record.update({
                "verification_status": status,
                "accessible": False,
                "license": spec.license_hint,
                "error": err_msg,
            })
        return record

    @staticmethod
    def _verify_url_candidate(spec: DatasetCandidateSpec) -> Dict[str, Any]:
        record: Dict[str, Any] = {
            "key": spec.key,
            "display_name": spec.display_name,
            "primary_source": spec.primary_repo_or_url,
            "verified_source": spec.verified_repo_or_url,
            "source_url": spec.verified_repo_or_url,
            "official_publisher": spec.official_publisher,
            "config": spec.config,
            "planned_budget_gb": spec.planned_budget_gb,
            "license": spec.license_hint,
            "checked_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        }
        if spec.verified_repo_or_url.startswith("local://"):
            record.update({
                "verification_status": "Verified and ready",
                "accessible": True,
                "actual_repo_size_gb": 0.0,
                "available_splits": {"train": spec.max_train_samples, "test": spec.max_eval_samples},
                "has_images": True,
                "has_bboxes": True,
                "has_annotations": True,
                "notes": spec.notes,
            })
            return record

        try:
            req = urllib.request.Request(spec.verified_repo_or_url, headers={"User-Agent": "CertiNexus-Verifier/2.0"})
            with urllib.request.urlopen(req, timeout=10) as resp:
                record.update({
                    "verification_status": "Partially available" if resp.status == 200 else "Unavailable",
                    "http_status": resp.status,
                    "accessible": resp.status == 200,
                    "notes": spec.notes,
                })
        except Exception as e:
            record.update({
                "verification_status": "Unavailable",
                "accessible": False,
                "error": str(e),
                "notes": spec.notes,
            })
        return record

    @classmethod
    def verify_all(
        cls,
        root_dir: str,
        keys: Optional[List[str]] = None,
        probe_builder: bool = True,
    ) -> Dict[str, Any]:
        results: List[Dict[str, Any]] = []
        target_keys = keys or list(APPROVED_DATASETS.keys())

        for key in target_keys:
            spec = APPROVED_DATASETS.get(key)
            if not spec:
                continue
            if spec.is_huggingface:
                results.append(cls._verify_hf_candidate(spec, probe_builder=probe_builder))
            else:
                results.append(cls._verify_url_candidate(spec))

        report = {
            "generated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "total_candidates": len(results),
            "total_planned_budget_gb": round(sum(r.get("planned_budget_gb", 0.0) for r in results), 2),
            "results": results,
        }

        out_json = os.path.join(root_dir, "dataset", "managed", "verification_report.json")
        save_json_atomic(out_json, report)
        cls.write_markdown_report(report, os.path.join(root_dir, "DATASET_VERIFICATION_REPORT.md"))
        return report

    @staticmethod
    def write_markdown_report(report: Dict[str, Any], out_path: str) -> str:
        lines = [
            "# CertiNexus AI — Dataset Verification & License Report",
            "",
            f"- **Generated At**: {report.get('generated_at')}",
            f"- **Candidates Evaluated**: {report.get('total_candidates')}",
            f"- **Planned Dataset Budget Total**: {report.get('total_planned_budget_gb')} GB (Hard Limit: 40.0 GB)",
            "",
            "| Dataset | Candidate / Verified Source | License | Full Size (GB) | Planned (GB) | Status |",
            "| :--- | :--- | :--- | ---: | ---: | :--- |",
        ]
        for r in report.get("results", []):
            src = r.get("verified_source", "")
            if r.get("primary_source") and r.get("primary_source") != src:
                src = f"{src} (alt for `{r.get('primary_source')}`)"
            sz = r.get("actual_repo_size_gb")
            sz_str = f"{sz:.3f}" if isinstance(sz, (int, float)) else "N/A"
            lines.append(
                f"| {r.get('display_name')} | `{src}` | {r.get('license', 'Unknown')} | {sz_str} | {r.get('planned_budget_gb')} | **{r.get('verification_status')}** |"
            )
            if r.get("replacement_reason"):
                lines.append(f"|  | *Replacement Note*: {r['replacement_reason']} | | | | |")

        with open(out_path, "w", encoding="utf-8") as f:
            f.write("\n".join(lines) + "\n")
        return out_path
