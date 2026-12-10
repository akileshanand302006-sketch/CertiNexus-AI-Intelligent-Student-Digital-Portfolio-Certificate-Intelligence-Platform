"""
CertiNexus AI — ATS-Friendly Resume Compiler (SDE & Data/ML Focus + PDF/DOCX Export)

Compiles confirmed portfolio evidence (profile, verified certificates, academic trajectory,
extracted resume projects/experience, and evidence-backed skill graph) into a strict
single-column, black-and-white ATS-compatible format without fabricating metrics or claims.
"""

from __future__ import annotations

import io
import os
from datetime import datetime
from typing import Any, Dict, List, Optional

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import HRFlowable, Paragraph, SimpleDocTemplate, Spacer


SDE_PRIORITY_TERMS = {
    "python", "java", "javascript", "typescript", "c++", "go", "rust", "react", "next.js",
    "fastapi", "django", "flask", "node.js", "spring boot", "sql", "postgresql", "mongodb",
    "redis", "sqlite", "docker", "kubernetes", "aws", "git", "rest api", "graphql",
    "data structures", "algorithms", "software engineering", "system design", "operating systems",
}

DATA_ML_PRIORITY_TERMS = {
    "python", "sql", "machine learning", "deep learning", "nlp", "computer vision", "pytorch",
    "tensorflow", "scikit-learn", "pandas", "numpy", "data science", "data analytics",
    "statistics", "probability", "dbms", "database", "hugging face", "langchain", "opencv",
}


def compile_ats_resume(
    user: Any,
    certificates: List[Any],
    skill_graph: Dict[str, Any],
    academic_trajectory: Dict[str, Any],
    focus: str = "sde",
) -> Dict[str, Any]:
    """
    Compile an ATS-friendly single-column resume payload grounded strictly in stored
    user records, preserving source evidence references for every item.
    """
    focus_norm = "data_ml" if focus.lower() in ("data_ml", "ml", "ds", "data", "ai") else "sde"
    priority_terms = DATA_ML_PRIORITY_TERMS if focus_norm == "data_ml" else SDE_PRIORITY_TERMS

    # Pull extracted resume details if user uploaded a resume document
    resume_docs = [c for c in certificates if (getattr(c, "document_type", "") or "").lower() == "resume"]
    latest_resume_fields = {}
    latest_resume_id = None
    if resume_docs:
        latest_r = sorted(resume_docs, key=lambda c: str(getattr(c, "created_at", "") or ""), reverse=True)[0]
        latest_resume_id = getattr(latest_r, "id", None)
        ext = getattr(latest_r, "extraction_data", None) or {}
        latest_resume_fields = ext.get("fields", {}) if isinstance(ext, dict) else {}

    # 1. Header
    header = {
        "full_name": getattr(user, "full_name", None) or latest_resume_fields.get("full_name") or getattr(user, "username", "Student"),
        "email": getattr(user, "email", None) or latest_resume_fields.get("email"),
        "phone": latest_resume_fields.get("phone"),
        "location": latest_resume_fields.get("address_location"),
        "github": latest_resume_fields.get("github"),
        "linkedin": latest_resume_fields.get("linkedin"),
        "portfolio_url": latest_resume_fields.get("portfolio_url"),
    }

    # 2. Summary (only from user bio or uploaded resume summary, never fabricated)
    summary_text = getattr(user, "bio", None) or latest_resume_fields.get("professional_summary")
    summary_source = "user_profile" if getattr(user, "bio", None) else (f"document:{latest_resume_id}" if summary_text else None)

    # 3. Prioritized Evidence-Backed Skills
    skills_list = skill_graph.get("skills", [])
    ranked_skills = sorted(
        skills_list,
        key=lambda s: (
            1 if s["skill"].lower() in priority_terms else 0,
            s.get("evidence_score", 0),
            s.get("evidence_count", 0),
        ),
        reverse=True,
    )
    skills_section = [
        {
            "skill": s["skill"],
            "evidence_tier": s["evidence_tier"],
            "evidence_count": s["evidence_count"],
            "source_documents": list({ev["source_document_id"] for ev in s.get("evidence", []) if ev.get("source_document_id")}),
        }
        for s in ranked_skills
    ]

    # 4. Education (from profile + marksheets + resume)
    education_entries: List[Dict[str, Any]] = []
    if getattr(user, "institution", None) or getattr(user, "department", None):
        education_entries.append({
            "institution": getattr(user, "institution", None),
            "degree": getattr(user, "department", None),
            "dates": getattr(user, "graduation_year", None),
            "cgpa": str(academic_trajectory.get("latest_printed_cgpa")) if academic_trajectory.get("latest_printed_cgpa") else None,
            "source_reference": "user_profile" + (" + marksheet" if academic_trajectory.get("latest_printed_cgpa") else ""),
        })
    for ed in latest_resume_fields.get("education", []):
        if isinstance(ed, dict) and (ed.get("institution") or ed.get("degree")):
            education_entries.append({
                "institution": ed.get("institution"),
                "degree": ed.get("degree"),
                "dates": ed.get("dates"),
                "cgpa": ed.get("cgpa_percentage"),
                "source_reference": f"document:{latest_resume_id}",
            })

    # 5. Projects (prioritized by focus domain)
    projects_entries: List[Dict[str, Any]] = []
    for proj in latest_resume_fields.get("projects", []):
        if isinstance(proj, dict) and proj.get("title"):
            techs = proj.get("technologies", [])
            relevance = sum(1 for t in techs if str(t).lower() in priority_terms)
            projects_entries.append({
                "title": proj["title"],
                "description": proj.get("description"),
                "technologies": techs,
                "relevance_score": relevance,
                "source_reference": f"document:{latest_resume_id}",
            })
    projects_entries.sort(key=lambda p: p["relevance_score"], reverse=True)

    # 6. Experience & Internships (from internship/experience certificates + resume)
    exp_entries: List[Dict[str, Any]] = []
    for c in certificates:
        dt = (getattr(c, "document_type", "") or "").lower()
        cat = (getattr(c, "category", "") or "").lower()
        if dt in ("internship_certificate", "experience_certificate") or "internship" in cat:
            ext = getattr(c, "extraction_data", None) or {}
            flds = ext.get("fields", {}) if isinstance(ext, dict) else {}
            exp_entries.append({
                "role": flds.get("role_designation") or getattr(c, "event", None) or getattr(c, "title", None),
                "organization": flds.get("organization") or getattr(c, "organization", None),
                "duration": flds.get("duration") or getattr(c, "duration", None),
                "dates": f"{flds.get('start_date')} - {flds.get('end_date')}" if flds.get("start_date") and flds.get("end_date") else getattr(c, "issue_date", None),
                "details": flds.get("responsibilities") or [],
                "is_confirmed": bool(getattr(c, "is_reviewed", False)),
                "source_reference": f"document:{getattr(c, 'id', None)}",
            })
    for ex in (latest_resume_fields.get("experience", []) + latest_resume_fields.get("internships", [])):
        if isinstance(ex, dict) and (ex.get("job_title") or ex.get("organization")):
            exp_entries.append({
                "role": ex.get("job_title"),
                "organization": ex.get("organization"),
                "duration": None,
                "dates": ex.get("dates"),
                "details": ex.get("responsibilities") or [],
                "is_confirmed": False,
                "source_reference": f"document:{latest_resume_id}",
            })

    # 7. Certifications & Achievements (prioritized by focus)
    cert_entries: List[Dict[str, Any]] = []
    for c in certificates:
        dt = (getattr(c, "document_type", "") or "").lower()
        if dt in ("aadhaar", "pan", "voter_id", "driving_licence", "vehicle_rc", "passbook", "patta", "income_certificate", "fee_receipt", "timetable", "resume", "marksheet", "academic_marksheet", "semester_result", "transcript"):
            continue
        if dt in ("internship_certificate", "experience_certificate"):
            continue
        sks = getattr(c, "extracted_skills", None) or []
        rel = sum(1 for s in sks if str(s).lower() in priority_terms)
        cert_entries.append({
            "id": getattr(c, "id", None),
            "title": getattr(c, "title", None),
            "issuer": getattr(c, "organization", None),
            "category": getattr(c, "category", None),
            "issue_date": getattr(c, "issue_date", None),
            "credential_id": getattr(c, "certificate_id_extracted", None),
            "is_confirmed": bool(getattr(c, "is_reviewed", False)),
            "relevance_score": rel,
            "source_reference": f"document:{getattr(c, 'id', None)}",
        })
    cert_entries.sort(key=lambda x: (x["is_confirmed"], x["relevance_score"]), reverse=True)

    # 8. Academic Highlights (from marksheets)
    academic_highlights = [
        {
            "semester": s.get("semester_original"),
            "degree": s.get("degree_program"),
            "sgpa": s.get("sgpa_printed"),
            "cgpa": s.get("cgpa_printed"),
            "result": s.get("result_status_printed"),
            "source_reference": f"document:{s.get('document_id')}",
        }
        for s in academic_trajectory.get("semesters", [])
    ]

    return {
        "focus": focus_norm,
        "layout_mode": "single_column_ats",
        "generated_at": datetime.utcnow().isoformat() + "Z",
        "header": header,
        "summary": summary_text,
        "summary_source": summary_source,
        "education": education_entries,
        "skills": skills_section,
        "experience": exp_entries,
        "projects": projects_entries,
        "certifications": cert_entries,
        "academic_highlights": academic_highlights,
    }


def render_ats_resume_pdf(resume_payload: Dict[str, Any]) -> bytes:
    """Render a clean single-column black-and-white ATS PDF using ReportLab."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=0.65 * inch,
        rightMargin=0.65 * inch,
        topMargin=0.55 * inch,
        bottomMargin=0.55 * inch,
    )
    styles = getSampleStyleSheet()
    name_style = ParagraphStyle("ATSName", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=16, leading=20, textColor=colors.black)
    contact_style = ParagraphStyle("ATSContact", parent=styles["Normal"], fontName="Helvetica", fontSize=9.5, leading=13, textColor=colors.HexColor("#222222"))
    sec_style = ParagraphStyle("ATSSection", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=11, leading=14, spaceBefore=8, spaceAfter=3, textColor=colors.black)
    body_style = ParagraphStyle("ATSBody", parent=styles["Normal"], fontName="Helvetica", fontSize=9.5, leading=13, textColor=colors.black)
    bold_body = ParagraphStyle("ATSBoldBody", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=9.5, leading=13, textColor=colors.black)

    story: List[Any] = []
    hdr = resume_payload.get("header", {})
    story.append(Paragraph(str(hdr.get("full_name") or "Candidate"), name_style))
    contact_parts = [p for p in [hdr.get("email"), hdr.get("phone"), hdr.get("location"), hdr.get("github"), hdr.get("linkedin")] if p]
    if contact_parts:
        story.append(Paragraph(" | ".join(str(p) for p in contact_parts), contact_style))
    story.append(Spacer(1, 6))

    def _add_heading(title: str):
        story.append(Paragraph(title.upper(), sec_style))
        story.append(HRFlowable(width="100%", thickness=0.75, color=colors.black, spaceAfter=4))

    if resume_payload.get("summary"):
        _add_heading("Professional Summary")
        story.append(Paragraph(str(resume_payload["summary"]), body_style))

    if resume_payload.get("education"):
        _add_heading("Education")
        for ed in resume_payload["education"]:
            line = " — ".join([x for x in [ed.get("degree"), ed.get("institution"), ed.get("dates")] if x])
            if ed.get("cgpa"):
                line += f" (CGPA/Score: {ed['cgpa']})"
            story.append(Paragraph(line, body_style))

    if resume_payload.get("skills"):
        _add_heading("Technical Skills")
        skill_names = [s["skill"] for s in resume_payload["skills"][:24]]
        story.append(Paragraph(", ".join(skill_names), body_style))

    if resume_payload.get("experience"):
        _add_heading("Experience & Internships")
        for ex in resume_payload["experience"]:
            title_line = " | ".join([x for x in [ex.get("role"), ex.get("organization"), ex.get("dates") or ex.get("duration")] if x])
            story.append(Paragraph(title_line, bold_body))
            for b in ex.get("details", [])[:5]:
                story.append(Paragraph(f"- {b}", body_style))

    if resume_payload.get("projects"):
        _add_heading("Projects")
        for pr in resume_payload["projects"]:
            tech_str = f" ({', '.join(pr['technologies'])})" if pr.get("technologies") else ""
            story.append(Paragraph(f"{pr.get('title')}{tech_str}", bold_body))
            if pr.get("description"):
                story.append(Paragraph(f"- {pr['description']}", body_style))

    if resume_payload.get("certifications"):
        _add_heading("Certifications & Achievements")
        for cert in resume_payload["certifications"][:12]:
            line = " — ".join([x for x in [cert.get("title"), cert.get("issuer"), cert.get("issue_date")] if x])
            if cert.get("credential_id"):
                line += f" [ID: {cert['credential_id']}]"
            story.append(Paragraph(f"- {line}", body_style))

    if resume_payload.get("academic_highlights"):
        _add_heading("Academic Record")
        for ah in resume_payload["academic_highlights"]:
            parts = [x for x in [ah.get("semester"), ah.get("degree"), f"SGPA: {ah['sgpa']}" if ah.get("sgpa") else None, f"CGPA: {ah['cgpa']}" if ah.get("cgpa") else None, ah.get("result")] if x]
            if parts:
                story.append(Paragraph("- " + " | ".join(str(p) for p in parts), body_style))

    doc.build(story)
    return buf.getvalue()


def render_ats_resume_docx(resume_payload: Dict[str, Any]) -> bytes:
    """Render a clean single-column black-and-white ATS DOCX using python-docx."""
    import docx
    from docx.shared import Pt, Inches

    doc = docx.Document()
    for section in doc.sections:
        section.top_margin = Inches(0.6)
        section.bottom_margin = Inches(0.6)
        section.left_margin = Inches(0.7)
        section.right_margin = Inches(0.7)

    hdr = resume_payload.get("header", {})
    p_name = doc.add_paragraph()
    r_name = p_name.add_run(str(hdr.get("full_name") or "Candidate"))
    r_name.bold = True
    r_name.font.size = Pt(16)
    r_name.font.name = "Calibri"

    contact_parts = [p for p in [hdr.get("email"), hdr.get("phone"), hdr.get("location"), hdr.get("github"), hdr.get("linkedin")] if p]
    if contact_parts:
        p_c = doc.add_paragraph(" | ".join(str(p) for p in contact_parts))
        p_c.runs[0].font.size = Pt(9.5)

    def _add_sec(title: str):
        p = doc.add_paragraph()
        r = p.add_run(title.upper())
        r.bold = True
        r.font.size = Pt(11)

    if resume_payload.get("summary"):
        _add_sec("Professional Summary")
        doc.add_paragraph(str(resume_payload["summary"]))

    if resume_payload.get("education"):
        _add_sec("Education")
        for ed in resume_payload["education"]:
            line = " — ".join([x for x in [ed.get("degree"), ed.get("institution"), ed.get("dates")] if x])
            if ed.get("cgpa"):
                line += f" (CGPA/Score: {ed['cgpa']})"
            doc.add_paragraph(line)

    if resume_payload.get("skills"):
        _add_sec("Technical Skills")
        doc.add_paragraph(", ".join(s["skill"] for s in resume_payload["skills"][:24]))

    if resume_payload.get("experience"):
        _add_sec("Experience & Internships")
        for ex in resume_payload["experience"]:
            p = doc.add_paragraph()
            r = p.add_run(" | ".join([x for x in [ex.get("role"), ex.get("organization"), ex.get("dates") or ex.get("duration")] if x]))
            r.bold = True
            for b in ex.get("details", [])[:5]:
                doc.add_paragraph(f"• {b}")

    if resume_payload.get("projects"):
        _add_sec("Projects")
        for pr in resume_payload["projects"]:
            p = doc.add_paragraph()
            tech_str = f" ({', '.join(pr['technologies'])})" if pr.get("technologies") else ""
            r = p.add_run(f"{pr.get('title')}{tech_str}")
            r.bold = True
            if pr.get("description"):
                doc.add_paragraph(f"• {pr['description']}")

    if resume_payload.get("certifications"):
        _add_sec("Certifications & Achievements")
        for cert in resume_payload["certifications"][:12]:
            line = " — ".join([x for x in [cert.get("title"), cert.get("issuer"), cert.get("issue_date")] if x])
            if cert.get("credential_id"):
                line += f" [ID: {cert['credential_id']}]"
            doc.add_paragraph(f"• {line}")

    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()
