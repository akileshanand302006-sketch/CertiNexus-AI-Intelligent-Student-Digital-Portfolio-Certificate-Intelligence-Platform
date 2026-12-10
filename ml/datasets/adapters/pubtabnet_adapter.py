"""Adapter for PubTabNet HTML (apoidea/pubtabnet-html)."""

from __future__ import annotations

from typing import Any, Dict

from ml.datasets.adapters.base import BaseCanonicalAdapter


class PubTabNetAdapter(BaseCanonicalAdapter):
    dataset_key = "pubtabnet"
    source_name = "apoidea/pubtabnet-html"
    source_version = "1.0"
    default_license = "cdla-permissive-1.0"
    default_document_type = "table_structure"

    def adapt(self, row: Dict[str, Any], split: str, idx: int, image_dir: str) -> Dict[str, Any]:
        doc_id = f"pubtabnet_{split}_{idx:05d}"
        img_path, dims = self.save_image(row.get("image"), image_dir, doc_id)

        return self.build_record(
            doc_id=doc_id,
            split=split,
            image_path=img_path,
            table_structure=[{
                "imgid": row.get("imgid"),
                "html": row.get("html"),
                "html_table": row.get("html_table"),
            }],
            ground_truth={"html_table": row.get("html_table"), "html": row.get("html")},
            original_dims=dims,
        )
