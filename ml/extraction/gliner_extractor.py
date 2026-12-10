"""
CertiNexus AI — GLiNER Zero-Shot / Fine-Tunable Entity Extraction Adapter

Evaluates and runs `urchade/gliner_multi-v2.1` with document-specific entity
schemas (especially resumes and certificates), cleanly falling back if the
model is not yet cached locally or offline.
IMPORTANT: GLiNER output must NEVER override structured table extraction.
"""

from __future__ import annotations

import logging
from typing import Any, Dict, List, Optional

logger = logging.getLogger("certinexus.gliner")


DOCUMENT_ENTITY_LABELS: Dict[str, List[str]] = {
    "resume": [
        "PERSON", "EMAIL", "PHONE", "LOCATION", "ORGANIZATION", "UNIVERSITY",
        "DEGREE", "CGPA", "PERCENTAGE", "SKILL", "PROGRAMMING_LANGUAGE",
        "FRAMEWORK", "DATABASE", "PROJECT", "CERTIFICATION", "JOB_TITLE",
        "EXPERIENCE_DURATION", "DATE", "ACHIEVEMENT",
    ],
    "marksheet": [
        "PERSON", "UNIVERSITY", "ORGANIZATION", "DEGREE", "DATE", "CGPA", "PERCENTAGE",
    ],
    "certificate": [
        "PERSON", "ORGANIZATION", "UNIVERSITY", "CERTIFICATION", "SKILL",
        "DATE", "EXPERIENCE_DURATION", "ACHIEVEMENT",
    ],
    "internship": [
        "PERSON", "ORGANIZATION", "JOB_TITLE", "PROJECT", "SKILL",
        "EXPERIENCE_DURATION", "DATE", "LOCATION",
    ],
    "unknown": [
        "PERSON", "ORGANIZATION", "DATE", "LOCATION", "EMAIL", "PHONE",
    ],
}


class GLiNEREntityExtractor:
    """Wrapper for `urchade/gliner_multi-v2.1` with safe offline fallback."""

    MODEL_ID = "urchade/gliner_multi-v2.1"

    def __init__(self, model_id: Optional[str] = None, threshold: float = 0.35, local_files_only: bool = True):
        self.model_id = model_id or self.MODEL_ID
        self.threshold = threshold
        self.local_files_only = local_files_only
        self._model = None
        self._available: Optional[bool] = None

    def load(self) -> bool:
        if self._available is not None:
            return self._available
        try:
            from gliner import GLiNER
            self._model = GLiNER.from_pretrained(self.model_id, local_files_only=self.local_files_only)
            self._available = True
            return True
        except Exception as e:
            logger.info("GLiNER model '%s' not cached locally (%s). Rule NER fallback active.", self.model_id, e)
            self._available = False
            return False

    def extract_entities(
        self,
        text: str,
        doc_family: str = "resume",
        custom_labels: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        """
        Extract entities using GLiNER when available; otherwise return structured
        metadata indicating fallback to RuleBasedNER.
        """
        if not text or not text.strip():
            return {"backend": "none", "entities": [], "by_label": {}}

        labels = custom_labels or DOCUMENT_ENTITY_LABELS.get(doc_family, DOCUMENT_ENTITY_LABELS["unknown"])

        if self.load() and self._model is not None:
            # Chunk long documents to avoid exceeding transformer token limit
            chunks = [text[i:i + 1500] for i in range(0, min(len(text), 6000), 1500)]
            all_ents: List[Dict[str, Any]] = []
            by_label: Dict[str, List[str]] = {}
            offset = 0
            for ch in chunks:
                preds = self._model.predict_entities(ch, labels, threshold=self.threshold)
                for p in preds:
                    ent_text = str(p.get("text", "")).strip()
                    ent_label = str(p.get("label", "")).upper()
                    score = float(p.get("score", 0.0))
                    if not ent_text:
                        continue
                    all_ents.append({
                        "text": ent_text,
                        "type": ent_label,
                        "start": int(p.get("start", 0)) + offset,
                        "end": int(p.get("end", 0)) + offset,
                        "confidence": round(score, 4),
                        "source": "gliner_multi_v2.1",
                    })
                    by_label.setdefault(ent_label, [])
                    if ent_text not in by_label[ent_label]:
                        by_label[ent_label].append(ent_text)
                offset += len(ch)
            return {"backend": "gliner_multi_v2.1", "entities": all_ents, "by_label": by_label}

        # Fallback to RuleBasedNER mapped to compatible entity types
        from ml.extraction.rule_ner import RuleBasedNER
        ner = RuleBasedNER()
        ner_res = ner.extract(text)
        mapped: List[Dict[str, Any]] = []
        by_label: Dict[str, List[str]] = {}
        type_map = {
            "PERSON_NAME": "PERSON",
            "ORGANIZATION": "ORGANIZATION",
            "EMAIL": "EMAIL",
            "PHONE": "PHONE",
            "DATE": "DATE",
            "SKILL": "SKILL",
            "PROGRAMMING_LANGUAGE": "PROGRAMMING_LANGUAGE",
            "FRAMEWORK": "FRAMEWORK",
            "DEGREE": "DEGREE",
            "DURATION": "EXPERIENCE_DURATION",
        }
        for e in ner_res.entities:
            lbl = type_map.get(e.entity_type, e.entity_type)
            if lbl not in labels and e.entity_type not in labels:
                continue
            d = e.to_dict()
            d["type"] = lbl
            mapped.append(d)
            by_label.setdefault(lbl, [])
            if e.text not in by_label[lbl]:
                by_label[lbl].append(e.text)
        return {"backend": "rule_ner_fallback", "entities": mapped, "by_label": by_label}
