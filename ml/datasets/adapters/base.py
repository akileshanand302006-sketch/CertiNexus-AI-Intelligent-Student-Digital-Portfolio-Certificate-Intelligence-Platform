"""
CertiNexus AI — Base Canonical Dataset Adapter

Provides shared utilities to convert raw Hugging Face / local rows into the canonical
schema while preserving original coordinates, labels, dimensions, and provenance.
"""

from __future__ import annotations

import os
from typing import Any, Dict, List, Optional, Tuple


class BaseCanonicalAdapter:
    dataset_key: str = "base"
    source_name: str = "unknown"
    source_version: str = "1.0"
    default_license: str = "See repository card"
    default_document_type: str = "document"

    @staticmethod
    def save_image(img: Any, out_dir: str, doc_id: str) -> Tuple[Optional[str], Optional[Tuple[int, int]]]:
        """Save PIL image cleanly and return (path, (width, height))."""
        if img is None or not hasattr(img, "save"):
            return None, None
        os.makedirs(out_dir, exist_ok=True)
        out_path = os.path.join(out_dir, f"{doc_id}.png")
        try:
            rgb = img.convert("RGB") if img.mode not in ("RGB", "L") else img
            rgb.save(out_path, format="PNG", optimize=True)
            return out_path, rgb.size
        except Exception:
            return None, None

    @staticmethod
    def normalize_bbox(
        bbox: List[Any],
        width: Optional[float] = None,
        height: Optional[float] = None,
        fmt: str = "xyxy",
    ) -> List[float]:
        """Convert xyxy / xywh / 0..1000 bboxes into [0..1] normalized xyxy."""
        if not isinstance(bbox, (list, tuple)) or len(bbox) < 4:
            return [0.0, 0.0, 0.0, 0.0]
        x0, y0, x1, y1 = [float(v) for v in bbox[:4]]
        if fmt == "xywh":
            x1 = x0 + x1
            y1 = y0 + y1
        elif fmt == "1000":
            return [
                round(max(0.0, min(1.0, x0 / 1000.0)), 4),
                round(max(0.0, min(1.0, y0 / 1000.0)), 4),
                round(max(0.0, min(1.0, x1 / 1000.0)), 4),
                round(max(0.0, min(1.0, y1 / 1000.0)), 4),
            ]
        if width and height and width > 0 and height > 0 and (x1 > 1.05 or y1 > 1.05):
            return [
                round(max(0.0, min(1.0, x0 / width)), 4),
                round(max(0.0, min(1.0, y0 / height)), 4),
                round(max(0.0, min(1.0, x1 / width)), 4),
                round(max(0.0, min(1.0, y1 / height)), 4),
            ]
        return [round(v, 4) for v in (x0, y0, x1, y1)]

    def build_record(
        self,
        doc_id: str,
        split: str,
        document_type: Optional[str] = None,
        image_path: Optional[str] = None,
        page_number: int = 1,
        ocr_tokens: Optional[List[str]] = None,
        bounding_boxes: Optional[List[Dict[str, Any]]] = None,
        layout_blocks: Optional[List[Dict[str, Any]]] = None,
        table_structure: Optional[List[Dict[str, Any]]] = None,
        entities: Optional[List[Dict[str, Any]]] = None,
        relationships: Optional[List[Dict[str, Any]]] = None,
        ground_truth: Optional[Dict[str, Any]] = None,
        template_id: Optional[str] = None,
        license_str: Optional[str] = None,
        original_dims: Optional[Tuple[int, int]] = None,
    ) -> Dict[str, Any]:
        return {
            "document_id": doc_id,
            "source_dataset": self.source_name,
            "source_version": self.source_version,
            "license": license_str or self.default_license,
            "split": split,
            "document_type": document_type or self.default_document_type,
            "image_path": image_path,
            "page_number": page_number,
            "image_size": {"width": original_dims[0], "height": original_dims[1]} if original_dims else None,
            "ocr_tokens": ocr_tokens or [],
            "bounding_boxes": bounding_boxes or [],
            "layout_blocks": layout_blocks or [],
            "table_structure": table_structure or [],
            "entities": entities or [],
            "relationships": relationships or [],
            "ground_truth": ground_truth or {},
            "template_id": template_id,
        }

    def adapt(self, row: Dict[str, Any], split: str, idx: int, image_dir: str) -> Dict[str, Any]:
        raise NotImplementedError
