"""
CertiNexus AI — Users API (Profile, Privacy Data Export, Audit Trail & Account Deletion)
"""

import os
from datetime import datetime

from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from app.api.auth import clear_auth_cookies, get_current_user_dep
from app.core.config import settings
from app.database.connection import get_db
from app.models.ai_assistant import AIAttachment
from app.models.certificate import Achievement, AuditEvent, Certificate, GeneratedReport, ShareLink, StudentSkill
from app.models.resume import ResumeExport
from app.models.user import User
from app.schemas.schemas import UserProfile, UserUpdate
from app.services.provenance_intelligence_service import log_audit_event
from app.services.supabase_service import delete_object, delete_supabase_auth_user, is_supabase_storage_enabled

router = APIRouter()


@router.get("/me", response_model=UserProfile)
@router.get("/profile", response_model=UserProfile)
async def get_me(user: User = Depends(get_current_user_dep)):
    """Get current user profile."""
    return user


@router.patch("/me", response_model=UserProfile)
@router.patch("/profile", response_model=UserProfile)
async def update_me(
    data: UserUpdate,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Update current user profile in Supabase PostgreSQL."""
    update_data = data.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(user, field, value)
    log_audit_event(db, user.id, "profile_updated", "user", user.id, {"fields": list(update_data.keys())})
    db.commit()
    db.refresh(user)
    return user


@router.get("/me/audit-log")
async def get_audit_log(
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(AuditEvent)
        .filter(AuditEvent.user_id == user.id)
        .order_by(AuditEvent.created_at.desc())
        .limit(100)
        .all()
    )
    return {
        "events": [
            {
                "id": r.id,
                "action": r.action,
                "resource_type": r.resource_type,
                "resource_id": r.resource_id,
                "details": r.details or {},
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ]
    }


@router.get("/me/export")
async def export_user_data(
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """GDPR / India DPDP data portability JSON export (preserves identity masking)."""
    certs = db.query(Certificate).filter(Certificate.user_id == user.id).all()
    skills = db.query(StudentSkill).filter(StudentSkill.user_id == user.id).all()
    achievements = db.query(Achievement).filter(Achievement.user_id == user.id).all()
    shares = db.query(ShareLink).filter(ShareLink.user_id == user.id).all()
    audits = db.query(AuditEvent).filter(AuditEvent.user_id == user.id).order_by(AuditEvent.created_at.desc()).limit(100).all()

    log_audit_event(db, user.id, "data_exported", "user", user.id)
    db.commit()

    return {
        "exported_at": datetime.utcnow().isoformat() + "Z",
        "profile": {
            "id": user.id,
            "email": user.email,
            "username": user.username,
            "full_name": user.full_name,
            "institution": user.institution,
            "department": user.department,
            "bio": user.bio,
        },
        "certificates": [
            {
                "id": c.id,
                "title": c.title,
                "original_filename": c.original_filename,
                "category": c.category,
                "document_type": c.document_type,
                "organization": c.organization,
                "issue_date": c.issue_date,
                "ai_confidence": c.ai_confidence,
                "status": c.status,
                "is_reviewed": c.is_reviewed,
                "extracted_skills": c.extracted_skills or [],
                "extraction_data": c.extraction_data or {},
            }
            for c in certs
        ],
        "skills": [{"skill_name": s.skill_name, "occurrence_count": s.occurrence_count, "verified": s.verified} for s in skills],
        "achievements": [{"id": a.id, "title": a.title, "category": a.category, "organization": a.organization, "issue_date": a.issue_date} for a in achievements],
        "share_links": [{"id": sl.id, "title": sl.title, "is_active": sl.is_active, "view_count": sl.view_count} for sl in shares],
        "recent_audit_events": [{"action": a.action, "resource_type": a.resource_type, "created_at": a.created_at.isoformat() if a.created_at else None} for a in audits],
    }


@router.delete("/me")
async def delete_user_account(
    response: Response,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Permanently delete the authenticated student's account, storage blobs, embeddings, and Auth link."""
    certs = db.query(Certificate).filter(Certificate.user_id == user.id).all()
    for cert in certs:
        if cert.file_path and os.path.exists(cert.file_path):
            try:
                os.remove(cert.file_path)
            except Exception:
                pass
        if getattr(cert, "storage_path", "") and is_supabase_storage_enabled():
            delete_object(cert.storage_bucket or settings.SUPABASE_DOCS_BUCKET, cert.storage_path)

    if is_supabase_storage_enabled():
        for att in db.query(AIAttachment).filter(AIAttachment.user_id == user.id).all():
            if att.storage_path:
                delete_object(att.storage_bucket or settings.SUPABASE_DOCS_BUCKET, att.storage_path)
        for exp in db.query(ResumeExport).filter(ResumeExport.user_id == user.id).all():
            if getattr(exp, "file_path", ""):
                delete_object(getattr(exp, "storage_bucket", None) or settings.SUPABASE_RESUMES_BUCKET, exp.file_path)
        for rep in db.query(GeneratedReport).filter(GeneratedReport.user_id == user.id).all():
            if getattr(rep, "storage_path", ""):
                delete_object(getattr(rep, "storage_bucket", None) or settings.SUPABASE_REPORTS_BUCKET, rep.storage_path)

    auth_uid = getattr(user, "auth_user_id", None)
    db.delete(user)
    db.commit()
    if auth_uid:
        delete_supabase_auth_user(str(auth_uid))
    clear_auth_cookies(response)
    return {"status": "account_deleted"}
