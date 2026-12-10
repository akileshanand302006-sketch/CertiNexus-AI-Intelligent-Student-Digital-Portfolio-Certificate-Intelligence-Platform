"""Adapter for PubLayNet (creative-graphic-design/PubLayNet)."""

from __future__ import annotations

from typing import Any, Dict, List

from ml.datasets.adapters.base import BaseCanonicalAdapter

PUBLAYNET_CATS = {1: "text", 2: "title", 3: "list", 4: "table", 5: "figure"}


class PubLayNetAdapter(BaseCanonicalAdapter):
    dataset_key = "publaynet"
    source_name = "creative-graphic-design/PubLayNet"
    source_version = "1.0"
    default_license = "cdla-permissive-1.0"
    default_document_type = "scientific_layout"

    def adapt(self, row: Dict[str, Any], split: str, idx: int, image_dir: str) -> Dict[str, Any]:
        doc_id = f"publaynet_{split}_{idx:05d}"
        img_path, dims = self.save_image(row.get("image"), image_dir, doc_id)
        w = row.get("width") or (dims[0] if dims else None)
        h = row.get("height") or (dims[1] if dims else None)

        anns = row.get("annotations") or []
        layout_blocks: List[Dict[str, Any]] = []
        norm_boxes: List[Dict[str, Any]] = []
        for a in anns if isinstance(anns, list) else []:
            if not isinstance(a, dict):
                continue
            cid = a.get("category_id")
            label = PUBLAYNET_CATS.get(int(cid), str(cid)) if cid is not None else "region"
            b = a.get("bbox")
            if isinstance(b, list) and len(b) == 4:
                nb = self.normalize_bbox(b, w, h, fmt="xywh")
                norm_boxes.append({"raw_bbox": b, "raw_format": "xywh", "norm_bbox": nb, "label": label})
                layout_blocks.append({"block_type": label, "original_category_id": cid, "norm_bbox": nb})

        return self.build_record(
            doc_id=doc_id,
            split=split,
            image_path=img_path,
            bounding_boxes=norm_boxes,
            layout_blocks=layout_blocks,
            ground_truth={"image_id": row.get("image_id"), "file_name": row.get("file_name")},
            original_dims=dims,
        )
