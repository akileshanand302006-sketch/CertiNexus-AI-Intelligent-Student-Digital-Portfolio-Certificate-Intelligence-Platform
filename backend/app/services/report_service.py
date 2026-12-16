"""
CertiNexus AI — Professional Report Generation Service (PDF & DOCX)

Generates clean, evidence-grounded reports from actual stored database records:
1. Single-Document Intelligence Report (PDF / DOCX) with PII masking, subject tables,
   confidence/review status, and authenticity indicators.
2. Full Portfolio & Academic Trajectory Report (PDF / DOCX) with academic history,
   skill graph evidence tiers, and credential verification summary.
"""

from __future__ import annotations

import io
from datetime import datetime
from typing import Any, Dict, List, Optional

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


def _safe_str(val: Any) -> str:
    if val is None or val == "":
        return "Not detected"
    if isinstance(val, list):
        return ", ".join(str(x) for x in val) if val else "None"
    return str(val)


def generate_document_report_pdf(cert: Any) -> bytes:
    """Render a professional PDF intelligence report for a single stored document."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=0.6 * inch, rightMargin=0.6 * inch, topMargin=0.6 * inch, bottomMargin=0.6 * inch)
    styles = getSampleStyleSheet()
    title_st = ParagraphStyle("RepTitle", parent=styles["Title"], fontSize=16, textColor=colors.HexColor("#0f172a"), spaceAfter=4)
    sub_st = ParagraphStyle("RepSub", parent=styles["Normal"], fontSize=9.5, textColor=colors.HexColor("#475569"), spaceAfter=10)
    h2_st = ParagraphStyle("RepH2", parent=styles["Heading2"], fontSize=11.5, textColor=colors.HexColor("#1e3a8a"), spaceBefore=10, spaceAfter=6)
    body_st = ParagraphStyle("RepBody", parent=styles["Normal"], fontSize=9, leading=13, textColor=colors.HexColor("#1e293b"))

    story: List[Any] = []
    story.append(Paragraph("CertiNexus AI — Document Intelligence Report", title_st))
    story.append(Paragraph(
        f"Generated: {datetime.utcnow().strftime('%Y-%m-%d %H:%M UTC')} | "
        f"Document ID: {getattr(cert, 'id', 'N/A')} | "
        f"Source File: {getattr(cert, 'original_filename', None) or 'N/A'}",
        sub_st,
    ))

    # Classification Summary
    story.append(Paragraph("1. Classification & Review Summary", h2_st))
    summary_rows = [
        ["Field", "Value"],
        ["Title", _safe_str(getattr(cert, "title", None))],
        ["Category / Document Type", f"{_safe_str(getattr(cert, 'category', None))} ({_safe_str(getattr(cert, 'document_type', None))})"],
        ["AI Confidence", f"{round(float(getattr(cert, 'ai_confidence', 0.0) or 0.0) * 100, 1)}% ({_safe_str(getattr(cert, 'ai_confidence_level', None))})"],
        ["Review Status", "Confirmed / Reviewed" if getattr(cert, "is_reviewed", False) else _safe_str(getattr(cert, "status", "extracted"))],
        ["Model Version", _safe_str(getattr(cert, "model_version", None))],
    ]
    t1 = Table(summary_rows, colWidths=[2.0 * inch, 4.9 * inch])
    t1.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1e293b")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 8.5),
        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#cbd5e1")),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f8fafc")]),
    ]))
    story.append(t1)

    # Extracted Fields with Evidence & Confidence (PII masked automatically by stored extraction)
    ext = getattr(cert, "extraction_data", None) or {}
    ev_fields = ext.get("evidence_fields", {}) if isinstance(ext, dict) else {}
    flat_fields = ext.get("fields", {}) if isinstance(ext, dict) else {}

    story.append(Paragraph("2. Extracted Fields & Evidence", h2_st))
    field_rows = [["Field", "Extracted Value", "Confidence", "Status", "Page"]]
    if ev_fields:
        for fname, meta in ev_fields.items():
            if fname == "subjects" or isinstance(meta.get("value"), list) and meta.get("value") and isinstance(meta["value"][0], dict):
                continue
            field_rows.append([
                fname.replace("_", " ").title(),
                _safe_str(meta.get("value"))[:90],
                f"{round(float(meta.get('confidence', 0.0)) * 100, 0):.0f}%",
                str(meta.get("review_status", "extracted")),
                str(meta.get("source_page") or "-"),
            ])
    elif flat_fields:
        for fname, val in flat_fields.items():
            if fname == "subjects":
                continue
            field_rows.append([fname.replace("_", " ").title(), _safe_str(val)[:90], "-", "extracted", "1"])

    if len(field_rows) > 1:
        tf = Table(field_rows, colWidths=[1.5 * inch, 2.9 * inch, 0.8 * inch, 1.0 * inch, 0.7 * inch], repeatRows=1)
        tf.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0f172a")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 8),
            ("GRID", (0, 0), (-1, -1), 0.35, colors.HexColor("#cbd5e1")),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ]))
        story.append(tf)
    else:
        story.append(Paragraph("No structured fields extracted.", body_st))

    # Subject-wise academic table if marksheet
    subjects = flat_fields.get("subjects") if isinstance(flat_fields, dict) else None
    if isinstance(subjects, list) and subjects:
        story.append(Paragraph("3. Subject-Wise Academic Results", h2_st))
        s_rows = [["Code", "Subject Name", "Int", "Ext", "Total", "Grade", "Result"]]
        for s in subjects:
            s_rows.append([
                _safe_str(s.get("subject_code")),
                _safe_str(s.get("subject_name"))[:42],
                _safe_str(s.get("internal_marks")),
                _safe_str(s.get("external_marks")),
                _safe_str(s.get("total_marks")),
                _safe_str(s.get("grade")),
                _safe_str(s.get("result")),
            ])
        ts = Table(s_rows, colWidths=[0.85 * inch, 2.45 * inch, 0.6 * inch, 0.6 * inch, 0.7 * inch, 0.7 * inch, 1.0 * inch], repeatRows=1)
        ts.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1e3a8a")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 8),
            ("GRID", (0, 0), (-1, -1), 0.35, colors.HexColor("#cbd5e1")),
        ]))
        story.append(ts)

    # Authenticity Summary
    auth = ext.get("authenticity", {}) if isinstance(ext, dict) else {}
    if auth:
        story.append(Paragraph("4. Authenticity & Forensic Assessment", h2_st))
        story.append(Paragraph(
            f"Authenticity Status: {auth.get('authenticity_status', 'unverified')} | "
            f"QR Detected: {auth.get('qr_detected', False)} | "
            f"Verification URL: {auth.get('verification_url') or 'None'} | "
            f"Independently Verified: {auth.get('independently_verified', False)} | "
            f"SHA-256: {(auth.get('sha256_hash') or '')[:16]}...",
            body_st,
        ))

    doc.build(story)
    return buf.getvalue()


def generate_document_report_docx(cert: Any) -> bytes:
    """Render a professional DOCX intelligence report for a single stored document."""
    import docx

    doc = docx.Document()
    doc.add_heading("CertiNexus AI — Document Intelligence Report", level=1)
    doc.add_paragraph(
        f"Generated: {datetime.utcnow().strftime('%Y-%m-%d %H:%M UTC')} | "
        f"Document ID: {getattr(cert, 'id', 'N/A')}"
    )

    doc.add_heading("Classification & Status", level=2)
    doc.add_paragraph(f"Title: {_safe_str(getattr(cert, 'title', None))}")
    doc.add_paragraph(f"Category: {_safe_str(getattr(cert, 'category', None))} ({_safe_str(getattr(cert, 'document_type', None))})")
    doc.add_paragraph(f"Review Status: {'Confirmed' if getattr(cert, 'is_reviewed', False) else _safe_str(getattr(cert, 'status', None))}")

    ext = getattr(cert, "extraction_data", None) or {}
    flat_fields = ext.get("fields", {}) if isinstance(ext, dict) else {}
    doc.add_heading("Extracted Fields (PII Protected)", level=2)
    for k, v in flat_fields.items():
        if k == "subjects":
            continue
        doc.add_paragraph(f"{k.replace('_', ' ').title()}: {_safe_str(v)}")

    subjects = flat_fields.get("subjects")
    if isinstance(subjects, list) and subjects:
        doc.add_heading("Subject-Wise Results", level=2)
        tbl = doc.add_table(rows=1, cols=7)
        hdr = tbl.rows[0].cells
        for i, h in enumerate(["Code", "Subject", "Int", "Ext", "Total", "Grade", "Result"]):
            hdr[i].text = h
        for s in subjects:
            row = tbl.add_row().cells
            row[0].text = _safe_str(s.get("subject_code"))
            row[1].text = _safe_str(s.get("subject_name"))
            row[2].text = _safe_str(s.get("internal_marks"))
            row[3].text = _safe_str(s.get("external_marks"))
            row[4].text = _safe_str(s.get("total_marks"))
            row[5].text = _safe_str(s.get("grade"))
            row[6].text = _safe_str(s.get("result"))

    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def generate_portfolio_report_pdf(
    user: Any,
    certificates: List[Any],
    skill_graph: Dict[str, Any],
    academic_trajectory: Dict[str, Any],
) -> bytes:
    """Generate a comprehensive student portfolio & academic verification PDF report."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=0.6 * inch, rightMargin=0.6 * inch, topMargin=0.6 * inch, bottomMargin=0.6 * inch)
    styles = getSampleStyleSheet()
    title_st = ParagraphStyle("PTitle", parent=styles["Title"], fontSize=16, textColor=colors.HexColor("#0f172a"))
    sub_st = ParagraphStyle("PSub", parent=styles["Normal"], fontSize=9.5, textColor=colors.HexColor("#475569"), spaceAfter=10)
    h2_st = ParagraphStyle("PH2", parent=styles["Heading2"], fontSize=11.5, textColor=colors.HexColor("#1e3a8a"), spaceBefore=10, spaceAfter=6)
    body_st = ParagraphStyle("PBody", parent=styles["Normal"], fontSize=9, leading=13)

    story: List[Any] = []
    story.append(Paragraph("CertiNexus AI — Student Digital Portfolio Report", title_st))
    story.append(Paragraph(
        f"Student: {_safe_str(getattr(user, 'full_name', None) or getattr(user, 'username', None))} | "
        f"Institution: {_safe_str(getattr(user, 'institution', None))} | "
        f"Department: {_safe_str(getattr(user, 'department', None))} | "
        f"Generated: {datetime.utcnow().strftime('%Y-%m-%d %H:%M UTC')}",
        sub_st,
    ))

    # 1. Academic Trajectory
    story.append(Paragraph("1. Academic Trajectory", h2_st))
    sems = academic_trajectory.get("semesters", [])
    if sems:
        rows = [["Semester", "Institution", "SGPA", "CGPA", "Result", "Subjects"]]
        for s in sems:
            rows.append([
                _safe_str(s.get("semester_original")),
                _safe_str(s.get("institution"))[:30],
                _safe_str(s.get("sgpa_printed")),
                _safe_str(s.get("cgpa_printed")),
                _safe_str(s.get("result_status_printed")),
                str(s.get("subject_count", 0)),
            ])
        t_ac = Table(rows, colWidths=[1.3 * inch, 2.2 * inch, 0.7 * inch, 0.7 * inch, 1.1 * inch, 0.9 * inch], repeatRows=1)
        t_ac.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0f172a")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTSIZE", (0, 0), (-1, -1), 8),
            ("GRID", (0, 0), (-1, -1), 0.35, colors.HexColor("#cbd5e1")),
        ]))
        story.append(t_ac)
    else:
        story.append(Paragraph("No academic marksheets recorded.", body_st))

    # 2. Evidence-Backed Skills
    story.append(Paragraph("2. Evidence-Backed Skill Graph Summary", h2_st))
    skills = skill_graph.get("skills", [])
    if skills:
        sk_rows = [["Skill", "Evidence Tier", "Evidence Score", "Supporting Records"]]
        for sk in skills[:20]:
            sk_rows.append([
                sk["skill"],
                sk["evidence_tier"].replace("_", " "),
                f"{sk['evidence_score']}/100",
                str(sk["evidence_count"]),
            ])
        t_sk = Table(sk_rows, colWidths=[1.8 * inch, 2.2 * inch, 1.3 * inch, 1.6 * inch], repeatRows=1)
        t_sk.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1e3a8a")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTSIZE", (0, 0), (-1, -1), 8),
            ("GRID", (0, 0), (-1, -1), 0.35, colors.HexColor("#cbd5e1")),
        ]))
        story.append(t_sk)
    else:
        story.append(Paragraph("No skills extracted yet.", body_st))

    # 3. Credentials Table (excluding PII details)
    story.append(Paragraph("3. Stored Credentials & Documents", h2_st))
    c_rows = [["Title", "Category", "Issuer / Org", "Date", "Status"]]
    for c in certificates:
        c_rows.append([
            _safe_str(getattr(c, "title", None))[:40],
            _safe_str(getattr(c, "category", None))[:24],
            _safe_str(getattr(c, "organization", None))[:28],
            _safe_str(getattr(c, "issue_date", None)),
            "Confirmed" if getattr(c, "is_reviewed", False) else _safe_str(getattr(c, "status", None)),
        ])
    if len(c_rows) > 1:
        t_c = Table(c_rows, colWidths=[2.1 * inch, 1.4 * inch, 1.6 * inch, 0.9 * inch, 0.9 * inch], repeatRows=1)
        t_c.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0f172a")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTSIZE", (0, 0), (-1, -1), 8),
            ("GRID", (0, 0), (-1, -1), 0.35, colors.HexColor("#cbd5e1")),
        ]))
        story.append(t_c)

    doc.build(story)
    return buf.getvalue()


def stamp_and_persist_report(
    db: Any,
    user_id: str,
    pdf_bytes: bytes,
    report_type: str = "portfolio",
    certificate_id: Any = None,
    summary_json: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Compute deterministic SHA-256 report hash & persist GeneratedReport record for integrity verification."""
    import hashlib
    import uuid
    from app.models.certificate import GeneratedReport

    rep_id = str(uuid.uuid4())
    sha = hashlib.sha256(pdf_bytes).hexdigest()
    rec = GeneratedReport(
        id=rep_id,
        user_id=user_id,
        certificate_id=certificate_id,
        report_type=report_type,
        format="pdf",
        file_size=len(pdf_bytes),
        report_sha256=sha,
        report_version="3.0.0",
        summary_json=summary_json or {},
    )
    try:
        db.add(rec)
        db.commit()
    except Exception:
        db.rollback()
    return {
        "report_id": rep_id,
        "report_sha256": sha,
        "report_version": "3.0.0",
        "issued_at": datetime.utcnow().isoformat() + "Z",
    }
