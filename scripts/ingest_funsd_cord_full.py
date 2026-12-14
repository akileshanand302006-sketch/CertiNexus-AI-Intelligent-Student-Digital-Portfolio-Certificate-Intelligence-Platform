"""
Full Ingestion & Normalization Script for FUNSD and CORD-v2 into CertiNexus AI's
canonical dataset store (`dataset/managed/normalized/{funsd,cord}`) with strict
35 GB / 40 GB storage ceiling enforcement.
"""

from __future__ import annotations

import json
import os
import sys
import time
from collections import Counter
from typing import Any, Dict, List

os.environ.setdefault("HF_HUB_DISABLE_XET", "1")
os.environ.setdefault("PYTHONUNBUFFERED", "1")

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

from datasets import load_dataset
from ml.datasets.adapters.cord_adapter import CORDAdapter
from ml.datasets.adapters.funsd_adapter import FUNSDAdapter
from ml.datasets.manager.deduplication import DeduplicationEngine
from ml.datasets.manager.integrity_checker import IntegrityChecker
from ml.datasets.manager.manifest import DatasetManifestStore, save_json_atomic
from ml.datasets.manager.storage_manager import DatasetStorageManager


def ingest_dataset(
    key: str,
    repo_id: str,
    config_name: str | None,
    splits: List[tuple[str, str]],
    adapter: Any,
    storage: DatasetStorageManager,
    manifest: DatasetManifestStore,
    primary_source: str,
    license_str: str,
    task: str,
    planned_budget_gb: float,
    streaming: bool = True,
) -> Dict[str, Any]:
    t0 = time.time()
    out_dir = os.path.join(storage.managed_dataset_root, "normalized", key)
    img_dir = os.path.join(out_dir, "images")
    os.makedirs(img_dir, exist_ok=True)
    part_path = os.path.join(out_dir, "samples.part.jsonl")
    final_path = os.path.join(out_dir, "samples.jsonl")

    dedup = DeduplicationEngine()
    split_counts: Counter = Counter()
    entity_label_counts: Counter = Counter()
    duplicates_skipped = 0
    valid_count = 0
    invalid_count = 0

    with open(part_path, "w", encoding="utf-8") as out_f:
        for hf_split, canonical_split in splits:
            if not storage.enforce_mid_stream_ceiling():
                print(f"[{key}] HALTED: storage ceiling reached before split {hf_split}", flush=True)
                break

            print(f"[{key}] Streaming/Loading {repo_id} (config={config_name}, split={hf_split}, streaming={streaming})...", flush=True)
            ds = load_dataset(repo_id, name=config_name, split=hf_split, streaming=streaming)

            idx = 0
            for row in ds:
                if idx % 25 == 0 and not storage.enforce_mid_stream_ceiling():
                    print(f"[{key}] HALTED mid-split at {idx}: storage ceiling reached", flush=True)
                    break

                rec = adapter.adapt(row, canonical_split, idx, img_dir)
                dup = dedup.check_and_register(
                    rec["document_id"],
                    image_path=rec.get("image_path"),
                    text_payload=None,
                )
                if dup["is_duplicate"] and dup.get("reason") == "exact_sha256":
                    duplicates_skipped += 1
                    idx += 1
                    continue

                if rec.get("image_path"):
                    rec["image_path"] = os.path.relpath(rec["image_path"], ROOT_DIR).replace("\\", "/")
                rec["file_sha256"] = dup.get("file_sha256")
                rec["dhash"] = dup.get("dhash")

                chk = IntegrityChecker.validate_canonical_sample(rec, dataset_root=ROOT_DIR, check_image_file=True)
                if chk["valid"]:
                    valid_count += 1
                else:
                    invalid_count += 1

                for bb in rec.get("bounding_boxes") or []:
                    entity_label_counts[str(bb.get("label", "O"))] += 1

                out_f.write(json.dumps(rec, default=str) + "\n")
                split_counts[canonical_split] += 1
                idx += 1

                if idx % 50 == 0:
                    out_f.flush()
                    print(f"[{key}:{canonical_split}] {idx} processed (elapsed {time.time() - t0:.1f}s)", flush=True)
            out_f.flush()
            print(f"[{key}:{canonical_split}] COMPLETED split with {split_counts[canonical_split]} samples (elapsed {time.time() - t0:.1f}s)", flush=True)

    os.replace(part_path, final_path)
    disk_bytes = storage.dir_size_bytes(out_dir)

    entry = {
        "key": key,
        "display_name": key.upper(),
        "source": repo_id,
        "primary_source": primary_source,
        "replacement_reason": None,
        "license": license_str,
        "task": task,
        "download_status": "Downloaded and validated",
        "normalized_dir": os.path.relpath(out_dir, ROOT_DIR).replace("\\", "/"),
        "processed_bytes": disk_bytes,
        "processed_mb": round(disk_bytes / (1024 ** 2), 2),
        "planned_budget_gb": planned_budget_gb,
        "sample_count": int(sum(split_counts.values())),
        "valid_samples": valid_count,
        "invalid_samples": invalid_count,
        "splits": dict(split_counts),
        "duplicates_skipped": duplicates_skipped,
        "top_entity_labels": dict(entity_label_counts.most_common(20)),
        "elapsed_sec": round(time.time() - t0, 2),
        "error": None,
    }
    manifest.update_dataset_entry(key, entry)
    return entry


def main() -> None:
    storage = DatasetStorageManager(root_dir=ROOT_DIR)
    manifest = DatasetManifestStore(ROOT_DIR)

    pre_audit = storage.audit_storage()
    print("=== PRE-INGESTION STORAGE AUDIT ===")
    print(json.dumps({
        "dataset_used_gb": pre_audit["dataset_used_gb"],
        "remaining_safe_gb": pre_audit["remaining_safe_gb"],
        "disk_free_gb": pre_audit["disk_info"]["disk_free_gb"] if "disk_info" in pre_audit else None,
        "status": pre_audit["status"],
    }, indent=2))

    # Gate check: ~2.6 GB planned combined for full FUNSD + full CORD-v2 normalized
    gate = storage.check_download_allowed(planned_bytes=int(3.0 * (1024 ** 3)), dataset_name="FUNSD + CORD-v2 Full")
    if not gate["allowed"]:
        raise RuntimeError(f"Storage budget gate rejected download: {gate['reasons']}")

    funsd_entry = ingest_dataset(
        key="funsd",
        repo_id="nielsr/funsd-layoutlmv3",
        config_name="funsd",
        splits=[("train", "train"), ("test", "test")],
        adapter=FUNSDAdapter(),
        storage=storage,
        manifest=manifest,
        primary_source="nielsr/funsd",
        license_str="Open / Academic Research (FUNSD)",
        task="form_key_value_ner",
        planned_budget_gb=0.2,
    )

    cord_entry = ingest_dataset(
        key="cord",
        repo_id="naver-clova-ix/cord-v2",
        config_name=None,
        splits=[("train", "train"), ("validation", "validation"), ("test", "test")],
        adapter=CORDAdapter(),
        storage=storage,
        manifest=manifest,
        primary_source="naver-clova-ix/cord-v2",
        license_str="cc-by-4.0",
        task="structured_receipt_kie",
        planned_budget_gb=2.5,
    )

    post_audit = storage.audit_storage()
    report = {
        "funsd": funsd_entry,
        "cord": cord_entry,
        "post_storage_audit": {
            "status": post_audit["status"],
            "dataset_used_gb": post_audit["dataset_used_gb"],
            "dataset_used_mb": post_audit["dataset_used_mb"],
            "remaining_safe_gb": post_audit["remaining_safe_gb"],
            "is_within_hard_limit": post_audit["is_within_hard_limit"],
        },
    }
    save_json_atomic(os.path.join(storage.managed_dataset_root, "funsd_cord_ingestion_report.json"), report)
    print("\n=== POST-INGESTION SUMMARY ===")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
