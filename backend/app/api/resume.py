"""
CertiNexus AI — Resume API

Compiles verified student portfolio data, certificates, and extracted skills
into structured resume formats for preview, customization, and export.
"""

from typing import Any, Dict, List, Optional
import copy
import json
import os
import uuid
from datetime import datetime
from fastapi import APIRouter, Body, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.auth import get_current_user_dep
from app.core.config import settings
from app.database.connection import get_db
from app.models.certificate import Certificate, ResumeRecord, StudentSkill
from app.models.resume import (
    CoverLetter,
    ResumeDesignSetting,
    ResumeEntry,
    ResumeExport,
    ResumeImport,
    ResumeSection,
    ResumeTemplate,
    ResumeVersion,
)
from app.models.user import User
from app.schemas.schemas import CertificateResponse, SkillResponse, UserProfile
from app.services.academic_reconciliation_service import build_academic_trajectory
from app.services.ats_resume_service import (
    compile_ats_resume,
    render_ats_resume_docx,
    render_ats_resume_pdf,
)
from app.services.resume_studio_pdf import (
    render_cover_letter_pdf,
    render_resume_studio_docx,
    render_resume_studio_pdf,
    render_resume_studio_txt,
)
from app.services.resume_studio_service import (
    assist_resume_text,
    audit_resume_ats,
    build_portfolio_sources,
    create_default_sections,
    default_personal_from_user,
    draft_cover_letter_with_ai,
    hydrate_resume_record,
    match_job_description,
    parse_uploaded_resume,
    persist_resume_tree,
)
from app.services.resume_templates_catalog import (
    TEMPLATES_CATALOG,
    get_template_definition,
    seed_resume_templates,
)
from app.services.skill_graph_service import build_skill_graph
from app.services.supabase_service import (
    delete_object,
    is_supabase_storage_enabled,
    upload_bytes,
)

router = APIRouter()


class ResumeCustomization(BaseModel):
    template: str = "modern"
    title: Optional[str] = "Software Systems Student & Developer"
    summary: Optional[str] = None
    selected_certificate_ids: Optional[List[str]] = None
    selected_skills: Optional[List[str]] = None
    show_contact: bool = True
    show_education: bool = True
    show_certificates: bool = True
    show_skills: bool = True


class ResumeDataResponse(BaseModel):
    user: UserProfile
    headline: str
    summary: str
    contact_email: str
    institution: Optional[str] = None
    department: Optional[str] = None
    graduation_year: Optional[str] = None
    skills: List[SkillResponse]
    certificates: List[CertificateResponse]
    total_verified_certificates: int


@router.get("/data", response_model=ResumeDataResponse)
async def get_resume_data(
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Retrieve compiled profile, skill, and certificate data for resume generation."""
    certs = (
        db.query(Certificate)
        .filter(Certificate.user_id == user.id)
        .order_by(Certificate.issue_date.desc().nullslast(), Certificate.created_at.desc())
        .all()
    )

    skills = (
        db.query(StudentSkill)
        .filter(StudentSkill.user_id == user.id)
        .order_by(StudentSkill.occurrence_count.desc(), StudentSkill.confidence.desc())
        .all()
    )

    headline = user.department or "Software Systems Student"
    summary = (
        user.bio
        or f"Motivated {user.department or 'Software Systems'} student at {user.institution or 'University'} with a verified portfolio of {len(certs)} academic and professional achievements."
    )

    verified_count = sum(1 for c in certs if c.is_reviewed or (c.ai_confidence_level == "high"))

    return ResumeDataResponse(
        user=UserProfile.model_validate(user),
        headline=headline,
        summary=summary,
        contact_email=user.email,
        institution=user.institution,
        department=user.department,
        graduation_year=user.graduation_year,
        skills=[SkillResponse.model_validate(s) for s in skills],
        certificates=[CertificateResponse.model_validate(c) for c in certs],
        total_verified_certificates=verified_count,
    )


@router.post("/generate")
async def generate_resume(
    customization: ResumeCustomization,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Generate structured resume payload formatted for the selected template."""
    query = db.query(Certificate).filter(Certificate.user_id == user.id)
    if customization.selected_certificate_ids:
        query = query.filter(Certificate.id.in_(customization.selected_certificate_ids))
    certs = query.order_by(Certificate.issue_date.desc().nullslast(), Certificate.created_at.desc()).all()

    skill_query = db.query(StudentSkill).filter(StudentSkill.user_id == user.id)
    if customization.selected_skills:
        skill_query = skill_query.filter(StudentSkill.skill_name.in_(customization.selected_skills))
    skills = skill_query.order_by(StudentSkill.occurrence_count.desc()).all()

    resume_sections = {
        "template": customization.template,
        "header": {
            "name": user.full_name or user.username,
            "title": customization.title,
            "email": user.email if customization.show_contact else None,
            "institution": user.institution if customization.show_education else None,
            "department": user.department if customization.show_education else None,
            "graduation_year": user.graduation_year if customization.show_education else None,
        },
        "summary": customization.summary or user.bio or "Dedicated software systems scholar.",
        "skills": [s.skill_name for s in skills] if customization.show_skills else [],
        "certificates": [
            {
                "id": c.id,
                "title": c.title or "Verified Certificate",
                "organization": c.organization,
                "category": c.category or c.ai_category,
                "issue_date": c.issue_date,
                "credential_id": c.certificate_id_extracted,
                "confidence": c.ai_confidence,
            }
            for c in certs
        ] if customization.show_certificates else [],
    }

    return {
        "status": "success",
        "resume": resume_sections,
    }


class SaveResumeToPortfolioRequest(BaseModel):
    title: Optional[str] = "FlowCV Professional Resume"
    headline: Optional[str] = None
    summary: Optional[str] = None
    template: str = "flow_modern"
    accent: Optional[str] = "indigo"
    skills: List[str] = []
    projects: Optional[List[Dict[str, Any]]] = None
    experience_bullets: Optional[List[str]] = None
    contact_phone: Optional[str] = None
    contact_location: Optional[str] = None


@router.post("/save-to-portfolio")
async def save_resume_to_portfolio(
    payload: SaveResumeToPortfolioRequest,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Save the customized FlowCV resume as an accredited document in the user's digital portfolio."""
    import uuid
    from datetime import datetime

    cert_title = f"FlowCV Resume — {payload.headline or 'Professional CV'}"

    # Check if an existing FlowCV resume exists for this user to update, or create a new one
    existing_resume = (
        db.query(Certificate)
        .filter(Certificate.user_id == user.id, Certificate.document_type == "resume", Certificate.title.like("FlowCV Resume%"))
        .first()
    )

    if existing_resume:
        existing_resume.title = cert_title
        existing_resume.category = "Resume / CV"
        existing_resume.ai_category = "Resume / CV"
        existing_resume.ai_summary = payload.summary or "FlowCV ATS-Optimized Professional Resume"
        existing_resume.extracted_skills = payload.skills
        existing_resume.extraction_data = {
            "headline": payload.headline,
            "summary": payload.summary,
            "template": payload.template,
            "accent": payload.accent,
            "projects": payload.projects,
            "experience_bullets": payload.experience_bullets,
            "phone": payload.contact_phone,
            "location": payload.contact_location,
            "saved_at": datetime.utcnow().isoformat(),
        }
        existing_resume.updated_at = datetime.utcnow()
        db.commit()
        db.refresh(existing_resume)
        return {
            "status": "success",
            "message": "Updated FlowCV Resume in Digital Portfolio",
            "certificate_id": existing_resume.id,
            "title": existing_resume.title,
        }
    else:
        new_resume = Certificate(
            id=str(uuid.uuid4()),
            user_id=user.id,
            title=cert_title,
            recipient_name=user.full_name or user.username,
            organization="CertiNexus FlowCV Resume Studio",
            document_type="resume",
            category="Resume / CV",
            ai_category="Resume / CV",
            status="completed",
            ai_confidence=0.99,
            ai_confidence_level="high",
            ai_summary=payload.summary or "FlowCV ATS-Optimized Professional Resume",
            extracted_skills=payload.skills,
            is_reviewed=True,
            is_public=user.portfolio_public,
            created_at=datetime.utcnow(),
            extraction_data={
                "headline": payload.headline,
                "summary": payload.summary,
                "template": payload.template,
                "accent": payload.accent,
                "projects": payload.projects,
                "experience_bullets": payload.experience_bullets,
                "phone": payload.contact_phone,
                "location": payload.contact_location,
                "saved_at": datetime.utcnow().isoformat(),
            },
        )
        db.add(new_resume)
        db.commit()
        db.refresh(new_resume)
        return {
            "status": "success",
            "message": "Added FlowCV Resume to Digital Portfolio",
            "certificate_id": new_resume.id,
            "title": new_resume.title,
        }


class ATSCompileRequest(BaseModel):
    focus: str = "sde"  # "sde" | "data_ml"
    custom_summary: Optional[str] = None
    custom_payload: Optional[Dict[str, Any]] = None


@router.post("/ats-compile")
async def ats_compile_resume(
    req: ATSCompileRequest,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Compile an evidence-grounded single-column ATS resume (SDE or Data/ML focus)."""
    certs = db.query(Certificate).filter(Certificate.user_id == user.id).all()
    skill_graph = build_skill_graph(user.id, user.full_name or user.username, certs)
    academic = build_academic_trajectory(certs)
    compiled = compile_ats_resume(user, certs, skill_graph, academic, focus=req.focus)
    if req.custom_summary:
        compiled["summary"] = req.custom_summary
        compiled["summary_source"] = "user_manual_edit"
    return compiled


@router.post("/ats-export")
async def ats_export_resume(
    req: ATSCompileRequest,
    format: str = Query("pdf", pattern="^(pdf|docx)$"),
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Export single-column ATS-friendly resume as PDF or DOCX."""
    if req.custom_payload:
        compiled = req.custom_payload
    else:
        certs = db.query(Certificate).filter(Certificate.user_id == user.id).all()
        skill_graph = build_skill_graph(user.id, user.full_name or user.username, certs)
        academic = build_academic_trajectory(certs)
        compiled = compile_ats_resume(user, certs, skill_graph, academic, focus=req.focus)
        if req.custom_summary:
            compiled["summary"] = req.custom_summary

    focus_tag = (req.focus or "sde").lower()
    if format == "docx":
        data_bytes = render_ats_resume_docx(compiled)
        return Response(
            content=data_bytes,
            media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            headers={"Content-Disposition": f'attachment; filename="certinexus-ats-{focus_tag}.docx"'},
        )

    pdf_bytes = render_ats_resume_pdf(compiled)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="certinexus-ats-{focus_tag}.pdf"'},
    )


# =============================================================================
# RESUME STUDIO — Normalized CRUD, Templates, Portfolio Sync, Import, AI, Export
# =============================================================================

class CreateResumeRequest(BaseModel):
    title: str = "Untitled Resume"
    target_role: str = "Software Developer"
    template_id: str = "modern_professional"
    language: str = "en"
    region: str = "IN"
    page_size: str = "A4"
    is_master: bool = False
    personal: Optional[Dict[str, Any]] = None
    summary_text: Optional[str] = None
    sections: Optional[List[Dict[str, Any]]] = None
    design: Optional[Dict[str, Any]] = None
    settings: Optional[Dict[str, Any]] = None


class UpdateResumeRequest(BaseModel):
    title: Optional[str] = None
    target_role: Optional[str] = None
    template_id: Optional[str] = None
    language: Optional[str] = None
    region: Optional[str] = None
    page_size: Optional[str] = None
    status: Optional[str] = None
    is_master: Optional[bool] = None
    personal: Optional[Dict[str, Any]] = None
    summary_text: Optional[str] = None
    sections: Optional[List[Dict[str, Any]]] = None
    design: Optional[Dict[str, Any]] = None
    settings: Optional[Dict[str, Any]] = None


class DuplicateResumeRequest(BaseModel):
    title: Optional[str] = None
    target_role: Optional[str] = None


class SnapshotVersionRequest(BaseModel):
    label: Optional[str] = ""
    changed_sections: Optional[List[str]] = None


class AIAssistRequest(BaseModel):
    text: str = ""
    mode: str = "professional"  # professional | concise | technical | achievement | grammar | bullet | translate
    target_role: str = ""
    target_language: str = "en"


class JDMatchRequest(BaseModel):
    resume: Dict[str, Any]
    job_description: str


class CoverLetterRequest(BaseModel):
    resume_id: Optional[str] = None
    title: str = "Cover Letter"
    company: str = ""
    job_title: str = ""
    recipient_name: str = "Hiring Manager"
    content: Dict[str, Any] = {}
    design_settings: Dict[str, Any] = {}


class AICoverLetterDraftRequest(BaseModel):
    resume_id: Optional[str] = None
    resume: Optional[Dict[str, Any]] = None
    company: str = ""
    job_title: str = ""
    recipient_name: str = "Hiring Manager"
    job_description: str = ""


def _get_owned_resume(db: Session, resume_id: str, user_id: str) -> ResumeRecord:
    rec = (
        db.query(ResumeRecord)
        .filter(ResumeRecord.id == resume_id, ResumeRecord.user_id == user_id)
        .first()
    )
    if not rec:
        raise HTTPException(status_code=404, detail="Resume not found")
    return rec


@router.get("/templates")
async def list_resume_templates(
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Return all active data-driven resume templates, seeding Supabase table if empty."""
    try:
        cnt = db.query(ResumeTemplate).count()
        if cnt < len(TEMPLATES_CATALOG):
            seed_resume_templates(db)
        rows = db.query(ResumeTemplate).filter(ResumeTemplate.is_active == True).all()  # noqa: E712
        if rows:
            by_id = {r.id: r.template_definition for r in rows}
            ordered = [by_id[t["id"]] for t in TEMPLATES_CATALOG if t["id"] in by_id]
            return {"templates": ordered}
    except Exception:
        db.rollback()
    return {"templates": TEMPLATES_CATALOG}


@router.get("/portfolio-sources")
async def get_portfolio_sources(
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Return authorized CertiNexus student portfolio sources for selective resume import."""
    certs = (
        db.query(Certificate)
        .filter(Certificate.user_id == user.id)
        .order_by(Certificate.created_at.desc())
        .all()
    )
    skill_graph = build_skill_graph(user.id, user.full_name or user.username, certs)
    academic = build_academic_trajectory(certs)
    return build_portfolio_sources(user, certs, skill_graph, academic)


@router.get("/resumes")
async def list_resumes(
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """List all saved resumes belonging to the authenticated student."""
    rows = (
        db.query(ResumeRecord)
        .filter(ResumeRecord.user_id == user.id)
        .order_by(ResumeRecord.updated_at.desc())
        .all()
    )
    return {"resumes": [hydrate_resume_record(r) for r in rows]}


@router.post("/resumes")
async def create_resume(
    payload: CreateResumeRequest,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Create a new Resume Studio document with normalized sections, design, and initial version."""
    tpl = get_template_definition(payload.template_id)
    personal = payload.personal if payload.personal is not None else default_personal_from_user(user)
    summary_text = payload.summary_text or ""
    sections = payload.sections if payload.sections is not None else create_default_sections(tpl["id"])
    design = copy.deepcopy(payload.design or tpl["template_definition"])

    new_id = str(uuid.uuid4())
    rec = ResumeRecord(
        id=new_id,
        user_id=user.id,
        title=payload.title.strip() or "Untitled Resume",
        target_role=payload.target_role.strip() or "Software Developer",
        focus="data_ml" if "data" in payload.target_role.lower() or "ml" in payload.target_role.lower() else "sde",
        template=tpl["id"],
        template_id=tpl["id"],
        language=payload.language,
        region=payload.region,
        page_size=payload.page_size,
        is_master=payload.is_master,
        current_version=1,
        settings=payload.settings or {"show_page_numbers": True, "footer_text": ""},
        structured_data={"personal": personal, "summary_text": summary_text, "sections": sections},
    )
    db.add(rec)
    db.flush()

    hydrated = persist_resume_tree(
        db,
        rec,
        {
            "personal": personal,
            "summary_text": summary_text,
            "sections": sections,
            "design": design,
        },
    )
    db.add(
        ResumeVersion(
            resume_id=rec.id,
            version_number=1,
            label="Initial Creation",
            snapshot={
                "title": hydrated["title"],
                "template_id": hydrated["template_id"],
                "personal": hydrated["personal"],
                "summary_text": hydrated["summary_text"],
                "sections": hydrated["sections"],
                "design": hydrated["design"],
            },
            changed_sections=["created"],
        )
    )
    db.commit()
    db.refresh(rec)
    return hydrate_resume_record(rec)


@router.get("/resumes/{resume_id}")
async def get_resume_detail(
    resume_id: str,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    rec = _get_owned_resume(db, resume_id, user.id)
    return hydrate_resume_record(rec)


@router.put("/resumes/{resume_id}")
async def update_resume(
    resume_id: str,
    payload: UpdateResumeRequest,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Transactional save / debounced autosave for content, sections, and design."""
    rec = _get_owned_resume(db, resume_id, user.id)
    return persist_resume_tree(db, rec, payload.model_dump(exclude_unset=True))


@router.post("/resumes/{resume_id}/duplicate")
async def duplicate_resume(
    resume_id: str,
    payload: DuplicateResumeRequest,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Create an independent tailored version copy without mutating the source/master resume."""
    src = _get_owned_resume(db, resume_id, user.id)
    hyd = hydrate_resume_record(src)
    new_req = CreateResumeRequest(
        title=payload.title or f"{hyd['title']} (Tailored Copy)",
        target_role=payload.target_role or hyd["target_role"],
        template_id=hyd["template_id"],
        language=hyd["language"],
        region=hyd["region"],
        page_size=hyd["page_size"],
        is_master=False,
        personal=copy.deepcopy(hyd["personal"]),
        summary_text=hyd["summary_text"],
        sections=[
            {
                **s,
                "id": str(uuid.uuid4()),
                "entries": [{**e, "id": str(uuid.uuid4())} for e in (s.get("entries") or [])],
            }
            for s in (hyd.get("sections") or [])
        ],
        design=copy.deepcopy(hyd["design"]),
        settings=copy.deepcopy(hyd.get("settings") or {}),
    )
    return await create_resume(new_req, user=user, db=db)


@router.delete("/resumes/{resume_id}")
async def delete_resume(
    resume_id: str,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    rec = _get_owned_resume(db, resume_id, user.id)
    for ex in list(rec.exports or []):
        if ex.file_path and is_supabase_storage_enabled():
            delete_object(ex.storage_bucket or settings.SUPABASE_RESUMES_BUCKET, ex.file_path)
    db.delete(rec)
    db.commit()
    return {"status": "deleted", "id": resume_id}


@router.post("/resumes/{resume_id}/versions")
async def create_resume_version(
    resume_id: str,
    payload: SnapshotVersionRequest,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    rec = _get_owned_resume(db, resume_id, user.id)
    hyd = hydrate_resume_record(rec)
    next_ver = int(rec.current_version or 1) + 1
    rec.current_version = next_ver
    ver = ResumeVersion(
        resume_id=rec.id,
        version_number=next_ver,
        label=payload.label or f"Snapshot v{next_ver}",
        snapshot={
            "title": hyd["title"],
            "template_id": hyd["template_id"],
            "personal": hyd["personal"],
            "summary_text": hyd["summary_text"],
            "sections": hyd["sections"],
            "design": hyd["design"],
        },
        changed_sections=payload.changed_sections or [],
    )
    db.add(ver)
    db.commit()
    db.refresh(rec)
    out = hydrate_resume_record(rec)
    out["version_number"] = next_ver
    out["snapshot_id"] = ver.id
    return out


@router.post("/resumes/{resume_id}/versions/{version_id}/restore")
async def restore_resume_version(
    resume_id: str,
    version_id: str,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    rec = _get_owned_resume(db, resume_id, user.id)
    ver = (
        db.query(ResumeVersion)
        .filter(ResumeVersion.id == version_id, ResumeVersion.resume_id == rec.id)
        .first()
    )
    if not ver:
        raise HTTPException(status_code=404, detail="Version snapshot not found")
    snap = ver.snapshot or {}
    return persist_resume_tree(db, rec, snap)


@router.post("/resumes/{resume_id}/versions/{version_id}/rename")
async def rename_resume_version(
    resume_id: str,
    version_id: str,
    payload: Dict[str, Any] = Body(...),
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    rec = _get_owned_resume(db, resume_id, user.id)
    ver = db.query(ResumeVersion).filter(ResumeVersion.id == version_id, ResumeVersion.resume_id == rec.id).first()
    if not ver:
        raise HTTPException(status_code=404, detail="Version snapshot not found")
    label = str(payload.get("label") or "").strip()[:120]
    if not label:
        raise HTTPException(status_code=400, detail="Version label is required")
    ver.label = label
    db.commit()
    return {"id": ver.id, "label": ver.label, "version_number": ver.version_number}


@router.get("/resumes/{resume_id}/versions/compare")
async def compare_resume_versions(
    resume_id: str,
    v1: str = Query(...),
    v2: Optional[str] = Query(None, description="Second version ID; omit to compare against live resume"),
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Compare two resume snapshots (or snapshot vs current live resume)."""
    rec = _get_owned_resume(db, resume_id, user.id)
    ver1 = db.query(ResumeVersion).filter(ResumeVersion.id == v1, ResumeVersion.resume_id == rec.id).first()
    if not ver1:
        raise HTTPException(status_code=404, detail="Base version snapshot not found")
    snap1 = ver1.snapshot or {}
    if v2:
        ver2 = db.query(ResumeVersion).filter(ResumeVersion.id == v2, ResumeVersion.resume_id == rec.id).first()
        if not ver2:
            raise HTTPException(status_code=404, detail="Target version snapshot not found")
        snap2 = ver2.snapshot or {}
        label2 = ver2.label
    else:
        snap2 = hydrate_resume_record(rec)
        label2 = "Current Live Resume"

    s1_map = {s.get("section_type"): len(s.get("entries") or []) for s in (snap1.get("sections") or [])}
    s2_map = {s.get("section_type"): len(s.get("entries") or []) for s in (snap2.get("sections") or [])}
    all_keys = sorted(set(s1_map.keys()) | set(s2_map.keys()))
    section_diffs = [
        {"section_type": k, "v1_entries": s1_map.get(k, 0), "v2_entries": s2_map.get(k, 0), "delta": s2_map.get(k, 0) - s1_map.get(k, 0)}
        for k in all_keys
        if s1_map.get(k, 0) != s2_map.get(k, 0)
    ]

    return {
        "v1": {"id": ver1.id, "label": ver1.label, "version_number": ver1.version_number, "template_id": snap1.get("template_id")},
        "v2": {"id": v2 or "live", "label": label2, "template_id": snap2.get("template_id")},
        "title_changed": snap1.get("title") != snap2.get("title"),
        "template_changed": snap1.get("template_id") != snap2.get("template_id"),
        "summary_changed": (snap1.get("summary_text") or "").strip() != (snap2.get("summary_text") or "").strip(),
        "section_diffs": section_diffs,
    }


@router.post("/import")
async def import_existing_resume(
    file: Optional[UploadFile] = File(None),
    pasted_text: Optional[str] = Form(None),
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Parse PDF, DOCX, PNG, JPG, or pasted resume text and persist raw file in Supabase Storage."""
    file_bytes: Optional[bytes] = None
    filename = "pasted_resume.txt"
    storage_path = ""

    if file is not None:
        filename = file.filename or "uploaded_resume.pdf"
        ext = os.path.splitext(filename)[1].lower()
        if ext not in (".pdf", ".docx", ".png", ".jpg", ".jpeg", ".webp", ".txt"):
            raise HTTPException(status_code=400, detail="Unsupported file type. Use PDF, DOCX, PNG, JPG, or TXT.")
        file_bytes = await file.read()
        if len(file_bytes) > 15 * 1024 * 1024:
            raise HTTPException(status_code=400, detail="Resume file exceeds 15 MB limit.")
        storage_path = f"{user.id}/resume_imports/{uuid.uuid4()}_{os.path.basename(filename)}"
        if is_supabase_storage_enabled():
            try:
                upload_bytes(settings.SUPABASE_DOCS_BUCKET, storage_path, file_bytes, file.content_type)
            except Exception:
                pass

    if not file_bytes and not (pasted_text or "").strip():
        raise HTTPException(status_code=400, detail="Provide either a resume file or pasted resume text.")

    parsed = parse_uploaded_resume(file_bytes=file_bytes, filename=filename, pasted_text=pasted_text)

    imp = ResumeImport(
        user_id=user.id,
        original_filename=filename,
        storage_bucket=settings.SUPABASE_DOCS_BUCKET,
        storage_path=storage_path,
        extraction_status=parsed["extraction_status"],
        extracted_content={
            "personal": parsed["personal"],
            "summary_text": parsed["summary_text"],
            "sections": parsed["sections"],
        },
        uncertain_fields=parsed["uncertain_fields"],
    )
    db.add(imp)
    db.commit()
    db.refresh(imp)

    return {
        "import_id": imp.id,
        "original_filename": filename,
        "extraction_status": parsed["extraction_status"],
        "uncertain_fields": parsed["uncertain_fields"],
        "personal": parsed["personal"],
        "summary_text": parsed["summary_text"],
        "sections": parsed["sections"],
        "raw_text_preview": parsed["raw_text_preview"],
    }


@router.get("/imports")
async def list_resume_imports(
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(ResumeImport)
        .filter(ResumeImport.user_id == user.id)
        .order_by(ResumeImport.created_at.desc())
        .all()
    )
    return {
        "imports": [
            {
                "id": r.id,
                "original_filename": r.original_filename,
                "extraction_status": r.extraction_status,
                "storage_path": r.storage_path,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ]
    }


@router.delete("/imports/{import_id}")
async def delete_resume_import(
    import_id: str,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    imp = (
        db.query(ResumeImport)
        .filter(ResumeImport.id == import_id, ResumeImport.user_id == user.id)
        .first()
    )
    if not imp:
        raise HTTPException(status_code=404, detail="Import record not found")
    if imp.storage_path and is_supabase_storage_enabled():
        delete_object(imp.storage_bucket or settings.SUPABASE_DOCS_BUCKET, imp.storage_path)
    db.delete(imp)
    db.commit()
    return {"status": "deleted", "id": import_id}


@router.post("/resumes/{resume_id}/export")
async def export_resume_studio(
    resume_id: str,
    format: str = Query("pdf", pattern="^(pdf|docx|txt|json)$"),
    page_size: Optional[str] = Query(None, pattern="^(A4|Letter|Legal)$"),
    disposition: str = Query("attachment", pattern="^(attachment|inline)$"),
    payload: Optional[Dict[str, Any]] = Body(None),
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Compile selectable PDF, DOCX, Plain Text, or JSON backup matching the preview design."""
    rec = _get_owned_resume(db, resume_id, user.id)
    hyd = hydrate_resume_record(rec)
    if isinstance(payload, dict):
        if payload.get("format") in ("pdf", "docx", "txt", "json"):
            format = payload["format"]
        if payload.get("page_size") in ("A4", "Letter", "Legal"):
            page_size = payload["page_size"]
    if page_size:
        hyd["page_size"] = page_size

    safe_slug = "".join(c if c.isalnum() or c in "-_" else "_" for c in (hyd["title"] or "Resume")).strip("_") or "Resume"
    if format == "docx":
        out_bytes = render_resume_studio_docx(hyd)
        media = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        ext = "docx"
    elif format == "txt":
        out_bytes = render_resume_studio_txt(hyd)
        media = "text/plain; charset=utf-8"
        ext = "txt"
    elif format == "json":
        out_bytes = json.dumps(hyd, indent=2, default=str).encode("utf-8")
        media = "application/json"
        ext = "json"
    else:
        out_bytes = render_resume_studio_pdf(hyd)
        media = "application/pdf"
        ext = "pdf"

    storage_path = f"{user.id}/resumes/{rec.id}/{safe_slug}_{int(datetime.utcnow().timestamp())}.{ext}"
    if is_supabase_storage_enabled():
        try:
            upload_bytes(settings.SUPABASE_RESUMES_BUCKET, storage_path, out_bytes, media)
        except Exception:
            pass

    now = datetime.utcnow()
    rec.last_exported_at = now
    rec.status = "Exported"
    rec.storage_path = storage_path
    db.add(
        ResumeExport(
            resume_id=rec.id,
            user_id=user.id,
            storage_bucket=settings.SUPABASE_RESUMES_BUCKET,
            file_path=storage_path,
            format=ext,
            page_size=hyd["page_size"],
            export_status="completed",
            file_size=len(out_bytes),
        )
    )
    db.commit()

    return Response(
        content=out_bytes,
        media_type=media,
        headers={"Content-Disposition": f'{disposition}; filename="{safe_slug}.{ext}"'},
    )


@router.post("/ai/assist")
async def ai_assist_endpoint(
    req: AIAssistRequest,
    user: User = Depends(get_current_user_dep),
):
    return assist_resume_text(
        text=req.text,
        mode=req.mode,
        target_role=req.target_role,
        target_language=req.target_language,
    )


@router.post("/ai/jd-match")
async def ai_jd_match_endpoint(
    req: JDMatchRequest,
    user: User = Depends(get_current_user_dep),
):
    return match_job_description(req.resume, req.job_description)


@router.post("/ai/ats-audit")
async def ai_ats_audit_endpoint(
    payload: Dict[str, Any],
    user: User = Depends(get_current_user_dep),
):
    return audit_resume_ats(payload)


# =============================================================================
# COVER LETTER STUDIO
# =============================================================================

@router.get("/cover-letters")
async def list_cover_letters(
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(CoverLetter)
        .filter(CoverLetter.user_id == user.id)
        .order_by(CoverLetter.updated_at.desc())
        .all()
    )
    return {
        "cover_letters": [
            {
                "id": cl.id,
                "resume_id": cl.resume_id,
                "title": cl.title,
                "company": cl.company,
                "job_title": cl.job_title,
                "recipient_name": cl.recipient_name,
                "content": cl.content or {},
                "design_settings": cl.design_settings or {},
                "created_at": cl.created_at.isoformat() if cl.created_at else None,
                "updated_at": cl.updated_at.isoformat() if cl.updated_at else None,
            }
            for cl in rows
        ]
    }


@router.post("/cover-letters")
async def create_cover_letter(
    req: CoverLetterRequest,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    cl = CoverLetter(
        user_id=user.id,
        resume_id=req.resume_id,
        title=req.title or f"Cover Letter — {req.company or 'Application'}",
        company=req.company,
        job_title=req.job_title,
        recipient_name=req.recipient_name or "Hiring Manager",
        content=req.content or {},
        design_settings=req.design_settings or {},
    )
    db.add(cl)
    db.commit()
    db.refresh(cl)
    return {
        "id": cl.id,
        "resume_id": cl.resume_id,
        "title": cl.title,
        "company": cl.company,
        "job_title": cl.job_title,
        "recipient_name": cl.recipient_name,
        "content": cl.content,
        "design_settings": cl.design_settings,
        "updated_at": cl.updated_at.isoformat() if cl.updated_at else None,
    }


@router.put("/cover-letters/{cl_id}")
async def update_cover_letter(
    cl_id: str,
    req: CoverLetterRequest,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    cl = db.query(CoverLetter).filter(CoverLetter.id == cl_id, CoverLetter.user_id == user.id).first()
    if not cl:
        raise HTTPException(status_code=404, detail="Cover letter not found")
    cl.resume_id = req.resume_id
    cl.title = req.title
    cl.company = req.company
    cl.job_title = req.job_title
    cl.recipient_name = req.recipient_name
    cl.content = req.content
    cl.design_settings = req.design_settings
    cl.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(cl)
    return {
        "id": cl.id,
        "resume_id": cl.resume_id,
        "title": cl.title,
        "company": cl.company,
        "job_title": cl.job_title,
        "recipient_name": cl.recipient_name,
        "content": cl.content,
        "design_settings": cl.design_settings,
        "updated_at": cl.updated_at.isoformat() if cl.updated_at else None,
    }


@router.delete("/cover-letters/{cl_id}")
async def delete_cover_letter(
    cl_id: str,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    cl = db.query(CoverLetter).filter(CoverLetter.id == cl_id, CoverLetter.user_id == user.id).first()
    if not cl:
        raise HTTPException(status_code=404, detail="Cover letter not found")
    db.delete(cl)
    db.commit()
    return {"status": "deleted", "id": cl_id}


@router.post("/cover-letters/ai-draft")
async def ai_draft_cover_letter_endpoint(
    req: AICoverLetterDraftRequest,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    resume_payload = req.resume
    if not resume_payload and req.resume_id:
        rec = _get_owned_resume(db, req.resume_id, user.id)
        resume_payload = hydrate_resume_record(rec)
    if not resume_payload:
        resume_payload = {"personal": default_personal_from_user(user), "summary_text": user.bio or "", "sections": []}
    return draft_cover_letter_with_ai(
        resume_payload=resume_payload,
        company=req.company,
        job_title=req.job_title,
        recipient_name=req.recipient_name,
        jd_text=req.job_description,
    )


@router.post("/cover-letters/{cl_id}/export")
async def export_cover_letter_pdf(
    cl_id: str,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    cl = db.query(CoverLetter).filter(CoverLetter.id == cl_id, CoverLetter.user_id == user.id).first()
    if not cl:
        raise HTTPException(status_code=404, detail="Cover letter not found")
    personal = default_personal_from_user(user)
    design = cl.design_settings or {}
    if cl.resume_id:
        rec = db.query(ResumeRecord).filter(ResumeRecord.id == cl.resume_id, ResumeRecord.user_id == user.id).first()
        if rec:
            hyd = hydrate_resume_record(rec)
            personal = hyd["personal"]
            if not design:
                design = hyd["design"]

    pdf_bytes = render_cover_letter_pdf(
        {
            "title": cl.title,
            "company": cl.company,
            "job_title": cl.job_title,
            "recipient_name": cl.recipient_name,
            "content": cl.content or {},
            "design_settings": design,
        },
        personal=personal,
    )
    safe_name = "".join(c if c.isalnum() or c in "-_" else "_" for c in (cl.title or "Cover_Letter")).strip("_") or "Cover_Letter"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{safe_name}.pdf"'},
    )


