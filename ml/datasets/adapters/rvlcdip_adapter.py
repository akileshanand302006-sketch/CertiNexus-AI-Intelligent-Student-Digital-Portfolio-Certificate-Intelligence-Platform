"""Adapter for RVL-CDIP Subset (hadasBublil/rvl_cdip-small-200)."""

from __future__ import annotations

from typing import Any, Dict

from ml.datasets.adapters.base import BaseCanonicalAdapter

RVL_CDIP_LABELS = [
    "letter", "form", "email", "handwritten", "advertisement",
    "scientific_report", "scientific_publication", "specification",
    "file_folder", "news_article", "budget", "invoice",
    "presentation", "questionnaire", "resume", "memo",
]


class RVLCDIPAdapter(BaseCanonicalAdapter):
    dataset_key = "rvl_cdip"
    source_name = "hadasBublil/rvl_cdip-small-200"
    source_version = "small-200"
    default_license = "See RVL-CDIP repository terms"
    default_document_type = "rvl_cdip_visual"

    def adapt(self, row: Dict[str, Any], split: str, idx: int, image_dir: str) -> Dict[str, Any]:
        doc_id = f"rvlcdip_{split}_{idx:05d}"
        img_path, dims = self.save_image(row.get("image"), image_dir, doc_id)

        lbl_raw = row.get("label")
        lbl_name = (
            RVL_CDIP_LABELS[int(lbl_raw)]
            if isinstance(lbl_raw, int) and 0 <= lbl_raw < len(RVL_CDIP_LABELS)
            else str(lbl_raw)
        )

        # Keep visual classification label distinctly namespaced from CertiNexus 24 categories
        return self.build_record(
            doc_id=doc_id,
            split=split,
            document_type=f"rvl_cdip:{lbl_name}",
            image_path=img_path,
            ground_truth={"rvl_cdip_label_id": lbl_raw, "rvl_cdip_label": lbl_name},
            original_dims=dims,
        )
