"""Adapter for IIIT-INDIC-HW (deferred/unavailable offline; printed English active)."""

from __future__ import annotations

from typing import Any, Dict

from ml.datasets.adapters.base import BaseCanonicalAdapter


class IndicHandwritingAdapter(BaseCanonicalAdapter):
    dataset_key = "iiit_indic_hw"
    source_name = "https://cvit.iiit.ac.in/research/projects/cvit-projects/iiit-indic-hw-words"
    source_version = "word-v1"
    default_license = "Academic Research (CVIT IIIT Hyderabad)"
    default_document_type = "indic_handwritten_word"

    def adapt(self, row: Dict[str, Any], split: str, idx: int, image_dir: str) -> Dict[str, Any]:
        doc_id = f"indic_hw_{split}_{idx:05d}"
        img_path, dims = self.save_image(row.get("image"), image_dir, doc_id)
        word = str(row.get("text") or row.get("label") or "").strip()
        lang = str(row.get("language") or "indic").strip()
        return self.build_record(
            doc_id=doc_id,
            split=split,
            image_path=img_path,
            ocr_tokens=[word] if word else [],
            ground_truth={"word": word, "language": lang},
            original_dims=dims,
        )
