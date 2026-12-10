"""
CertiNexus AI — Visual Evidence Grounding Helper

Links extracted field values back to the exact `LayoutBlock` / `LayoutWord`
coordinates (`source_page`, `source_bbox`, `source_text`) in the DocumentLayout,
and builds standardized `EvidenceField` envelopes with configurable confidence thresholds.
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional, Tuple


DEFAULT_HIGH_CONF_THRESHOLD = 0.90
DEFAULT_MEDIUM_CONF_THRESHOLD = 0.70


def classify_confidence_tier(
    confidence: float,
    high_threshold: float = DEFAULT_HIGH_CONF_THRESHOLD,
    medium_threshold: float = DEFAULT_MEDIUM_CONF_THRESHOLD,
) -> str:
    if confidence >= high_threshold:
        return "high"
    if confidence >= medium_threshold:
        return "medium"
    return "low"


def ground_value_in_layout(
    value: Any,
    provenance_snippet: Optional[str],
    document_layout: Any,
    fallback_page: int = 1,
) -> Tuple[Optional[int], Optional[List[float]], Optional[str]]:
    """
    Locate the best matching LayoutBlock in `document_layout` for a given
    extracted value or provenance string. Returns `(page_number, norm_bbox, source_text)`.
    """
    if value is None and not provenance_snippet:
        return None, None, None

    if document_layout is None:
        return fallback_page if value is not None else None, None, provenance_snippet

    blocks = getattr(document_layout, "all_blocks", None)
    if not blocks:
        return fallback_page if value is not None else None, None, provenance_snippet

    search_candidates: List[str] = []
    if provenance_snippet:
        search_candidates.append(str(provenance_snippet).strip())
    if isinstance(value, (str, int, float)) and str(value).strip():
        v_str = str(value).strip()
        # Avoid matching masked strings like XXXX-XXXX-1234 literally; match last 4 digits if masked
        if "XXXX" in v_str:
            tail = v_str.split("-")[-1]
            if len(tail) >= 4:
                search_candidates.append(tail)
        else:
            search_candidates.append(v_str)

    if not search_candidates:
        return None, None, None

    best_block = None
    best_score = 0.0

    for cand in search_candidates:
        c_low = re.sub(r"\s+", " ", cand.lower()).strip()
        if len(c_low) < 2:
            continue
        c_tokens = [t for t in re.split(r"\W+", c_low) if len(t) >= 2]

        for blk in blocks:
            b_text = getattr(blk, "text", "") or ""
            b_low = re.sub(r"\s+", " ", b_text.lower()).strip()
            if not b_low:
                continue

            if c_low in b_low:
                score = 1.0 + min(0.5, len(c_low) / max(len(b_low), 1))
                if score > best_score:
                    best_score = score
                    best_block = blk
            elif c_tokens:
                hits = sum(1 for t in c_tokens if t in b_low)
                ratio = hits / len(c_tokens)
                if ratio >= 0.6 and ratio > best_score:
                    best_score = ratio
                    best_block = blk

    if best_block is not None:
        return (
            int(getattr(best_block, "page_number", fallback_page)),
            list(getattr(best_block, "norm_bbox", []) or []),
            str(getattr(best_block, "text", "") or provenance_snippet),
        )

    return fallback_page, None, provenance_snippet or (str(value) if value is not None else None)


def build_evidence_fields(
    fields: Dict[str, Any],
    confidences: Dict[str, float],
    provenance: Dict[str, str],
    document_layout: Any = None,
    extraction_method: str = "layout_aware_extraction",
    pii_fields: Optional[set] = None,
    calculated_fields: Optional[set] = None,
    medium_threshold: float = DEFAULT_MEDIUM_CONF_THRESHOLD,
) -> Dict[str, Dict[str, Any]]:
    """
    Convert flat field dicts into standardized evidence-grounded field maps.
    """
    pii_set = pii_fields or {"aadhaar_number", "pan_number", "dl_number", "phone", "mobile", "account_number", "vid"}
    calc_set = calculated_fields or set()
    grounded: Dict[str, Dict[str, Any]] = {}

    for fname, val in fields.items():
        conf = float(confidences.get(fname, 0.0 if val is None else 0.85))
        prov = provenance.get(fname)
        is_missing = val is None or val == [] or val == ""
        is_pii = fname in pii_set
        is_calc = fname in calc_set

        if is_missing:
            grounded[fname] = {
                "value": None,
                "normalized_value": None,
                "confidence": 0.0,
                "source_page": None,
                "source_bbox": None,
                "source_text": None,
                "extraction_method": extraction_method,
                "review_status": "missing",
                "is_pii": is_pii,
                "is_calculated": is_calc,
            }
            continue

        # Do not attempt bbox grounding on large nested table lists (individual rows carry their own bboxes)
        if isinstance(val, list) and val and isinstance(val[0], dict):
            page_num, bbox, src_txt = 1, None, f"{len(val)} structured rows"
        else:
            page_num, bbox, src_txt = ground_value_in_layout(val, prov, document_layout)

        norm_val = val.strip().lower() if isinstance(val, str) else val
        status = "uncertain" if conf < medium_threshold else "extracted"

        grounded[fname] = {
            "value": val,
            "normalized_value": norm_val,
            "confidence": round(conf, 4),
            "source_page": page_num,
            "source_bbox": bbox,
            "source_text": src_txt,
            "extraction_method": extraction_method,
            "review_status": status,
            "is_pii": is_pii,
            "is_calculated": is_calc,
        }

    return grounded
