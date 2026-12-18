"""
CertiNexus AI — Cascading Document Delete, Skill Delete & Empty-Data Cleanup Tests
"""

from __future__ import annotations

import sys
import uuid
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
PROJECT_ROOT = BACKEND_DIR.parent
for p in (str(PROJECT_ROOT), str(BACKEND_DIR)):
    if p not in sys.path:
        sys.path.insert(0, p)

from app.api.auth import create_access_token
from app.database.connection import SessionLocal
from app.main import app
from app.models.ai_assistant import AIConversation, AIDocumentChunk
from app.models.certificate import Certificate, StudentSkill
from app.models.user import User


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def test_cascade_delete_skill_delete_and_cleanup_empty(client: TestClient):
    uid = str(uuid.uuid4())
    email = f"cleanup_test_{uuid.uuid4().hex[:8]}@example.com"
    headers = {}

    try:
        with SessionLocal() as db:
            user = User(
                id=uid,
                email=email,
                username=f"cleanup_{uuid.uuid4().hex[:8]}",
                hashed_password="!",
                full_name="Cleanup Tester",
                role="student",
            )
            db.add(user)
            db.flush()

            c1_id = str(uuid.uuid4())
            c2_id = str(uuid.uuid4())
            c_empty_id = str(uuid.uuid4())

            c1 = Certificate(
                id=c1_id,
                user_id=uid,
                title="Cert One",
                original_filename="c1.pdf",
                category="Certification",
                document_type="certificate",
                status="completed",
                raw_ocr_text="Python FastAPI Docker",
                extracted_skills=["Python", "Docker"],
            )
            c2 = Certificate(
                id=c2_id,
                user_id=uid,
                title="Cert Two",
                original_filename="c2.pdf",
                category="Certification",
                document_type="certificate",
                status="completed",
                raw_ocr_text="Python React",
                extracted_skills=["Python", "React"],
            )
            c_empty = Certificate(
                id=c_empty_id,
                user_id=uid,
                title="",
                original_filename="failed.pdf",
                status="failed",
                raw_ocr_text="",
                extracted_skills=[],
                extraction_data={},
            )
            db.add_all([c1, c2, c_empty])
            db.flush()

            db.add_all([
                StudentSkill(user_id=uid, skill_name="Python", source_certificate_id=c1_id, occurrence_count=2),
                StudentSkill(user_id=uid, skill_name="Docker", source_certificate_id=c1_id, occurrence_count=1),
                StudentSkill(user_id=uid, skill_name="React", source_certificate_id=c2_id, occurrence_count=1),
                StudentSkill(user_id=uid, skill_name="OrphanedSkill", source_certificate_id=None, occurrence_count=1),
                AIDocumentChunk(
                    user_id=uid,
                    document_id=c1_id,
                    chunk_key=f"{c1_id}:0",
                    chunk_text="Python FastAPI Docker",
                    page_number=1,
                    section_name="general",
                    document_type="certificate",
                    metadata_json={},
                ),
                AIConversation(user_id=uid, title="Empty Session"),
            ])
            db.commit()

        token = create_access_token({"sub": uid, "email": email, "role": "student"})
        headers = {"Authorization": f"Bearer {token}"}

        # 1. Cascade delete c1: Docker (exclusive to c1) and c1 chunk must be removed; Python (shared with c2) stays with count=1
        res_del = client.delete(f"/api/certificates/{c1_id}?cascade_data=true", headers=headers)
        assert res_del.status_code == 200, res_del.text
        payload = res_del.json()
        assert payload["cascade_data"] is True
        assert payload["removed_skills"] == 1
        assert payload["removed_chunks"] == 1

        with SessionLocal() as db:
            remaining_names = {s.skill_name for s in db.query(StudentSkill).filter(StudentSkill.user_id == uid).all()}
            assert "Docker" not in remaining_names
            assert "Python" in remaining_names
            assert "React" in remaining_names

        # 2. Delete explicit skill ("React"): removes StudentSkill AND strips it from c2.extracted_skills
        res_skill = client.delete("/api/portfolio/skills/React", headers=headers)
        assert res_skill.status_code == 200, res_skill.text
        assert res_skill.json()["updated_documents"] == 1

        with SessionLocal() as db:
            c2_row = db.query(Certificate).filter(Certificate.id == c2_id).first()
            assert "React" not in (c2_row.extracted_skills or [])
            assert "Python" in (c2_row.extracted_skills or [])

        # 3. Cleanup empty data: removes failed c_empty, OrphanedSkill, and Empty Session
        res_clean = client.post("/api/portfolio/cleanup-empty", json={}, headers=headers)
        assert res_clean.status_code == 200, res_clean.text
        clean_json = res_clean.json()
        assert clean_json["deleted_certificates"] >= 1
        assert clean_json["deleted_skills"] >= 1
        assert clean_json["deleted_chats"] >= 1

        # 4. Non-cascading delete keeps remaining skill ("Python")
        res_keep = client.delete(f"/api/certificates/{c2_id}?cascade_data=false", headers=headers)
        assert res_keep.status_code == 200, res_keep.text
        with SessionLocal() as db:
            py_skill = db.query(StudentSkill).filter(StudentSkill.user_id == uid, StudentSkill.skill_name == "Python").first()
            assert py_skill is not None
            assert py_skill.source_certificate_id is None
    finally:
        with SessionLocal() as db:
            db.query(AIDocumentChunk).filter(AIDocumentChunk.user_id == uid).delete(synchronize_session=False)
            db.query(StudentSkill).filter(StudentSkill.user_id == uid).delete(synchronize_session=False)
            db.query(AIConversation).filter(AIConversation.user_id == uid).delete(synchronize_session=False)
            db.query(Certificate).filter(Certificate.user_id == uid).delete(synchronize_session=False)
            db.query(User).filter(User.id == uid).delete(synchronize_session=False)
            db.commit()


def test_public_portfolio_toggle_case_insensitive_and_strips_gov_ids(client: TestClient):
    uid = str(uuid.uuid4())
    uname = f"pubuser_{uuid.uuid4().hex[:8]}"
    email = f"pub_{uuid.uuid4().hex[:8]}@example.com"

    try:
        with SessionLocal() as db:
            db.add(
                User(
                    id=uid,
                    email=email,
                    username=uname,
                    hashed_password="!",
                    full_name="Public Portfolio Tester",
                    role="student",
                    portfolio_public=False,
                )
            )
            db.add_all([
                Certificate(
                    id=str(uuid.uuid4()),
                    user_id=uid,
                    title="AWS Cloud Practitioner",
                    original_filename="aws.pdf",
                    category="Certification",
                    document_type="certificate",
                    extracted_skills=["AWS", "Cloud Computing"],
                    status="completed",
                    is_public=True,
                ),
                Certificate(
                    id=str(uuid.uuid4()),
                    user_id=uid,
                    title="Aadhaar Identity Card",
                    original_filename="aadhaar.jpg",
                    category="Identity",
                    document_type="aadhaar",
                    extracted_skills=[],
                    status="completed",
                    is_public=True,
                ),
            ])
            db.commit()

        token = create_access_token({"sub": uid, "email": email, "role": "student"})
        headers = {"Authorization": f"Bearer {token}"}

        # Private by default -> public endpoint returns 403
        res_private = client.get(f"/api/portfolio/public/{uname}")
        assert res_private.status_code == 403, res_private.text

        # Toggle using legacy alias is_public -> persists to portfolio_public
        res_patch = client.patch("/api/portfolio", json={"is_public": True}, headers=headers)
        assert res_patch.status_code == 200, res_patch.text
        patch_json = res_patch.json()
        assert patch_json["portfolio_public"] is True
        assert patch_json["is_public"] is True

        # Authenticated GET /portfolio reflects portfolio_public=True
        res_me = client.get("/api/portfolio", headers=headers)
        assert res_me.status_code == 200, res_me.text
        assert res_me.json()["user"]["portfolio_public"] is True

        # Case-insensitive public lookup succeeds and strips Aadhaar gov ID doc
        res_pub = client.get(f"/api/portfolio/public/{uname.upper()}")
        assert res_pub.status_code == 200, res_pub.text
        pub_json = res_pub.json()
        titles = [c["title"] for c in pub_json["certificates"]]
        assert "AWS Cloud Practitioner" in titles
        assert "Aadhaar Identity Card" not in titles
    finally:
        with SessionLocal() as db:
            db.query(StudentSkill).filter(StudentSkill.user_id == uid).delete(synchronize_session=False)
            db.query(Certificate).filter(Certificate.user_id == uid).delete(synchronize_session=False)
            db.query(User).filter(User.id == uid).delete(synchronize_session=False)
            db.commit()
