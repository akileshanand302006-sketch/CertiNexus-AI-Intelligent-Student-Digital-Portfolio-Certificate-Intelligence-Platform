"""Adapter for Resume NER (yashpwr/resume-ner-training-data)."""

from __future__ import annotations

import json
from typing import Any, Dict, List

from ml.datasets.adapters.base import BaseCanonicalAdapter


class ResumeNERAdapter(BaseCanonicalAdapter):
    dataset_key = "resume_ner"
    source_name = "yashpwr/resume-ner-training-data"
    source_version = "v1"
    default_license = "mit"
    default_document_type = "resume"

    def adapt(self, row: Dict[str, Any], split: str, idx: int, image_dir: str) -> Dict[str, Any]:
        doc_id = f"resume_ner_{split}_{idx:05d}"
        messages = row.get("messages") or []
        resume_text = ""
        assistant_json: Any = {}

        if isinstance(messages, list):
            for msg in messages:
                if not isinstance(msg, dict):
                    continue
                role = msg.get("role")
                content = msg.get("content", "")
                if role == "user":
                    resume_text = str(content)
                elif role == "assistant":
                    try:
                        assistant_json = json.loads(content) if isinstance(content, str) else content
                    except Exception:
                        assistant_json = {"raw_assistant": str(content)}

        entities: List[Dict[str, Any]] = []
        if isinstance(assistant_json, dict):
            for k, v in assistant_json.items():
                if v:
                    entities.append({"label": k, "value": v})
        elif isinstance(assistant_json, list):
            for item in assistant_json:
                if isinstance(item, dict):
                    entities.append(item)

        tokens = resume_text.split()[:600]
        return self.build_record(
            doc_id=doc_id,
            split=split,
            image_path=None,
            ocr_tokens=tokens,
            entities=entities,
            ground_truth={"resume_text": resume_text, "extracted_entities": assistant_json},
        )
