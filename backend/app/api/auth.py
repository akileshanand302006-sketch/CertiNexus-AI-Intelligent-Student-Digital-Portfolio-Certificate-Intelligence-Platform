"""
CertiNexus AI — Authentication API (Supabase PostgreSQL + Supabase Auth Sync)

Handles registration, login, token refresh, and JWT management.
"""

import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Optional, cast

import bcrypt
from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.config import settings
from app.database.connection import get_db
from app.models.user import User
from app.schemas.schemas import (
    ForgotPasswordRequest,
    ResetPasswordRequest,
    TokenRefresh,
    TokenResponse,
    UserLogin,
    UserRegister,
)
from app.services.supabase_service import (
    provision_supabase_auth_user,
    send_supabase_password_reset,
    update_supabase_auth_password,
    verify_supabase_auth_password,
    verify_supabase_recovery_and_get_user,
)

router = APIRouter()
security = HTTPBearer()


def hash_password(password: str) -> str:
    """Hash a password using bcrypt."""
    pwd_bytes = password.encode("utf-8")[:72]
    return bcrypt.hashpw(pwd_bytes, bcrypt.gensalt()).decode("utf-8")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verify a plain password against a bcrypt hash."""
    if not hashed_password or not plain_password:
        return False
    pwd_bytes = plain_password.encode("utf-8")[:72]
    try:
        return bcrypt.checkpw(pwd_bytes, hashed_password.encode("utf-8"))
    except (ValueError, TypeError):
        return False


JWT_SECRET = settings.JWT_SECRET
JWT_REFRESH_SECRET = settings.JWT_REFRESH_SECRET
JWT_ALGORITHM = settings.JWT_ALGORITHM
ACCESS_TOKEN_EXPIRE = settings.JWT_ACCESS_TOKEN_EXPIRE_MINUTES
REFRESH_TOKEN_EXPIRE = settings.JWT_REFRESH_TOKEN_EXPIRE_DAYS


def create_access_token(data: dict) -> str:
    to_encode = data.copy()
    to_encode["exp"] = datetime.now(timezone.utc) + timedelta(minutes=ACCESS_TOKEN_EXPIRE)
    return jwt.encode(to_encode, JWT_SECRET, algorithm=JWT_ALGORITHM)


def create_refresh_token(data: dict) -> str:
    to_encode = data.copy()
    to_encode["exp"] = datetime.now(timezone.utc) + timedelta(days=REFRESH_TOKEN_EXPIRE)
    return jwt.encode(to_encode, JWT_REFRESH_SECRET, algorithm=JWT_ALGORITHM)


def verify_token(token: str) -> dict:
    try:
        return jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid or expired token")


def get_current_user_dep(
    credentials: HTTPAuthorizationCredentials = Depends(security),
    db: Session = Depends(get_db),
) -> User:
    """Dependency to extract current user from Bearer token."""
    payload = verify_token(credentials.credentials)
    user_id = payload.get("sub")
    if not user_id:
        raise HTTPException(status_code=401, detail="Invalid token payload")

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="Account is disabled")
    return user


@router.post("/register", response_model=TokenResponse)
async def register(data: UserRegister, db: Session = Depends(get_db)):
    """Register a new user account in Supabase PostgreSQL and provision Supabase Auth."""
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
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token_data = {"sub": user.id, "email": user.email, "role": user.role}
    return TokenResponse(
        access_token=create_access_token(token_data),
        refresh_token=create_refresh_token(token_data),
    )


def _find_user_by_identifier(db: Session, identifier: str):
    ident_lower = (identifier or "").strip().lower()
    if not ident_lower:
        return None
    user = db.query(User).filter(
        (func.lower(User.email) == ident_lower) | (func.lower(User.username) == ident_lower)
    ).first()
    if user:
        return user
    # Fallback: unique case-insensitive match on full_name (helps users typing their navbar display name)
    name_matches = db.query(User).filter(func.lower(User.full_name) == ident_lower).limit(2).all()
    if len(name_matches) == 1:
        return name_matches[0]
    return None


@router.post("/login", response_model=TokenResponse)
async def login(data: UserLogin, db: Session = Depends(get_db)):
    """Login with email/username and password across Supabase PostgreSQL + Supabase Auth."""
    identifier = (data.username_or_email or data.email or data.username or "").strip()
    if not identifier:
        raise HTTPException(status_code=400, detail="Please provide your email or username")

    user = _find_user_by_identifier(db, identifier)
    if user and verify_password(data.password, str(user.hashed_password or "")):
        if not bool(user.is_active):
            raise HTTPException(status_code=403, detail="Account is disabled")
        token_data = {"sub": user.id, "email": user.email, "role": user.role}
        return TokenResponse(
            access_token=create_access_token(token_data),
            refresh_token=create_refresh_token(token_data),
        )

    # Fallback: verify against Supabase Auth (handles passwords updated in Supabase Auth or Auth-only users)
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
            )
            db.add(user)
            db.commit()
            db.refresh(user)

        if not bool(user.is_active):
            raise HTTPException(status_code=403, detail="Account is disabled")
        token_data = {"sub": user.id, "email": user.email, "role": user.role}
        return TokenResponse(
            access_token=create_access_token(token_data),
            refresh_token=create_refresh_token(token_data),
        )

    if not user:
        raise HTTPException(status_code=401, detail="User not found. Check your email or username.")
    raise HTTPException(status_code=401, detail="Incorrect password. Use Forgot password? to recover access.")


@router.post("/forgot-password")
async def forgot_password(data: ForgotPasswordRequest, db: Session = Depends(get_db)):
    """Initiate a Supabase Auth password recovery email/OTP for an existing user."""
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
async def reset_password(data: ResetPasswordRequest, db: Session = Depends(get_db)):
    """Complete password reset after verifying Supabase recovery token or email OTP."""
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
        .filter(
            (User.auth_user_id == verified["auth_user_id"])
            | (func.lower(User.email) == verified["email"])
        )
        .first()
    )
    if not user:
        raise HTTPException(status_code=404, detail="Registered user record not found")

    u_mut = cast(Any, user)
    u_mut.hashed_password = hash_password(data.new_password)
    if not user.auth_user_id:
        u_mut.auth_user_id = verified["auth_user_id"]
    update_supabase_auth_password(verified["auth_user_id"], data.new_password)
    db.commit()
    db.refresh(user)

    token_data = {"sub": user.id, "email": user.email, "role": user.role}
    return TokenResponse(
        access_token=create_access_token(token_data),
        refresh_token=create_refresh_token(token_data),
    )


@router.post("/refresh", response_model=TokenResponse)
async def refresh_token(data: TokenRefresh, db: Session = Depends(get_db)):
    """Refresh access token using refresh token."""
    try:
        payload = jwt.decode(data.refresh_token, JWT_REFRESH_SECRET, algorithms=[JWT_ALGORITHM])
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid refresh token")

    user_id = payload.get("sub")
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=401, detail="User not found")

    token_data = {"sub": user.id, "email": user.email, "role": user.role}
    return TokenResponse(
        access_token=create_access_token(token_data),
        refresh_token=create_refresh_token(token_data),
    )
