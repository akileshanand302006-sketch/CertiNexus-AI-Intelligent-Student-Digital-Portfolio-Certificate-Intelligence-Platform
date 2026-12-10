"""Adapter for ICDAR 2019 SROIE (jsdnrs/ICDAR2019-SROIE)."""

from __future__ import annotations

import json
from typing import Any, Dict, List

from ml.datasets.adapters.base import BaseCanonicalAdapter


class SROIEAdapter(BaseCanonicalAdapter):
    dataset_key = "sroie"
    source_name = "jsdnrs/ICDAR2019-SROIE"
    source_version = "2019"
    default_license = "cc-by-4.0"
    default_document_type = "receipt_kie"

    def adapt(self, row: Dict[str, Any], split: str, idx: int, image_dir: str) -> Dict[str, Any]:
        doc_id = f"sroie_{split}_{idx:05d}"
        img_path, dims = self.save_image(row.get("image"), image_dir, doc_id)
        img_sz = row.get("image_size")
        w = (img_sz.get("width") if isinstance(img_sz, dict) else None) or (dims[0] if dims else None)
        h = (img_sz.get("height") if isinstance(img_sz, dict) else None) or (dims[1] if dims else None)

        words = list(row.get("words") or [])
        bboxes = list(row.get("bboxes") or [])
        norm_boxes: List[Dict[str, Any]] = []
        for tok, b in zip(words, bboxes):
            nb = self.normalize_bbox(b, w, h, fmt="1000")
            norm_boxes.append({"raw_bbox": b, "raw_format": "1000", "norm_bbox": nb, "text": tok, "label": "word"})

        raw_ent = row.get("entities")
        if isinstance(raw_ent, str):
            try:
                raw_ent = json.loads(raw_ent)
            except Exception:
                raw_ent = {"raw": raw_ent}

        entities: List[Dict[str, Any]] = []
        if isinstance(raw_ent, dict):
            for k, v in raw_ent.items():
                if v is not None:
                    entities.append({"label": k, "text": str(v)})

        return self.build_record(
            doc_id=doc_id,
            split=split,
            image_path=img_path,
            ocr_tokens=words,
            bounding_boxes=norm_boxes,
            entities=entities,
            ground_truth={"key": row.get("key"), "entities": raw_ent or {}},
            original_dims=dims,
        )
