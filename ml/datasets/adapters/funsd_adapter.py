"""Adapter for FUNSD (nielsr/funsd-layoutlmv3)."""

from __future__ import annotations

from typing import Any, Dict, List

from ml.datasets.adapters.base import BaseCanonicalAdapter

FUNSD_TAGS = {
    0: "O", 1: "B-HEADER", 2: "I-HEADER",
    3: "B-QUESTION", 4: "I-QUESTION",
    5: "B-ANSWER", 6: "I-ANSWER",
}


class FUNSDAdapter(BaseCanonicalAdapter):
    dataset_key = "funsd"
    source_name = "nielsr/funsd-layoutlmv3"
    source_version = "layoutlmv3"
    default_license = "Open / Academic Research (FUNSD)"
    default_document_type = "form_document"

    def adapt(self, row: Dict[str, Any], split: str, idx: int, image_dir: str) -> Dict[str, Any]:
        doc_id = f"funsd_{split}_{idx:05d}"
        img_path, dims = self.save_image(row.get("image"), image_dir, doc_id)

        tokens = list(row.get("tokens") or [])
        bboxes = list(row.get("bboxes") or [])
        ner_tags = list(row.get("ner_tags") or [])

        norm_boxes: List[Dict[str, Any]] = []
        entities: List[Dict[str, Any]] = []
        for tok, box, tag in zip(tokens, bboxes, ner_tags):
            nb = self.normalize_bbox(box, fmt="1000")
            lbl = FUNSD_TAGS.get(int(tag), str(tag)) if isinstance(tag, (int, float)) else str(tag)
            norm_boxes.append({"raw_bbox": box, "raw_format": "0_to_1000", "norm_bbox": nb, "text": tok, "label": lbl})
            if lbl != "O":
                entities.append({"text": tok, "label": lbl, "norm_bbox": nb})

        return self.build_record(
            doc_id=doc_id,
            split=split,
            image_path=img_path,
            ocr_tokens=tokens,
            bounding_boxes=norm_boxes,
            entities=entities,
            ground_truth={"original_id": row.get("id"), "token_count": len(tokens)},
            original_dims=dims,
        )
