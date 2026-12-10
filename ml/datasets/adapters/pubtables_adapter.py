"""Adapter for PubTables-1M OTSL (docling-project/PubTables-1M_OTSL-v1.1)."""

from __future__ import annotations

from typing import Any, Dict

from ml.datasets.adapters.base import BaseCanonicalAdapter


class PubTablesAdapter(BaseCanonicalAdapter):
    dataset_key = "pubtables_1m"
    source_name = "docling-project/PubTables-1M_OTSL-v1.1"
    source_version = "v1.1"
    default_license = "cdla-permissive-2.0 / other"
    default_document_type = "table_structure"

    def adapt(self, row: Dict[str, Any], split: str, idx: int, image_dir: str) -> Dict[str, Any]:
        doc_id = f"pubtables_{split}_{idx:05d}"
        img_path, dims = self.save_image(row.get("image"), image_dir, doc_id)
        w, h = dims if dims else (None, None)

        table_bbox = row.get("table_bbox")
        norm_boxes = []
        if isinstance(table_bbox, list) and len(table_bbox) == 4:
            norm_boxes.append({
                "raw_bbox": table_bbox,
                "raw_format": "xyxy",
                "norm_bbox": self.normalize_bbox(table_bbox, w, h, fmt="xyxy"),
                "label": "table",
            })

        cells = row.get("cells") or []
        html_tokens = row.get("html") or []
        otsl_tokens = row.get("otsl") or []

        return self.build_record(
            doc_id=doc_id,
            split=split,
            image_path=img_path,
            bounding_boxes=norm_boxes,
            table_structure=[{
                "rows": row.get("rows"),
                "cols": row.get("cols"),
                "cells": cells if isinstance(cells, list) else [],
                "otsl": otsl_tokens if isinstance(otsl_tokens, list) else [],
                "html": html_tokens if isinstance(html_tokens, list) else [],
            }],
            ground_truth={
                "filename": row.get("filename"),
                "rows": row.get("rows"),
                "cols": row.get("cols"),
                "html_with_text": row.get("html_with_text"),
            },
            original_dims=dims,
        )
