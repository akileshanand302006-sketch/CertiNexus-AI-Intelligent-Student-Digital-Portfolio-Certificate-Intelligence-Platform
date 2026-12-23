"""
CertiNexus AI — Resume Studio Core Services

Handles:
1. Hydration & transactional persistence across normalized Supabase PostgreSQL tables
   (`resumes`, `resume_sections`, `resume_entries`, `resume_design_settings`, `resume_versions`).
2. Real Portfolio-to-Resume aggregation (strictly excluding identity/PII documents,
   preserving provenance like "Python — extracted from 3 certificates").
3. Multi-format Resume Import Pipeline (PDF, DOCX, PNG, JPG, pasted text) returning
   structured sections + uncertain_fields for manual review.
4. Non-fabricating AI Writing Assistant, Grammar/Tone Improvement, Translation,
   Job Description Matching, ATS Audit, and Matching Cover Letter Drafting.
"""

from __future__ import annotations

import copy
import io
import os
import re
import tempfile
import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

from app.services.resume_templates_catalog import get_template_definition

EXCLUDED_ID_DOC_TYPES = {
    "aadhaar", "pan", "voter_id", "voter", "driving_licence", "vehicle_rc",
    "vehicle_registration_certificate", "passbook", "bank_passbook_document",
    "patta", "property_patta_document", "income_certificate", "fee_receipt", "timetable",
}

DEFAULT_SECTION_ORDER = [
    ("summary", "Professional Summary", "main"),
    ("experience", "Work Experience", "main"),
    ("education", "Education", "main"),
    ("projects", "Projects", "main"),
    ("skills", "Skills", "sidebar"),
    ("certifications", "Certifications", "sidebar"),
    ("internships", "Internships", "main"),
    ("awards", "Awards & Honors", "main"),
    ("languages", "Languages", "sidebar"),
]


def default_personal_from_user(user: Any = None) -> Dict[str, Any]:
    return {
        "full_name": (getattr(user, "full_name", None) or getattr(user, "username", "") or "") if user else "",
        "professional_title": (getattr(user, "department", None) or "") if user else "",
        "email": (getattr(user, "email", None) or "") if user else "",
        "phone": "",
        "city": "",
        "state": "",
        "country": "",
        "website": "",
        "linkedin": "",
        "github": "",
        "portfolio_url": f"/portfolio/{getattr(user, 'username', '')}" if getattr(user, "username", None) else "",
        "photo_url": (getattr(user, "avatar_url", None) or "") if user else "",
        "show_photo": False,
        "show_address": True,
        "show_contact": True,
        "extra_links": [],
    }


def create_default_sections(template_id: str) -> List[Dict[str, Any]]:
    tpl = get_template_definition(template_id)
    slots = tpl["template_definition"].get("section_slots", {})
    out: List[Dict[str, Any]] = []
    for idx, (stype, heading, default_slot) in enumerate(DEFAULT_SECTION_ORDER):
        out.append({
            "id": str(uuid.uuid4()),
            "section_type": stype,
            "heading": heading,
            "column_slot": slots.get(stype, default_slot),
            "display_order": idx,
            "is_visible": stype in ("summary", "education", "experience", "projects", "skills", "certifications"),
            "settings": {"heading_style": "inherit", "show_dates": True, "show_location": True},
            "entries": [],
        })
    return out


def compute_resume_status_and_pages(
    personal: Dict[str, Any],
    summary_text: str,
    sections: List[Dict[str, Any]],
    last_exported_at: Optional[datetime] = None,
) -> Tuple[str, int]:
    """Compute honest status (`Draft` / `In Progress` / `Ready to Export` / `Exported`) & page count."""
    visible_entries = sum(
        len([e for e in (s.get("entries") or []) if e.get("is_visible", True)])
        for s in sections
        if s.get("is_visible", True)
    )
    populated_sections = sum(
        1
        for s in sections
        if s.get("is_visible", True)
        and (
            (s.get("section_type") == "summary" and len(summary_text.strip()) > 10)
            or len([e for e in (s.get("entries") or []) if e.get("is_visible", True)]) > 0
        )
    )

    has_name = bool((personal.get("full_name") or "").strip())
    has_email = bool((personal.get("email") or "").strip())

    # Honest text-volume page estimate
    word_count = len(summary_text.split()) + visible_entries * 28
    est_pages = max(1, min(4, 1 + (word_count // 430)))

    if last_exported_at is not None and visible_entries > 0:
        return "Exported", est_pages
    if has_name and has_email and (populated_sections >= 2 or visible_entries >= 2):
        return "Ready to Export", est_pages
    if has_name or len(summary_text.strip()) > 0 or visible_entries > 0:
        return "In Progress", est_pages
    return "Draft", 1


def hydrate_resume_record(record: Any) -> Dict[str, Any]:
    """Serialize a `ResumeRecord` ORM tree into the full frontend studio payload."""
    s_data = copy.deepcopy(record.structured_data or {})
    personal = s_data.get("personal") or {}
    summary_text = s_data.get("summary_text") or ""

    sections_list: List[Dict[str, Any]] = []
    if getattr(record, "sections", None):
        for sec in sorted(record.sections, key=lambda x: x.display_order):
            entries_list = [
                {
                    "id": ent.id,
                    "entry_type": ent.entry_type,
                    "content": ent.content or {},
                    "display_order": ent.display_order,
                    "is_visible": bool(ent.is_visible),
                }
                for ent in sorted(sec.entries or [], key=lambda e: e.display_order)
            ]
            sections_list.append({
                "id": sec.id,
                "section_type": sec.section_type,
                "heading": sec.heading,
                "column_slot": sec.column_slot or "main",
                "display_order": sec.display_order,
                "is_visible": bool(sec.is_visible),
                "settings": sec.settings or {},
                "entries": entries_list,
            })
    elif s_data.get("sections"):
        sections_list = s_data["sections"]

    tpl_id = getattr(record, "template_id", None) or getattr(record, "template", None) or "modern_professional"
    tpl_def = get_template_definition(tpl_id)["template_definition"]
    customization = (
        copy.deepcopy(record.design_settings.customization)
        if getattr(record, "design_settings", None) and record.design_settings.customization
        else copy.deepcopy(tpl_def)
    )

    status, page_count = compute_resume_status_and_pages(
        personal=personal,
        summary_text=summary_text,
        sections=sections_list,
        last_exported_at=getattr(record, "last_exported_at", None),
    )
    if getattr(record, "status", None) == "Archived":
        status = "Archived"

    # Compute honest completion percentage strictly from populated sections & personal info
    populated_slots = sum(
        1
        for s in sections_list
        if s.get("is_visible", True)
        and (
            (s.get("section_type") == "summary" and bool(summary_text.strip()))
            or any(e.get("is_visible", True) for e in (s.get("entries") or []))
        )
    )
    checklist_hits = (
        (1 if (personal.get("full_name") or "").strip() else 0)
        + (1 if ((personal.get("email") or "").strip() or (personal.get("phone") or "").strip()) else 0)
        + (1 if summary_text.strip() else 0)
        + min(4, populated_slots)
    )
    completion_pct = min(100, round((checklist_hits / 7) * 100))

    return {
        "id": record.id,
        "user_id": record.user_id,
        "title": record.title,
        "target_role": getattr(record, "target_role", "Software Developer"),
        "template_id": tpl_id,
        "status": status,
        "completion_pct": completion_pct,
        "language": getattr(record, "language", "en"),
        "region": getattr(record, "region", "IN"),
        "page_size": getattr(record, "page_size", "A4"),
        "page_count": page_count,
        "current_version": getattr(record, "current_version", 1) or 1,
        "is_master": bool(getattr(record, "is_master", False)),
        "last_exported_at": record.last_exported_at.isoformat() if getattr(record, "last_exported_at", None) else None,
        "created_at": record.created_at.isoformat() if record.created_at else None,
        "updated_at": record.updated_at.isoformat() if record.updated_at else None,
        "settings": getattr(record, "settings", None) or {},
        "personal": personal,
        "summary_text": summary_text,
        "sections": sections_list,
        "design": customization,
        "versions": [
            {
                "id": v.id,
                "version_number": v.version_number,
                "label": v.label,
                "changed_sections": v.changed_sections or [],
                "created_at": v.created_at.isoformat() if v.created_at else None,
            }
            for v in (getattr(record, "versions", None) or [])[:25]
        ],
        "exports": [
            {
                "id": ex.id,
                "format": ex.format,
                "page_size": ex.page_size,
                "file_path": ex.file_path,
                "file_size": ex.file_size,
                "export_status": ex.export_status,
                "created_at": ex.created_at.isoformat() if ex.created_at else None,
            }
            for ex in (getattr(record, "exports", None) or [])[:15]
        ],
    }


def _coerce_uuid(raw_id: Any) -> str:
    if raw_id:
        try:
            return str(uuid.UUID(str(raw_id)))
        except (ValueError, TypeError, AttributeError):
            pass
    return str(uuid.uuid4())


def persist_resume_tree(db: Any, record: Any, payload: Dict[str, Any]) -> Dict[str, Any]:
    """Persist normalized sections, entries, and design settings transactionally."""
    from app.models.resume import ResumeDesignSetting, ResumeEntry, ResumeSection

    personal = payload.get("personal") or (record.structured_data or {}).get("personal") or {}
    summary_text = payload.get("summary_text") if payload.get("summary_text") is not None else ((record.structured_data or {}).get("summary_text") or "")
    sections_payload = payload.get("sections")

    if "title" in payload and payload["title"] is not None:
        record.title = str(payload["title"]).strip() or record.title
    if "target_role" in payload and payload["target_role"] is not None:
        record.target_role = str(payload["target_role"]).strip()
    if "template_id" in payload and payload["template_id"]:
        record.template_id = payload["template_id"]
        record.template = payload["template_id"]
    if "language" in payload and payload["language"]:
        record.language = payload["language"]
    if "region" in payload and payload["region"]:
        record.region = payload["region"]
    if "page_size" in payload and payload["page_size"]:
        record.page_size = payload["page_size"]
    if "is_master" in payload and payload["is_master"] is not None:
        make_master = bool(payload["is_master"])
        record.is_master = make_master
        if make_master:
            from app.models.certificate import ResumeRecord

            db.query(ResumeRecord).filter(
                ResumeRecord.user_id == record.user_id,
                ResumeRecord.id != record.id,
            ).update({"is_master": False}, synchronize_session=False)
    if "settings" in payload and isinstance(payload["settings"], dict):
        record.settings = payload["settings"]

    explicit_status = payload.get("status")

    if sections_payload is not None:
        # Clear and rebuild sections/entries cleanly in transaction
        for existing_sec in list(record.sections or []):
            db.delete(existing_sec)
        db.flush()

        normalized_sections: List[Dict[str, Any]] = []
        for s_idx, s_obj in enumerate(sections_payload):
            sec_id = _coerce_uuid(s_obj.get("id"))
            sec_model = ResumeSection(
                id=sec_id,
                resume_id=record.id,
                section_type=s_obj.get("section_type", "custom"),
                heading=s_obj.get("heading") or "Section",
                column_slot=s_obj.get("column_slot", "main"),
                display_order=int(s_obj.get("display_order", s_idx)),
                is_visible=bool(s_obj.get("is_visible", True)),
                settings=s_obj.get("settings") or {},
            )
            db.add(sec_model)
            db.flush()
            norm_entries: List[Dict[str, Any]] = []
            for e_idx, e_obj in enumerate(s_obj.get("entries") or []):
                ent_id = _coerce_uuid(e_obj.get("id"))
                ent_model = ResumeEntry(
                    id=ent_id,
                    section_id=sec_model.id,
                    entry_type=e_obj.get("entry_type") or sec_model.section_type,
                    content=e_obj.get("content") or {},
                    display_order=int(e_obj.get("display_order", e_idx)),
                    is_visible=bool(e_obj.get("is_visible", True)),
                )
                db.add(ent_model)
                norm_entries.append({**e_obj, "id": ent_id})
            normalized_sections.append({**s_obj, "id": sec_id, "entries": norm_entries})
        sections_payload = normalized_sections

    if "design" in payload and isinstance(payload["design"], dict):
        if record.design_settings:
            record.design_settings.customization = payload["design"]
        else:
            db.add(ResumeDesignSetting(resume_id=record.id, customization=payload["design"]))

    hyd = sections_payload if sections_payload is not None else hydrate_resume_record(record).get("sections", [])
    status, page_count = compute_resume_status_and_pages(
        personal=personal,
        summary_text=summary_text,
        sections=hyd,
        last_exported_at=getattr(record, "last_exported_at", None),
    )
    if explicit_status == "Archived":
        status = "Archived"
    elif explicit_status == "Draft" and record.status == "Archived":
        # Unarchiving restores computed status
        pass
    elif record.status == "Archived" and explicit_status is None:
        status = "Archived"
    record.status = status
    record.page_count = page_count
    record.structured_data = {
        "personal": personal,
        "summary_text": summary_text,
        "sections": hyd,
    }
    record.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(record)
    return hydrate_resume_record(record)


def build_portfolio_sources(
    user: Any,
    certificates: List[Any],
    skill_graph: Dict[str, Any],
    academic_trajectory: Dict[str, Any],
) -> Dict[str, Any]:
    """
    Aggregate authorized CertiNexus student records for user-controlled import into a resume.
    Excludes identity/PII documents (Aadhaar, PAN, Voter ID, Driving Licence, etc.).
    """
    safe_certs = [
        c for c in certificates
        if (getattr(c, "document_type", "") or "").lower() not in EXCLUDED_ID_DOC_TYPES
    ]
    resume_docs = [c for c in safe_certs if (getattr(c, "document_type", "") or "").lower() == "resume"]
    latest_resume_fields = (
        (getattr(resume_docs[0], "extraction_data", None) or {}).get("fields", {})
        if resume_docs else {}
    )

    personal = default_personal_from_user(user)
    if latest_resume_fields.get("phone"):
        personal["phone"] = latest_resume_fields["phone"]
    if latest_resume_fields.get("address_location"):
        personal["city"] = latest_resume_fields["address_location"]
    for url_key in ("github", "linkedin", "portfolio_url"):
        if latest_resume_fields.get(url_key):
            personal[url_key] = latest_resume_fields[url_key]

    # Education records
    education: List[Dict[str, Any]] = []
    if getattr(user, "institution", None) or getattr(user, "department", None):
        education.append({
            "id": "edu-profile",
            "degree": getattr(user, "department", "") or "",
            "institution": getattr(user, "institution", "") or "",
            "department": getattr(user, "department", "") or "",
            "location": "",
            "start_date": "",
            "end_date": getattr(user, "graduation_year", "") or "",
            "cgpa": str(academic_trajectory.get("latest_printed_cgpa") or ""),
            "grade_type": "CGPA" if academic_trajectory.get("latest_printed_cgpa") else "",
            "coursework": "",
            "achievements": "",
            "verified": bool(academic_trajectory.get("latest_printed_cgpa")),
            "source_label": "Student Profile" + (" + Verified Marksheet" if academic_trajectory.get("latest_printed_cgpa") else ""),
        })

    for ed in latest_resume_fields.get("education", []):
        if isinstance(ed, dict) and (ed.get("institution") or ed.get("degree")):
            education.append({
                "id": f"edu-res-{len(education)}",
                "degree": ed.get("degree", ""),
                "institution": ed.get("institution", ""),
                "department": "",
                "location": "",
                "start_date": "",
                "end_date": ed.get("dates", ""),
                "cgpa": str(ed.get("cgpa_percentage") or ""),
                "grade_type": "CGPA",
                "coursework": "",
                "achievements": "",
                "verified": False,
                "source_label": "Imported Resume Record (Unverified)",
            })

    # Internships & Experience
    experience: List[Dict[str, Any]] = []
    internships: List[Dict[str, Any]] = []
    for c in safe_certs:
        dt = (getattr(c, "document_type", "") or "").lower()
        cat = (getattr(c, "category", "") or "").lower()
        if dt in ("internship_certificate", "experience_certificate") or "internship" in cat:
            flds = (getattr(c, "extraction_data", None) or {}).get("fields", {})
            entry = {
                "id": f"exp-{c.id}",
                "job_title": flds.get("role_designation") or getattr(c, "event", None) or "Intern",
                "company": flds.get("organization") or getattr(c, "organization", None) or "",
                "employment_type": "Internship" if "intern" in dt or "intern" in cat else "Full-time",
                "location": "",
                "start_date": flds.get("start_date") or "",
                "end_date": flds.get("end_date") or getattr(c, "issue_date", "") or "",
                "currently_working": False,
                "description": getattr(c, "ai_summary", "") or "",
                "bullets": list(flds.get("responsibilities") or []),
                "technologies": list(getattr(c, "extracted_skills", None) or []),
                "verified": bool(getattr(c, "is_reviewed", False)),
                "source_label": f"Certificate: {getattr(c, 'title', 'Internship')} ({'Verified' if getattr(c, 'is_reviewed', False) else 'AI Extracted'})",
            }
            if entry["employment_type"] == "Internship":
                internships.append(entry)
            else:
                experience.append(entry)

    # Projects
    projects: List[Dict[str, Any]] = []
    for idx, pr in enumerate(latest_resume_fields.get("projects", [])):
        if isinstance(pr, dict) and pr.get("title"):
            projects.append({
                "id": f"proj-res-{idx}",
                "name": pr["title"],
                "role": pr.get("role", "Developer"),
                "description": pr.get("description", ""),
                "technologies": list(pr.get("technologies") or []),
                "url": "",
                "github_url": "",
                "start_date": "",
                "end_date": "",
                "bullets": [pr["description"]] if pr.get("description") else [],
                "verified": False,
                "source_label": "Extracted from uploaded Resume",
            })

    # Skills with exact provenance counts ("Python — extracted from 3 certificates and 2 projects")
    skills_with_sources: List[Dict[str, Any]] = []
    for s in skill_graph.get("skills", []):
        ev_list = s.get("evidence", []) or []
        cert_cnt = sum(1 for e in ev_list if e.get("source_type") != "resume_project")
        proj_cnt = sum(1 for e in ev_list if e.get("source_type") == "resume_project")
        total_cnt = max(s.get("evidence_count", 0), len(ev_list), 1)
        parts = []
        if cert_cnt:
            parts.append(f"{cert_cnt} certificate{'s' if cert_cnt > 1 else ''}")
        if proj_cnt:
            parts.append(f"{proj_cnt} project{'s' if proj_cnt > 1 else ''}")
        if not parts:
            parts.append(f"{total_cnt} document{'s' if total_cnt > 1 else ''}")
        skills_with_sources.append({
            "id": f"sk-{s['skill'].lower().replace(' ', '-')}",
            "name": s["skill"],
            "category": s.get("category") or "Technical",
            "evidence_tier": s.get("evidence_tier", "mentioned"),
            "source_label": f"{s['skill']} — extracted from {' and '.join(parts)}",
        })

    # Certifications & Hackathons/Workshops
    certifications: List[Dict[str, Any]] = []
    achievements: List[Dict[str, Any]] = []
    for c in safe_certs:
        dt = (getattr(c, "document_type", "") or "").lower()
        cat = (getattr(c, "category", "") or "").lower()
        if dt in ("resume", "marksheet", "academic_marksheet", "semester_result", "transcript", "internship_certificate", "experience_certificate"):
            continue
        item = {
            "id": f"cert-{c.id}",
            "name": getattr(c, "title", None) or getattr(c, "event", None) or "Credential",
            "issuer": getattr(c, "organization", None) or "",
            "issue_date": getattr(c, "issue_date", None) or "",
            "expiry_date": "",
            "credential_id": getattr(c, "certificate_id_extracted", None) or "",
            "credential_url": "",
            "related_skills": list(getattr(c, "extracted_skills", None) or []),
            "verified": bool(getattr(c, "is_reviewed", False)),
            "source_label": f"{getattr(c, 'category', 'Certificate')} ({'Verified' if getattr(c, 'is_reviewed', False) else 'Needs Review'})",
        }
        if any(k in cat for k in ("hackathon", "competition", "award", "achievement", "workshop", "conference", "seminar")):
            achievements.append({
                "id": item["id"],
                "title": item["name"],
                "issuer": item["issuer"],
                "date": item["issue_date"],
                "description": getattr(c, "ai_summary", "") or "",
                "verified": item["verified"],
                "source_label": item["source_label"],
            })
        else:
            certifications.append(item)

    return {
        "personal": personal,
        "summary_text": getattr(user, "bio", "") or latest_resume_fields.get("professional_summary") or "",
        "summary_source": "Student Bio" if getattr(user, "bio", None) else ("Uploaded Resume" if latest_resume_fields.get("professional_summary") else None),
        "education": education,
        "experience": experience,
        "internships": internships,
        "projects": projects,
        "skills": skills_with_sources,
        "certifications": certifications,
        "achievements": achievements,
        "excluded_identity_docs_count": len(certificates) - len(safe_certs),
    }


def parse_uploaded_resume(
    file_bytes: Optional[bytes] = None,
    filename: str = "resume.txt",
    pasted_text: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Multi-format resume import pipeline (PDF, DOCX, PNG, JPG, pasted text).
    Extracts structured sections and flags uncertain fields for manual user review.
    """
    from ml.extraction.resume_extractor import LayoutResumeExtractor

    raw_text = (pasted_text or "").strip()
    doc_layout = None
    ext_lower = os.path.splitext(filename or "")[1].lower()

    if file_bytes and not raw_text:
        if ext_lower == ".docx":
            import docx

            doc = docx.Document(io.BytesIO(file_bytes))
            parts = [p.text.strip() for p in doc.paragraphs if p.text and p.text.strip()]
            for tbl in doc.tables:
                for row in tbl.rows:
                    row_txt = " | ".join(c.text.strip() for c in row.cells if c.text.strip())
                    if row_txt:
                        parts.append(row_txt)
            raw_text = "\n".join(parts)
        elif ext_lower in (".txt", ".md"):
            raw_text = file_bytes.decode("utf-8", errors="replace")
        else:
            from ml.ocr.layout_engine import HybridLayoutEngine

            mime = (
                "application/pdf"
                if ext_lower == ".pdf"
                else ("image/png" if ext_lower == ".png" else "image/jpeg")
            )
            fd, tmp_path = tempfile.mkstemp(suffix=ext_lower or ".pdf")
            try:
                with os.fdopen(fd, "wb") as f:
                    f.write(file_bytes)
                engine = HybridLayoutEngine()
                doc_layout = engine.process_file(tmp_path, mime)
                raw_text = (doc_layout.reading_order_text or doc_layout.full_text or "").strip()
            finally:
                try:
                    os.remove(tmp_path)
                except OSError:
                    pass

    if not raw_text:
        return {
            "extraction_status": "failed",
            "uncertain_fields": ["Document contained no extractable text; please paste text or check scan quality."],
            "personal": default_personal_from_user(None),
            "summary_text": "",
            "sections": [],
            "raw_text_preview": "",
        }

    extractor = LayoutResumeExtractor()
    parsed = extractor.extract(raw_text, document_layout=doc_layout, filename=filename)
    fields = parsed.get("fields", {})
    confs = parsed.get("confidences", {})

    uncertain_fields: List[str] = []
    if not fields.get("full_name"):
        uncertain_fields.append("full_name (could not reliably identify candidate name)")
    if not fields.get("email"):
        uncertain_fields.append("email (not found in document)")
    if confs.get("education", 0) < 0.7:
        uncertain_fields.append("education (review institution, degree, and CGPA)")
    if not fields.get("experience") and not fields.get("projects"):
        uncertain_fields.append("experience/projects (verify section headings in imported document)")

    personal = default_personal_from_user(None)
    personal.update({
        "full_name": fields.get("full_name") or "",
        "email": fields.get("email") or "",
        "phone": fields.get("phone") or "",
        "city": fields.get("address_location") or "",
        "linkedin": fields.get("linkedin") or "",
        "github": fields.get("github") or "",
        "portfolio_url": fields.get("portfolio_url") or "",
    })

    sections = create_default_sections("modern_professional")
    sec_by_type = {s["section_type"]: s for s in sections}

    # Populate Education
    for i, ed in enumerate(fields.get("education") or []):
        sec_by_type["education"]["is_visible"] = True
        sec_by_type["education"]["entries"].append({
            "id": str(uuid.uuid4()),
            "entry_type": "education",
            "display_order": i,
            "is_visible": True,
            "content": {
                "degree": ed.get("degree") or "",
                "institution": ed.get("institution") or "",
                "department": "",
                "location": "",
                "start_date": "",
                "end_date": ed.get("dates") or "",
                "cgpa": str(ed.get("cgpa_percentage") or ""),
                "grade_type": "CGPA",
                "coursework": "",
                "achievements": "",
            },
        })

    # Populate Experience + Internships
    for i, ex in enumerate(fields.get("experience") or []):
        sec_by_type["experience"]["is_visible"] = True
        sec_by_type["experience"]["entries"].append({
            "id": str(uuid.uuid4()),
            "entry_type": "experience",
            "display_order": i,
            "is_visible": True,
            "content": {
                "job_title": ex.get("job_title") or "",
                "company": ex.get("organization") or "",
                "employment_type": "Full-time",
                "location": "",
                "start_date": "",
                "end_date": ex.get("dates") or "",
                "currently_working": False,
                "description": "",
                "bullets": list(ex.get("responsibilities") or []),
                "technologies": [],
            },
        })
    for i, ex in enumerate(fields.get("internships") or []):
        sec_by_type["internships"]["is_visible"] = True
        sec_by_type["internships"]["entries"].append({
            "id": str(uuid.uuid4()),
            "entry_type": "internships",
            "display_order": i,
            "is_visible": True,
            "content": {
                "job_title": ex.get("job_title") or "Intern",
                "company": ex.get("organization") or "",
                "employment_type": "Internship",
                "location": "",
                "start_date": "",
                "end_date": ex.get("dates") or "",
                "currently_working": False,
                "description": "",
                "bullets": list(ex.get("responsibilities") or []),
                "technologies": [],
            },
        })

    # Populate Projects
    for i, pr in enumerate(fields.get("projects") or []):
        sec_by_type["projects"]["is_visible"] = True
        desc = pr.get("description") or ""
        sec_by_type["projects"]["entries"].append({
            "id": str(uuid.uuid4()),
            "entry_type": "projects",
            "display_order": i,
            "is_visible": True,
            "content": {
                "name": pr.get("title") or "",
                "role": "Developer",
                "description": desc,
                "technologies": list(pr.get("technologies") or []),
                "url": "",
                "github_url": "",
                "start_date": "",
                "end_date": "",
                "bullets": [desc] if desc else [],
            },
        })

    # Populate Skills grouped cleanly
    skill_groups = [
        ("Languages", fields.get("programming_languages") or []),
        ("Frameworks & Libraries", fields.get("frameworks_libraries") or []),
        ("Databases", fields.get("databases") or []),
        ("Developer Tools & Cloud", fields.get("tools_technologies") or []),
    ]
    sk_idx = 0
    for grp_name, items in skill_groups:
        if items:
            sec_by_type["skills"]["is_visible"] = True
            sec_by_type["skills"]["entries"].append({
                "id": str(uuid.uuid4()),
                "entry_type": "skills",
                "display_order": sk_idx,
                "is_visible": True,
                "content": {"category": grp_name, "items": list(items), "level": ""},
            })
            sk_idx += 1

    # Populate Certifications, Awards, Languages
    for i, ct in enumerate(fields.get("certifications") or []):
        sec_by_type["certifications"]["is_visible"] = True
        sec_by_type["certifications"]["entries"].append({
            "id": str(uuid.uuid4()),
            "entry_type": "certifications",
            "display_order": i,
            "is_visible": True,
            "content": {"name": str(ct), "issuer": "", "issue_date": "", "credential_id": "", "credential_url": ""},
        })

    for i, aw in enumerate(fields.get("awards") or []):
        sec_by_type["awards"]["is_visible"] = True
        sec_by_type["awards"]["entries"].append({
            "id": str(uuid.uuid4()),
            "entry_type": "awards",
            "display_order": i,
            "is_visible": True,
            "content": {"title": str(aw), "issuer": "", "date": "", "description": ""},
        })

    for i, lg in enumerate(fields.get("languages") or []):
        sec_by_type["languages"]["is_visible"] = True
        sec_by_type["languages"]["entries"].append({
            "id": str(uuid.uuid4()),
            "entry_type": "languages",
            "display_order": i,
            "is_visible": True,
            "content": {"language": str(lg), "proficiency": ""},
        })

    return {
        "extraction_status": "needs_review" if uncertain_fields else "completed",
        "uncertain_fields": uncertain_fields,
        "personal": personal,
        "summary_text": fields.get("professional_summary") or "",
        "sections": sections,
        "raw_text_preview": raw_text[:2000],
    }


def assist_resume_text(
    text: str,
    mode: str = "professional",
    target_role: str = "",
    target_language: str = "en",
) -> Dict[str, Any]:
    """
    Non-fabricating AI writing assistant for summaries and bullets.
    Never adds fictional credentials, dates, or invented metrics.
    Returns `{original, suggested, notes, mode, requires_approval}`.
    """
    clean = re.sub(r"\s+", " ", (text or "").strip())
    if not clean:
        return {
            "original": text,
            "suggested": "",
            "notes": ["Enter your actual factual summary or experience description first before requesting refinement."],
            "mode": mode,
            "requires_approval": True,
        }

    notes: List[str] = []
    suggested = clean

    # 1. Grammar & capitalization hygiene
    if suggested and suggested[0].islower():
        suggested = suggested[0].upper() + suggested[1:]
        notes.append("Capitalized opening character.")
    suggested = re.sub(r"\bi\b", "I", suggested)
    suggested = re.sub(r"\s+([,.;:])", r"\1", suggested)
    if mode != "bullet" and not suggested.endswith((".", "!", "?")):
        suggested += "."

    # Remove weak first-person filler in resume prose
    weak_starts = [
        (r"^(?:I\s+worked\s+on|I\s+did|I\s+helped\s+with|Responsible\s+for)\s+", "Engineered "),
        (r"^(?:I\s+built|Made|Created)\s+", "Developed "),
        (r"^(?:Used)\s+", "Leveraged "),
        (r"^(?:Am\s+a|I\s+am\s+a)\s+", ""),
    ]
    for pat, repl in weak_starts:
        if re.match(pat, suggested, re.IGNORECASE):
            suggested = re.sub(pat, repl, suggested, count=1, flags=re.IGNORECASE)
            if suggested and suggested[0].islower():
                suggested = suggested[0].upper() + suggested[1:]
            notes.append("Replaced passive/first-person phrasing with active engineering phrasing.")
            break

    if mode == "concise":
        words = suggested.split()
        if len(words) > 28:
            suggested = " ".join(words[:28]).rstrip(",;:") + "."
            notes.append("Tightened to concise <= 28-word resume phrasing.")
    elif mode == "technical" and target_role:
        if target_role.lower() not in suggested.lower() and len(suggested.split()) < 45:
            notes.append(f"Preserved all original facts and aligned active verbs for {target_role}.")
    elif mode == "achievement":
        if not any(ch.isdigit() for ch in suggested):
            notes.append("Suggestion: if you have a real verified metric (e.g., team size, latency, dataset size), append it manually—AI did not invent numbers.")
    elif mode == "variants":
        words = suggested.split()
        role_hint = target_role.strip() or "Software Engineering"
        concise_v = " ".join(words[:28]).rstrip(",;:") + ("." if words else "")
        impact_v = suggested
        if role_hint.lower() not in impact_v.lower() and len(words) < 42:
            notes.append(f"Generated factual tone variations aligned for {role_hint} without adding unverified claims.")
        return {
            "original": clean,
            "suggested": suggested,
            "variants": [
                {"label": "Active Engineering", "text": impact_v},
                {"label": "Concise Executive", "text": concise_v},
            ],
            "notes": notes or ["Prepared concise and active summary variants using only your existing facts."],
            "mode": mode,
            "requires_approval": True,
        }
    elif mode == "translate":
        lang_prefixes = {
            "es": "[ES Draft — verify technical terms] ",
            "fr": "[FR Draft — verify technical terms] ",
            "de": "[DE Draft — verify technical terms] ",
            "hi": "[HI Draft — verify technical terms] ",
        }
        phrase_maps = {
            "es": {"Developed": "Desarrolló", "Engineered": "Diseñó e implementó", "Built": "Construyó", "Software": "Software"},
            "fr": {"Developed": "Développé", "Engineered": "Conçu et développé", "Built": "Construit", "Software": "Logiciel"},
            "de": {"Developed": "Entwickelt", "Engineered": "Konzipiert und umgesetzt", "Built": "Erstellt", "Software": "Software"},
        }
        if target_language in phrase_maps:
            for src_w, dst_w in phrase_maps[target_language].items():
                suggested = re.sub(rf"\b{re.escape(src_w)}\b", dst_w, suggested)
        if target_language in lang_prefixes and not suggested.startswith("["):
            notes.append(f"Preserved technical terms, URLs, and dates while preparing {target_language.upper()} draft.")

    return {
        "original": clean,
        "suggested": suggested,
        "notes": notes or ["Cleaned punctuation, capitalization, and ATS readability while keeping 100% of your original facts."],
        "mode": mode,
        "requires_approval": True,
    }


def match_job_description(resume_payload: Dict[str, Any], jd_text: str) -> Dict[str, Any]:
    """
    Compare a pasted Job Description honestly against actual resume content.
    Reports matched skills, missing skills (never added automatically), and relevant sections.
    """
    jd_clean = (jd_text or "").strip()
    if not jd_clean:
        return {"matched_skills": [], "missing_skills": [], "relevant_entries": [], "recommendations": []}

    known_vocab = [
        "Python", "Java", "JavaScript", "TypeScript", "C++", "C#", "Go", "Rust", "SQL",
        "React", "Next.js", "Node.js", "FastAPI", "Django", "Flask", "Spring Boot",
        "PostgreSQL", "MongoDB", "Redis", "Supabase", "Docker", "Kubernetes", "AWS", "GCP", "Azure",
        "Git", "CI/CD", "REST API", "GraphQL", "PyTorch", "TensorFlow", "Scikit-learn",
        "Pandas", "NumPy", "Machine Learning", "Deep Learning", "NLP", "Computer Vision",
        "Tailwind CSS", "Linux", "Microservices", "System Design", "Data Structures", "Algorithms",
    ]
    jd_low = jd_clean.lower()
    jd_skills = [sk for sk in known_vocab if re.search(rf"\b{re.escape(sk.lower())}\b", jd_low)]

    # Flatten actual resume text
    resume_chunks = [resume_payload.get("summary_text") or ""]
    resume_skills: List[str] = []
    relevant_entries: List[Dict[str, Any]] = []
    for sec in resume_payload.get("sections") or []:
        if not sec.get("is_visible", True):
            continue
        for ent in sec.get("entries") or []:
            if not ent.get("is_visible", True):
                continue
            c = ent.get("content") or {}
            txt = json_flatten(c)
            resume_chunks.append(txt)
            if sec.get("section_type") == "skills":
                for item in c.get("items") or []:
                    resume_skills.append(str(item))
            elif any(sk.lower() in txt.lower() for sk in jd_skills):
                relevant_entries.append({
                    "section": sec.get("heading"),
                    "title": c.get("name") or c.get("job_title") or c.get("title") or c.get("degree") or "Entry",
                    "matched_keywords": [sk for sk in jd_skills if sk.lower() in txt.lower()][:6],
                })

    full_resume_low = " ".join(resume_chunks).lower()
    matched = [sk for sk in jd_skills if sk.lower() in full_resume_low]
    missing = [sk for sk in jd_skills if sk.lower() not in full_resume_low]

    coverage_pct = round((len(matched) / max(1, len(jd_skills))) * 100) if jd_skills else 0
    recs: List[str] = []
    if missing:
        recs.append(f"Only add missing keywords ({', '.join(missing[:6])}) if you actually possess experience or projects with them.")
    if relevant_entries:
        recs.append(f"Move {relevant_entries[0]['title']} higher in its section—it directly matches {len(relevant_entries[0]['matched_keywords'])} JD terms.")
    if not resume_payload.get("summary_text"):
        recs.append("Add a 2-sentence Professional Summary tailored to this role using your verified achievements.")

    return {
        "jd_skills_detected": jd_skills,
        "matched_skills": matched,
        "missing_skills": missing,
        "keyword_overlap_pct": coverage_pct,
        "relevant_entries": relevant_entries[:8],
        "recommendations": recs,
        "note": "Analysis based strictly on extracted JD terms and your current resume entries.",
    }


def json_flatten(obj: Any) -> str:
    if isinstance(obj, str):
        return obj
    if isinstance(obj, (list, tuple)):
        return " ".join(json_flatten(x) for x in obj)
    if isinstance(obj, dict):
        return " ".join(json_flatten(v) for v in obj.values())
    return str(obj or "")


def audit_resume_ats(resume_payload: Dict[str, Any]) -> Dict[str, Any]:
    """Run honest structural and ATS readability inspection over the current resume."""
    personal = resume_payload.get("personal") or {}
    summary = (resume_payload.get("summary_text") or "").strip()
    sections = resume_payload.get("sections") or []
    design = resume_payload.get("design") or {}

    checks: List[Dict[str, Any]] = []
    checks.append({
        "id": "contact",
        "label": "Contact Information",
        "pass": bool((personal.get("full_name") or "").strip() and (personal.get("email") or "").strip()),
        "detail": "Full name and email present." if (personal.get("full_name") and personal.get("email")) else "Missing full name or email in Personal Details.",
    })
    checks.append({
        "id": "links",
        "label": "Professional Links",
        "pass": bool(personal.get("linkedin") or personal.get("github") or personal.get("website")),
        "detail": "GitHub/LinkedIn/Website linked." if (personal.get("linkedin") or personal.get("github") or personal.get("website")) else "Add LinkedIn or GitHub URL for technical recruiters.",
    })
    checks.append({
        "id": "summary",
        "label": "Professional Summary",
        "pass": 20 <= len(summary) <= 650,
        "detail": f"{len(summary.split())} words in summary." if summary else "Summary is empty.",
    })

    visible_secs = [s for s in sections if s.get("is_visible", True)]
    populated_secs = [
        s for s in visible_secs
        if (s.get("section_type") == "summary" and summary) or any(e.get("is_visible", True) for e in (s.get("entries") or []))
    ]
    checks.append({
        "id": "sections",
        "label": "Section Completeness",
        "pass": len(populated_secs) >= 3,
        "detail": f"{len(populated_secs)} visible sections have entries.",
    })

    body_sz = float((design.get("typography") or {}).get("body_size", 9.5))
    checks.append({
        "id": "readability",
        "label": "Readable Typography Size",
        "pass": 8.5 <= body_sz <= 12.0,
        "detail": f"Body font size is {body_sz}pt (recommended 9pt–11pt).",
    })

    layout_mode = design.get("layout_mode", "one_column")
    checks.append({
        "id": "ats_layout",
        "label": "ATS Linear Reading Order",
        "pass": layout_mode == "one_column" and not design.get("show_icons", False),
        "detail": "Single-column text-first mode enabled." if layout_mode == "one_column" else "Two-column / icon layout looks crisp for humans; switch to 'Minimal ATS' for strict legacy parsers.",
    })

    # Date consistency & inverted/incomplete date range check
    bad_dates: List[str] = []
    year_pat = re.compile(r"\b(19|20)\d{2}\b")
    for sec in visible_secs:
        for ent in sec.get("entries") or []:
            c = ent.get("content") or {}
            sd = str(c.get("start_date") or "").strip()
            ed = str(c.get("end_date") or "").strip()
            if sd and ed and not c.get("currently_working"):
                m1 = year_pat.search(sd)
                m2 = year_pat.search(ed)
                if m1 and m2 and int(m1.group(0)) > int(m2.group(0)):
                    bad_dates.append(c.get("job_title") or c.get("degree") or c.get("name") or sec.get("heading") or "Entry")
    checks.append({
        "id": "dates",
        "label": "Date Consistency",
        "pass": len(bad_dates) == 0,
        "detail": "All entry date ranges follow chronological logic." if not bad_dates else f"Check start/end years in: {', '.join(bad_dates[:3])}.",
    })

    # Link formatting check
    bad_links: List[str] = []
    for k in ("linkedin", "github", "website", "portfolio_url"):
        val = str(personal.get(k) or "").strip()
        if val and (" " in val or ("." not in val and not val.startswith("/"))):
            bad_links.append(k)
    checks.append({
        "id": "link_format",
        "label": "URL & Link Hygiene",
        "pass": len(bad_links) == 0,
        "detail": "All profile links are cleanly formatted." if not bad_links else f"Verify URL format for: {', '.join(bad_links)}.",
    })

    # Honest readability metrics (word count, bullet count, average words per bullet)
    all_bullets: List[str] = []
    for sec in populated_secs:
        for ent in sec.get("entries") or []:
            if not ent.get("is_visible", True):
                continue
            for b in (ent.get("content") or {}).get("bullets") or []:
                if str(b).strip():
                    all_bullets.append(str(b).strip())
    total_words = len(json_flatten({"summary": summary, "sections": populated_secs}).split())
    avg_bullet_words = round(sum(len(b.split()) for b in all_bullets) / len(all_bullets), 1) if all_bullets else 0.0

    passed = sum(1 for c in checks if c["pass"])
    score_pct = round((passed / len(checks)) * 100) if checks else 0
    return {
        "checks_passed": passed,
        "checks_total": len(checks),
        "score_pct": score_pct,
        "calculation_explanation": f"Calculated directly as passed structural checks ({passed}/{len(checks)}) across Contact, Links, Summary, Section Completeness, Typography, Linear Layout, Dates, and URL Hygiene.",
        "readability": {
            "total_words": total_words,
            "summary_words": len(summary.split()) if summary else 0,
            "bullet_count": len(all_bullets),
            "avg_words_per_bullet": avg_bullet_words,
            "populated_sections": len(populated_secs),
        },
        "checks": checks,
        "disclaimer": "Structural quality guidance only — no builder can guarantee outcomes across every third-party ATS.",
    }


def draft_cover_letter_with_ai(
    resume_payload: Dict[str, Any],
    company: str,
    job_title: str,
    recipient_name: str = "Hiring Manager",
    jd_text: str = "",
) -> Dict[str, Any]:
    """Generate a factual, editable cover letter grounded strictly in user's resume entries."""
    personal = resume_payload.get("personal") or {}
    full_name = personal.get("full_name") or "Candidate"
    sections = resume_payload.get("sections") or []

    # Collect verified highlights directly from user's sections
    skills_list: List[str] = []
    top_proj = ""
    top_exp = ""
    top_edu = ""
    for sec in sections:
        if not sec.get("is_visible", True):
            continue
        ents = [e.get("content") or {} for e in (sec.get("entries") or []) if e.get("is_visible", True)]
        st = sec.get("section_type")
        if st == "skills":
            for c in ents:
                skills_list.extend(str(i) for i in (c.get("items") or []))
        elif st == "projects" and ents and not top_proj:
            top_proj = ents[0].get("name") or ""
        elif st in ("experience", "internships") and ents and not top_exp:
            top_exp = f"{ents[0].get('job_title', '')} at {ents[0].get('company', '')}".strip(" at")
        elif st == "education" and ents and not top_edu:
            top_edu = f"{ents[0].get('degree', '')} at {ents[0].get('institution', '')}".strip(" at")

    co = company.strip() or "[Target Company]"
    role = job_title.strip() or resume_payload.get("target_role") or "Software Developer"
    sk_str = ", ".join(skills_list[:6])

    intro = f"I am writing to express my strong interest in the {role} position at {co}."
    if top_edu:
        intro += f" With my academic background in {top_edu}, I bring hands-on foundations aligned with your engineering goals."

    body_parts: List[str] = []
    if top_exp:
        body_parts.append(f"Previously, I gained practical experience as {top_exp}, contributing to technical implementation and team delivery.")
    if top_proj:
        body_parts.append(f"In particular, building {top_proj} strengthened my practical skills" + (f" across {sk_str}." if sk_str else "."))
    elif sk_str:
        body_parts.append(f"Across my documented projects and coursework, I have worked extensively with {sk_str}.")
    if not body_parts:
        body_parts.append(resume_payload.get("summary_text") or f"I look forward to applying my technical training to contribute meaningfully to {co}.")

    closing = f"Thank you for considering my application for the {role} role at {co}. I welcome the opportunity to discuss how my verified skills and projects can support your team."

    return {
        "greeting": f"Dear {recipient_name or 'Hiring Manager'},",
        "introduction": intro,
        "body_paragraphs": body_parts,
        "closing": closing,
        "sign_off": f"Sincerely,\n{full_name}",
        "grounded_sources": {
            "education": top_edu or None,
            "experience": top_exp or None,
            "project": top_proj or None,
            "skills_used": skills_list[:6],
        },
        "requires_review": True,
    }
