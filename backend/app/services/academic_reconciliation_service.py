"""
CertiNexus AI — Academic Trajectory & Arrear/Supplementary Reconciliation Service

Maintains a longitudinal semester-by-semester academic record across uploaded
marksheets, semester results, and transcripts:
- Normalizes semester numbers while preserving original university labels
- Preserves all historical attempts (never overwrites failed/arrear attempts)
- Matches subjects across marksheets by `subject_code` (or normalized subject name)
- Tracks supplementary / arrear clearances and builds a chronological timeline
- Never assumes university GPA/grade-point conversion rules
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional, Tuple


ROMAN_MAP = {
    "i": 1, "first": 1, "1": 1, "1st": 1,
    "ii": 2, "second": 2, "2": 2, "2nd": 2,
    "iii": 3, "third": 3, "3": 3, "3rd": 3,
    "iv": 4, "fourth": 4, "4": 4, "4th": 4,
    "v": 5, "fifth": 5, "5": 5, "5th": 5,
    "vi": 6, "sixth": 6, "6": 6, "6th": 6,
    "vii": 7, "seventh": 7, "7": 7, "7th": 7,
    "viii": 8, "eighth": 8, "8": 8, "8th": 8,
}


def normalize_semester(raw_sem: Optional[str]) -> Tuple[Optional[int], str]:
    """Return `(numeric_semester, original_label)` without losing original formatting."""
    if not raw_sem:
        return None, "Unspecified Semester"
    s = str(raw_sem).strip()
    s_low = s.lower()
    for token, num in ROMAN_MAP.items():
        if re.search(rf"\b{re.escape(token)}\b", s_low):
            return num, s
    m_digit = re.search(r"\b([1-9]|10)\b", s_low)
    if m_digit:
        return int(m_digit.group(1)), s
    return None, s


def _is_pass(result_str: Optional[str]) -> Optional[bool]:
    if not result_str:
        return None
    up = str(result_str).strip().upper()
    if any(k in up for k in ("PASS", "PASSED", "FIRST CLASS", "DISTINCTION", "CLEARED")) or up == "P":
        return True
    if any(k in up for k in ("FAIL", "FAILED", "RA", "REAPPEAR", "ARREAR", "ABSENT", "AB")) or up == "F":
        return False
    return None


def build_academic_trajectory(certificates: List[Any]) -> Dict[str, Any]:
    """
    Reconcile all marksheets, semester results, and transcripts for a user
    into a longitudinal academic trajectory with full attempt history.
    """
    marksheet_docs = []
    for c in certificates:
        dt = (getattr(c, "document_type", None) or "").lower()
        cat = (getattr(c, "category", None) or "").lower()
        if dt in ("marksheet", "academic_marksheet", "semester_result", "transcript") or "marksheet" in cat or "transcript" in cat:
            marksheet_docs.append(c)

    # Sort chronologically by created_at / issue_date so attempts are ordered accurately
    def _sort_key(c):
        dt = getattr(c, "created_at", None)
        return str(dt or getattr(c, "issue_date", "") or "")

    marksheet_docs.sort(key=_sort_key)

    semesters: List[Dict[str, Any]] = []
    subject_history: Dict[str, Dict[str, Any]] = {}
    timeline: List[Dict[str, Any]] = []

    for doc in marksheet_docs:
        doc_id = getattr(doc, "id", None)
        ext_data = getattr(doc, "extraction_data", None) or {}
        fields = ext_data.get("fields", {}) if isinstance(ext_data, dict) else {}
        if not fields:
            continue

        sem_num, sem_orig = normalize_semester(fields.get("semester") or getattr(doc, "duration", None))
        subjects = fields.get("subjects") or []
        exam_name = fields.get("examination_name")
        dec_date = fields.get("declaration_date") or fields.get("issue_date") or getattr(doc, "issue_date", None)
        inst = fields.get("institution") or getattr(doc, "institution", None) or getattr(doc, "organization", None)

        sem_entry = {
            "document_id": doc_id,
            "title": getattr(doc, "title", None),
            "institution": inst,
            "student_name": fields.get("student_name") or getattr(doc, "recipient_name", None),
            "register_number": fields.get("register_number") or fields.get("roll_number"),
            "degree_program": fields.get("degree_program") or fields.get("degree_course"),
            "semester_original": sem_orig,
            "semester_normalized": sem_num,
            "academic_year": fields.get("academic_year"),
            "examination_name": exam_name,
            "declaration_date": dec_date,
            "sgpa_printed": fields.get("sgpa"),
            "cgpa_printed": fields.get("cgpa"),
            "percentage_printed": fields.get("percentage"),
            "total_credits_printed": fields.get("total_credits"),
            "result_status_printed": fields.get("result_status"),
            "subject_count": len(subjects),
            "subjects": subjects,
            "is_reviewed": bool(getattr(doc, "is_reviewed", False)),
        }
        semesters.append(sem_entry)

        timeline.append({
            "event_type": "marksheet_recorded",
            "document_id": doc_id,
            "semester_original": sem_orig,
            "semester_normalized": sem_num,
            "examination_name": exam_name,
            "date": dec_date,
            "sgpa": fields.get("sgpa"),
            "cgpa": fields.get("cgpa"),
            "result": fields.get("result_status"),
            "subject_count": len(subjects),
        })

        # Reconcile subject attempts by subject_code (or normalized subject_name)
        for s in subjects:
            if not isinstance(s, dict):
                continue
            code = (s.get("subject_code") or "").strip().upper()
            sname = (s.get("subject_name") or "").strip()
            key = code if code else re.sub(r"\s+", " ", sname.lower())
            if not key:
                continue

            passed = _is_pass(s.get("result") or s.get("pass_fail_status"))
            attempt = {
                "attempt_number": 1,
                "document_id": doc_id,
                "semester_original": sem_orig,
                "semester_normalized": sem_num,
                "examination_name": exam_name,
                "date": dec_date,
                "internal_marks": s.get("internal_marks"),
                "external_marks": s.get("external_marks"),
                "total_marks": s.get("total_marks"),
                "grade": s.get("grade"),
                "result": s.get("result"),
                "passed": passed,
            }

            if key not in subject_history:
                subject_history[key] = {
                    "subject_code": code or None,
                    "subject_name": sname or code,
                    "attempts": [attempt],
                    "has_arrear_history": (passed is False),
                    "reconciled_status": "PASSED" if passed is True else ("PENDING_ARREAR" if passed is False else "RECORDED"),
                }
            else:
                hist = subject_history[key]
                attempt["attempt_number"] = len(hist["attempts"]) + 1
                hist["attempts"].append(attempt)
                prev_failed = any(a.get("passed") is False for a in hist["attempts"][:-1])
                if prev_failed:
                    hist["has_arrear_history"] = True
                    if passed is True:
                        hist["reconciled_status"] = f"CLEARED_IN_ATTEMPT_{attempt['attempt_number']}"
                        timeline.append({
                            "event_type": "arrear_cleared",
                            "subject_code": code or None,
                            "subject_name": hist["subject_name"],
                            "attempt_number": attempt["attempt_number"],
                            "document_id": doc_id,
                            "date": dec_date,
                            "grade": s.get("grade"),
                            "total_marks": s.get("total_marks"),
                        })
                    elif passed is False:
                        hist["reconciled_status"] = "PENDING_ARREAR"
                elif passed is True:
                    hist["reconciled_status"] = "PASSED"

    arrear_subjects = [v for v in subject_history.values() if v["has_arrear_history"]]
    pending_arrears = [v for v in arrear_subjects if v["reconciled_status"] == "PENDING_ARREAR"]
    cleared_arrears = [v for v in arrear_subjects if v["reconciled_status"].startswith("CLEARED_")]

    # Latest printed CGPA (never silently recomputed without official rules)
    latest_cgpa = next((s["cgpa_printed"] for s in reversed(semesters) if s.get("cgpa_printed") is not None), None)

    # Detect missing intermediate semester records cleanly (never infer failure from missing marksheet)
    recorded_sem_nums = sorted({s["semester_normalized"] for s in semesters if s.get("semester_normalized")})
    missing_semesters: List[int] = []
    if recorded_sem_nums:
        max_sem = max(recorded_sem_nums)
        missing_semesters = [num for num in range(1, max_sem + 1) if num not in recorded_sem_nums]

    # Grade distribution across recorded subjects
    grade_dist: Dict[str, int] = {}
    for subj in subject_history.values():
        latest_att = subj["attempts"][-1] if subj.get("attempts") else {}
        g = str(latest_att.get("grade") or "").strip().upper()
        if g:
            grade_dist[g] = grade_dist.get(g, 0) + 1

    return {
        "total_marksheets": len(semesters),
        "semesters": sorted(semesters, key=lambda x: (x["semester_normalized"] or 99, str(x.get("declaration_date") or ""))),
        "missing_semesters": missing_semesters,
        "missing_semester_notice": (
            f"Semester(s) {', '.join(str(x) for x in missing_semesters)} not uploaded yet — missing records never imply failure."
            if missing_semesters else None
        ),
        "grade_distribution": grade_dist,
        "subject_history": list(subject_history.values()),
        "arrear_reconciliation": {
            "total_subjects_tracked": len(subject_history),
            "subjects_with_arrear_history": len(arrear_subjects),
            "cleared_arrears": len(cleared_arrears),
            "pending_arrears": len(pending_arrears),
            "arrear_details": arrear_subjects,
        },
        "latest_printed_cgpa": latest_cgpa,
        "timeline": timeline,
        "methodology_note": (
            "Original printed university marks, grades, and SGPA/CGPA values are preserved separately. "
            "Historical failed/arrear attempts are retained alongside subsequent supplementary clearances."
        ),
    }
