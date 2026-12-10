"""
CertiNexus AI — Table Structure Normalization (PubTables-1M / PubTabNet / Marksheets)
Normalizes table representations into explicit row/col counts and cell structures.
"""

from __future__ import annotations

import re
from typing import Any, Dict, List


def normalize_table_structure(table_entries: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    normalized: List[Dict[str, Any]] = []
    for t_idx, tbl in enumerate(table_entries or []):
        if not isinstance(tbl, dict):
            continue
        html = tbl.get("html_table") or ("".join(tbl.get("html") or []) if isinstance(tbl.get("html"), list) else "")
        rows = tbl.get("rows")
        cols = tbl.get("cols")
        if rows is None and html:
            rows = len(re.findall(r"<tr\b", str(html), re.IGNORECASE)) or None
        if cols is None and html:
            first_tr = re.search(r"<tr\b[^>]*>(.*?)</tr>", str(html), re.IGNORECASE | re.DOTALL)
            if first_tr:
                cols = len(re.findall(r"<t[dh]\b", first_tr.group(1), re.IGNORECASE)) or None

        normalized.append({
            "table_index": t_idx,
            "rows": rows,
            "cols": cols,
            "cell_count": len(tbl.get("cells") or []),
            "has_otsl": bool(tbl.get("otsl")),
            "has_html": bool(html),
            "raw_preserved": True,
        })
    return normalized
