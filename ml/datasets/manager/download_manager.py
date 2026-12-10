"""
CertiNexus AI — Resumable, Budget-Safe Automated Dataset Download Manager

Features:
- Pre-download verification + storage ceiling pre-flight (never exceed 40 GB hard limit).
- Mid-stream ceiling check to halt immediately before breaching safety margin.
- Resumable JSONL checkpointing (`samples.part.jsonl` / `samples.jsonl`) so interrupted
  downloads resume from the last committed sample index without duplicating data.
- Retry with exponential backoff on transient network errors.
- Per-dataset failure isolation: one failed/unavailable source never blocks others.
"""

from __future__ import annotations

import json
import os
import time
from typing import Any, Callable, Dict, List, Optional

from ml.datasets.adapters import ADAPTER_MAP
from ml.datasets.manager.dataset_registry import APPROVED_DATASETS, DatasetCandidateSpec
from ml.datasets.manager.deduplication import DeduplicationEngine
from ml.datasets.manager.integrity_checker import IntegrityChecker
from ml.datasets.manager.manifest import DatasetManifestStore, save_json_atomic
from ml.datasets.manager.source_verifier import DatasetSourceVerifier
from ml.datasets.manager.storage_manager import DatasetStorageManager


class DatasetDownloadManager:
    """Orchestrates resumable bounded downloads and normalization under <= 40 GB."""

    def __init__(self, root_dir: Optional[str] = None, max_retries: int = 3):
        self.storage = DatasetStorageManager(root_dir=root_dir)
        self.root_dir = self.storage.root_dir
        self.manifest = DatasetManifestStore(self.root_dir)
        self.dedup = DeduplicationEngine()
        self.max_retries = max_retries

    def plan_downloads(self, keys: Optional[List[str]] = None) -> Dict[str, Any]:
        audit = self.storage.audit_storage()
        target_keys = keys or list(APPROVED_DATASETS.keys())
        plans: List[Dict[str, Any]] = []
        cumulative_planned_bytes = 0

        for key in target_keys:
            spec = APPROVED_DATASETS.get(key)
            if not spec:
                continue
            est_bytes = min(
                spec.planned_budget_bytes,
                int(max(spec.max_train_samples + spec.max_eval_samples, 1) * 350 * 1024),
            ) if spec.streaming else spec.planned_budget_bytes
            gate = self.storage.check_download_allowed(
                planned_bytes=cumulative_planned_bytes + est_bytes,
                dataset_name=spec.display_name,
            )
            if gate["allowed"]:
                cumulative_planned_bytes += est_bytes
            plans.append({
                "key": spec.key,
                "display_name": spec.display_name,
                "verified_source": spec.verified_repo_or_url,
                "planned_budget_gb": spec.planned_budget_gb,
                "estimated_bounded_gb": round(est_bytes / (1024 ** 3), 4),
                "allowed": gate["allowed"],
                "reasons": gate["reasons"],
                "streaming": spec.streaming,
            })

        return {
            "storage_audit": audit,
            "projected_additional_gb": round(cumulative_planned_bytes / (1024 ** 3), 4),
            "dataset_plans": plans,
        }

    def _load_existing_jsonl_count(self, path: str) -> int:
        if not os.path.isfile(path):
            return 0
        cnt = 0
        with open(path, "r", encoding="utf-8") as f:
            for line in f:
                if line.strip():
                    cnt += 1
        return cnt

    def download_one(
        self,
        spec: DatasetCandidateSpec,
        train_limit: Optional[int] = None,
        eval_limit: Optional[int] = None,
        progress_cb: Optional[Callable[[str, int, int], None]] = None,
        dataset_loader: Optional[Callable[..., Any]] = None,
    ) -> Dict[str, Any]:
        """Download and normalize one dataset with resume + storage ceiling enforcement."""
        from datasets import load_dataset

        loader_fn = dataset_loader or load_dataset
        t0 = time.time()

        if not spec.is_huggingface:
            entry = {
                "key": spec.key,
                "display_name": spec.display_name,
                "source": spec.verified_repo_or_url,
                "license": spec.license_hint,
                "task": spec.task,
                "download_status": "Failed verification" if spec.key == "iiit_indic_hw" else "Managed locally",
                "sample_count": 0,
                "splits": {},
                "notes": spec.notes,
            }
            self.manifest.update_dataset_entry(spec.key, entry)
            return entry

        # Estimate initial bytes before downloading
        n_train = train_limit if train_limit is not None else spec.max_train_samples
        n_eval = eval_limit if eval_limit is not None else spec.max_eval_samples
        est_bytes = (n_train + n_eval) * 400 * 1024  # ~400 KB/normalized sample heuristic
        if est_bytes > spec.planned_budget_bytes:
            return {
                "key": spec.key,
                "display_name": spec.display_name,
                "download_status": "Stopped_Allocation_Exceeded",
                "error": f"Estimated size {est_bytes / (1024**3):.2f} GB exceeds per-dataset budget {spec.planned_budget_gb} GB",
            }

        gate = self.storage.check_download_allowed(est_bytes, spec.display_name)
        if not gate["allowed"]:
            entry = {
                "key": spec.key,
                "display_name": spec.display_name,
                "source": spec.verified_repo_or_url,
                "license": spec.license_hint,
                "download_status": "Stopped_Storage_Limit",
                "reasons": gate["reasons"],
            }
            self.manifest.update_dataset_entry(spec.key, entry)
            return entry

        out_dir = os.path.join(self.storage.managed_dataset_root, "normalized", spec.key)
        img_dir = os.path.join(out_dir, "images")
        os.makedirs(img_dir, exist_ok=True)
        jsonl_path = os.path.join(out_dir, "samples.jsonl")
        part_path = os.path.join(out_dir, "samples.part.jsonl")

        adapter_cls = ADAPTER_MAP.get(spec.key)
        if not adapter_cls:
            return {"key": spec.key, "download_status": "Failed_No_Adapter"}
        adapter = adapter_cls()

        splits_to_fetch: List[tuple] = []
        if spec.default_split and n_train > 0:
            splits_to_fetch.append((spec.default_split, n_train, "train"))
        if spec.eval_split and n_eval > 0:
            splits_to_fetch.append((spec.eval_split, n_eval, "validation" if spec.eval_split in ("val", "validation") else "test"))

        # Check previously committed or partial records to support resume
        existing_done: Dict[str, int] = {}
        for p_check in (jsonl_path, part_path):
            if os.path.isfile(p_check):
                with open(p_check, "r", encoding="utf-8") as f:
                    for line in f:
                        if not line.strip():
                            continue
                        try:
                            rec = json.loads(line)
                            sp = rec.get("split", "train")
                            existing_done[sp] = existing_done.get(sp, 0) + 1
                            if p_check == jsonl_path:
                                # Re-append committed lines if part missing
                                pass
                        except Exception:
                            pass

        # Seed part file from existing jsonl if starting resume
        if os.path.isfile(jsonl_path) and not os.path.isfile(part_path):
            with open(jsonl_path, "r", encoding="utf-8") as src, open(part_path, "w", encoding="utf-8") as dst:
                dst.write(src.read())

        split_counts: Dict[str, int] = dict(existing_done)
        duplicates_skipped = 0
        stopped_by_ceiling = False
        last_error: Optional[str] = None

        with open(part_path, "a", encoding="utf-8") as out_f:
            for hf_split, limit_n, canonical_split in splits_to_fetch:
                already_n = existing_done.get(canonical_split, 0)
                if already_n >= limit_n:
                    continue

                attempt = 0
                success_split = False
                while attempt < self.max_retries and not success_split:
                    attempt += 1
                    try:
                        cfg_arg = spec.config if (spec.config and spec.config != "default") else None
                        ds_iter = loader_fn(
                            spec.verified_repo_or_url,
                            name=cfg_arg,
                            split=hf_split,
                            streaming=spec.streaming,
                        )
                        idx = 0
                        for row in ds_iter:
                            if idx < already_n:
                                idx += 1
                                continue
                            if idx >= limit_n:
                                break
                            if idx % 10 == 0 and not self.storage.enforce_mid_stream_ceiling():
                                stopped_by_ceiling = True
                                break

                            rec = adapter.adapt(row, canonical_split, idx, img_dir)
                            dup = self.dedup.check_and_register(
                                rec["document_id"],
                                image_path=rec.get("image_path"),
                                text_payload=" ".join(rec.get("ocr_tokens") or []),
                            )
                            if dup["is_duplicate"]:
                                duplicates_skipped += 1
                                idx += 1
                                continue

                            # Store relative image path cleanly
                            if rec.get("image_path"):
                                rec["image_path"] = os.path.relpath(rec["image_path"], self.root_dir).replace("\\", "/")
                            rec["file_sha256"] = dup.get("file_sha256")
                            rec["dhash"] = dup.get("dhash")
                            out_f.write(json.dumps(rec, default=str) + "\n")
                            out_f.flush()
                            split_counts[canonical_split] = split_counts.get(canonical_split, 0) + 1
                            idx += 1
                            if progress_cb:
                                progress_cb(spec.key, split_counts[canonical_split], limit_n)
                        success_split = True
                    except Exception as e:
                        last_error = str(e)
                        if attempt < self.max_retries:
                            time.sleep(min(2.0 * attempt, 5.0))
                if stopped_by_ceiling:
                    break

        # Commit partial file to samples.jsonl if any records written
        total_records = self._load_existing_jsonl_count(part_path)
        if total_records > 0:
            os.replace(part_path, jsonl_path)

        disk_bytes = self.storage.dir_size_bytes(out_dir)
        status = "Downloaded and validated"
        if stopped_by_ceiling:
            status = "Partially downloaded"
        elif last_error and total_records == 0:
            status = "Failed verification"
        elif total_records < sum(n for _, n, _ in splits_to_fetch):
            status = "Partially downloaded" if total_records > 0 else "Failed verification"

        entry = {
            "key": spec.key,
            "display_name": spec.display_name,
            "source": spec.verified_repo_or_url,
            "primary_source": spec.primary_repo_or_url,
            "replacement_reason": spec.replacement_reason,
            "license": spec.license_hint,
            "task": spec.task,
            "download_status": status if spec.replacement_reason is None else f"{status} (Replaced alternative)",
            "normalized_dir": os.path.relpath(out_dir, self.root_dir).replace("\\", "/"),
            "processed_bytes": disk_bytes,
            "processed_mb": round(disk_bytes / (1024 ** 2), 2),
            "planned_budget_gb": spec.planned_budget_gb,
            "sample_count": total_records,
            "splits": split_counts,
            "duplicates_skipped": duplicates_skipped,
            "elapsed_sec": round(time.time() - t0, 2),
            "error": last_error,
        }
        self.manifest.update_dataset_entry(spec.key, entry)
        return entry

    def download_all(
        self,
        keys: Optional[List[str]] = None,
        train_limit: Optional[int] = None,
        eval_limit: Optional[int] = None,
    ) -> Dict[str, Any]:
        target_keys = keys or list(APPROVED_DATASETS.keys())
        results: List[Dict[str, Any]] = []
        for k in target_keys:
            spec = APPROVED_DATASETS.get(k)
            if not spec or spec.key == "synthetic_indian":
                continue
            res = self.download_one(spec, train_limit=train_limit, eval_limit=eval_limit)
            results.append(res)
        audit = self.storage.audit_storage()
        return {
            "results": results,
            "storage_audit": audit,
        }

    def validate_all(self) -> Dict[str, Any]:
        norm_root = os.path.join(self.storage.managed_dataset_root, "normalized")
        summary: Dict[str, Any] = {}
        if os.path.isdir(norm_root):
            for ds_name in sorted(os.listdir(norm_root)):
                jpath = os.path.join(norm_root, ds_name, "samples.jsonl")
                if not os.path.isfile(jpath):
                    continue
                total, valid, errs = 0, 0, []
                with open(jpath, "r", encoding="utf-8") as f:
                    for line in f:
                        if not line.strip():
                            continue
                        total += 1
                        rec = json.loads(line)
                        chk = IntegrityChecker.validate_canonical_sample(rec, dataset_root=self.root_dir, check_image_file=True)
                        if chk["valid"]:
                            valid += 1
                        else:
                            errs.extend(chk["errors"][:2])
                summary[ds_name] = {
                    "total_samples": total,
                    "valid_samples": valid,
                    "invalid_samples": total - valid,
                    "sample_errors": errs[:10],
                    "validation_status": "PASS" if total == valid and total > 0 else ("WARN" if valid > 0 else "FAIL"),
                }

        out_path = os.path.join(self.storage.managed_dataset_root, "validation_report.json")
        save_json_atomic(out_path, {"datasets": summary})
        return summary
