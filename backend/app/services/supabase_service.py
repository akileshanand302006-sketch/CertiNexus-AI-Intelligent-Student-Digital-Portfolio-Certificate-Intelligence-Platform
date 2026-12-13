"""
CertiNexus AI — Supabase Client, Storage, and Auth Integration Service
Centralizes server-side Supabase Storage operations (private buckets, signed URLs,
byte download/upload/delete) and optional Supabase Auth / JWKS verification.
"""

from __future__ import annotations

import os
from functools import lru_cache
from typing import Any, Dict, Optional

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
        resp = client.auth.admin.create_user(payload)
        if getattr(resp, "user", None):
            return str(resp.user.id)
    except Exception:
        try:
            for u in client.auth.admin.list_users():
                if (getattr(u, "email", "") or "").lower() == clean_email:
                    return str(u.id)
        except Exception:
            pass
    return None
