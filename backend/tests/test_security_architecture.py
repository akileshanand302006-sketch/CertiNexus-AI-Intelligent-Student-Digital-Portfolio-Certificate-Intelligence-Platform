"""
CertiNexus AI — Multi-User Security, Authentication, Authorization, RLS & Collaboration Test Suite

Executes end-to-end positive and negative security tests against the FastAPI application
and live Supabase PostgreSQL database, cleaning up every test user and artifact afterwards.
"""

from __future__ import annotations

import base64
import sys
import uuid
from pathlib import Path
from typing import Any, cast

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

BACKEND_DIR = Path(__file__).resolve().parents[1]
PROJECT_ROOT = BACKEND_DIR.parent
for p in (str(PROJECT_ROOT), str(BACKEND_DIR)):
    if p not in sys.path:
        sys.path.insert(0, p)

from app.database.connection import SessionLocal
from app.main import app
from app.models.certificate import Certificate
from app.models.security import Institution, InstitutionMembership
from app.models.user import User
from app.services.supabase_service import delete_supabase_auth_user


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def _register_test_user(client: TestClient, prefix: str, registry: list[str], extra_payload: dict | None = None) -> dict:
    client.cookies.clear()
    tag = uuid.uuid4().hex[:8]
    email = f"{prefix}_{tag}@certinexus-test.local"
    username = f"{prefix}_{tag}"
    password = f"SecTest@{tag}!"
    payload = {
        "email": email,
        "username": username,
        "password": password,
        "full_name": f"{prefix.title()} {tag}",
        "institution": "Security Test University",
        **(extra_payload or {}),
    }
    resp = client.post("/api/auth/register", json=payload)
    assert resp.status_code == 200, f"Register failed for {prefix}: {resp.text}"
    tok = resp.json()["access_token"]
    me_resp = client.get("/api/users/me", headers={"Authorization": f"Bearer {tok}"})
    assert me_resp.status_code == 200, f"/users/me failed for {prefix}: {me_resp.text}"
    user_obj = me_resp.json()
    registry.append(user_obj["id"])
    return {
        "id": user_obj["id"],
        "email": email,
        "username": username,
        "password": password,
        "token": tok,
        "user": user_obj,
        "cookies": dict(resp.cookies),
    }


def _cleanup_users(user_ids: list[str], institution_ids: list[str] | None = None) -> None:
    auth_uids: list[str] = []
    with SessionLocal() as db:
        for uid in user_ids:
            if not uid:
                continue
            row = db.query(User).filter(User.id == uid).first()
            if row:
                if row.auth_user_id:
                    auth_uids.append(str(row.auth_user_id))
                db.delete(row)
        for iid in (institution_ids or []):
            if not iid:
                continue
            inst = db.query(Institution).filter(Institution.id == iid).first()
            if inst:
                db.delete(inst)
        db.commit()

    for auid in auth_uids:
        try:
            delete_supabase_auth_user(auid)
        except Exception:
            pass


def test_security_headers_and_unauthenticated_rejections(client: TestClient):
    client.cookies.clear()
    h = client.get("/api/health")
    assert h.status_code == 200
    assert h.headers.get("x-content-type-options") == "nosniff"
    assert h.headers.get("x-frame-options") == "SAMEORIGIN"
    assert h.headers.get("x-request-id")

    for protected_path in (
        "/api/users/me",
        "/api/portfolio",
        "/api/certificates",
        "/api/security/rbac/me",
        "/api/security/admin/users",
        "/api/chat/conversations",
    ):
        r = client.get(protected_path)
        assert r.status_code == 401, f"Expected 401 on {protected_path}, got {r.status_code}"

    bad_jwt = client.get("/api/users/me", headers={"Authorization": "Bearer forged.jwt.token"})
    assert bad_jwt.status_code == 401


def test_cookie_csrf_session_revocation_and_logout_all(client: TestClient):
    created_uids: list[str] = []
    try:
        # Spoofing role="platform_admin" at registration must be ignored -> always "student"
        u = _register_test_user(client, "csrfstu", created_uids, {"role": "platform_admin"})
        assert u["user"]["role"] == "student"

        # Verify HttpOnly cookies + CSRF cookie were issued cleanly on login
        client.cookies.clear()
        login_res = client.post(
            "/api/auth/login",
            json={"email": u["email"], "password": u["password"]},
        )
        assert login_res.status_code == 200, login_res.text
        csrf_val = client.cookies.get("certinexus_csrf")
        assert csrf_val
        assert client.cookies.get("certinexus_access")
        bearer_tok = login_res.json()["access_token"]

        # Cookie-authenticated state mutation WITHOUT X-CSRF-Token must be blocked (403)
        no_csrf = client.patch(
            "/api/users/me",
            json={"full_name": "Should Fail Without CSRF"},
        )
        assert no_csrf.status_code == 403, no_csrf.text
        assert "csrf" in no_csrf.json()["detail"].lower()

        # Cookie-authenticated mutation WITH matching X-CSRF-Token succeeds (200)
        with_csrf = client.patch(
            "/api/users/me",
            json={"full_name": "CSRF Verified Student"},
            headers={"X-CSRF-Token": csrf_val},
        )
        assert with_csrf.status_code == 200, with_csrf.text

        # List active sessions
        sessions_res = client.get(
            "/api/auth/sessions",
            headers={"Authorization": f"Bearer {bearer_tok}"},
        )
        assert sessions_res.status_code == 200
        sessions = sessions_res.json()["sessions"]
        assert len(sessions) >= 1

        # Logout revokes current session + blocks replay of Bearer token and refresh token
        logout_res = client.post(
            "/api/auth/logout",
            headers={"Authorization": f"Bearer {bearer_tok}"},
        )
        assert logout_res.status_code == 200

        client.cookies.clear()
        after_logout = client.get("/api/users/me", headers={"Authorization": f"Bearer {bearer_tok}"})
        assert after_logout.status_code == 401

        # Test logout-all increments token_version and invalidates ALL prior sessions
        login_a = client.post("/api/auth/login", json={"email": u["email"], "password": u["password"]}).json()
        login_b = client.post("/api/auth/login", json={"email": u["email"], "password": u["password"]}).json()
        tok_a = login_a["access_token"]
        tok_b = login_b["access_token"]
        client.cookies.clear()

        assert client.get("/api/users/me", headers={"Authorization": f"Bearer {tok_b}"}).status_code == 200
        la = client.post("/api/auth/logout-all", headers={"Authorization": f"Bearer {tok_a}"})
        assert la.status_code == 200
        client.cookies.clear()
        assert client.get("/api/users/me", headers={"Authorization": f"Bearer {tok_a}"}).status_code == 401
        assert client.get("/api/users/me", headers={"Authorization": f"Bearer {tok_b}"}).status_code == 401
    finally:
        client.cookies.clear()
        _cleanup_users(created_uids)


def test_rbac_multi_tenant_and_faculty_grants(client: TestClient):
    created_uids: list[str] = []
    created_insts: list[str] = []
    try:
        stu_a = _register_test_user(client, "stua", created_uids)
        stu_b = _register_test_user(client, "stub", created_uids)
        fac = _register_test_user(client, "fac", created_uids)
        inst_admin = _register_test_user(client, "instadm", created_uids)
        plat_admin = _register_test_user(client, "platadm", created_uids)
        client.cookies.clear()

        inst_a_id = str(uuid.uuid4())
        inst_b_id = str(uuid.uuid4())
        created_insts.extend([inst_a_id, inst_b_id])
        cert_a_id = str(uuid.uuid4())

        with SessionLocal() as db:
            db.add(Institution(id=inst_a_id, name="Tenant Alpha College", slug=f"alpha-{inst_a_id[:6]}"))
            db.add(Institution(id=inst_b_id, name="Tenant Beta Institute", slug=f"beta-{inst_b_id[:6]}"))
            db.flush()

            u_sa = db.query(User).filter(User.id == stu_a["id"]).first()
            u_sb = db.query(User).filter(User.id == stu_b["id"]).first()
            u_fac = db.query(User).filter(User.id == fac["id"]).first()
            u_ia = db.query(User).filter(User.id == inst_admin["id"]).first()
            u_pa = db.query(User).filter(User.id == plat_admin["id"]).first()
            assert u_sa and u_sb and u_fac and u_ia and u_pa

            cast(Any, u_sa).institution_id = inst_a_id
            cast(Any, u_sb).institution_id = inst_b_id
            cast(Any, u_fac).role = "faculty"
            cast(Any, u_fac).institution_id = inst_a_id
            cast(Any, u_ia).role = "institution_admin"
            cast(Any, u_ia).institution_id = inst_a_id
            cast(Any, u_pa).role = "platform_admin"

            db.add(InstitutionMembership(institution_id=inst_a_id, user_id=stu_a["id"], role="student", status="active"))
            db.add(InstitutionMembership(institution_id=inst_b_id, user_id=stu_b["id"], role="student", status="active"))

            db.add(
                Certificate(
                    id=cert_a_id,
                    user_id=stu_a["id"],
                    original_filename="secret_marksheet_alpha.pdf",
                    title="Student Alpha Confidential Marksheet",
                    category="Academic Achievement",
                    status="classified",
                )
            )
            db.commit()

        # 1. Privilege escalation blocked: student cannot access admin lists or promote roles
        assert client.get("/api/security/admin/users", headers={"Authorization": f"Bearer {stu_a['token']}"}).status_code == 403
        assert client.patch(
            f"/api/security/admin/users/{stu_b['id']}/role",
            json={"role": "platform_admin"},
            headers={"Authorization": f"Bearer {stu_a['token']}"},
        ).status_code == 403

        # 2. Tenant isolation: Institution Admin A only sees users in Institution A (never Student B in Institution B)
        tenant_list = client.get("/api/security/admin/users", headers={"Authorization": f"Bearer {inst_admin['token']}"})
        assert tenant_list.status_code == 200, tenant_list.text
        listed_ids = {u["id"] for u in tenant_list.json()["users"]}
        assert stu_a["id"] in listed_ids
        assert stu_b["id"] not in listed_ids
        assert client.patch(
            f"/api/security/admin/users/{stu_a['id']}/role",
            json={"role": "faculty"},
            headers={"Authorization": f"Bearer {inst_admin['token']}"},
        ).status_code == 403

        # 3. Cross-user isolation: Student B cannot inspect, delete, or search Student A's certificate
        assert client.get(f"/api/certificates/{cert_a_id}", headers={"Authorization": f"Bearer {stu_b['token']}"}).status_code == 404
        assert client.delete(f"/api/certificates/{cert_a_id}", headers={"Authorization": f"Bearer {stu_b['token']}"}).status_code == 404
        search_b = client.get("/api/search?q=Alpha", headers={"Authorization": f"Bearer {stu_b['token']}"})
        assert search_b.status_code == 200
        assert all(item["id"] != cert_a_id for item in search_b.json())

        # 4. Faculty access blocked by default until Student A explicitly grants scoped access
        denied_fac = client.get(
            f"/api/security/grants/faculty/{stu_a['id']}/summary?scope=academic_advising",
            headers={"Authorization": f"Bearer {fac['token']}"},
        )
        assert denied_fac.status_code == 403

        grant_res = client.post(
            "/api/security/grants/faculty",
            json={"faculty_email_or_username": fac["username"], "scope": "academic_advising", "expires_days": 7},
            headers={"Authorization": f"Bearer {stu_a['token']}"},
        )
        assert grant_res.status_code == 200, grant_res.text
        grant_id = grant_res.json()["id"]

        allowed_fac = client.get(
            f"/api/security/grants/faculty/{stu_a['id']}/summary?scope=academic_advising",
            headers={"Authorization": f"Bearer {fac['token']}"},
        )
        assert allowed_fac.status_code == 200, allowed_fac.text
        assert allowed_fac.json()["certificate_count"] >= 1

        notifs_fac = client.get("/api/security/notifications", headers={"Authorization": f"Bearer {fac['token']}"})
        assert notifs_fac.status_code == 200
        assert any(n["resource_id"] == grant_id for n in notifs_fac.json()["notifications"])

        # Revoking grant immediately terminates faculty access
        revoke_res = client.delete(
            f"/api/security/grants/faculty/{grant_id}",
            headers={"Authorization": f"Bearer {stu_a['token']}"},
        )
        assert revoke_res.status_code == 200

        re_denied = client.get(
            f"/api/security/grants/faculty/{stu_a['id']}/summary?scope=academic_advising",
            headers={"Authorization": f"Bearer {fac['token']}"},
        )
        assert re_denied.status_code == 403

        # 5. Platform admin can legitimately update a user's role cleanly
        role_upd = client.patch(
            f"/api/security/admin/users/{stu_b['id']}/role",
            json={"role": "faculty"},
            headers={"Authorization": f"Bearer {plat_admin['token']}"},
        )
        assert role_upd.status_code == 200
        assert role_upd.json()["role"] == "faculty"
    finally:
        client.cookies.clear()
        _cleanup_users(created_uids, created_insts)


def test_cross_user_resumes_ai_threads_yjs_collab_and_upload_validation(client: TestClient):
    created_uids: list[str] = []
    try:
        owner = _register_test_user(client, "own", created_uids)
        peer = _register_test_user(client, "peer", created_uids)
        stranger = _register_test_user(client, "strg", created_uids)
        client.cookies.clear()

        # Owner creates private resume
        res_create = client.post(
            "/api/resume/resumes",
            json={"title": "Owner Private SDE Resume", "target_role": "Software Engineer"},
            headers={"Authorization": f"Bearer {owner['token']}"},
        )
        assert res_create.status_code == 200, res_create.text
        resume_id = res_create.json()["id"]

        # Stranger cannot view or delete owner's resume
        assert client.get(f"/api/resume/resumes/{resume_id}", headers={"Authorization": f"Bearer {stranger['token']}"}).status_code == 404
        assert client.delete(f"/api/resume/resumes/{resume_id}", headers={"Authorization": f"Bearer {stranger['token']}"}).status_code == 404

        # Owner creates private AI chat conversation
        conv_create = client.post(
            "/api/chat/conversations",
            json={"title": "Private Academic Thread"},
            headers={"Authorization": f"Bearer {owner['token']}"},
        )
        assert conv_create.status_code == 200, conv_create.text
        conv_id = conv_create.json()["id"]
        assert client.get(f"/api/chat/conversations/{conv_id}", headers={"Authorization": f"Bearer {stranger['token']}"}).status_code == 404

        # Yjs Collaborative session: owner invites peer; stranger is denied (403)
        collab_create = client.post(
            "/api/security/collab/sessions",
            json={
                "resource_type": "resume",
                "resource_id": resume_id,
                "title": "Resume Review Room",
                "invite_email_or_username": peer["username"],
            },
            headers={"Authorization": f"Bearer {owner['token']}"},
        )
        assert collab_create.status_code == 200, collab_create.text
        sess_id = collab_create.json()["id"]

        assert client.get(f"/api/security/collab/sessions/{sess_id}", headers={"Authorization": f"Bearer {peer['token']}"}).status_code == 200
        sync_res = client.post(
            f"/api/security/collab/sessions/{sess_id}/sync",
            json={"yjs_state_b64": base64.b64encode(b"yjs-delta-ok").decode("ascii")},
            headers={"Authorization": f"Bearer {peer['token']}"},
        )
        assert sync_res.status_code == 200
        assert sync_res.json()["version"] == 2

        assert client.get(f"/api/security/collab/sessions/{sess_id}", headers={"Authorization": f"Bearer {stranger['token']}"}).status_code == 403
        assert client.post(
            f"/api/security/collab/sessions/{sess_id}/sync",
            json={"yjs_state_b64": base64.b64encode(b"hijack").decode("ascii")},
            headers={"Authorization": f"Bearer {stranger['token']}"},
        ).status_code == 403

        # Spoofed PDF file upload (invalid magic bytes) must be rejected with 400
        spoof_upload = client.post(
            "/api/certificates/upload",
            files={"file": ("fake.pdf", b"NOT_A_PDF_HEADER_SCRIPT", "application/pdf")},
            headers={"Authorization": f"Bearer {owner['token']}"},
        )
        assert spoof_upload.status_code == 400
        assert "pdf" in spoof_upload.json()["detail"].lower()

        # Audit log contains zero sensitive secrets/passwords
        audit = client.get("/api/users/me/audit-log", headers={"Authorization": f"Bearer {owner['token']}"})
        assert audit.status_code == 200
        serialized_audit = str(audit.json())
        assert owner["password"] not in serialized_audit
        assert owner["token"] not in serialized_audit
    finally:
        client.cookies.clear()
        _cleanup_users(created_uids)


def test_postgres_rls_enabled_on_all_domain_and_security_tables():
    with SessionLocal() as db:
        rows = db.execute(
            text(
                """
                SELECT tablename, rowsecurity
                FROM pg_tables
                WHERE schemaname = 'public'
                """
            )
        ).fetchall()
        rls_map = {r[0]: bool(r[1]) for r in rows}

        required_tables = [
            "users",
            "certificates",
            "student_skills",
            "resumes",
            "ai_conversations",
            "ai_messages",
            "document_processing_jobs",
            "share_links",
            "audit_events",
            "institutions",
            "institution_memberships",
            "faculty_student_grants",
            "auth_sessions",
            "user_notifications",
            "collaboration_sessions",
            "collaboration_participants",
        ]
        for tbl in required_tables:
            assert tbl in rls_map, f"Missing expected table {tbl} in public schema"
            assert rls_map[tbl] is True, f"RLS is disabled on public.{tbl}"
