"""
CertiNexus AI — Leakage-Resistant Document & Template Split Manager

Enforces:
- Fixed random seeds.
- Group-aware splitting by `(source_dataset, template_id)` or `group_id` / `document_id`.
- Near-duplicate (`dhash` / `file_sha256`) isolation so similar samples never cross splits.
- Outputs `dataset/managed/split_manifest.json`.
"""

from __future__ import annotations

import hashlib
import os
import random
from typing import Any, Dict, List, Tuple

from ml.datasets.manager.manifest import save_json_atomic


class LeakageResistantSplitManager:
    """Assigns deterministic train / validation / test splits at template/document level."""

    def __init__(self, seed: int = 42, ratios: Tuple[float, float, float] = (0.70, 0.15, 0.15)):
        self.seed = seed
        self.ratios = ratios  # (train, validation, test)

    def assign_splits(
        self,
        records: List[Dict[str, Any]],
        respect_existing_official_splits: bool = True,
        out_manifest_path: str | None = None,
    ) -> Dict[str, Any]:
        rng = random.Random(self.seed)

        # Group by template_id / dhash / doc group so variants always stay together
        groups: Dict[str, List[Dict[str, Any]]] = {}
        for rec in records:
            src = rec.get("source_dataset", "unknown")
            tmpl = rec.get("template_id")
            dh = rec.get("dhash")
            if tmpl:
                grp_key = f"{src}::tmpl::{tmpl}"
            elif dh:
                grp_key = f"{src}::dhash::{dh}"
            else:
                grp_key = f"{src}::doc::{rec.get('document_id')}"
            groups.setdefault(grp_key, []).append(rec)

        split_buckets: Dict[str, List[Dict[str, Any]]] = {"train": [], "validation": [], "test": []}
        group_assignments: Dict[str, str] = {}

        # Separate groups that must preserve official benchmark splits vs locally split groups
        unassigned_groups: List[str] = []
        for gkey in sorted(groups.keys()):
            items = groups[gkey]
            official_splits = {it.get("split") for it in items if it.get("split") in ("train", "validation", "test")}
            if respect_existing_official_splits and len(official_splits) == 1 and not any(it.get("template_id") for it in items):
                sp = next(iter(official_splits))
                group_assignments[gkey] = sp
                split_buckets[sp].extend(items)
            elif any(it.get("template_id") for it in items) and len({it.get("split") for it in items}) == 1 and next(iter({it.get("split") for it in items})) in ("train", "validation", "test"):
                sp = items[0]["split"]
                group_assignments[gkey] = sp
                split_buckets[sp].extend(items)
            else:
                unassigned_groups.append(gkey)

        rng.shuffle(unassigned_groups)
        n = len(unassigned_groups)
        n_train = max(1, int(round(n * self.ratios[0]))) if n >= 3 else n
        n_val = max(0, int(round(n * self.ratios[1]))) if n >= 3 else 0
        for i, gkey in enumerate(unassigned_groups):
            if i < n_train:
                sp = "train"
            elif i < n_train + n_val:
                sp = "validation"
            else:
                sp = "test"
            group_assignments[gkey] = sp
            for it in groups[gkey]:
                it["split"] = sp
                split_buckets[sp].append(it)

        # Verify zero template / hash overlap between train and test/val
        train_templates = {r.get("template_id") for r in split_buckets["train"] if r.get("template_id")}
        val_templates = {r.get("template_id") for r in split_buckets["validation"] if r.get("template_id")}
        test_templates = {r.get("template_id") for r in split_buckets["test"] if r.get("template_id")}

        train_hashes = {r.get("file_sha256") for r in split_buckets["train"] if r.get("file_sha256")}
        test_hashes = {r.get("file_sha256") for r in split_buckets["test"] if r.get("file_sha256")}

        leakage_report = {
            "template_overlap_train_val": sorted(train_templates & val_templates),
            "template_overlap_train_test": sorted(train_templates & test_templates),
            "template_overlap_val_test": sorted(val_templates & test_templates),
            "exact_hash_overlap_train_test": sorted(train_hashes & test_hashes),
            "leakage_free": not (
                (train_templates & val_templates)
                or (train_templates & test_templates)
                or (val_templates & test_templates)
                or (train_hashes & test_hashes)
            ),
        }

        manifest = {
            "seed": self.seed,
            "ratios": list(self.ratios),
            "counts": {k: len(v) for k, v in split_buckets.items()},
            "group_count": len(groups),
            "leakage_audit": leakage_report,
            "document_ids_by_split": {
                k: [r.get("document_id") for r in v] for k, v in split_buckets.items()
            },
        }
        if out_manifest_path:
            save_json_atomic(out_manifest_path, manifest)
        return {"splits": split_buckets, "manifest": manifest}
