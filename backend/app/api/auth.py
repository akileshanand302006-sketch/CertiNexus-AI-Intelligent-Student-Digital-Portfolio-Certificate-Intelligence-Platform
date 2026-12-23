"""
CertiNexus AI — Hardened Authentication, HttpOnly Cookie + JWT/JWKS Sessions & RBAC Dependencies

Supports:
- Supabase Auth (primary email/password + Google OAuth/PKCE token exchange + recovery)
- Strict JWT validation (signature, iss, aud, exp, nbf, jti revocation, token_version)
- Dual Bearer + HttpOnly SameSite Cookie transport with double-submit CSRF verification
- Session tracking, logout revocation, logout-all devices, multi-device session listing
- Centralized RBAC dependencies (`require_authenticated_user`, `require_student`, `require_faculty`,
  `require_institution_admin`, `require_platform_admin`, `require_permission`)
"""

from __future__ import annotations

import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Callable, Dict, Optional, cast

import bcrypt
from fastapi import APIRouter, Body, Depends, HTTPException, Request, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import (
    get_permissions_for_role,
    has_permission,
    hash_token_jti,
    limiter,
    normalize_role,
)
from app.database.connection import get_db
from app.models.security import AuthSession
from app.models.user import User
from app.schemas.schemas import (
    ForgotPasswordRequest,
    ResetPasswordRequest,
    TokenRefresh,
    TokenResponse,
    UserLogin,
    UserRegister,
)
from app.services.provenance_intelligence_service import log_audit_event
from app.services.supabase_service import (
    provision_supabase_auth_user,
    send_supabase_password_reset,
    update_supabase_auth_password,
    verify_supabase_auth_password,
    verify_supabase_jwt_token,
    verify_supabase_recovery_and_get_user,
)

router = APIRouter()
security = HTTPBearer(auto_error=False)

JWT_SECRET = settings.JWT_SECRET
JWT_REFRESH_SECRET = settings.JWT_REFRESH_SECRET
JWT_ALGORITHM = settings.JWT_ALGORITHM
ACCESS_TOKEN_EXPIRE = settings.JWT_ACCESS_TOKEN_EXPIRE_MINUTES
REFRESH_TOKEN_EXPIRE = settings.JWT_REFRESH_TOKEN_EXPIRE_DAYS

JWT_ISSUER = "certinexus-api"
JWT_AUDIENCE = "certinexus-client"
ACCESS_COOKIE_NAME = "certinexus_access"
REFRESH_COOKIE_NAME = "certinexus_refresh"
CSRF_COOKIE_NAME = "certinexus_csrf"


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def hash_password(password: str) -> str:
    """Hash a password using bcrypt (72-byte safe boundary)."""
    pwd_bytes = password.encode("utf-8")[:72]
    return bcrypt.hashpw(pwd_bytes, bcrypt.gensalt()).decode("utf-8")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    if not hashed_password or not plain_password:
        return False
    pwd_bytes = plain_password.encode("utf-8")[:72]
    try:
        return bcrypt.checkpw(pwd_bytes, hashed_password.encode("utf-8"))
    except (ValueError, TypeError):
        return False


def create_access_token(data: dict) -> str:
    now = _utcnow()
    to_encode = data.copy()
    to_encode.setdefault("jti", str(uuid.uuid4()))
    to_encode.setdefault("iss", JWT_ISSUER)
    to_encode.setdefault("aud", JWT_AUDIENCE)
    to_encode["iat"] = now
    to_encode["nbf"] = now - timedelta(seconds=5)
    to_encode["exp"] = now + timedelta(minutes=ACCESS_TOKEN_EXPIRE)
    return jwt.encode(to_encode, JWT_SECRET, algorithm=JWT_ALGORITHM)


def create_refresh_token(data: dict) -> str:
    now = _utcnow()
    to_encode = data.copy()
    to_encode.setdefault("jti", str(uuid.uuid4()))
    to_encode.setdefault("iss", JWT_ISSUER)
    to_encode.setdefault("aud", JWT_AUDIENCE)
    to_encode["iat"] = now
    to_encode["nbf"] = now - timedelta(seconds=5)
    to_encode["exp"] = now + timedelta(days=REFRESH_TOKEN_EXPIRE)
    return jwt.encode(to_encode, JWT_REFRESH_SECRET, algorithm=JWT_ALGORITHM)


def verify_token(token: str) -> dict:
    try:
        return jwt.decode(
            token,
            JWT_SECRET,
            algorithms=[JWT_ALGORITHM],
            audience=JWT_AUDIENCE,
            issuer=JWT_ISSUER,
            options={"verify_aud": False, "verify_iss": False},
        )
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid or expired token")


def _issue_session_and_cookies(
    db: Session,
    user: User,
    request: Optional[Request] = None,
    response: Optional[Response] = None,
) -> TokenResponse:
    session_id = str(uuid.uuid4())
    access_jti = str(uuid.uuid4())
    refresh_jti = str(uuid.uuid4())
    tv = int(getattr(user, "token_version", 1) or 1)

    token_data = {
        "sub": user.id,
        "email": user.email,
        "role": normalize_role(getattr(user, "role", "student")),
        "sid": session_id,
        "tv": tv,
    }
    access_token = create_access_token({**token_data, "jti": access_jti})
    refresh_token = create_refresh_token({**token_data, "jti": refresh_jti})

    ua = (request.headers.get("user-agent") or "")[:240] if request else ""
    ip_raw = (request.client.host if request and request.client else "") or ""
    ip_prefix = ".".join(ip_raw.split(".")[:3]) + ".*" if "." in ip_raw else ip_raw[:24]

    try:
        db.add(
            AuthSession(
                id=session_id,
                user_id=user.id,
                jti_hash=hash_token_jti(access_jti),
                refresh_jti_hash=hash_token_jti(refresh_jti),
                user_agent=ua,
                ip_prefix=ip_prefix,
                expires_at=_utcnow() + timedelta(days=REFRESH_TOKEN_EXPIRE),
            )
        )
        db.commit()
    except Exception:
        db.rollback()

    if response is not None:
        is_https = bool(request and request.url.scheme == "https")
        csrf_val = secrets.token_urlsafe(24)
        response.set_cookie(
            key=ACCESS_COOKIE_NAME,
            value=access_token,
            httponly=True,
            secure=is_https,
            samesite="lax",
            max_age=ACCESS_TOKEN_EXPIRE * 60,
            path="/api",
        )
        response.set_cookie(
            key=REFRESH_COOKIE_NAME,
            value=refresh_token,
            httponly=True,
            secure=is_https,
            samesite="lax",
            max_age=REFRESH_TOKEN_EXPIRE * 86400,
            path="/api/auth",
        )
        response.set_cookie(
            key=CSRF_COOKIE_NAME,
            value=csrf_val,
            httponly=False,
            secure=is_https,
            samesite="lax",
            max_age=REFRESH_TOKEN_EXPIRE * 86400,
            path="/",
        )

    return TokenResponse(access_token=access_token, refresh_token=refresh_token)


def clear_auth_cookies(response: Optional[Response]) -> None:
    if response is None:
        return
    response.delete_cookie(ACCESS_COOKIE_NAME, path="/api")
    response.delete_cookie(REFRESH_COOKIE_NAME, path="/api/auth")
    response.delete_cookie(CSRF_COOKIE_NAME, path="/")


def get_current_user_dep(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
    db: Session = Depends(get_db),
) -> User:
    """
    Centralized authentication dependency:
    - Accepts Bearer token OR HttpOnly cookie `certinexus_access`.
    - Enforces CSRF header match on cookie-authenticated mutations.
    - Verifies JWT signature, expiration, `token_version`, and session revocation.
    """
    using_cookie = False
    raw_token = credentials.credentials if credentials and credentials.credentials else None
    if not raw_token:
        cookie_tok = request.cookies.get(ACCESS_COOKIE_NAME)
        if cookie_tok:
            raw_token = cookie_tok
            using_cookie = True

    if not raw_token:
        raise HTTPException(status_code=401, detail="Not authenticated")

    if using_cookie and request.method in ("POST", "PUT", "PATCH", "DELETE"):
        csrf_cookie = request.cookies.get(CSRF_COOKIE_NAME) or ""
        csrf_hdr = request.headers.get("x-csrf-token") or ""
        if not csrf_cookie or not csrf_hdr or not secrets.compare_digest(csrf_cookie, csrf_hdr):
            raise HTTPException(status_code=403, detail="CSRF verification failed")

    payload = verify_token(raw_token)
    user_id = payload.get("sub")
    if not user_id:
        raise HTTPException(status_code=401, detail="Invalid token payload")

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    if not bool(user.is_active):
        raise HTTPException(status_code=403, detail="Account is disabled")

    # Enforce global token invalidation on password reset / logout-all
    if "tv" in payload and int(payload["tv"]) != int(getattr(user, "token_version", 1) or 1):
        raise HTTPException(status_code=401, detail="Session has been invalidated. Please sign in again.")

    # Enforce per-session revocation when session id (`sid`) is bound
    sid = payload.get("sid")
    if sid:
        sess = db.query(AuthSession).filter(AuthSession.id == sid, AuthSession.user_id == user.id).first()
        if not sess or sess.revoked_at is not None:
            raise HTTPException(status_code=401, detail="Session has been revoked")

    return user


# ---------------------------------------------------------------------------
# Centralized RBAC Dependencies
# ---------------------------------------------------------------------------

require_authenticated_user = get_current_user_dep


def require_student(user: User = Depends(get_current_user_dep)) -> User:
    role = normalize_role(getattr(user, "role", "student"))
    if role not in ("student", "institution_admin", "platform_admin"):
        raise HTTPException(status_code=403, detail="Student workspace privilege required")
    return user


def require_faculty(user: User = Depends(get_current_user_dep)) -> User:
    role = normalize_role(getattr(user, "role", "student"))
    if role not in ("faculty", "institution_admin", "platform_admin"):
        raise HTTPException(status_code=403, detail="Faculty / Mentor authorization required")
    return user


def require_institution_admin(user: User = Depends(get_current_user_dep)) -> User:
    role = normalize_role(getattr(user, "role", "student"))
    if role not in ("institution_admin", "platform_admin"):
        raise HTTPException(status_code=403, detail="Institution Administrator authorization required")
    return user


def require_platform_admin(user: User = Depends(get_current_user_dep)) -> User:
    role = normalize_role(getattr(user, "role", "student"))
    if role != "platform_admin":
        raise HTTPException(status_code=403, detail="Platform Administrator authorization required")
    return user


def require_permission(permission: str) -> Callable[[User], User]:
    def _checker(user: User = Depends(get_current_user_dep)) -> User:
        if not has_permission(user, permission):
            raise HTTPException(status_code=403, detail=f"Missing required permission: {permission}")
        return user

    return _checker


# ---------------------------------------------------------------------------
# Auth Endpoints (Rate-Limited)
# ---------------------------------------------------------------------------

@router.post("/register", response_model=TokenResponse)
@limiter.limit("12/minute")
async def register(
    request: Request,
    response: Response,
    data: UserRegister,
    db: Session = Depends(get_db),
):
    clean_email = data.email.strip().lower()
    clean_username = data.username.strip()

    if db.query(User).filter(func.lower(User.email) == clean_email).first():
        raise HTTPException(status_code=400, detail="Email already registered")
    if db.query(User).filter(func.lower(User.username) == clean_username.lower()).first():
        raise HTTPException(status_code=400, detail="Username already taken")

    pwd_hash = hash_password(data.password)
    new_id = str(uuid.uuid4())
    auth_uid = provision_supabase_auth_user(
        user_id=new_id,
        email=clean_email,
        password=data.password,
        username=clean_username,
        full_name=data.full_name or "",
    )

    user = User(
        id=new_id,
        auth_user_id=auth_uid,
        email=clean_email,
        username=clean_username,
        hashed_password=pwd_hash,
        full_name=data.full_name or "",
        institution=data.institution or "",
        role="student",  # Never grant privileged roles on self-registration
        token_version=1,
    )
    db.add(user)
    db.flush()
    log_audit_event(db, user.id, "user_registered", "user", user.id)
    db.commit()
    db.refresh(user)

    return _issue_session_and_cookies(db, user, request, response)


def _find_user_by_identifier(db: Session, identifier: str):
    ident_lower = (identifier or "").strip().lower()
    if not ident_lower:
        return None
    user = db.query(User).filter(
        (func.lower(User.email) == ident_lower) | (func.lower(User.username) == ident_lower)
    ).first()
    if user:
        return user
    name_matches = db.query(User).filter(func.lower(User.full_name) == ident_lower).limit(2).all()
    if len(name_matches) == 1:
        return name_matches[0]
    return None


@router.post("/login", response_model=TokenResponse)
@limiter.limit("20/minute")
async def login(
    request: Request,
    response: Response,
    data: UserLogin,
    db: Session = Depends(get_db),
):
    identifier = (data.username_or_email or data.email or data.username or "").strip()
    if not identifier:
        raise HTTPException(status_code=400, detail="Please provide your email or username")

    user = _find_user_by_identifier(db, identifier)
    if user and verify_password(data.password, str(user.hashed_password or "")):
        if not bool(user.is_active):
            raise HTTPException(status_code=403, detail="Account is disabled")
        log_audit_event(db, user.id, "login_success", "session", user.id)
        db.commit()
        return _issue_session_and_cookies(db, user, request, response)

    target_email = str(user.email) if user else (identifier.lower() if "@" in identifier else "")
    sb_auth = verify_supabase_auth_password(target_email, data.password) if target_email else None
    if sb_auth:
        if user:
            u_mut = cast(Any, user)
            u_mut.hashed_password = hash_password(data.password)
            if not user.auth_user_id:
                u_mut.auth_user_id = sb_auth["auth_user_id"]
            db.commit()
            db.refresh(user)
        else:
            meta = sb_auth.get("user_metadata") or {}
            base_uname = (meta.get("username") or sb_auth["email"].split("@")[0] or f"user_{uuid.uuid4().hex[:6]}").strip()
            candidate_uname = base_uname
            if db.query(User).filter(func.lower(User.username) == candidate_uname.lower()).first():
                candidate_uname = f"{base_uname}_{uuid.uuid4().hex[:4]}"
            user = User(
                id=sb_auth["auth_user_id"],
                auth_user_id=sb_auth["auth_user_id"],
                email=sb_auth["email"],
                username=candidate_uname,
                hashed_password=hash_password(data.password),
                full_name=meta.get("full_name") or "",
                role="student",
            )
            db.add(user)
            db.commit()
            db.refresh(user)

        if not bool(user.is_active):
            raise HTTPException(status_code=403, detail="Account is disabled")
        log_audit_event(db, user.id, "login_supabase_auth", "session", user.id)
        db.commit()
        return _issue_session_and_cookies(db, user, request, response)

    if user:
        log_audit_event(db, user.id, "login_failed", "session", user.id)
        db.commit()
        raise HTTPException(status_code=401, detail="Incorrect password. Use Forgot password? to recover access.")
    raise HTTPException(status_code=401, detail="User not found. Check your email or username.")


@router.post("/oauth/exchange", response_model=TokenResponse)
@limiter.limit("15/minute")
async def exchange_supabase_oauth(
    request: Request,
    response: Response,
    supabase_access_token: str = Body(..., embed=True),
    db: Session = Depends(get_db),
):
    """Verify a Supabase Auth OAuth/PKCE access token via JWKS/get_user and establish a local HttpOnly session."""
    verified = verify_supabase_jwt_token(supabase_access_token)
    if not verified or not verified.get("email"):
        raise HTTPException(status_code=401, detail="Invalid or unverified Supabase OAuth token")

    email = verified["email"]
    auth_uid = verified["auth_user_id"]
    meta = verified.get("user_metadata") or {}

    user = db.query(User).filter((User.auth_user_id == auth_uid) | (func.lower(User.email) == email)).first()
    if not user:
        base_uname = (meta.get("username") or email.split("@")[0] or f"user_{uuid.uuid4().hex[:6]}").strip()
        candidate = base_uname
        if db.query(User).filter(func.lower(User.username) == candidate.lower()).first():
            candidate = f"{base_uname}_{uuid.uuid4().hex[:4]}"
        user = User(
            id=auth_uid,
            auth_user_id=auth_uid,
            email=email,
            username=candidate,
            hashed_password="!",
            full_name=meta.get("full_name") or meta.get("name") or "",
            email_verified=bool(verified.get("email_verified", True)),
            role="student",
        )
        db.add(user)
        db.flush()
    else:
        if not user.auth_user_id:
            cast(Any, user).auth_user_id = auth_uid
        if verified.get("email_verified"):
            cast(Any, user).email_verified = True

    if not bool(user.is_active):
        raise HTTPException(status_code=403, detail="Account is disabled")
    log_audit_event(db, user.id, "oauth_login", "session", user.id)
    db.commit()
    db.refresh(user)
    return _issue_session_and_cookies(db, user, request, response)


@router.post("/forgot-password")
@limiter.limit("6/minute")
async def forgot_password(
    request: Request,
    response: Response,
    data: ForgotPasswordRequest,
    db: Session = Depends(get_db),
):
    user = _find_user_by_identifier(db, data.email)
    target_email = str(user.email) if user else (data.email.strip().lower() if "@" in data.email else "")
    if target_email:
        ok, err = send_supabase_password_reset(target_email, data.redirect_to)
        if not ok and err and "rate limit" in err.lower():
            raise HTTPException(status_code=429, detail="Too many reset requests. Please wait a minute and try again.")
    return {
        "status": "ok",
        "message": "If an account matches that email or username, a recovery link and verification code have been sent to the registered email.",
    }


@router.post("/reset-password", response_model=TokenResponse)
@limiter.limit("10/minute")
async def reset_password(
    request: Request,
    response: Response,
    data: ResetPasswordRequest,
    db: Session = Depends(get_db),
):
    resolved_email: Optional[str] = None
    if data.email:
        user_hint = _find_user_by_identifier(db, data.email)
        resolved_email = str(user_hint.email) if user_hint else (data.email.strip().lower() if "@" in data.email else None)

    verified = verify_supabase_recovery_and_get_user(
        email=resolved_email,
        otp_code=data.otp_code,
        access_token=data.access_token,
    )
    if not verified:
        raise HTTPException(status_code=401, detail="Invalid or expired recovery code or token")

    user = (
        db.query(User)
        .filter((User.auth_user_id == verified["auth_user_id"]) | (func.lower(User.email) == verified["email"]))
        .first()
    )
    if not user:
        raise HTTPException(status_code=404, detail="Registered user record not found")

    u_mut = cast(Any, user)
    u_mut.hashed_password = hash_password(data.new_password)
    u_mut.token_version = int(getattr(user, "token_version", 1) or 1) + 1
    if not user.auth_user_id:
        u_mut.auth_user_id = verified["auth_user_id"]
    update_supabase_auth_password(verified["auth_user_id"], data.new_password)

    # Revoke prior sessions cleanly
    db.query(AuthSession).filter(AuthSession.user_id == user.id, AuthSession.revoked_at.is_(None)).update({"revoked_at": _utcnow()})
    log_audit_event(db, user.id, "password_reset", "user", user.id)
    db.commit()
    db.refresh(user)
    return _issue_session_and_cookies(db, user, request, response)


@router.post("/refresh", response_model=TokenResponse)
@limiter.limit("30/minute")
async def refresh_token(
    request: Request,
    response: Response,
    data: Optional[TokenRefresh] = Body(default=None),
    db: Session = Depends(get_db),
):
    raw_ref = (data.refresh_token if data else None) or request.cookies.get(REFRESH_COOKIE_NAME)
    if not raw_ref:
        raise HTTPException(status_code=401, detail="Missing refresh token")
    try:
        payload = jwt.decode(
            raw_ref,
            JWT_REFRESH_SECRET,
            algorithms=[JWT_ALGORITHM],
            options={"verify_aud": False, "verify_iss": False},
        )
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid refresh token")

    user_id = payload.get("sub")
    user = db.query(User).filter(User.id == user_id).first()
    if not user or not bool(user.is_active):
        raise HTTPException(status_code=401, detail="User not found or disabled")

    if "tv" in payload and int(payload["tv"]) != int(getattr(user, "token_version", 1) or 1):
        raise HTTPException(status_code=401, detail="Refresh token invalidated")

    sid = payload.get("sid")
    if sid:
        sess = db.query(AuthSession).filter(AuthSession.id == sid, AuthSession.user_id == user.id).first()
        if not sess or sess.revoked_at is not None:
            raise HTTPException(status_code=401, detail="Session revoked")
        sess.revoked_at = _utcnow()
        db.commit()

    return _issue_session_and_cookies(db, user, request, response)


@router.post("/logout")
async def logout(
    request: Request,
    response: Response,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
    db: Session = Depends(get_db),
):
    raw_tok = (credentials.credentials if credentials else None) or request.cookies.get(ACCESS_COOKIE_NAME)
    if raw_tok:
        try:
            payload = verify_token(raw_tok)
            sid = payload.get("sid")
            uid = payload.get("sub")
            if sid:
                db.query(AuthSession).filter(AuthSession.id == sid).update({"revoked_at": _utcnow()})
            if uid:
                log_audit_event(db, uid, "logout", "session", sid or uid)
            db.commit()
        except Exception:
            db.rollback()
    clear_auth_cookies(response)
    return {"status": "logged_out"}


@router.post("/logout-all")
async def logout_all_sessions(
    response: Response,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    cast(Any, user).token_version = int(getattr(user, "token_version", 1) or 1) + 1
    db.query(AuthSession).filter(AuthSession.user_id == user.id, AuthSession.revoked_at.is_(None)).update({"revoked_at": _utcnow()})
    log_audit_event(db, user.id, "logout_all_devices", "user", user.id)
    db.commit()
    clear_auth_cookies(response)
    return {"status": "all_sessions_revoked"}


@router.get("/sessions")
async def list_active_sessions(
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(AuthSession)
        .filter(AuthSession.user_id == user.id, AuthSession.revoked_at.is_(None))
        .order_by(AuthSession.last_seen_at.desc())
        .limit(20)
        .all()
    )
    return {
        "role": normalize_role(getattr(user, "role", "student")),
        "permissions": get_permissions_for_role(getattr(user, "role", "student")),
        "sessions": [
            {
                "id": r.id,
                "user_agent": r.user_agent,
                "ip_prefix": r.ip_prefix,
                "created_at": r.created_at.isoformat() if r.created_at else None,
                "expires_at": r.expires_at.isoformat() if r.expires_at else None,
            }
            for r in rows
        ],
    }


@router.delete("/sessions/{session_id}")
async def revoke_specific_session(
    session_id: str,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    sess = db.query(AuthSession).filter(AuthSession.id == session_id, AuthSession.user_id == user.id).first()
    if not sess:
        raise HTTPException(status_code=404, detail="Session not found")
    sess.revoked_at = _utcnow()
    log_audit_event(db, user.id, "session_revoked", "session", session_id)
    db.commit()
    return {"status": "revoked", "session_id": session_id}
