"""Adapter for CORD-v2 (naver-clova-ix/cord-v2)."""

from __future__ import annotations

import json
from typing import Any, Dict, List

from ml.datasets.adapters.base import BaseCanonicalAdapter


class CORDAdapter(BaseCanonicalAdapter):
    dataset_key = "cord"
    source_name = "naver-clova-ix/cord-v2"
    source_version = "v2"
    default_license = "cc-by-4.0"
    default_document_type = "receipt_kie"

    def adapt(self, row: Dict[str, Any], split: str, idx: int, image_dir: str) -> Dict[str, Any]:
        doc_id = f"cord_{split}_{idx:05d}"
        img_path, dims = self.save_image(row.get("image"), image_dir, doc_id)
        w, h = dims if dims else (None, None)

        raw_gt = row.get("ground_truth")
        parsed_gt: Dict[str, Any] = {}
        if isinstance(raw_gt, str):
            try:
                parsed_gt = json.loads(raw_gt)
            except Exception:
                parsed_gt = {"raw": raw_gt}
        elif isinstance(raw_gt, dict):
            parsed_gt = raw_gt

        tokens: List[str] = []
        norm_boxes: List[Dict[str, Any]] = []
        entities: List[Dict[str, Any]] = []

        for line in parsed_gt.get("valid_line") or []:
            if not isinstance(line, dict):
                continue
            cat = line.get("category", "unknown")
            for word in line.get("words") or []:
                txt = str(word.get("text", "")).strip()
                if not txt:
                    continue
                tokens.append(txt)
                quad = word.get("quad") or {}
                if isinstance(quad, dict) and {"x1", "y1", "x3", "y3"}.issubset(quad.keys()):
                    xs = [float(quad.get(k, 0)) for k in ("x1", "x2", "x3", "x4")]
                    ys = [float(quad.get(k, 0)) for k in ("y1", "y2", "y3", "y4")]
                    raw_b = [min(xs), min(ys), max(xs), max(ys)]
                    nb = self.normalize_bbox(raw_b, w, h, fmt="xyxy")
                    norm_boxes.append({"raw_bbox": raw_b, "raw_format": "xyxy", "norm_bbox": nb, "text": txt, "label": cat})
                    entities.append({"text": txt, "label": cat, "norm_bbox": nb})

        return self.build_record(
            doc_id=doc_id,
            split=split,
            image_path=img_path,
            ocr_tokens=tokens,
            bounding_boxes=norm_boxes,
            entities=entities,
            ground_truth=parsed_gt.get("gt_parse") or {"raw_meta": parsed_gt.get("meta")},
            original_dims=dims,
        )
