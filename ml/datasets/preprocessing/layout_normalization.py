"""
CertiNexus AI — Layout Block Ontology Normalization
Preserves original labels and coordinates while mapping to a unified block taxonomy.
"""

from __future__ import annotations

from typing import Any, Dict, List

CANONICAL_LAYOUT_MAP = {
    "caption": "caption",
    "footnote": "footer",
    "page_footer": "footer",
    "page_header": "header",
    "section_header": "section_header",
    "title": "title",
    "text": "paragraph",
    "paragraph": "paragraph",
    "list": "list",
    "list_item": "list",
    "table": "table",
    "picture": "figure",
    "figure": "figure",
    "formula": "formula",
}


def normalize_layout_blocks(blocks: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    out: List[Dict[str, Any]] = []
    for idx, b in enumerate(blocks or []):
        orig = str(b.get("block_type") or "paragraph").lower().strip()
        out.append({
            **b,
            "order_idx": b.get("order_idx", idx),
            "original_label": orig,
            "canonical_label": CANONICAL_LAYOUT_MAP.get(orig, orig),
        })
    return out
