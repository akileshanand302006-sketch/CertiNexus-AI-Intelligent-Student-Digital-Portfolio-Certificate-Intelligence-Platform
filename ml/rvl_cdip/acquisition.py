"""
CertiNexus AI — RVL-CDIP Stratified Acquisition, Resume & Controlled Expansion

Source verified via Hugging Face Hub (`chainyo/rvl-cdip`, Parquet, 45.659 GB full,
official splits: train=319,999, val=40,000, test=40,000 across 16 document classes).
Because full download (45.66 GB) exceeds the 40.0 GB repository hard limit, this
module acquires a balanced stratified subset under `datasets/rvl_cdip/` preserving all
16 official categories, deduplicating across splits with SHA-256 & dHash, and
supporting resumable download + controlled training-only expansion (validation & test
splits remain completely frozen and untouched).
"""

from __future__ import annotations

import hashlib
import io
import json
import os
import time
from typing import Any, Dict, List, Optional, Set, Tuple

import imagehash
from PIL import Image

from ml.datasets.manager.manifest import load_json_safe, save_json_atomic
from ml.datasets.manager.storage_manager import DatasetStorageManager, GB, MB

RVL_CDIP_REPO = "chainyo/rvl-cdip"
RVL_CDIP_ALLOCATION_GB = 5.0  # Allocated share inside 35/40 GB repo budget


def get_rvl_dirs(root_dir: str) -> Dict[str, str]:
    base = os.path.join(root_dir, "datasets", "rvl_cdip")
    dirs = {
        "base": base,
        "raw": os.path.join(base, "raw"),
        "extracted": os.path.join(base, "extracted"),
        "processed": os.path.join(base, "processed"),
        "splits": os.path.join(base, "splits"),
        "metadata": os.path.join(base, "metadata"),
        "reports": os.path.join(base, "reports"),
        "manifest": os.path.join(base, "manifest.json"),
        "state": os.path.join(base, "raw", "stream_state.json"),
    }
    for k in ("raw", "extracted", "processed", "splits", "metadata", "reports"):
        os.makedirs(dirs[k], exist_ok=True)
    return dirs


def _compute_hashes(pil_img: Image.Image) -> Tuple[str, str, int, int, str]:
    orig_mode = pil_img.mode
    w, h = pil_img.size
    gray = pil_img.convert("L")
    sha = hashlib.sha256(gray.tobytes()).hexdigest()
    dh = str(imagehash.dhash(gray))
    return sha, dh, w, h, orig_mode


def verify_rvl_cdip_source() -> Dict[str, Any]:
    """Verify official repository metadata, 16-class names, splits, license, and full size."""
    from datasets import load_dataset_builder
    from huggingface_hub import HfApi

    api = HfApi()
    info = api.dataset_info(RVL_CDIP_REPO, files_metadata=True)
    total_bytes = sum((s.size or 0) for s in (info.siblings or []))
    tags = info.tags or []
    licenses = [t.split(":", 1)[1] for t in tags if t.startswith("license:")]
    b = load_dataset_builder(RVL_CDIP_REPO)
    label_names = list(b.info.features["label"].names)
    splits = {k: int(v.num_examples) for k, v in (b.info.splits or {}).items()}
    return {
        "repo_id": RVL_CDIP_REPO,
        "gated": bool(info.gated),
        "license": licenses[0] if licenses else "other (RVL-CDIP IIT-CDIP terms)",
        "full_size_gb": round(total_bytes / GB, 3),
        "splits": splits,
        "num_classes": len(label_names),
        "label_names": label_names,
        "id2label": {i: n for i, n in enumerate(label_names)},
        "label2id": {n: i for i, n in enumerate(label_names)},
        "full_fits_in_budget": False,
        "reason_for_subset": (
            f"Full `{RVL_CDIP_REPO}` is {total_bytes / GB:.2f} GB (`{len(info.siblings or [])}` files), "
            f"which exceeds the 40.0 GB hard limit and {RVL_CDIP_ALLOCATION_GB} GB RVL-CDIP allocation; "
            "acquiring a balanced 16-class stratified subset from official train/val/test partitions."
        ),
    }


def _load_seen_hashes(dirs: Dict[str, str], target_splits: Tuple[str, ...] = ("train", "validation", "test")) -> Tuple[Set[str], Dict[str, List[imagehash.ImageHash]], Dict[str, Dict[str, int]]]:
    seen_sha: Set[str] = set()
    seen_dhash_buckets: Dict[str, List[imagehash.ImageHash]] = {}
    counts_by_split: Dict[str, Dict[str, int]] = {"train": {}, "validation": {}, "test": {}}

    for sp in ("train", "validation", "test"):
        sp_path = os.path.join(dirs["splits"], f"{sp}.jsonl")
        if os.path.isfile(sp_path):
            with open(sp_path, "r", encoding="utf-8") as f:
                for line in f:
                    if not line.strip():
                        continue
                    rec = json.loads(line)
                    lbl = rec["label_name"]
                    counts_by_split[sp][lbl] = counts_by_split[sp].get(lbl, 0) + 1
                    if rec.get("sha256"):
                        seen_sha.add(rec["sha256"])
                    if rec.get("dhash"):
                        try:
                            dh_s = str(rec["dhash"])
                            seen_dhash_buckets.setdefault(dh_s[:2], []).append(imagehash.hex_to_hash(dh_s))
                        except Exception:
                            pass
    return seen_sha, seen_dhash_buckets, counts_by_split


def acquire_stratified_rvl_cdip(
    root_dir: str,
    train_per_class: int = 250,
    val_per_class: int = 50,
    test_per_class: int = 50,
    allocation_gb: float = RVL_CDIP_ALLOCATION_GB,
    seed: int = 42,
    dataset_loader: Any = None,
) -> Dict[str, Any]:
    """
    Stream & materialize a balanced, deduplicated 16-class RVL-CDIP subset strictly inside
    `datasets/rvl_cdip/` and strictly within both the 5.0 GB allocation & 40.0 GB ceiling.
    Resumable: picks up from already saved per-class counts and `stream_state.json`.
    """
    from datasets import load_dataset

    t0 = time.time()
    dirs = get_rvl_dirs(root_dir)
    storage = DatasetStorageManager(root_dir=root_dir)

    meta_path = os.path.join(dirs["metadata"], "source_metadata.json")
    if os.path.isfile(meta_path):
        src_meta = load_json_safe(meta_path)
    else:
        src_meta = verify_rvl_cdip_source()
        save_json_atomic(meta_path, src_meta)

    label_names: List[str] = src_meta["label_names"]
    id2label = {int(k): v for k, v in src_meta["id2label"].items()}
    save_json_atomic(os.path.join(dirs["metadata"], "class_mapping.json"), {
        "num_classes": len(label_names),
        "id2label": id2label,
        "label2id": {v: k for k, v in id2label.items()},
    })

    # Pre-flight storage check (~45 KB per 384px JPEG-compressed-in-PNG or WebP/JPEG grayscale -> save compact lossless PNG/WebP or JPEG Q95)
    existing_rvl_bytes = storage.dir_size_bytes(dirs["base"])
    alloc_bytes = int(allocation_gb * GB)
    seen_sha, seen_dhash, counts_by_split = _load_seen_hashes(dirs)
    stream_state = load_json_safe(dirs["state"], {"train_cursor": 0, "val_cursor": 0, "test_cursor": 0})

    existing_total = sum(sum(d.values()) for d in counts_by_split.values())
    needed_est = max(0, (train_per_class + val_per_class + test_per_class) * 16 - existing_total) * 75 * 1024
    gate = storage.check_download_allowed(needed_est, "RVL-CDIP Balanced Subset")
    if not gate["allowed"]:
        raise RuntimeError(f"Storage ceiling gate blocked RVL-CDIP download: {gate['reasons']}")

    split_targets = [
        ("test", "test", test_per_class, "test_cursor"),
        ("val", "validation", val_per_class, "val_cursor"),
        ("train", "train", train_per_class, "train_cursor"),
    ]
    # Note: acquire test & validation first so train never steals validation/test duplicates!
    loader_fn = dataset_loader or load_dataset
    duplicates_skipped = 0
    corrupt_skipped = 0
    inv_path = os.path.join(dirs["metadata"], "inventory.jsonl")

    for hf_split, canon_split, target_n, cursor_key in split_targets:
        cur_counts = counts_by_split[canon_split]
        # Skip stream entirely if all 16 classes already satisfy target_n
        if all(cur_counts.get(lbl, 0) >= target_n for lbl in label_names):
            continue

        sp_file = os.path.join(dirs["splits"], f"{canon_split}.jsonl")
        shard_map_path = os.path.join(dirs["metadata"], "parquet_shard_map.json")
        shard_map = load_json_safe(shard_map_path, {}) if (dataset_loader is None and os.path.isfile(shard_map_path)) else {}
        split_shards: Dict[str, Any] = shard_map.get(hf_split, {})

        def _select_needed_streams():
            from datasets import Image as HFImage
            if not split_shards:
                start_cursor = int(stream_state.get(cursor_key, 0))
                ds_it = loader_fn(RVL_CDIP_REPO, split=hf_split, streaming=True)
                try:
                    if hasattr(ds_it, "cast_column"):
                        ds_it = ds_it.cast_column("image", HFImage(decode=False))
                    if start_cursor > 0 and hasattr(ds_it, "skip"):
                        ds_it = ds_it.skip(start_cursor)
                except Exception:
                    pass
                yield ("full_stream", ds_it, set(range(len(label_names))), start_cursor)
                return

            # Targeted Parquet shard selection covering ONLY classes below target_n
            shard_cursors = stream_state.setdefault("shard_cursors", {})
            chosen_shards = []
            needed_cids = {cid for cid, cname in id2label.items() if cur_counts.get(cname, 0) < target_n}
            # Pick shards whose edge label range intersects needed_cids (up to 2 shards per class for 16 classes)
            seen_fn = set()
            for cid in sorted(needed_cids):
                for fn, meta in split_shards.items():
                    lo, hi = min(meta["labels_edge"]), max(meta["labels_edge"])
                    if lo <= cid <= hi and fn not in seen_fn:
                        seen_fn.add(fn)
                        chosen_shards.append((fn, set(range(lo, hi + 1))))
                        # For single-class train shards (2690 rows), 1 shard suffices unless >2400 needed
                        if hf_split == "train" and target_n <= 2000:
                            break

            for fn, covered_cids in chosen_shards:
                # Re-check whether any covered class still needs samples
                if not any(cur_counts.get(id2label[c], 0) < target_n for c in covered_cids if c in id2label):
                    continue
                shard_url = f"hf://datasets/{RVL_CDIP_REPO}/{fn}"
                ds_it = load_dataset("parquet", data_files=shard_url, split="train", streaming=True)
                try:
                    ds_it = ds_it.cast_column("image", HFImage(decode=False))
                except Exception:
                    pass
                sc = int(shard_cursors.get(fn, 0))
                if sc > 0:
                    try:
                        ds_it = ds_it.skip(sc)
                    except Exception:
                        pass
                yield (fn, ds_it, covered_cids, sc)

        with open(sp_file, "a", encoding="utf-8") as sf, open(inv_path, "a", encoding="utf-8") as ivf:
            for stream_key, ds_iter, covered_cids, idx_start in _select_needed_streams():
                if all(cur_counts.get(lbl, 0) >= target_n for lbl in label_names):
                    break

                idx = idx_start
                for row in ds_iter:
                    if not any(cur_counts.get(id2label[c], 0) < target_n for c in covered_cids if c in id2label):
                        break
                    if all(cur_counts.get(lbl, 0) >= target_n for lbl in label_names):
                        break

                    # Periodic storage ceiling & allocation check
                    if idx % 200 == 0:
                        cur_rvl_bytes = storage.dir_size_bytes(dirs["base"])
                        if cur_rvl_bytes > alloc_bytes or not storage.enforce_mid_stream_ceiling():
                            break

                    lbl_id = int(row.get("label", -1))
                    lbl_name = id2label.get(lbl_id)
                    if not lbl_name or cur_counts.get(lbl_name, 0) >= target_n:
                        idx += 1
                        continue

                    raw_im = row.get("image")
                    pil_img = None
                    if isinstance(raw_im, dict):
                        try:
                            if raw_im.get("bytes"):
                                pil_img = Image.open(io.BytesIO(raw_im["bytes"]))
                            elif raw_im.get("path"):
                                pil_img = Image.open(raw_im["path"])
                        except Exception:
                            pil_img = None
                    elif raw_im is not None and hasattr(raw_im, "convert"):
                        pil_img = raw_im

                    if pil_img is None:
                        corrupt_skipped += 1
                        idx += 1
                        continue

                    try:
                        sha, dh, w, h, orig_mode = _compute_hashes(pil_img)
                    except Exception:
                        corrupt_skipped += 1
                        idx += 1
                        continue

                    # Exact + O(1) prefix-bucketed perceptual deduplication across splits
                    if sha in seen_sha:
                        duplicates_skipped += 1
                        idx += 1
                        continue
                    bucket = dh[:2]
                    try:
                        dh_obj = imagehash.hex_to_hash(dh)
                        is_near = any((dh_obj - prev_h) <= 3 for prev_h in seen_dhash.get(bucket, []))
                    except Exception:
                        is_near = False
                        dh_obj = None
                    if is_near:
                        duplicates_skipped += 1
                        idx += 1
                        continue

                    # Save clean image under datasets/rvl_cdip/extracted/<split>/<class_slug>/
                    cls_slug = lbl_name.replace(" ", "_")
                    cls_dir = os.path.join(dirs["extracted"], canon_split, cls_slug)
                    os.makedirs(cls_dir, exist_ok=True)
                    sample_num = cur_counts.get(lbl_name, 0)
                    sample_id = f"rvl_{canon_split}_{cls_slug}_{sample_num:05d}"
                    img_path = os.path.join(cls_dir, f"{sample_id}.png")

                    # Store RGB/L at max long edge 640px cleanly while preserving text layout detail
                    save_img = pil_img.convert("L")
                    if max(w, h) > 640:
                        scale = 640.0 / float(max(w, h))
                        save_img = save_img.resize((max(1, int(w * scale)), max(1, int(h * scale))), Image.Resampling.LANCZOS)
                    save_img.save(img_path, format="PNG")
                    rel_img = os.path.relpath(img_path, root_dir).replace("\\", "/")

                    seen_sha.add(sha)
                    if dh_obj is not None:
                        seen_dhash.setdefault(bucket, []).append(dh_obj)
                    cur_counts[lbl_name] = sample_num + 1

                    rec = {
                        "sample_id": sample_id,
                        "split": canon_split,
                        "hf_index": idx,
                        "label_id": lbl_id,
                        "label_name": lbl_name,
                        "class_slug": cls_slug,
                        "image_path": rel_img,
                        "orig_width": w,
                        "orig_height": h,
                        "orig_mode": orig_mode,
                        "stored_width": save_img.size[0],
                        "stored_height": save_img.size[1],
                        "sha256": sha,
                        "dhash": dh,
                    }
                    sf.write(json.dumps(rec) + "\n")
                    ivf.write(json.dumps(rec) + "\n")
                    idx += 1
                    if idx % 25 == 0:
                        sf.flush()
                        ivf.flush()
                    if idx % 100 == 0:
                        if stream_key != "full_stream":
                            stream_state.setdefault("shard_cursors", {})[stream_key] = idx
                        else:
                            stream_state[cursor_key] = idx
                        save_json_atomic(dirs["state"], stream_state)
                        saved_tot = sum(cur_counts.values())
                        print(f"[RVL-CDIP Acquire:{canon_split}] shard={os.path.basename(stream_key)} scanned={idx} saved={saved_tot}/{target_n * 16}", flush=True)

                if stream_key != "full_stream":
                    stream_state.setdefault("shard_cursors", {})[stream_key] = idx
                else:
                    stream_state[cursor_key] = idx
                save_json_atomic(dirs["state"], stream_state)

    rvl_bytes = storage.dir_size_bytes(dirs["base"])
    audit_all = storage.audit_storage()
    total_samples = sum(sum(d.values()) for d in counts_by_split.values())
    manifest = {
        "dataset_name": "RVL-CDIP (Balanced Stratified Subset)",
        "source": RVL_CDIP_REPO,
        "version": "1.0-parquet-stratified",
        "license": src_meta["license"],
        "acquired_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "seed": seed,
        "subset_rationale": src_meta["reason_for_subset"],
        "total_samples": total_samples,
        "split_totals": {sp: sum(d.values()) for sp, d in counts_by_split.items()},
        "per_class_counts": counts_by_split,
        "classes": label_names,
        "duplicates_skipped": duplicates_skipped,
        "corrupt_skipped": corrupt_skipped,
        "storage_used_bytes": rvl_bytes,
        "storage_used_mb": round(rvl_bytes / MB, 2),
        "storage_used_gb": round(rvl_bytes / GB, 4),
        "allocated_budget_gb": allocation_gb,
        "global_dataset_used_gb": audit_all["dataset_used_gb"],
        "global_hard_limit_gb": audit_all["hard_max_gb"],
    }
    save_json_atomic(dirs["manifest"], manifest)
    save_json_atomic(os.path.join(dirs["splits"], "split_summary.json"), {
        "split_totals": manifest["split_totals"],
        "per_class_counts": counts_by_split,
        "seed": seed,
    })
    return manifest
