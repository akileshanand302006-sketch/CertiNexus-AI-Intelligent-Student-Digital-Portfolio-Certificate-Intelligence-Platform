"""
CertiNexus AI — Supabase Client, Storage, and Auth Integration Service
Centralizes server-side Supabase Storage operations (private buckets, signed URLs,
byte download/upload/delete) and optional Supabase Auth / JWKS verification.
"""

from __future__ import annotations

import os
from functools import lru_cache
from typing import Any, Dict, Optional, cast

from app.core.config import settings


def _normalize_mime(content_type: Optional[str]) -> str:
    return (content_type or "application/octet-stream").split(";")[0].strip()


@lru_cache(maxsize=1)
def get_supabase_client():
    """Return a cached service-role Supabase client if configured."""
    url = settings.SUPABASE_URL or os.environ.get("SUPABASE_URL", "")
    key = settings.SUPABASE_SECRET_KEY or os.environ.get("SUPABASE_SECRET_KEY", "")
    if not url or not key:
        return None
    from supabase import create_client

    return create_client(url, key)


def is_supabase_storage_enabled() -> bool:
    return bool(
        (settings.STORAGE_TYPE or "").lower() == "supabase"
        and get_supabase_client() is not None
    )


def upload_bytes(bucket: str, storage_path: str, data: bytes, content_type: Optional[str] = None) -> bool:
    """Upload bytes to a private Supabase Storage bucket (upsert=true)."""
    client = get_supabase_client()
    if not client or not storage_path:
        return False
    mime = _normalize_mime(content_type)
    client.storage.from_(bucket).upload(
        path=storage_path,
        file=data,
        file_options={"content-type": mime, "upsert": "true"},
    )
    return True


def download_bytes(bucket: str, storage_path: str) -> Optional[bytes]:
    """Download file bytes from Supabase Storage, returning None if missing/unavailable."""
    client = get_supabase_client()
    if not client or not storage_path:
        return None
    try:
        return client.storage.from_(bucket).download(storage_path)
    except Exception:
        return None


def create_signed_url(bucket: str, storage_path: str, expires_in: int = 300) -> Optional[str]:
    """Generate a short-lived signed URL for a private Supabase Storage object."""
    client = get_supabase_client()
    if not client or not storage_path:
        return None
    try:
        res = client.storage.from_(bucket).create_signed_url(storage_path, expires_in)
        if isinstance(res, dict):
            return res.get("signedURL") or res.get("signedUrl")
        return None
    except Exception:
        return None


def delete_object(bucket: str, storage_path: str) -> bool:
    """Remove an object from Supabase Storage."""
    client = get_supabase_client()
    if not client or not storage_path:
        return False
    try:
        client.storage.from_(bucket).remove([storage_path])
        return True
    except Exception:
        return False


def check_storage_health() -> Dict[str, Any]:
    """Verify Supabase Storage connectivity and list configured private buckets."""
    client = get_supabase_client()
    if not client:
        return {"connected": False, "reason": "Supabase client not configured"}
    try:
        buckets = client.storage.list_buckets()
        names = [getattr(b, "id", None) or getattr(b, "name", "") for b in (buckets or [])]
        return {"connected": True, "buckets": sorted(names)}
    except Exception as exc:
        return {"connected": False, "error": str(exc)}


def _create_public_auth_client():
    """Return an isolated Supabase client using the publishable key for user password/OTP verification."""
    url = settings.SUPABASE_URL or os.environ.get("SUPABASE_URL", "")
    key = (
        settings.SUPABASE_PUBLISHABLE_KEY
        or os.environ.get("SUPABASE_PUBLISHABLE_KEY", "")
        or os.environ.get("SUPABASE_ANON_KEY", "")
    )
    if not url or not key:
        return None
    from supabase import create_client

    return create_client(url, key)


def provision_supabase_auth_user(
    user_id: str,
    email: str,
    password: Optional[str] = None,
    username: str = "",
    full_name: str = "",
) -> Optional[str]:
    """
    Create or link a user in Supabase Auth (auth.users) using the server-side Admin API.
    Returns the auth_user UUID on success or None if unavailable/duplicate.
    """
    client = get_supabase_client()
    if not client or not email:
        return None
    clean_email = email.strip().lower()
    try:
        payload: Dict[str, Any] = {
            "id": user_id,
            "email": clean_email,
            "email_confirm": True,
            "user_metadata": {"username": username, "full_name": full_name},
        }
        if password:
            payload["password"] = password
        resp = client.auth.admin.create_user(cast(Any, payload))
        if getattr(resp, "user", None):
            return str(resp.user.id)
    except Exception:
        try:
            page = 1
            while True:
                users = client.auth.admin.list_users(page=page, per_page=100)
                if not users:
                    break
                for u in users:
                    if (getattr(u, "email", "") or "").lower() == clean_email:
                        uid = str(u.id)
                        if password:
                            try:
                                client.auth.admin.update_user_by_id(
                                    uid,
                                    {
                                        "password": password,
                                        "email_confirm": True,
                                        "user_metadata": {"username": username, "full_name": full_name},
                                    },
                                )
                            except Exception:
                                pass
                        return uid
                if len(users) < 100:
                    break
                page += 1
        except Exception:
            pass
    return None


def verify_supabase_auth_password(email: str, password: str) -> Optional[Dict[str, Any]]:
    """
    Verify user credentials against Supabase Auth (auth.users) without mutating singleton clients.
    Returns dict with auth_user_id, email, and user_metadata when valid, else None.
    """
    pub_client = _create_public_auth_client()
    if not pub_client or not email or not password:
        return None
    try:
        resp = pub_client.auth.sign_in_with_password({"email": email.strip().lower(), "password": password})
        auth_user = getattr(resp, "user", None)
        if not auth_user:
            return None
        return {
            "auth_user_id": str(auth_user.id),
            "email": (getattr(auth_user, "email", "") or email).strip().lower(),
            "user_metadata": getattr(auth_user, "user_metadata", None) or {},
        }
    except Exception:
        return None


def send_supabase_password_reset(email: str, redirect_to: Optional[str] = None) -> tuple[bool, Optional[str]]:
    """Send a password recovery email/OTP through Supabase Auth."""
    pub_client = _create_public_auth_client()
    if not pub_client or not email:
        return False, "Supabase Auth client not configured"
    try:
        opts = cast(Any, {"redirect_to": redirect_to}) if redirect_to else None
        pub_client.auth.reset_password_for_email(email.strip().lower(), opts)
        return True, None
    except Exception as exc:
        return False, str(exc)


def verify_supabase_recovery_and_get_user(
    email: Optional[str] = None,
    otp_code: Optional[str] = None,
    access_token: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    """Verify a Supabase recovery token or email OTP before allowing password updates."""
    pub_client = _create_public_auth_client()
    if not pub_client:
        return None
    try:
        if access_token:
            resp = pub_client.auth.get_user(access_token.strip())
            auth_user = getattr(resp, "user", None)
            if auth_user:
                return {
                    "auth_user_id": str(auth_user.id),
                    "email": (getattr(auth_user, "email", "") or "").strip().lower(),
                }
        if email and otp_code:
            for otp_type in ("recovery", "email"):
                try:
                    resp = pub_client.auth.verify_otp(
                        {"email": email.strip().lower(), "token": otp_code.strip(), "type": otp_type}
                    )
                    auth_user = getattr(resp, "user", None)
                    if auth_user:
                        return {
                            "auth_user_id": str(auth_user.id),
                            "email": (getattr(auth_user, "email", "") or email).strip().lower(),
                        }
                except Exception:
                    continue
    except Exception:
        return None
    return None


def update_supabase_auth_password(auth_user_id: str, new_password: str) -> bool:
    """Update a user's password in Supabase Auth (auth.users) via Admin API."""
    client = get_supabase_client()
    if not client or not auth_user_id or not new_password:
        return False
    try:
        client.auth.admin.update_user_by_id(auth_user_id, {"password": new_password})
        return True
    except Exception:
        return False


def delete_supabase_auth_user(auth_user_id: str) -> bool:
    """Remove user from Supabase Auth upon explicit account deletion."""
    client = get_supabase_client()
    if not client or not auth_user_id:
        return False
    try:
        client.auth.admin.delete_user(auth_user_id)
        return True
    except Exception:
        return False


@lru_cache(maxsize=1)
def _get_jwks_client():
    jwks_url = (settings.SUPABASE_JWKS_URL or "").strip()
    if not jwks_url and settings.SUPABASE_URL:
        jwks_url = f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1/.well-known/jwks.json"
    if not jwks_url:
        return None
    import jwt as pyjwt

    return pyjwt.PyJWKClient(jwks_url, cache_keys=True)


def verify_supabase_jwt_token(access_token: str) -> Optional[Dict[str, Any]]:
    """
    Verify a Supabase Auth JWT (OAuth/PKCE or Supabase session) using JWKS + Auth get_user fallback.
    Never trusts unverified token claims.
    """
    raw = (access_token or "").strip()
    if not raw or "." not in raw:
        return None

    try:
        jwks = _get_jwks_client()
        if jwks is not None:
            import jwt as pyjwt

            signing_key = jwks.get_signing_key_from_jwt(raw)
            expected_iss = f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1" if settings.SUPABASE_URL else None
            decoded = pyjwt.decode(
                raw,
                signing_key.key,
                algorithms=["ES256", "RS256", "HS256"],
                audience="authenticated",
                issuer=expected_iss,
                options={"verify_aud": True, "verify_exp": True, "verify_iss": bool(expected_iss)},
            )
            sub = str(decoded.get("sub") or "")
            email = str(decoded.get("email") or "").strip().lower()
            if sub:
                return {
                    "auth_user_id": sub,
                    "email": email,
                    "user_metadata": decoded.get("user_metadata") or {},
                    "email_verified": bool((decoded.get("user_metadata") or {}).get("email_verified", True)),
                }
    except Exception:
        pass

    pub = _create_public_auth_client()
    if not pub:
        return None
    try:
        resp = pub.auth.get_user(raw)
        auth_user = getattr(resp, "user", None)
        if auth_user:
            return {
                "auth_user_id": str(auth_user.id),
                "email": (getattr(auth_user, "email", "") or "").strip().lower(),
                "user_metadata": getattr(auth_user, "user_metadata", None) or {},
                "email_verified": bool(getattr(auth_user, "email_confirmed_at", None)),
            }
    except Exception:
        return None
    return None
