"""
CertiNexus AI — Multi-Tenant RBAC, Faculty Grants, Notifications & Yjs Collaboration API

Provides server-enforced:
- Role & Permission introspection (`/rbac/me`)
- Tenant-isolated User & Role Administration (`/admin/users`, `/admin/users/{id}/role`)
- Explicit Student-Controlled Faculty/Mentor Access Grants (`/grants/faculty`)
- User-scoped Realtime Notifications (`/notifications`)
- Authorized Yjs Collaborative Editing Sessions (`/collab/sessions`)
"""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, cast

from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.auth import (
    get_current_user_dep,
    require_institution_admin,
    require_permission,
    require_platform_admin,
)
from app.core.security import (
    get_permissions_for_role,
    limiter,
    normalize_role,
    verify_student_record_access,
)
from app.database.connection import get_db
from app.models.certificate import Certificate, ResumeRecord
from app.models.security import (
    CollaborationParticipant,
    CollaborationSession,
    FacultyStudentGrant,
    UserNotification,
)
from app.models.user import User
from app.services.provenance_intelligence_service import log_audit_event

router = APIRouter()


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


# =============================================================================
# RBAC Introspection & Tenant-Isolated Administration
# =============================================================================

@router.get("/rbac/me")
async def get_my_rbac_profile(user: User = Depends(get_current_user_dep)):
    role = normalize_role(getattr(user, "role", "student"))
    return {
        "user_id": user.id,
        "role": role,
        "institution_id": getattr(user, "institution_id", None),
        "permissions": get_permissions_for_role(role),
    }


@router.get("/admin/users")
@limiter.limit("60/minute")
async def list_tenant_users(
    request: Request,
    response: Response,
    admin_user: User = Depends(require_institution_admin),
    db: Session = Depends(get_db),
):
    role = normalize_role(getattr(admin_user, "role", "student"))
    q = db.query(User)
    if role == "institution_admin":
        if not getattr(admin_user, "institution_id", None):
            return {"users": [], "scope": "institution_unassigned"}
        q = q.filter(User.institution_id == admin_user.institution_id)

    users = q.order_by(User.created_at.desc()).limit(200).all()
    return {
        "scope": "platform" if role == "platform_admin" else "institution",
        "users": [
            {
                "id": u.id,
                "username": u.username,
                "full_name": u.full_name,
                "role": normalize_role(u.role),
                "institution": u.institution,
                "institution_id": getattr(u, "institution_id", None),
                "is_active": bool(u.is_active),
                "created_at": u.created_at.isoformat() if u.created_at else None,
            }
            for u in users
        ],
    }


class UpdateUserRoleRequest(BaseModel):
    role: str = Field(..., pattern="^(student|faculty|institution_admin|platform_admin)$")


@router.patch("/admin/users/{target_user_id}/role")
async def update_user_role(
    target_user_id: str,
    req: UpdateUserRoleRequest,
    platform_admin: User = Depends(require_platform_admin),
    db: Session = Depends(get_db),
):
    target = db.query(User).filter(User.id == target_user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="Target user not found")

    old_role = normalize_role(getattr(target, "role", "student"))
    cast(Any, target).role = req.role
    cast(Any, target).token_version = int(getattr(target, "token_version", 1) or 1) + 1
    log_audit_event(
        db,
        platform_admin.id,
        "role_changed",
        "user",
        target.id,
        {"old_role": old_role, "new_role": req.role},
    )
    db.commit()
    return {"status": "updated", "user_id": target.id, "role": req.role}


# =============================================================================
# Explicit Student-Controlled Faculty Access Grants
# =============================================================================

class CreateFacultyGrantRequest(BaseModel):
    faculty_email_or_username: str = Field(..., min_length=3, max_length=180)
    scope: str = Field(default="resume_review", pattern="^(resume_review|portfolio_feedback|academic_advising)$")
    expires_days: int = Field(default=30, ge=1, le=365)


@router.get("/grants/faculty")
async def list_faculty_grants(
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(FacultyStudentGrant)
        .filter(
            (FacultyStudentGrant.student_id == user.id) | (FacultyStudentGrant.faculty_id == user.id),
            FacultyStudentGrant.revoked_at.is_(None),
        )
        .order_by(FacultyStudentGrant.created_at.desc())
        .all()
    )
    out = []
    for g in rows:
        fac = db.query(User).filter(User.id == g.faculty_id).first()
        stu = db.query(User).filter(User.id == g.student_id).first()
        out.append({
            "id": g.id,
            "student_id": g.student_id,
            "student_name": (stu.full_name or stu.username) if stu else "",
            "faculty_id": g.faculty_id,
            "faculty_name": (fac.full_name or fac.username) if fac else "",
            "scope": g.scope,
            "expires_at": g.expires_at.isoformat() if g.expires_at else None,
        })
    return {"grants": out}


@router.post("/grants/faculty")
async def grant_faculty_access(
    req: CreateFacultyGrantRequest,
    student: User = Depends(require_permission("portfolio:edit")),
    db: Session = Depends(get_db),
):
    ident = req.faculty_email_or_username.strip().lower()
    fac = db.query(User).filter((func.lower(User.email) == ident) | (func.lower(User.username) == ident)).first()
    if not fac:
        raise HTTPException(status_code=404, detail="Collaborator / Faculty account not found")
    if fac.id == student.id:
        raise HTTPException(status_code=400, detail="Cannot grant access to yourself")

    existing = (
        db.query(FacultyStudentGrant)
        .filter(
            FacultyStudentGrant.student_id == student.id,
            FacultyStudentGrant.faculty_id == fac.id,
            FacultyStudentGrant.scope == req.scope,
        )
        .first()
    )
    exp = _utcnow() + timedelta(days=req.expires_days)
    if existing:
        existing.revoked_at = None
        existing.expires_at = exp
        grant = existing
    else:
        grant = FacultyStudentGrant(
            student_id=student.id,
            faculty_id=fac.id,
            scope=req.scope,
            can_suggest_edits=True,
            expires_at=exp,
        )
        db.add(grant)
        db.flush()

    db.add(
        UserNotification(
            user_id=fac.id,
            category="grant",
            title=f"{student.full_name or student.username} shared {req.scope.replace('_', ' ')} access",
            body="You now have explicit scoped review access.",
            resource_type="faculty_grant",
            resource_id=grant.id,
        )
    )
    log_audit_event(db, student.id, "faculty_grant_created", "faculty_grant", grant.id, {"faculty_id": fac.id, "scope": req.scope})
    db.commit()
    db.refresh(grant)
    return {"id": grant.id, "faculty_id": fac.id, "scope": grant.scope, "expires_at": grant.expires_at.isoformat()}


@router.delete("/grants/faculty/{grant_id}")
async def revoke_faculty_grant(
    grant_id: str,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    grant = db.query(FacultyStudentGrant).filter(FacultyStudentGrant.id == grant_id, FacultyStudentGrant.student_id == user.id).first()
    if not grant:
        raise HTTPException(status_code=404, detail="Grant not found")
    grant.revoked_at = _utcnow()
    log_audit_event(db, user.id, "faculty_grant_revoked", "faculty_grant", grant_id)
    db.commit()
    return {"status": "revoked", "id": grant_id}


@router.get("/grants/faculty/{student_id}/summary")
async def get_granted_student_summary(
    student_id: str,
    scope: Optional[str] = Query(default=None),
    actor: User = Depends(require_permission("academic:view")),
    db: Session = Depends(get_db),
):
    if not verify_student_record_access(db, actor, student_id, required_scope=scope):
        raise HTTPException(status_code=403, detail="No active authorization or grant for this student's records")
    stu = db.query(User).filter(User.id == student_id).first()
    if not stu:
        raise HTTPException(status_code=404, detail="Student not found")
    certs = db.query(Certificate).filter(Certificate.user_id == stu.id).order_by(Certificate.created_at.desc()).limit(100).all()
    return {
        "student_id": stu.id,
        "student_name": stu.full_name or stu.username,
        "institution": stu.institution,
        "certificate_count": len(certs),
        "certificates": [
            {
                "id": c.id,
                "title": c.title or c.original_filename,
                "category": c.category,
                "organization": c.organization,
                "status": c.status,
            }
            for c in certs
        ],
    }


# =============================================================================
# User-Scoped Realtime Notifications
# =============================================================================

@router.get("/notifications")
async def list_user_notifications(
    unread_only: bool = Query(False),
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    q = db.query(UserNotification).filter(UserNotification.user_id == user.id)
    if unread_only:
        q = q.filter(UserNotification.is_read == False)  # noqa: E712
    rows = q.order_by(UserNotification.created_at.desc()).limit(40).all()
    unread_count = db.query(UserNotification).filter(UserNotification.user_id == user.id, UserNotification.is_read == False).count()  # noqa: E712
    return {
        "unread_count": unread_count,
        "notifications": [
            {
                "id": r.id,
                "category": r.category,
                "title": r.title,
                "body": r.body,
                "resource_type": r.resource_type,
                "resource_id": r.resource_id,
                "is_read": bool(r.is_read),
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ],
    }


@router.post("/notifications/{notif_id}/read")
async def mark_notification_read(
    notif_id: str,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    row = db.query(UserNotification).filter(UserNotification.id == notif_id, UserNotification.user_id == user.id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Notification not found")
    row.is_read = True
    db.commit()
    return {"status": "read", "id": notif_id}


@router.post("/notifications/read-all")
async def mark_all_notifications_read(
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    db.query(UserNotification).filter(UserNotification.user_id == user.id, UserNotification.is_read == False).update({"is_read": True})  # noqa: E712
    db.commit()
    return {"status": "all_read"}


# =============================================================================
# Authorized Yjs Collaborative Editing Sessions (Resume Studio / Mentor Feedback)
# =============================================================================

class CreateCollabSessionRequest(BaseModel):
    resource_type: str = Field(default="resume", pattern="^(resume|portfolio)$")
    resource_id: str = Field(..., min_length=1, max_length=128)
    title: str = Field(default="Collaborative Review", max_length=200)
    invite_email_or_username: Optional[str] = None
    initial_state_b64: str = ""
    snapshot_json: Dict[str, Any] = Field(default_factory=dict)


class SyncCollabUpdateRequest(BaseModel):
    yjs_state_b64: str = Field(..., max_length=500000)
    snapshot_json: Optional[Dict[str, Any]] = None


class InviteCollaboratorRequest(BaseModel):
    email_or_username: str = Field(..., min_length=3, max_length=180)
    role: str = Field(default="editor", pattern="^(editor|commenter)$")


def _get_authorized_collab_session(db: Session, session_id: str, user: User) -> tuple[CollaborationSession, str]:
    sess = db.query(CollaborationSession).filter(CollaborationSession.id == session_id, CollaborationSession.is_active == True).first()  # noqa: E712
    if not sess:
        raise HTTPException(status_code=404, detail="Collaboration session not found")
    if str(sess.owner_id) == str(user.id):
        return sess, "owner"
    part = (
        db.query(CollaborationParticipant)
        .filter(CollaborationParticipant.session_id == sess.id, CollaborationParticipant.user_id == user.id)
        .first()
    )
    if part:
        return sess, part.role
    if verify_student_record_access(db, user, sess.owner_id, required_scope="resume_review"):
        return sess, "editor"
    raise HTTPException(status_code=403, detail="Unauthorized collaboration session access")


@router.get("/collab/sessions")
async def list_collab_sessions(
    user: User = Depends(require_permission("collab:participate")),
    db: Session = Depends(get_db),
):
    owned = db.query(CollaborationSession).filter(CollaborationSession.owner_id == user.id, CollaborationSession.is_active == True).all()  # noqa: E712
    invited_ids = [
        r.session_id
        for r in db.query(CollaborationParticipant).filter(CollaborationParticipant.user_id == user.id).all()
    ]
    invited = (
        db.query(CollaborationSession)
        .filter(CollaborationSession.id.in_(invited_ids), CollaborationSession.is_active == True)  # noqa: E712
        .all()
        if invited_ids
        else []
    )
    seen = {}
    for s in [*owned, *invited]:
        seen[s.id] = {
            "id": s.id,
            "owner_id": s.owner_id,
            "resource_type": s.resource_type,
            "resource_id": s.resource_id,
            "title": s.title,
            "version": s.version,
            "is_owner": str(s.owner_id) == str(user.id),
            "updated_at": s.updated_at.isoformat() if s.updated_at else None,
        }
    return {"sessions": list(seen.values())}


@router.post("/collab/sessions")
async def create_collab_session(
    req: CreateCollabSessionRequest,
    user: User = Depends(require_permission("collab:participate")),
    db: Session = Depends(get_db),
):
    if req.resource_type == "resume":
        rec = db.query(ResumeRecord).filter(ResumeRecord.id == req.resource_id, ResumeRecord.user_id == user.id).first()
        if not rec:
            raise HTTPException(status_code=404, detail="Owned resume resource not found")

    sess = CollaborationSession(
        owner_id=user.id,
        resource_type=req.resource_type,
        resource_id=req.resource_id,
        title=req.title,
        yjs_state_b64=req.initial_state_b64 or "",
        snapshot_json=req.snapshot_json or {},
    )
    db.add(sess)
    db.flush()
    db.add(CollaborationParticipant(session_id=sess.id, user_id=user.id, role="owner"))

    if req.invite_email_or_username:
        ident = req.invite_email_or_username.strip().lower()
        guest = db.query(User).filter((func.lower(User.email) == ident) | (func.lower(User.username) == ident)).first()
        if guest and guest.id != user.id:
            db.add(CollaborationParticipant(session_id=sess.id, user_id=guest.id, role="editor"))
            db.add(
                UserNotification(
                    user_id=guest.id,
                    category="collaboration",
                    title=f"Invited to collaborate on '{req.title}'",
                    body=f"{user.full_name or user.username} started a live review room.",
                    resource_type="collab_session",
                    resource_id=sess.id,
                )
            )

    log_audit_event(db, user.id, "collab_session_created", "collab_session", sess.id, {"resource_id": req.resource_id})
    db.commit()
    db.refresh(sess)
    return {
        "id": sess.id,
        "owner_id": sess.owner_id,
        "resource_type": sess.resource_type,
        "resource_id": sess.resource_id,
        "title": sess.title,
        "version": sess.version,
    }


@router.get("/collab/sessions/{session_id}")
async def get_collab_session_state(
    session_id: str,
    user: User = Depends(require_permission("collab:participate")),
    db: Session = Depends(get_db),
):
    sess, role = _get_authorized_collab_session(db, session_id, user)
    parts = db.query(CollaborationParticipant).filter(CollaborationParticipant.session_id == sess.id).all()
    participants = []
    for p in parts:
        u = db.query(User).filter(User.id == p.user_id).first()
        if u:
            participants.append({"user_id": u.id, "name": u.full_name or u.username, "role": p.role})

    return {
        "id": sess.id,
        "owner_id": sess.owner_id,
        "your_role": role,
        "resource_type": sess.resource_type,
        "resource_id": sess.resource_id,
        "title": sess.title,
        "yjs_state_b64": sess.yjs_state_b64,
        "snapshot_json": sess.snapshot_json or {},
        "version": sess.version,
        "participants": participants,
    }


@router.post("/collab/sessions/{session_id}/sync")
async def sync_collab_session_state(
    session_id: str,
    req: SyncCollabUpdateRequest,
    user: User = Depends(require_permission("collab:participate")),
    db: Session = Depends(get_db),
):
    sess, role = _get_authorized_collab_session(db, session_id, user)
    if role == "commenter":
        raise HTTPException(status_code=403, detail="Commenters cannot overwrite collaborative document state")
    sess.yjs_state_b64 = req.yjs_state_b64
    if req.snapshot_json is not None:
        sess.snapshot_json = req.snapshot_json
    sess.version = int(sess.version or 1) + 1
    sess.updated_at = _utcnow()
    db.commit()
    return {"id": sess.id, "version": sess.version}


@router.post("/collab/sessions/{session_id}/invite")
async def invite_to_collab_session(
    session_id: str,
    req: InviteCollaboratorRequest,
    user: User = Depends(require_permission("collab:participate")),
    db: Session = Depends(get_db),
):
    sess = db.query(CollaborationSession).filter(CollaborationSession.id == session_id, CollaborationSession.owner_id == user.id).first()
    if not sess:
        raise HTTPException(status_code=404, detail="Owned collaboration session not found")
    ident = req.email_or_username.strip().lower()
    guest = db.query(User).filter((func.lower(User.email) == ident) | (func.lower(User.username) == ident)).first()
    if not guest:
        raise HTTPException(status_code=404, detail="Invited user not found")

    existing = (
        db.query(CollaborationParticipant)
        .filter(CollaborationParticipant.session_id == sess.id, CollaborationParticipant.user_id == guest.id)
        .first()
    )
    if existing:
        existing.role = req.role
    else:
        db.add(CollaborationParticipant(session_id=sess.id, user_id=guest.id, role=req.role))
    db.add(
        UserNotification(
            user_id=guest.id,
            category="collaboration",
            title=f"Added to collaborative session '{sess.title}'",
            body=f"Role: {req.role}",
            resource_type="collab_session",
            resource_id=sess.id,
        )
    )
    log_audit_event(db, user.id, "collab_participant_invited", "collab_session", sess.id, {"guest_id": guest.id, "role": req.role})
    db.commit()
    return {"status": "invited", "user_id": guest.id, "role": req.role}
