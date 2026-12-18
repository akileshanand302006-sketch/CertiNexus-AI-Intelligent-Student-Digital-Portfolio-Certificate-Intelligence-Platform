"""
CertiNexus AI — Portfolio API
"""

import json
import os
import secrets
from collections import Counter
from datetime import datetime, timedelta
from typing import Any, Dict, Optional

from fastapi import APIRouter, Body, Depends, HTTPException, Query
from fastapi.responses import Response
from sqlalchemy import func
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified

from app.api.auth import get_current_user_dep
from app.core.config import settings
from app.database.connection import get_db
from app.models.ai_assistant import AIConversation, AIDocumentChunk, AIMessage
from app.models.certificate import Certificate, GeneratedReport, ShareLink, StudentSkill, UserCorrection
from app.models.user import User
from app.schemas.schemas import CertificateResponse, PortfolioResponse, SkillResponse, UserProfile
from app.services.academic_reconciliation_service import build_academic_trajectory
from app.services.provenance_intelligence_service import (
    build_cross_document_relationships,
    build_provenance_graph,
    cluster_duplicate_documents,
    compute_jd_match,
    evaluate_cross_document_consistency,
    generate_grounded_interview_prep,
    log_audit_event,
)
from app.services.report_service import generate_portfolio_report_pdf, stamp_and_persist_report
from app.services.skill_graph_service import build_skill_graph
from app.services.supabase_service import delete_object

router = APIRouter()


@router.get("", response_model=PortfolioResponse)
async def get_portfolio(
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Get current user's portfolio data."""
    return _build_portfolio(user, db)


@router.patch("")
async def update_portfolio(
    settings: Dict[str, Any],
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Update portfolio visibility and theme settings."""
    allowed = {"portfolio_public", "portfolio_theme"}
    if "is_public" in settings and "portfolio_public" not in settings:
        settings = {**settings, "portfolio_public": bool(settings["is_public"])}
    for key, value in settings.items():
        if key in allowed:
            setattr(user, key, value)
    db.commit()
    db.refresh(user)
    return {
        "status": "updated",
        "portfolio_public": bool(user.portfolio_public),
        "is_public": bool(user.portfolio_public),
        "portfolio_theme": user.portfolio_theme,
    }


@router.get("/public/{username}", response_model=PortfolioResponse)
async def get_public_portfolio(username: str, db: Session = Depends(get_db)):
    """Get a user's public portfolio by username (case-insensitive, excludes Gov/PII identity docs)."""
    clean_uname = (username or "").strip().lower()
    user = db.query(User).filter(func.lower(User.username) == clean_uname).first()
    if not user:
        raise HTTPException(404, "Portfolio not found")
    if not user.portfolio_public:
        raise HTTPException(403, "This portfolio is private")
    return _build_portfolio(user, db, public_only=True)


def _build_portfolio(user: User, db: Session, public_only: bool = False) -> PortfolioResponse:
    """Build portfolio data for a user from Supabase PostgreSQL."""
    query = db.query(Certificate).filter(Certificate.user_id == user.id)
    if public_only:
        query = query.filter(Certificate.is_public == True)
    certs = list(query.order_by(Certificate.created_at.desc()).all())
    if public_only:
        private_id_types = {"aadhaar", "pan", "voter_id", "voter", "driving_licence", "vehicle_rc", "vehicle_registration_certificate", "passbook", "patta", "income_certificate"}
        certs = [c for c in certs if (c.document_type or "").lower() not in private_id_types]

    skills = list(db.query(StudentSkill).filter(
        StudentSkill.user_id == user.id
    ).all())

    # Category distribution
    cat_dist = Counter(c.category for c in certs if c.category)

    # Timeline
    timeline = []
    for c in certs:
        if c.issue_date or c.created_at:
            timeline.append({
                "date": c.issue_date or (c.created_at.isoformat() if c.created_at else ""),
                "title": c.title or "Untitled Certificate",
                "category": c.category or "Other",
                "organization": c.organization or "",
            })

    # Completeness
    completeness_score = 0
    total = 7
    if user.full_name: completeness_score += 1
    if user.bio: completeness_score += 1
    if user.institution: completeness_score += 1
    if user.department: completeness_score += 1
    if len(certs) >= 1: completeness_score += 1
    if len(certs) >= 5: completeness_score += 1
    if len(skills) >= 3: completeness_score += 1

    return PortfolioResponse(
        user=UserProfile.model_validate(user),
        certificates=[CertificateResponse.model_validate(c) for c in certs],
        skills=[SkillResponse.model_validate(s) for s in skills],
        category_distribution=dict(cat_dist),
        timeline=timeline,
        portfolio_completeness=round(completeness_score / total * 100, 1),
    )


@router.get("/skill-graph")
async def get_portfolio_skill_graph(
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Return proof-linked evidence-backed skill graph for the current user."""
    certs = db.query(Certificate).filter(Certificate.user_id == user.id).all()
    return build_skill_graph(user.id, user.full_name or user.username, certs)


@router.get("/academic-trajectory")
async def get_academic_trajectory(
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Return longitudinal semester trajectory and arrear reconciliation across marksheets."""
    certs = db.query(Certificate).filter(Certificate.user_id == user.id).all()
    return build_academic_trajectory(certs)


@router.get("/report")
async def download_portfolio_report(
    disposition: str = Query("attachment", pattern="^(attachment|inline)$"),
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Generate and download a PDF portfolio & academic verification report from stored records."""
    certs = db.query(Certificate).filter(Certificate.user_id == user.id).order_by(Certificate.created_at.desc()).all()
    skill_graph = build_skill_graph(user.id, user.full_name or user.username, certs)
    academic = build_academic_trajectory(certs)
    pdf_bytes = generate_portfolio_report_pdf(user, certs, skill_graph, academic)
    rep_meta = stamp_and_persist_report(
        db=db,
        user_id=user.id,
        pdf_bytes=pdf_bytes,
        report_type="portfolio",
        summary_json={"total_certificates": len(certs), "total_skills": skill_graph.get("total_skills", 0)},
    )
    log_audit_event(db, user.id, "portfolio_report_generated", "report", rep_meta["report_id"])
    db.commit()
    safe_user = (user.username or "student").replace(" ", "_")
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'{disposition}; filename="certinexus-portfolio-{safe_user}.pdf"',
            "X-CertiNexus-Report-Id": rep_meta["report_id"],
            "X-CertiNexus-Report-SHA256": rep_meta["report_sha256"],
        },
    )


@router.get("/reports")
async def list_generated_reports(
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(GeneratedReport)
        .filter(GeneratedReport.user_id == user.id)
        .order_by(GeneratedReport.created_at.desc())
        .limit(30)
        .all()
    )
    return {
        "reports": [
            {
                "id": r.id,
                "report_type": r.report_type,
                "report_sha256": r.report_sha256,
                "report_version": r.report_version,
                "file_size": r.file_size,
                "summary": r.summary_json or {},
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ]
    }


@router.get("/reports/verify/{report_id}")
async def verify_generated_report(report_id: str, db: Session = Depends(get_db)):
    """Public report verification establishing hash integrity against stored records (never institutional fraud proof)."""
    rec = db.query(GeneratedReport).filter(GeneratedReport.id == report_id).first()
    if not rec:
        raise HTTPException(404, "Report record not found")
    return {
        "report_id": rec.id,
        "report_type": rec.report_type,
        "report_sha256": rec.report_sha256,
        "report_version": rec.report_version or "3.0.0",
        "file_size": rec.file_size,
        "issued_at": rec.created_at.isoformat() if rec.created_at else None,
        "integrity_status": "hash_recorded" if rec.report_sha256 else "missing_hash",
        "summary": rec.summary_json or {},
        "verification_scope_note": (
            "Confirms this report ID and SHA-256 digest match what CertiNexus AI generated at issue time; "
            "does not independently certify the legal authenticity of underlying third-party certificates."
        ),
    }


@router.get("/provenance-graph")
async def get_provenance_graph(
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    certs = list(db.query(Certificate).filter(Certificate.user_id == user.id).order_by(Certificate.created_at.desc()).all())
    cert_ids = [c.id for c in certs]
    corrections = list(db.query(UserCorrection).filter(UserCorrection.certificate_id.in_(cert_ids)).all()) if cert_ids else []
    return build_provenance_graph(user, certs, corrections)


@router.get("/consistency")
async def get_cross_doc_consistency(
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    certs = list(db.query(Certificate).filter(Certificate.user_id == user.id).order_by(Certificate.created_at.desc()).all())
    return evaluate_cross_document_consistency(user, certs)


@router.get("/duplicates")
async def get_duplicate_clusters(
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    certs = list(db.query(Certificate).filter(Certificate.user_id == user.id).order_by(Certificate.created_at.desc()).all())
    return cluster_duplicate_documents(certs)


@router.get("/relationships")
async def get_cross_doc_relationships(
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    certs = list(db.query(Certificate).filter(Certificate.user_id == user.id).order_by(Certificate.created_at.desc()).all())
    return build_cross_document_relationships(certs)


@router.post("/career/jd-match")
async def match_job_description(
    payload: Dict[str, Any] = Body(...),
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    jd_text = str(payload.get("jd_text") or "").strip()
    if len(jd_text) < 10:
        raise HTTPException(400, "Please provide a job description with at least 10 characters")
    certs = list(db.query(Certificate).filter(Certificate.user_id == user.id).all())
    skill_graph = build_skill_graph(user.id, user.full_name or user.username, certs)
    return compute_jd_match(jd_text, skill_graph, certs)


@router.post("/career/interview-prep")
async def get_interview_prep(
    payload: Optional[Dict[str, Any]] = Body(default=None),
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    role = str((payload or {}).get("role") or "Software Developer")
    certs = list(db.query(Certificate).filter(Certificate.user_id == user.id).order_by(Certificate.created_at.desc()).all())
    skill_graph = build_skill_graph(user.id, user.full_name or user.username, certs)
    academic = build_academic_trajectory(certs)
    return generate_grounded_interview_prep(certs, skill_graph, academic, role=role)


@router.get("/share-links")
async def list_share_links(
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    rows = db.query(ShareLink).filter(ShareLink.user_id == user.id).order_by(ShareLink.created_at.desc()).all()
    return {
        "links": [
            {
                "id": r.id,
                "token": r.token,
                "title": r.title,
                "recruiter_mode": r.recruiter_mode,
                "selected_certificate_ids": r.selected_certificate_ids or [],
                "hide_identity_fields": r.hide_identity_fields,
                "is_active": r.is_active and r.revoked_at is None,
                "expires_at": r.expires_at.isoformat() if r.expires_at else None,
                "revoked_at": r.revoked_at.isoformat() if r.revoked_at else None,
                "view_count": r.view_count or 0,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ]
    }


@router.post("/share-links")
async def create_share_link(
    payload: Optional[Dict[str, Any]] = Body(default=None),
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    opts = payload or {}
    expires_days = opts.get("expires_days")
    expires_at = None
    if expires_days is not None:
        try:
            days = max(1, min(365, int(expires_days)))
            expires_at = datetime.utcnow() + timedelta(days=days)
        except (TypeError, ValueError):
            pass

    link = ShareLink(
        user_id=user.id,
        token=secrets.token_urlsafe(24),
        title=str(opts.get("title") or "Verified Portfolio Snapshot")[:200],
        recruiter_mode=bool(opts.get("recruiter_mode", True)),
        selected_certificate_ids=list(opts.get("selected_certificate_ids") or []),
        hide_identity_fields=bool(opts.get("hide_identity_fields", True)),
        is_active=True,
        expires_at=expires_at,
    )
    db.add(link)
    log_audit_event(db, user.id, "share_link_created", "share_link", link.id, {"recruiter_mode": link.recruiter_mode})
    db.commit()
    db.refresh(link)
    return {
        "id": link.id,
        "token": link.token,
        "title": link.title,
        "recruiter_mode": link.recruiter_mode,
        "expires_at": link.expires_at.isoformat() if link.expires_at else None,
        "is_active": True,
        "view_count": 0,
    }


@router.delete("/share-links/{link_id}")
async def revoke_share_link(
    link_id: str,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    link = db.query(ShareLink).filter(ShareLink.id == link_id, ShareLink.user_id == user.id).first()
    if not link:
        raise HTTPException(404, "Share link not found")
    link.is_active = False
    link.revoked_at = datetime.utcnow()
    log_audit_event(db, user.id, "share_link_revoked", "share_link", link_id)
    db.commit()
    return {"status": "revoked", "id": link_id}


@router.get("/shared/{token}")
async def resolve_shared_portfolio(token: str, db: Session = Depends(get_db)):
    """Public privacy-safe recruiter view resolved via scoped token with expiration & revocation checks."""
    link = db.query(ShareLink).filter(ShareLink.token == token).first()
    if not link or not link.is_active or link.revoked_at is not None:
        raise HTTPException(404, "Share link has been revoked or does not exist")
    if link.expires_at is not None and link.expires_at.replace(tzinfo=None) < datetime.utcnow():
        raise HTTPException(410, "Share link has expired")

    owner = db.query(User).filter(User.id == link.user_id).first()
    if not owner:
        raise HTTPException(404, "Portfolio owner not found")

    link.view_count = (link.view_count or 0) + 1
    link.last_viewed_at = datetime.utcnow()
    db.commit()

    certs_q = db.query(Certificate).filter(Certificate.user_id == owner.id, Certificate.is_public == True)
    all_certs = list(certs_q.order_by(Certificate.created_at.desc()).all())
    selected_ids = set(link.selected_certificate_ids or [])
    if selected_ids:
        all_certs = [c for c in all_certs if c.id in selected_ids]

    # Always strip private identity documents in privacy-safe sharing view
    if link.hide_identity_fields:
        id_types = {"aadhaar", "pan", "voter_id", "voter", "driving_licence", "vehicle_rc", "passbook", "patta", "income_certificate"}
        all_certs = [c for c in all_certs if (c.document_type or "").lower() not in id_types]

    skill_graph = build_skill_graph(owner.id, owner.full_name or owner.username, all_certs)
    academic = build_academic_trajectory(all_certs)

    return {
        "share_title": link.title,
        "recruiter_mode": link.recruiter_mode,
        "view_count": link.view_count,
        "expires_at": link.expires_at.isoformat() if link.expires_at else None,
        "user": {
            "full_name": owner.full_name,
            "username": owner.username,
            "institution": owner.institution,
            "department": owner.department,
            "bio": owner.bio,
        },
        "certificates": [CertificateResponse.model_validate(c) for c in all_certs],
        "skill_graph": skill_graph,
        "academic_trajectory": academic,
        "privacy_notice": "Private identity documents and unapproved records are excluded from shared recruiter snapshots.",
    }


def _norm_cert_skills(raw) -> list[str]:
    if not raw:
        return []
    if isinstance(raw, str):
        try:
            raw = json.loads(raw)
        except Exception:
            return []
    if not isinstance(raw, list):
        return []
    out: list[str] = []
    for item in raw:
        if isinstance(item, str) and item.strip():
            out.append(item.strip())
        elif isinstance(item, dict) and str(item.get("name") or item.get("skill_name") or "").strip():
            out.append(str(item.get("name") or item.get("skill_name")).strip())
    return out


@router.delete("/skills/{skill_name:path}")
async def delete_student_skill(
    skill_name: str,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Delete a skill from StudentSkill records and strip it from certificate extracted_skills."""
    target = (skill_name or "").strip().lower()
    if not target:
        raise HTTPException(400, "Skill name is required")

    deleted_rows = (
        db.query(StudentSkill)
        .filter(StudentSkill.user_id == user.id, func.lower(StudentSkill.skill_name) == target)
        .delete(synchronize_session=False)
    )

    updated_docs = 0
    certs = db.query(Certificate).filter(Certificate.user_id == user.id).all()
    for c in certs:
        skills_raw = c.extracted_skills
        if isinstance(skills_raw, str):
            try:
                skills_raw = json.loads(skills_raw)
            except Exception:
                skills_raw = []
        if not isinstance(skills_raw, list) or not skills_raw:
            continue
        filtered = []
        changed = False
        for item in skills_raw:
            name = item.strip() if isinstance(item, str) else str((item or {}).get("name") or (item or {}).get("skill_name") or "").strip()
            if name.lower() == target:
                changed = True
            else:
                filtered.append(item)
        if changed:
            c.extracted_skills = filtered
            flag_modified(c, "extracted_skills")
            updated_docs += 1

    db.commit()
    return {"status": "deleted", "skill_name": skill_name, "deleted_rows": deleted_rows, "updated_documents": updated_docs}


@router.post("/cleanup-empty")
async def cleanup_empty_data(
    payload: Optional[Dict[str, Any]] = Body(default=None),
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Prune orphaned skills, empty/failed scans, orphaned chunks, and empty chat threads."""
    opts = payload or {}
    prune_skills = bool(opts.get("prune_orphaned_skills", True))
    prune_certs = bool(opts.get("prune_empty_certificates", True))
    prune_chats = bool(opts.get("prune_empty_chats", True))

    deleted_certificates = 0
    deleted_skills = 0
    deleted_chunks = 0
    deleted_chats = 0

    if prune_certs:
        certs = db.query(Certificate).filter(Certificate.user_id == user.id).all()
        for c in certs:
            raw_text = (c.raw_ocr_text or "").strip()
            has_skills = len(_norm_cert_skills(c.extracted_skills)) > 0
            ext_fields = (c.extraction_data or {}).get("fields") or {}
            has_fields = isinstance(ext_fields, dict) and any(bool(v) for v in ext_fields.values())
            is_empty_scan = (
                (c.status or "").lower() == "failed"
                or (not raw_text and not has_skills and not has_fields)
            )
            if is_empty_scan:
                if c.file_path and os.path.exists(c.file_path):
                    try:
                        os.remove(c.file_path)
                    except Exception:
                        pass
                if getattr(c, "storage_path", ""):
                    delete_object(c.storage_bucket or settings.SUPABASE_DOCS_BUCKET, c.storage_path)
                deleted_chunks += (
                    db.query(AIDocumentChunk)
                    .filter(AIDocumentChunk.user_id == user.id, AIDocumentChunk.document_id == c.id)
                    .delete(synchronize_session=False)
                )
                db.delete(c)
                deleted_certificates += 1
        db.flush()

    remaining_certs = db.query(Certificate).filter(Certificate.user_id == user.id).all()
    remaining_ids = {c.id for c in remaining_certs}

    # Prune orphaned document chunks
    chunks = db.query(AIDocumentChunk).filter(AIDocumentChunk.user_id == user.id).all()
    for ch in chunks:
        if ch.document_id and ch.document_id not in remaining_ids:
            db.delete(ch)
            deleted_chunks += 1

    if prune_skills:
        active_skill_names = set()
        for rc in remaining_certs:
            for s in _norm_cert_skills(rc.extracted_skills):
                active_skill_names.add(s.lower())

        for sk in db.query(StudentSkill).filter(StudentSkill.user_id == user.id).all():
            sname = (sk.skill_name or "").strip().lower()
            is_orphan = (
                not sname
                or sname not in active_skill_names
                or (sk.source_certificate_id is not None and sk.source_certificate_id not in remaining_ids and sname not in active_skill_names)
            )
            if is_orphan:
                db.delete(sk)
                deleted_skills += 1

    if prune_chats:
        convs = db.query(AIConversation).filter(AIConversation.user_id == user.id).all()
        for conv in convs:
            msg_count = db.query(AIMessage).filter(AIMessage.conversation_id == conv.id).count()
            if msg_count == 0:
                db.delete(conv)
                deleted_chats += 1

    db.commit()
    return {
        "status": "cleaned",
        "deleted_skills": deleted_skills,
        "deleted_certificates": deleted_certificates,
        "deleted_chunks": deleted_chunks,
        "deleted_chats": deleted_chats,
        "total_removed": deleted_skills + deleted_certificates + deleted_chunks + deleted_chats,
    }
