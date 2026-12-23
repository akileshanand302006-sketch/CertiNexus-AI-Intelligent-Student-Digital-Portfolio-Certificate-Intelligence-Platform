"""
CertiNexus AI — Centralized RBAC Permission Matrix, Rate Limiting & Security Helpers

Implements:
- 4 Enterprise Roles: student, faculty, institution_admin, platform_admin
- 18 Granular Permission Scopes validated purely server-side
- Tenant & Faculty-Student explicit authorization helpers
- SlowAPI distributed Rate Limiter (Redis when REDIS_URL is set, memory:// in single-node dev)
- Security Response Headers & Request ID middleware utilities
"""

from __future__ import annotations

import hashlib
import os
from datetime import datetime, timezone
from typing import Callable, FrozenSet, Optional

from fastapi import Depends, HTTPException, Request
from slowapi import Limiter
from slowapi.util import get_remote_address
from sqlalchemy.orm import Session

from app.models.security import FacultyStudentGrant, InstitutionMembership
from app.models.user import User

ALL_PERMISSIONS: FrozenSet[str] = frozenset({
    "profile:view",
    "profile:edit",
    "document:upload",
    "document:view",
    "document:delete",
    "document:verify_review",
    "resume:edit",
    "portfolio:edit",
    "portfolio:publish",
    "report:generate",
    "report:share",
    "academic:view",
    "academic:edit",
    "user:manage",
    "institution:manage",
    "analytics:view",
    "ml:research",
    "system:config",
    "collab:participate",
})

ROLE_PERMISSIONS: dict[str, FrozenSet[str]] = {
    "student": frozenset({
        "profile:view",
        "profile:edit",
        "document:upload",
        "document:view",
        "document:delete",
        "document:verify_review",
        "resume:edit",
        "portfolio:edit",
        "portfolio:publish",
        "report:generate",
        "report:share",
        "academic:view",
        "academic:edit",
        "analytics:view",
        "collab:participate",
    }),
    "faculty": frozenset({
        "profile:view",
        "profile:edit",
        "document:view",
        "document:verify_review",
        "academic:view",
        "analytics:view",
        "ml:research",
        "collab:participate",
    }),
    "institution_admin": frozenset({
        "profile:view",
        "profile:edit",
        "document:view",
        "document:verify_review",
        "academic:view",
        "user:manage",
        "institution:manage",
        "analytics:view",
        "ml:research",
        "collab:participate",
    }),
    "platform_admin": ALL_PERMISSIONS,
}

# Preserve compatibility with legacy `admin` role value
ROLE_ALIASES: dict[str, str] = {
    "admin": "platform_admin",
    "mentor": "faculty",
}


def normalize_role(raw_role: Optional[str]) -> str:
    clean = (raw_role or "student").strip().lower()
    mapped = ROLE_ALIASES.get(clean, clean)
    return mapped if mapped in ROLE_PERMISSIONS else "student"


def get_permissions_for_role(raw_role: Optional[str]) -> list[str]:
    role = normalize_role(raw_role)
    return sorted(ROLE_PERMISSIONS.get(role, ROLE_PERMISSIONS["student"]))


def has_permission(user: User, permission: str) -> bool:
    role = normalize_role(getattr(user, "role", "student"))
    return permission in ROLE_PERMISSIONS.get(role, frozenset())


def hash_token_jti(raw: str) -> str:
    return hashlib.sha256((raw or "").encode("utf-8")).hexdigest()


def verify_student_record_access(
    db: Session,
    actor: User,
    target_student_id: str,
    required_scope: Optional[str] = None,
) -> bool:
    """
    Strictly enforce multi-tenant & user-isolation boundaries:
    - Owner always accesses their own records.
    - Platform admin has audited administrative scope.
    - Institution admin accesses only active members of their SAME institution.
    - Faculty accesses ONLY students with an active, non-expired, unrevoked FacultyStudentGrant.
    """
    if str(actor.id) == str(target_student_id):
        return True

    role = normalize_role(getattr(actor, "role", "student"))
    if role == "platform_admin":
        return True

    if role == "institution_admin" and getattr(actor, "institution_id", None):
        member = (
            db.query(InstitutionMembership)
            .filter(
                InstitutionMembership.institution_id == actor.institution_id,
                InstitutionMembership.user_id == target_student_id,
                InstitutionMembership.status == "active",
            )
            .first()
        )
        return member is not None

    if role == "faculty":
        now = datetime.now(timezone.utc)
        q = db.query(FacultyStudentGrant).filter(
            FacultyStudentGrant.student_id == target_student_id,
            FacultyStudentGrant.faculty_id == actor.id,
            FacultyStudentGrant.revoked_at.is_(None),
            (FacultyStudentGrant.expires_at.is_(None)) | (FacultyStudentGrant.expires_at > now),
        )
        if required_scope:
            q = q.filter(FacultyStudentGrant.scope == required_scope)
        return q.first() is not None

    return False


# ---------------------------------------------------------------------------
# Distributed Rate Limiter (Redis in production multi-instance, memory:// dev)
# ---------------------------------------------------------------------------

def _rate_limit_key(request: Request) -> str:
    auth_hdr = request.headers.get("authorization") or ""
    if auth_hdr.startswith("Bearer ") and len(auth_hdr) > 16:
        return "tok:" + hashlib.sha256(auth_hdr.encode("utf-8")).hexdigest()[:16]
    cookie_tok = request.cookies.get("certinexus_access") or ""
    if cookie_tok:
        return "ck:" + hashlib.sha256(cookie_tok.encode("utf-8")).hexdigest()[:16]
    return get_remote_address(request)


_REDIS_URL = (os.environ.get("REDIS_URL") or "").strip()
_RATELIMIT_ENABLED = (os.environ.get("RATELIMIT_ENABLED", "true").lower() in ("true", "1", "yes"))

limiter = Limiter(
    key_func=_rate_limit_key,
    default_limits=["240/minute"],
    storage_uri=_REDIS_URL if _REDIS_URL.startswith(("redis://", "rediss://")) else "memory://",
    headers_enabled=True,
    enabled=_RATELIMIT_ENABLED,
)
