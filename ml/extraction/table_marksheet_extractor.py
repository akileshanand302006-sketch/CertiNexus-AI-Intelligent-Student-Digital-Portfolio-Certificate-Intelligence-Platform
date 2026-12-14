"""
CertiNexus AI — Layout-Aware Marksheet & Transcript Extractor

Extracts student, institution, examination, and subject-level academic records
using reconstructed layout tables (`ExtractedTable`) and reading-order blocks.
Zero fabrication: missing fields return `None` (`null`), never hardcoded defaults.
Never assumes university grading scales or silently overwrites printed GPA/marks.
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional, Tuple


class LayoutMarksheetExtractor:
    """
    Extracts structured marksheet and transcript data from `DocumentLayout`
    (tables + reading-order blocks) with text fallback only for non-tabular header fields.
    """

    HEADER_SYNONYMS: Dict[str, List[str]] = {
        "subject_code": ["code", "sub code", "subject code", "course code", "paper code", "sub.code"],
        "subject_name": ["subject", "subject name", "course", "course name", "course title", "paper", "title"],
        "credits": ["cr", "credit", "credits", "cred"],
        "internal_marks": ["cia", "int", "internal", "ia", "sessional", "theory int"],
        "external_marks": ["ese", "ext", "external", "ea", "university", "end sem"],
        "total_marks": ["tot", "total", "marks obtained", "obtained", "marks", "score"],
        "maximum_marks": ["max", "max marks", "maximum", "out of"],
        "grade": ["gr", "grade", "letter grade"],
        "grade_points": ["gp", "grade point", "grade points", "cp", "credit point"],
        "result": ["res", "result", "status", "pass/fail", "p/f", "outcome"],
    }

    @staticmethod
    def _to_float(val: str) -> Optional[float]:
        if not val:
            return None
        cleaned = re.sub(r"[^\d.]", "", str(val).strip())
        if not cleaned or cleaned.count(".") > 1:
            return None
        try:
            return float(cleaned)
        except ValueError:
            return None

    @classmethod
    def _map_table_columns(cls, headers: List[str]) -> Dict[int, str]:
        """Map table column indices to canonical marksheet field names."""
        col_map: Dict[int, str] = {}
        used_fields = set()
        for idx, h in enumerate(headers):
            h_norm = re.sub(r"[^a-z0-9/\s.]", " ", (h or "").lower()).strip()
            if not h_norm:
                continue
            best_field = None
            best_score = 0
            for field_name, syns in cls.HEADER_SYNONYMS.items():
                if field_name in used_fields:
                    continue
                for s in syns:
                    if h_norm == s:
                        score = 100 + len(s)
                    elif s in h_norm:
                        score = 50 + len(s)
                    else:
                        score = 0
                    if score > best_score:
                        best_score = score
                        best_field = field_name
            if best_field and best_score >= 50:
                col_map[idx] = best_field
                used_fields.add(best_field)
        return col_map

    @classmethod
    def _parse_subjects_from_tables(cls, tables: List[Any]) -> Tuple[List[Dict[str, Any]], List[str]]:
        """Extract structured subject rows from `ExtractedTable` objects."""
        subjects: List[Dict[str, Any]] = []
        warnings: List[str] = []

        for tbl in tables:
            headers = tbl.get("headers", []) if isinstance(tbl, dict) else getattr(tbl, "headers", [])
            rows = tbl.get("rows", []) if isinstance(tbl, dict) else getattr(tbl, "rows", [])
            cells = tbl.get("cells", []) if isinstance(tbl, dict) else getattr(tbl, "cells", [])
            page_num = tbl.get("page_number", 1) if isinstance(tbl, dict) else getattr(tbl, "page_number", 1)
            tbl_bbox = tbl.get("norm_bbox") if isinstance(tbl, dict) else getattr(tbl, "norm_bbox", None)

            col_map = cls._map_table_columns(headers)
            if not col_map or ("subject_name" not in col_map.values() and "subject_code" not in col_map.values()):
                # Check if first data row is actually the header
                if rows:
                    alt_map = cls._map_table_columns(rows[0])
                    if alt_map and ("subject_name" in alt_map.values() or "subject_code" in alt_map.values()):
                        col_map = alt_map
                        rows = rows[1:]
                if not col_map or ("subject_name" not in col_map.values() and "subject_code" not in col_map.values()):
                    continue

            # Index cell bboxes by (row_idx, col_idx)
            cell_bbox_map: Dict[Tuple[int, int], List[float]] = {}
            for c in cells:
                r_i = c.get("row", 0) if isinstance(c, dict) else getattr(c, "row", 0)
                c_i = c.get("col", 0) if isinstance(c, dict) else getattr(c, "col", 0)
                nb = c.get("norm_bbox") if isinstance(c, dict) else getattr(c, "norm_bbox", None)
                if nb:
                    cell_bbox_map[(r_i, c_i)] = nb

            for r_offset, row in enumerate(rows):
                if not row or all(not str(x).strip() for x in row):
                    continue
                row_joined = " ".join(str(x) for x in row).strip()
                # Skip summary/footer rows inside the table
                if re.match(r"^(?:total|grand\s*total|sgpa|cgpa|aggregate|result)\b", row_joined, re.IGNORECASE):
                    continue

                entry: Dict[str, Any] = {
                    "subject_code": None,
                    "subject_name": None,
                    "credits": None,
                    "internal_marks": None,
                    "external_marks": None,
                    "total_marks": None,
                    "maximum_marks": None,
                    "grade": None,
                    "grade_points": None,
                    "result": None,
                    "pass_fail_status": None,
                    "printed_raw": row_joined,
                    "arithmetic_valid": None,
                    "source_page": page_num,
                    "source_bbox": tbl_bbox,
                    "confidence": 0.92,
                }

                row_bboxes: List[List[float]] = []
                for c_idx, field_name in col_map.items():
                    if c_idx >= len(row):
                        continue
                    raw_val = str(row[c_idx]).strip()
                    if not raw_val or raw_val in ("-", "--", "NA", "N/A"):
                        continue
                    if (r_offset + 1, c_idx) in cell_bbox_map:
                        row_bboxes.append(cell_bbox_map[(r_offset + 1, c_idx)])

                    if field_name in ("credits", "internal_marks", "external_marks", "total_marks", "maximum_marks", "grade_points"):
                        entry[field_name] = cls._to_float(raw_val)
                    elif field_name == "result":
                        up = raw_val.upper()
                        if up in ("P", "PASS", "PASSED"):
                            entry["result"] = "PASS"
                            entry["pass_fail_status"] = "PASS"
                        elif up in ("F", "FAIL", "FAILED", "RA", "AB", "REAPPEAR"):
                            entry["result"] = up
                            entry["pass_fail_status"] = "FAIL"
                        else:
                            entry["result"] = raw_val
                    else:
                        entry[field_name] = raw_val

                if row_bboxes:
                    entry["source_bbox"] = [
                        min(b[0] for b in row_bboxes),
                        min(b[1] for b in row_bboxes),
                        max(b[2] for b in row_bboxes),
                        max(b[3] for b in row_bboxes),
                    ]

                # Validate arithmetic ONLY when internal, external, and total are all present
                if (
                    entry["internal_marks"] is not None
                    and entry["external_marks"] is not None
                    and entry["total_marks"] is not None
                ):
                    expected = entry["internal_marks"] + entry["external_marks"]
                    is_ok = abs(expected - entry["total_marks"]) <= 0.5
                    entry["arithmetic_valid"] = is_ok
                    if not is_ok:
                        warnings.append(
                            f"Arithmetic discrepancy for '{entry.get('subject_name') or entry.get('subject_code')}': "
                            f"internal ({entry['internal_marks']}) + external ({entry['external_marks']}) != total ({entry['total_marks']})."
                        )

                if entry["subject_name"] or entry["subject_code"]:
                    subjects.append(entry)

        return subjects, warnings

    @classmethod
    def _parse_subjects_from_layout_rows(cls, blocks: List[Any]) -> List[Dict[str, Any]]:
        """
        Fallback row-level parser operating on reading-order LayoutBlocks
        when a borderless table wasn't grouped by find_tables().
        Never matches fabricated defaults.
        """
        subjects: List[Dict[str, Any]] = []
        row_pat = re.compile(
            r"^(?P<code>[0-9]{2}[A-Z]{2,5}[0-9]{2,4}|[A-Z]{2,5}[0-9]{3,5})\s+"
            r"(?P<name>[A-Za-z0-9&\-\(\)/\s]{3,70}?)\s+"
            r"(?P<nums>(?:\d{1,3}(?:\.\d+)?\s+){0,4})"
            r"(?P<grade>[A-FSO][+\-]?|O|AB|RA)?\s*"
            r"(?P<res>PASS|FAIL|P|F|RA|AB)?$",
            re.IGNORECASE,
        )
        for blk in blocks:
            txt = (blk.get("text", "") if isinstance(blk, dict) else getattr(blk, "text", "")).strip()
            if not txt:
                continue
            m = row_pat.match(txt)
            if not m:
                continue
            nums = [float(x) for x in m.group("nums").split() if x]
            page_num = blk.get("page_number", 1) if isinstance(blk, dict) else getattr(blk, "page_number", 1)
            nb = blk.get("norm_bbox") if isinstance(blk, dict) else getattr(blk, "norm_bbox", None)
            grade = m.group("grade").upper() if m.group("grade") else None
            res = m.group("res").upper() if m.group("res") else None
            if res == "P":
                res = "PASS"
            elif res == "F":
                res = "FAIL"

            internal = external = total = credits = None
            if len(nums) == 4:
                credits, internal, external, total = nums
            elif len(nums) == 3:
                internal, external, total = nums
            elif len(nums) == 2:
                credits, total = nums
            elif len(nums) == 1:
                total = nums[0]

            subjects.append({
                "subject_code": m.group("code").upper(),
                "subject_name": re.sub(r"\s+", " ", m.group("name")).strip(),
                "credits": credits,
                "internal_marks": internal,
                "external_marks": external,
                "total_marks": total,
                "maximum_marks": None,
                "grade": grade,
                "grade_points": None,
                "result": res,
                "pass_fail_status": "PASS" if res == "PASS" else ("FAIL" if res in ("FAIL", "RA", "AB") else None),
                "printed_raw": txt,
                "arithmetic_valid": (abs((internal + external) - total) <= 0.5) if (internal is not None and external is not None and total is not None) else None,
                "source_page": page_num,
                "source_bbox": nb,
                "confidence": 0.85,
            })
        return subjects

    @staticmethod
    def _clean_person_name(raw: Optional[str]) -> Optional[str]:
        if not raw:
            return None
        s = re.sub(r"[^A-Za-z\s.]", "", raw).strip()
        s = re.sub(r"\s+", " ", s)
        parts = [p for p in s.split() if p]
        if not parts or len(parts) > 5:
            return None
        cleaned = " ".join(p.capitalize() if len(p) > 2 else p.upper() for p in parts)
        noise = ("university", "institute", "college", "board", "session", "marksheet", "examination", "register", "roll")
        if any(n in cleaned.lower() for n in noise):
            return None
        return cleaned

    def extract(self, text: str, document_layout: Any = None, filename: str = "") -> Dict[str, Any]:
        fields: Dict[str, Any] = {}
        confidences: Dict[str, float] = {}
        provenance: Dict[str, str] = {}
        warnings: List[str] = []

        t = (getattr(document_layout, "reading_order_text", None) or text or "").strip()
        tables = getattr(document_layout, "all_tables", []) if document_layout is not None else []
        blocks = getattr(document_layout, "all_blocks", []) if document_layout is not None else []

        # 1. Student Name
        cand_name = None
        m_name = re.search(
            r"(?:(?:Student\s*Name|Candidate\s*Name|Name\s*of\s*(?:the\s*)?Candidate)\s*[:\-]?\s*|Name\s*[:\-]\s*)([A-Za-z\s.]{2,60}?)(?=\s+(?:Roll|Reg|Register|DOB|Sem|Branch|Course|\n|$))",
            t,
            re.IGNORECASE,
        )
        if m_name:
            cand_name = self._clean_person_name(m_name.group(1))
            if cand_name:
                provenance["student_name"] = m_name.group(0)
        fields["student_name"] = cand_name
        fields["recipient_name"] = cand_name
        confidences["student_name"] = 0.93 if cand_name else 0.0
        confidences["recipient_name"] = confidences["student_name"]

        # 2. Register / Roll Number
        reg_no = None
        m_reg = re.search(
            r"(?:Register\s*(?:No\.?|Number)|Registration\s*(?:No\.?|Number)|Reg\.?\s*No\.?|PRN)\s*[:\-]?\s*([A-Z0-9][A-Z0-9/_-]{4,20})",
            t,
            re.IGNORECASE,
        )
        if m_reg and any(c.isdigit() for c in m_reg.group(1)):
            reg_no = m_reg.group(1).strip()
            provenance["register_number"] = m_reg.group(0)

        roll_no = None
        m_roll = re.search(r"(?:Roll\s*(?:No\.?|Number))\s*[:\-]?\s*([A-Z0-9][A-Z0-9/_-]{3,20})", t, re.IGNORECASE)
        if m_roll and any(c.isdigit() for c in m_roll.group(1)):
            roll_no = m_roll.group(1).strip()
            provenance["roll_number"] = m_roll.group(0)

        fields["register_number"] = reg_no
        fields["roll_number"] = roll_no or reg_no
        confidences["register_number"] = 0.94 if reg_no else 0.0
        confidences["roll_number"] = 0.94 if fields["roll_number"] else 0.0

        # 3. University / Institution
        inst = None
        m_univ = re.search(
            r"\b([A-Za-z\s,&.\-]+?(?:University|Institute\s+of\s+Technology|College\s+of\s+(?:Engineering|Technology|Arts|Science)|Board\s+of\s+[A-Za-z\s]+Examinations?))\b",
            t,
            re.IGNORECASE,
        )
        if m_univ:
            cand_inst = re.sub(r"\s+", " ", m_univ.group(1)).strip(" ,.-")
            if 5 <= len(cand_inst) <= 100:
                inst = cand_inst.title()
                provenance["institution"] = m_univ.group(0)
        fields["university_board"] = inst
        fields["institution"] = inst
        fields["issuing_authority"] = inst
        confidences["institution"] = 0.90 if inst else 0.0
        confidences["university_board"] = confidences["institution"]

        # 4. Degree / Program & Department
        m_deg = re.search(
            r"(?:Programme|Program|Degree|Course)\s*[:\-]\s*([A-Za-z0-9.\s,&\-()]{3,80}?)(?=\n|Semester|Branch|Session|$)",
            t,
            re.IGNORECASE,
        )
        deg = m_deg.group(1).strip() if m_deg else None
        if not deg:
            m_deg2 = re.search(
                r"\b(B\.?Tech|B\.?E\.?|M\.?Sc\.?|M\.?Tech|MCA|MBA|BCA|B\.?Sc|Bachelor\s+of\s+[A-Za-z\s]+|Master\s+of\s+[A-Za-z\s]+)\b",
                t,
                re.IGNORECASE,
            )
            if m_deg2:
                deg = m_deg2.group(0).strip()
        fields["degree_program"] = deg
        fields["degree_course"] = deg
        confidences["degree_program"] = 0.88 if deg else 0.0

        m_dept = re.search(r"(?:Department|Branch)\s*[:\-]\s*([A-Za-z\s&,\-]{3,70}?)(?=\n|Semester|Academic|$)", t, re.IGNORECASE)
        fields["department"] = m_dept.group(1).strip() if m_dept else None
        confidences["department"] = 0.86 if fields["department"] else 0.0

        # 5. Semester / Academic Year / Exam Name & Date
        m_sem = re.search(
            r"\b(?:Semester|Sem)\s*[:\-]?\s*([IVX]{1,4}|[1-8]|First|Second|Third|Fourth|Fifth|Sixth|Seventh|Eighth)\b"
            r"|\b((?:First|Second|Third|Fourth|Fifth|Sixth|Seventh|Eighth|[IVX]{1,4}|[1-8])\s*Semester)\b",
            t,
            re.IGNORECASE,
        )
        sem_val = None
        if m_sem:
            sem_val = (m_sem.group(1) or m_sem.group(2) or "").strip()
            provenance["semester"] = m_sem.group(0)
        fields["semester"] = sem_val
        confidences["semester"] = 0.90 if sem_val else 0.0

        m_ay = re.search(r"(?:Academic\s*Year|Session)\s*[:\-]?\s*(20\d{2}\s*[-–/]\s*(?:20)?\d{2})", t, re.IGNORECASE)
        fields["academic_year"] = m_ay.group(1).strip() if m_ay else None
        confidences["academic_year"] = 0.88 if fields["academic_year"] else 0.0

        m_exam = re.search(
            r"(?:Examination|Exam)\s*[:\-]?\s*([A-Za-z0-9\s\-/]+?(?:20\d{2}))",
            t,
            re.IGNORECASE,
        )
        fields["examination_name"] = m_exam.group(1).strip() if m_exam else None
        confidences["examination_name"] = 0.85 if fields["examination_name"] else 0.0

        m_date = re.search(
            r"(?:Declaration\s*Date|Date\s*of\s*Issue|Issue\s*Date|Published\s*on|Date)\s*[:\-]?\s*([0-3]?\d[./-][0-1]?\d[./-]20\d{2})",
            t,
            re.IGNORECASE,
        )
        fields["declaration_date"] = m_date.group(1) if m_date else None
        fields["issue_date"] = fields["declaration_date"]
        confidences["issue_date"] = 0.90 if fields["issue_date"] else 0.0

        # 6. Structured Subjects Table Extraction (NEVER flattened to regex alone when tables exist)
        subjects, tbl_warnings = self._parse_subjects_from_tables(tables)
        warnings.extend(tbl_warnings)
        if not subjects and blocks:
            subjects = self._parse_subjects_from_layout_rows(blocks)

        fields["subjects"] = subjects
        confidences["subjects"] = 0.93 if subjects else 0.0

        # 6b. Trained FUNSD+CORD Spatial/LayoutLMv3 KIE Enrichment (fills missed KV & borderless rows)
        try:
            from ml.extraction.spatial_kie import enrich_marksheet_with_kie

            enrich_marksheet_with_kie(
                fields=fields,
                confidences=confidences,
                provenance=provenance,
                warnings=warnings,
                document_layout=document_layout,
                clean_name_fn=self._clean_person_name,
            )
        except Exception:
            pass

        # 7. Printed SGPA / CGPA / Percentage / Total Credits / Result (distinguish printed vs missing)
        m_sgpa = re.search(r"\bSGPA\b\s*[:=\-]?\s*(\d{1,2}\.\d{1,2})\b", t, re.IGNORECASE)
        m_cgpa = re.search(r"\bCGPA\b\s*[:=\-]?\s*(\d{1,2}\.\d{1,2})\b", t, re.IGNORECASE)
        m_pct = re.search(r"(?:Percentage|Aggregate|%)\s*[:=\-]?\s*(\d{1,3}(?:\.\d{1,2})?)\s*%?", t, re.IGNORECASE)
        m_tcred = re.search(r"(?:Total\s*Credits|Credits\s*Earned)\s*[:=\-]?\s*(\d{1,3}(?:\.\d+)?)", t, re.IGNORECASE)
        m_res = re.search(r"(?:Result|Outcome)\s*[:\-]?\s*\b(PASS|PASSED|FAIL|FAILED|FIRST\s*CLASS(?:\s*WITH\s*DISTINCTION)?|DISTINCTION|PROMOTED|RA)\b", t, re.IGNORECASE)

        fields["sgpa"] = float(m_sgpa.group(1)) if m_sgpa else None
        fields["cgpa"] = float(m_cgpa.group(1)) if m_cgpa else None
        fields["percentage"] = float(m_pct.group(1)) if m_pct else None
        fields["total_credits"] = float(m_tcred.group(1)) if m_tcred else None
        fields["result_status"] = m_res.group(1).upper() if m_res else None

        confidences["sgpa"] = 0.95 if fields["sgpa"] is not None else 0.0
        confidences["cgpa"] = 0.95 if fields["cgpa"] is not None else 0.0
        confidences["percentage"] = 0.90 if fields["percentage"] is not None else 0.0
        confidences["total_credits"] = 0.90 if fields["total_credits"] is not None else 0.0
        confidences["result_status"] = 0.92 if fields["result_status"] is not None else 0.0

        # Compact legacy summary string only from printed fields (never fabricated)
        summary_parts = []
        if fields["cgpa"] is not None:
            summary_parts.append(f"CGPA: {fields['cgpa']}")
        if fields["sgpa"] is not None:
            summary_parts.append(f"SGPA: {fields['sgpa']}")
        if fields["percentage"] is not None:
            summary_parts.append(f"{fields['percentage']}%")
        fields["sgpa_cgpa"] = " | ".join(summary_parts) if summary_parts else None
        confidences["sgpa_cgpa"] = 0.94 if fields["sgpa_cgpa"] else 0.0

        # Skills mapped from subject names ONLY when explicitly present
        from ml.extraction.skills import SkillDatabase
        skill_db = SkillDatabase()
        subj_blob = " ".join((s.get("subject_name") or "") for s in subjects)
        detected_skills = [s.text for s in skill_db.extract_skills(subj_blob)] if subj_blob else []
        subj_low = subj_blob.lower()
        subj_skill_aliases = [
            ("database management", "Database Management Systems (DBMS)"),
            ("dbms", "Database Management Systems (DBMS)"),
            ("algorithms", "Data Structures & Algorithms"),
            ("data structures", "Data Structures & Algorithms"),
            ("operating system", "Operating Systems"),
            ("computer networks", "Computer Networks"),
            ("machine learning", "Machine Learning"),
            ("software engineering", "Software Engineering"),
            ("artificial intelligence", "Artificial Intelligence"),
        ]
        for kw, canonical_sk in subj_skill_aliases:
            if kw in subj_low and canonical_sk not in detected_skills:
                detected_skills.append(canonical_sk)
        fields["technical_skills"] = list(dict.fromkeys(detected_skills))
        confidences["technical_skills"] = 0.85 if detected_skills else 0.0

        if not subjects:
            warnings.append("No structured subject table rows detected; manual review recommended.")

        return {
            "fields": fields,
            "confidences": confidences,
            "provenance": provenance,
            "warnings": warnings,
        }
