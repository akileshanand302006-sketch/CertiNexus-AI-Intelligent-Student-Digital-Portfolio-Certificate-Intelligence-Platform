"""
CertiNexus AI — Authentication, Supabase Auth Sync & Recovery Regression Tests
"""

from __future__ import annotations

import sys
import uuid
from pathlib import Path
from typing import Any, cast

import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
PROJECT_ROOT = BACKEND_DIR.parent
for p in (str(PROJECT_ROOT), str(BACKEND_DIR)):
    if p not in sys.path:
        sys.path.insert(0, p)

from app.database.connection import SessionLocal
from app.main import app
from app.models.user import User
from app.services.supabase_service import get_supabase_client


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def test_register_login_identifiers_duplicate_and_supabase_fallback(client: TestClient):
    tag = uuid.uuid4().hex[:8]
    email = f"auth_flow_{tag}@example.com"
    username = f"authuser_{tag}"
    full_name = f"Auth Flow {tag}"
    password = "CertiNexus@2026"
    created_uid = None
    created_auth_uid = None

    try:
        # 1. Register new user
        reg = client.post(
            "/api/auth/register",
            json={
                "email": email,
                "username": username,
                "password": password,
                "full_name": full_name,
                "institution": "CIT",
            },
        )
        assert reg.status_code == 200, reg.text
        tok = reg.json()["access_token"]
        me = client.get("/api/users/me", headers={"Authorization": f"Bearer {tok}"})
        assert me.status_code == 200, me.text
        created_uid = me.json()["id"]

        with SessionLocal() as db:
            row = db.query(User).filter(User.id == created_uid).first()
            assert row is not None
            created_auth_uid = str(row.auth_user_id) if row.auth_user_id else None

        # 2. Login by email, username, uppercase username, and unique full_name
        for ident in (email, username, username.upper(), full_name.lower()):
            res = client.post("/api/auth/login", json={"email": ident, "password": password})
            assert res.status_code == 200, f"Login failed for {ident}: {res.text}"
            assert "access_token" in res.json()

        # 3. Duplicate registration returns clear 400
        dup_email = client.post(
            "/api/auth/register",
            json={"email": email.upper(), "username": f"other_{tag}", "password": password},
        )
        assert dup_email.status_code == 400
        assert "already registered" in dup_email.json()["detail"].lower()

        dup_user = client.post(
            "/api/auth/register",
            json={"email": f"other_{tag}@example.com", "username": username.upper(), "password": password},
        )
        assert dup_user.status_code == 400
        assert "already taken" in dup_user.json()["detail"].lower()

        # 4. Wrong password returns 401 cleanly
        bad = client.post("/api/auth/login", json={"email": email, "password": "WrongPassword999"})
        assert bad.status_code == 401

        # 5. Stale/corrupt local bcrypt hash falls back to Supabase Auth and re-syncs PostgreSQL hash
        if created_auth_uid:
            with SessionLocal() as db:
                row = db.query(User).filter(User.id == created_uid).first()
                assert row is not None
                cast(Any, row).hashed_password = "!"
                db.commit()

            synced = client.post("/api/auth/login", json={"email": email, "password": password})
            assert synced.status_code == 200, synced.text

            with SessionLocal() as db:
                row = db.query(User).filter(User.id == created_uid).first()
                assert row is not None
                assert str(row.hashed_password).startswith("$2")
    finally:
        if created_uid:
            with SessionLocal() as db:
                db.query(User).filter(User.id == created_uid).delete(synchronize_session=False)
                db.commit()
        sb = get_supabase_client()
        if sb and created_auth_uid:
            try:
                sb.auth.admin.delete_user(created_auth_uid)
            except Exception:
                pass
