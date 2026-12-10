"""Adapter for DocLayNet (docling-project/DocLayNet-v1.2)."""

from __future__ import annotations

from typing import Any, Dict, List

from ml.datasets.adapters.base import BaseCanonicalAdapter

DOCLAYNET_LABELS = {
    1: "caption", 2: "footnote", 3: "formula", 4: "list_item",
    5: "page_footer", 6: "page_header", 7: "picture",
    8: "section_header", 9: "table", 10: "text", 11: "title",
}


class DocLayNetAdapter(BaseCanonicalAdapter):
    dataset_key = "doclaynet"
    source_name = "docling-project/DocLayNet-v1.2"
    source_version = "v1.2"
    default_license = "CDLA-Permissive-1.0 / Other"
    default_document_type = "layout_document"

    def adapt(self, row: Dict[str, Any], split: str, idx: int, image_dir: str) -> Dict[str, Any]:
        doc_id = f"doclaynet_{split}_{idx:05d}"
        img_path, dims = self.save_image(row.get("image"), image_dir, doc_id)
        w, h = dims if dims else (None, None)

        raw_bboxes = row.get("bboxes") or []
        raw_cats = row.get("category_id") or []
        layout_blocks: List[Dict[str, Any]] = []
        norm_boxes: List[Dict[str, Any]] = []

        for b, cid in zip(raw_bboxes, raw_cats):
            cid_int = int(cid) if cid is not None else -1
            label = DOCLAYNET_LABELS.get(cid_int, f"cat_{cid_int}")
            nb = self.normalize_bbox(b, w, h, fmt="xywh")
            norm_boxes.append({"raw_bbox": b, "raw_format": "xywh", "norm_bbox": nb, "label": label})
            layout_blocks.append({"block_type": label, "original_category_id": cid_int, "norm_bbox": nb})

        pdf_cells = row.get("pdf_cells") or []
        tokens = [str(c.get("text", "")).strip() for c in pdf_cells if isinstance(c, dict) and c.get("text")][:500]

        return self.build_record(
            doc_id=doc_id,
            split=split,
            image_path=img_path,
            ocr_tokens=tokens,
            bounding_boxes=norm_boxes,
            layout_blocks=layout_blocks,
            ground_truth={"metadata": row.get("metadata"), "layout_block_count": len(layout_blocks)},
            original_dims=dims,
        )
