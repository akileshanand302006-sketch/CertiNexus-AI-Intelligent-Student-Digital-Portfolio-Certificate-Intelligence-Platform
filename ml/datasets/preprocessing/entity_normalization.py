"""
CertiNexus AI — Task-Safe Entity Ontology Normalization
Preserves original labels while normalizing common contact/NER tags without cross-domain fabrication.
"""

from __future__ import annotations

from typing import Any, Dict, List

ENTITY_ALIAS_MAP = {
    "B-HEADER": "SECTION_HEADER",
    "I-HEADER": "SECTION_HEADER",
    "B-QUESTION": "KEY_LABEL",
    "I-QUESTION": "KEY_LABEL",
    "B-ANSWER": "VALUE_TEXT",
    "I-ANSWER": "VALUE_TEXT",
    "COMPANY": "ORGANIZATION",
    "DATE": "DATE",
    "ADDRESS": "LOCATION",
    "TOTAL": "TOTAL_AMOUNT",
    "NAME": "PERSON",
    "SKILLS": "SKILL",
    "DESIGNATION": "JOB_TITLE",
    "DEGREE": "DEGREE",
    "COLLEGE NAME": "INSTITUTION",
}


def normalize_entities(entities: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    out: List[Dict[str, Any]] = []
    for ent in entities or []:
        if not isinstance(ent, dict):
            continue
        orig_lbl = str(ent.get("label") or "").strip()
        canon_lbl = ENTITY_ALIAS_MAP.get(orig_lbl.upper(), orig_lbl.upper())
        out.append({
            **ent,
            "original_label": orig_lbl,
            "canonical_label": canon_lbl,
        })
    return out
