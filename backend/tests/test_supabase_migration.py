"""
CertiNexus AI — End-to-End Supabase Migration, Auth, Storage, API & RLS Verification Suite
Tests against the live Supabase PostgreSQL & Storage instance and cleans up all test artifacts.
"""

from __future__ import annotations

import json
import os
import sys
import uuid
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

BACKEND_DIR = Path(__file__).resolve().parents[1]
PROJECT_ROOT = BACKEND_DIR.parent
for p in (str(PROJECT_ROOT), str(BACKEND_DIR)):
    if p not in sys.path:
        sys.path.insert(0, p)

from app.api.auth import create_access_token
from app.database.connection import SessionLocal, engine
from app.main import app
from app.models.user import User
from app.services.supabase_service import get_supabase_client

# 1x1 PNG bytes for clean upload/preview testing
TINY_PNG = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x06\x00\x00\x00\x1f\x15c4\x00\x00\x00\nIDATx\x9cc`\x00\x00\x00"
    b"\x02\x00\x01H\xaf\xa4q\x00\x00\x00\x00IEND\xaeB`\x82"
)


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def _cleanup_test_user(email: str):
    sb = get_supabase_client()
    with SessionLocal() as db:
        u = db.query(User).filter(User.email == email.lower()).first()
        auth_uid = str(u.auth_user_id) if (u and u.auth_user_id) else None
        if u:
            # Remove any storage files for user certificates first
            for cert in list(u.certificates):
                if cert.storage_path and sb:
                    try:
                        sb.storage.from_(cert.storage_bucket or "student-documents").remove([cert.storage_path])
                    except Exception:
                        pass
                if cert.file_path and os.path.exists(cert.file_path):
                    try:
                        os.remove(cert.file_path)
                    except Exception:
                        pass
            db.delete(u)
            db.commit()
        if auth_uid and sb:
            try:
                sb.auth.admin.delete_user(auth_uid)
            except Exception:
                pass


def test_health_reports_supabase(client: TestClient):
    resp = client.get("/api/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "healthy"
    assert body["database"] == "supabase_postgresql"
    assert body["storage"] == "supabase"
    assert "student-documents" in body["storage_buckets"]


def test_migrated_student_data_accessible_via_api(client: TestClient):
    with SessionLocal() as db:
        user = db.query(User).filter(User.email == "akileshanand302006@gmail.com").first()
        assert user is not None
        token = create_access_token({"sub": user.id, "email": user.email, "role": user.role})

    headers = {"Authorization": f"Bearer {token}"}

    me = client.get("/api/users/me", headers=headers)
    assert me.status_code == 200
    assert me.json()["email"] == "akileshanand302006@gmail.com"

    certs = client.get("/api/certificates", headers=headers)
    assert certs.status_code == 200
    cert_list = certs.json()
    assert len(cert_list) >= 1
    cert_id = cert_list[0]["id"]

    # Stream file bytes (works from disk OR Supabase Storage)
    fresp = client.get(f"/api/certificates/{cert_id}/file", headers=headers)
    assert fresp.status_code == 200
    assert len(fresp.content) > 100

    # Signed URL endpoint
    sresp = client.get(f"/api/certificates/{cert_id}/signed-url", headers=headers)
    assert sresp.status_code == 200
    assert "signed_url" in sresp.json()

    # Portfolio, analytics, resume, ML experiments, search
    for ep in (
        "/api/portfolio",
        "/api/portfolio/skill-graph",
        "/api/portfolio/academic-trajectory",
        "/api/analytics",
        "/api/resume/data",
        "/api/ml/experiments",
        "/api/chat/suggestions",
        "/api/search?q=Resume",
    ):
        r = client.get(ep, headers=headers)
        assert r.status_code == 200, f"Endpoint {ep} failed: {r.status_code} {r.text}"

    exp_payload = client.get("/api/ml/experiments", headers=headers).json()
    assert exp_payload["source"] == "supabase_postgresql"
    assert exp_payload["total"] >= 9


def test_auth_upload_cross_user_isolation_and_rls(client: TestClient):
    suffix = uuid.uuid4().hex[:8]
    u1_email = f"supa_u1_{suffix}@example.com"
    u2_email = f"supa_u2_{suffix}@example.com"
    u1_pass = "StrongPass#2026"

    try:
        # 1. Register two users
        r1 = client.post(
            "/api/auth/register",
            json={
                "email": u1_email,
                "username": f"supau1_{suffix}",
                "password": u1_pass,
                "full_name": "Test User One",
            },
        )
        assert r1.status_code == 200, r1.text
        tok1 = r1.json()["access_token"]
        ref1 = r1.json()["refresh_token"]

        # Login + Refresh verification
        l1 = client.post("/api/auth/login", json={"email": u1_email, "password": u1_pass})
        assert l1.status_code == 200
        rf = client.post("/api/auth/refresh", json={"refresh_token": ref1})
        assert rf.status_code == 200

        r2 = client.post(
            "/api/auth/register",
            json={
                "email": u2_email,
                "username": f"supau2_{suffix}",
                "password": u1_pass,
                "full_name": "Test User Two",
            },
        )
        assert r2.status_code == 200, r2.text
        tok2 = r2.json()["access_token"]

        h1 = {"Authorization": f"Bearer {tok1}"}
        h2 = {"Authorization": f"Bearer {tok2}"}

        # 2. Upload image certificate as User 1 -> PostgreSQL + Supabase Storage
        up = client.post(
            "/api/certificates/upload",
            headers=h1,
            files={"file": ("test_cert.png", TINY_PNG, "image/png")},
        )
        assert up.status_code == 200, up.text
        cert_id = up.json()["id"]

        # File preview works for User 1
        p1 = client.get(f"/api/certificates/{cert_id}/file", headers=h1)
        assert p1.status_code == 200

        # 3. Cross-user API isolation (User 2 must NOT see or delete User 1's certificate)
        assert client.get(f"/api/certificates/{cert_id}", headers=h2).status_code == 404
        assert client.get(f"/api/certificates/{cert_id}/file", headers=h2).status_code == 404
        assert client.delete(f"/api/certificates/{cert_id}", headers=h2).status_code == 404

        # 4. PostgreSQL RLS isolation check under `SET LOCAL ROLE authenticated`
        u1_id = client.get("/api/users/me", headers=h1).json()["id"]
        u2_id = client.get("/api/users/me", headers=h2).json()["id"]
        with engine.connect() as conn:
            trans = conn.begin()
            try:
                conn.execute(text("SET LOCAL ROLE authenticated"))
                conn.execute(
                    text("SELECT set_config('request.jwt.claims', :claims, true)"),
                    {"claims": json.dumps({"sub": u2_id, "role": "authenticated"})},
                )
                count_for_u2 = conn.execute(
                    text("SELECT COUNT(*) FROM public.certificates WHERE id = :cid"),
                    {"cid": cert_id},
                ).scalar()
                assert count_for_u2 == 0, "RLS failed: User 2 saw User 1 certificate"

                conn.execute(
                    text("SELECT set_config('request.jwt.claims', :claims, true)"),
                    {"claims": json.dumps({"sub": u1_id, "role": "authenticated"})},
                )
                count_for_u1 = conn.execute(
                    text("SELECT COUNT(*) FROM public.certificates WHERE id = :cid"),
                    {"cid": cert_id},
                ).scalar()
                assert count_for_u1 == 1, "RLS failed: User 1 could not see own certificate"
            finally:
                trans.rollback()

        # 5. Delete certificate as User 1 -> removes DB row + Storage object
        d1 = client.delete(f"/api/certificates/{cert_id}", headers=h1)
        assert d1.status_code == 200
        assert client.get(f"/api/certificates/{cert_id}", headers=h1).status_code == 404
    finally:
        _cleanup_test_user(u1_email)
        _cleanup_test_user(u2_email)
