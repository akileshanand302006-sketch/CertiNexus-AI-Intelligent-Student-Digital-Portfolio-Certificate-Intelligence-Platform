"""
CertiNexus AI 3.0 — Comprehensive End-to-End Integration Tests (Workflows 1–7)
"""

from __future__ import annotations

import hashlib
import os
import sys
import uuid
from datetime import datetime, timedelta
from pathlib import Path

import cv2
import numpy as np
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
from app.models.certificate import (
    Certificate,
    DocumentProcessingJob,
    GeneratedReport,
    ModelFeedback,
    ShareLink,
    StudentSkill,
    UserCorrection,
)
from app.models.user import User
from app.services.quality_validation_service import (
    assess_document_quality,
    validate_document_fields,
    verhoeff_validate,
)


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def _make_test_png_bytes(width: int = 800, height: int = 560, text_lines: list[str] | None = None) -> bytes:
    img = np.full((height, width, 3), 248, dtype=np.uint8)
    cv2.rectangle(img, (24, 24), (width - 24, height - 24), (35, 95, 65), 3)
    y = 100
    for line in (text_lines or ["CERTINEXUS CERTIFICATE OF COMPLETION", "Awarded to Alex Kumar", "Python FastAPI Machine Learning"]):
        cv2.putText(img, line, (48, y), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (20, 30, 25), 2, cv2.LINE_AA)
        y += 58
    ok, buf = cv2.imencode(".png", img)
    assert ok
    return buf.tobytes()


def test_quality_verhoeff_and_validation_unit():
    # Generate a mathematically valid 12-digit Verhoeff number
    base11 = "23456789123"
    from app.services.quality_validation_service import _VERHOEFF_D, _VERHOEFF_P
    inv = [0, 4, 3, 2, 1, 5, 6, 7, 8, 9]
    c = 0
    for i, ch in enumerate(reversed(base11)):
        c = _VERHOEFF_D[c][_VERHOEFF_P[(i + 1) % 8][int(ch)]]
    valid_aadhaar = base11 + str(inv[c])
    bad_aadhaar = base11 + str((inv[c] + 1) % 10)

    assert verhoeff_validate(valid_aadhaar) is True
    assert verhoeff_validate(bad_aadhaar) is False

    rep_ok = validate_document_fields("aadhaar", {"aadhaar_number": valid_aadhaar, "email": "student@univ.edu", "phone": "+91 9876543210"})
    assert rep_ok["overall_status"] == "passed"
    assert any(chk["field"] == "aadhaar_number" and chk["normalized"] == f"XXXX-XXXX-{valid_aadhaar[-4:]}" for chk in rep_ok["checks"])

    rep_bad = validate_document_fields("marksheet", {"sgpa": "12.5", "pan_number": "INVALIDPAN"})
    assert rep_bad["overall_status"] == "failed"
    assert rep_bad["invalid_count"] == 2


def test_certinexus_v3_end_to_end_workflows(client: TestClient):
    uid_a = str(uuid.uuid4())
    uid_b = str(uuid.uuid4())
    headers_a = {"Authorization": f"Bearer {create_access_token({'sub': uid_a})}"}
    headers_b = {"Authorization": f"Bearer {create_access_token({'sub': uid_b})}"}

    created_file_paths: list[str] = []

    try:
        with SessionLocal() as db:
            user_a = User(
                id=uid_a,
                email=f"v3_a_{uuid.uuid4().hex[:8]}@example.com",
                username=f"v3_a_{uuid.uuid4().hex[:8]}",
                hashed_password="!",
                full_name="Alex Kumar",
                institution="Anna University",
                role="student",
            )
            user_b = User(
                id=uid_b,
                email=f"v3_b_{uuid.uuid4().hex[:8]}@example.com",
                username=f"v3_b_{uuid.uuid4().hex[:8]}",
                hashed_password="!",
                full_name="Priya Devi",
                role="student",
            )
            db.add_all([user_a, user_b])
            db.commit()

        # ------------------------------------------------------------------
        # Workflow 1: Bulk upload with error isolation + jobs + quality preview
        # ------------------------------------------------------------------
        png_bytes = _make_test_png_bytes()
        resp_bulk = client.post(
            "/api/certificates/upload-bulk?async_mode=false",
            headers=headers_a,
            files=[
                ("files", ("course_cert.png", png_bytes, "image/png")),
                ("files", ("bad_payload.exe", b"MZ\x90\x00bad", "application/octet-stream")),
            ],
        )
        assert resp_bulk.status_code == 200, resp_bulk.text
        bulk_data = resp_bulk.json()
        assert len(bulk_data["uploaded"]) == 1
        assert len(bulk_data["errors"]) == 1
        uploaded_cert_id = bulk_data["uploaded"][0]["certificate_id"]
        uploaded_job_id = bulk_data["uploaded"][0]["job_id"]

        # Track file on disk for cleanup
        with SessionLocal() as db:
            c_up = db.query(Certificate).filter(Certificate.id == uploaded_cert_id).first()
            assert c_up is not None
            if c_up.file_path:
                created_file_paths.append(c_up.file_path)

        # Jobs listing & cancel check
        jobs_resp = client.get("/api/certificates/jobs", headers=headers_a)
        assert jobs_resp.status_code == 200
        job_ids = [j["id"] for j in jobs_resp.json()["jobs"]]
        assert uploaded_job_id in job_ids

        # Quality preview endpoints (original & corrected non-destructive PNGs)
        prev_orig = client.get(f"/api/certificates/{uploaded_cert_id}/quality-preview?mode=original", headers=headers_a)
        prev_corr = client.get(f"/api/certificates/{uploaded_cert_id}/quality-preview?mode=corrected", headers=headers_a)
        assert prev_orig.status_code == 200
        assert prev_orig.headers["content-type"] == "image/png"
        assert prev_corr.status_code == 200
        assert prev_corr.content.startswith(b"\x89PNG")

        # Seed structured marksheets (Sem 1 & Sem 3 -> Sem 2 missing), review item, Aadhaar, duplicate hash
        shared_sha = hashlib.sha256(b"dup-content-marker").hexdigest()
        with SessionLocal() as db:
            m1_id, m3_id, review_id, aadhaar_id, dup_id = [str(uuid.uuid4()) for _ in range(5)]
            certs_seed = [
                Certificate(
                    id=m1_id,
                    user_id=uid_a,
                    title="Semester 1 Marksheet",
                    original_filename="sem1.pdf",
                    category="Academic Achievement",
                    document_type="marksheet",
                    status="completed",
                    is_public=True,
                    recipient_name="Alex Kumar",
                    organization="Anna University",
                    extracted_skills=["Python", "SQL"],
                    extraction_data={
                        "fields": {
                            "semester": "1",
                            "sgpa": "8.4",
                            "cgpa": "8.4",
                            "subjects": [{"code": "CS101", "name": "Programming in Python", "grade": "A+", "total_marks": 92, "max_marks": 100, "result": "PASS"}],
                        },
                        "evidence_fields": {"sgpa": {"value": "8.4", "confidence": 0.95, "source_page": 1}},
                        "validation": {"overall_status": "passed", "checks": []},
                        "authenticity": {"sha256_hash": shared_sha},
                    },
                ),
                Certificate(
                    id=m3_id,
                    user_id=uid_a,
                    title="Semester 3 Marksheet",
                    original_filename="sem3.pdf",
                    category="Academic Achievement",
                    document_type="marksheet",
                    status="completed",
                    is_public=True,
                    recipient_name="Alex Kumar",
                    organization="Anna University",
                    extracted_skills=["Python", "Machine Learning"],
                    extraction_data={
                        "fields": {
                            "semester": "3",
                            "sgpa": "8.9",
                            "cgpa": "8.65",
                            "subjects": [{"code": "CS301", "name": "Machine Learning", "grade": "O", "total_marks": 95, "max_marks": 100, "result": "PASS"}],
                        }
                    },
                ),
                Certificate(
                    id=review_id,
                    user_id=uid_a,
                    title="Uncertain Workshop Cert",
                    original_filename="blurry_ws.jpg",
                    category="Seminar",
                    ai_category="Seminar",
                    ai_confidence=0.45,
                    document_type="certificate",
                    status="review_required",
                    is_reviewed=False,
                    is_public=True,
                    recipient_name="Different Name",
                    extracted_skills=["Docker"],
                    extraction_data={"fields": {"holder_name": "Different Name"}, "warnings": ["Low contrast"]},
                ),
                Certificate(
                    id=aadhaar_id,
                    user_id=uid_a,
                    title="Aadhaar Card — Alex Kumar",
                    original_filename="aadhaar.png",
                    category="Identity Document",
                    document_type="aadhaar",
                    status="completed",
                    is_public=True,
                    recipient_name="Alex Kumar",
                    extracted_skills=[],
                    extraction_data={"fields": {"aadhaar_number": "XXXX-XXXX-1234"}},
                ),
                Certificate(
                    id=dup_id,
                    user_id=uid_a,
                    title="Semester 1 Marksheet Copy",
                    original_filename="sem1_copy.pdf",
                    category="Academic Achievement",
                    document_type="marksheet",
                    status="completed",
                    is_public=False,
                    recipient_name="Alex Kumar",
                    extracted_skills=["Python"],
                    extraction_data={"authenticity": {"sha256_hash": shared_sha}},
                ),
            ]
            db.add_all(certs_seed)
            db.add_all([
                StudentSkill(user_id=uid_a, skill_name="Python", source_certificate_id=m1_id, occurrence_count=2),
                StudentSkill(user_id=uid_a, skill_name="Machine Learning", source_certificate_id=m3_id, occurrence_count=1),
                StudentSkill(user_id=uid_a, skill_name="Docker", source_certificate_id=review_id, occurrence_count=1),
            ])
            db.commit()

        # ------------------------------------------------------------------
        # Workflow 2: Review Queue + Active Learning + Provenance Graph
        # ------------------------------------------------------------------
        rq = client.get("/api/certificates/review-queue", headers=headers_a)
        assert rq.status_code == 200
        rq_ids = [it["certificate_id"] for it in rq.json()["items"]]
        assert review_id in rq_ids

        res_edit = client.post(
            f"/api/certificates/review-queue/{review_id}/resolve",
            headers=headers_a,
            json={"action": "edit", "category": "Workshop", "title": "Docker Hands-on Workshop"},
        )
        assert res_edit.status_code == 200
        assert res_edit.json()["is_verified"] is True

        with SessionLocal() as db:
            assert db.query(ModelFeedback).filter(ModelFeedback.certificate_id == review_id).count() >= 1
            assert db.query(UserCorrection).filter(UserCorrection.certificate_id == review_id).count() >= 1

        prov = client.get("/api/portfolio/provenance-graph", headers=headers_a)
        assert prov.status_code == 200
        assert prov.json()["node_count"] >= 4
        assert prov.json()["edge_count"] >= 3

        # ------------------------------------------------------------------
        # Workflow 3: Consistency, Duplicates, Relationships, Academic & 5-Tier Skill Graph
        # ------------------------------------------------------------------
        cons = client.get("/api/portfolio/consistency", headers=headers_a)
        assert cons.status_code == 200
        assert cons.json()["mismatches"] >= 1  # Different Name vs Alex Kumar

        dups = client.get("/api/portfolio/duplicates", headers=headers_a)
        assert dups.status_code == 200
        assert dups.json()["total_clusters"] >= 1

        rels = client.get("/api/portfolio/relationships", headers=headers_a)
        assert rels.status_code == 200
        assert rels.json()["total_relationships"] >= 1

        acad = client.get("/api/portfolio/academic-trajectory", headers=headers_a)
        assert acad.status_code == 200
        acad_data = acad.json()
        assert 2 in acad_data["missing_semesters"]
        assert "never imply failure" in (acad_data["missing_semester_notice"] or "").lower()

        sg = client.get("/api/portfolio/skill-graph", headers=headers_a)
        assert sg.status_code == 200
        assert "competency_tiers" in sg.json()["summary"]

        # ------------------------------------------------------------------
        # Workflow 4: ML Explainability & Ablation Summary
        # ------------------------------------------------------------------
        exp_resp = client.post(
            "/api/ml/explain-text",
            headers=headers_a,
            json={"text": "ANNA UNIVERSITY CHENNAI STATEMENT OF MARKS B.E. COMPUTER SCIENCE SGPA 8.75", "filename": "sem4.pdf"},
        )
        assert exp_resp.status_code == 200
        assert "confidence" in exp_resp.json()
        assert "explainability_note" in exp_resp.json()

        abl_resp = client.get("/api/ml/ablation-summary", headers=headers_a)
        assert abl_resp.status_code == 200

        # ------------------------------------------------------------------
        # Workflow 5: Career JD Matcher & Interview Prep
        # ------------------------------------------------------------------
        jd = client.post(
            "/api/portfolio/career/jd-match",
            headers=headers_a,
            json={"jd_text": "Seeking engineer skilled in Python, FastAPI, Docker, and Kubernetes."},
        )
        assert jd.status_code == 200
        jd_data = jd.json()
        assert "formula_explanation" in jd_data
        assert any(m["skill"].lower() == "python" for m in jd_data["matched_skills"])
        assert "Kubernetes" in jd_data["missing_skills"]

        ip = client.post(
            "/api/portfolio/career/interview-prep",
            headers=headers_a,
            json={"role": "Backend Engineer"},
        )
        assert ip.status_code == 200
        assert ip.json()["total_questions"] >= 1

        # ------------------------------------------------------------------
        # Workflow 6: Scoped Share Links (Redaction/Expiry/Revoke) + Verified Reports
        # ------------------------------------------------------------------
        share_create = client.post(
            "/api/portfolio/share-links",
            headers=headers_a,
            json={"title": "Recruiter Link", "expires_days": 7, "hide_identity_fields": True},
        )
        assert share_create.status_code == 200
        link_id = share_create.json()["id"]
        token = share_create.json()["token"]

        shared_view = client.get(f"/api/portfolio/shared/{token}")
        assert shared_view.status_code == 200
        shared_doc_types = {c["document_type"] for c in shared_view.json()["certificates"]}
        assert "aadhaar" not in shared_doc_types  # PII stripped
        assert shared_view.json()["view_count"] == 1

        revoke = client.delete(f"/api/portfolio/share-links/{link_id}", headers=headers_a)
        assert revoke.status_code == 200
        revoked_view = client.get(f"/api/portfolio/shared/{token}")
        assert revoked_view.status_code == 404

        # Expired share link -> 410
        expired_tok = f"exp_{uuid.uuid4().hex}"
        with SessionLocal() as db:
            db.add(ShareLink(
                user_id=uid_a,
                token=expired_tok,
                title="Expired Link",
                is_active=True,
                expires_at=datetime.utcnow() - timedelta(hours=2),
            ))
            db.commit()
        assert client.get(f"/api/portfolio/shared/{expired_tok}").status_code == 410

        # Stamped PDF report & public SHA-256 verification
        pdf_resp = client.get("/api/portfolio/report?format=pdf", headers=headers_a)
        assert pdf_resp.status_code == 200
        rep_id = pdf_resp.headers.get("X-CertiNexus-Report-Id")
        rep_sha = pdf_resp.headers.get("X-CertiNexus-Report-SHA256")
        assert rep_id and rep_sha
        assert hashlib.sha256(pdf_resp.content).hexdigest() == rep_sha

        verify_resp = client.get(f"/api/portfolio/reports/verify/{rep_id}")
        assert verify_resp.status_code == 200
        assert verify_resp.json()["report_sha256"] == rep_sha

        # ------------------------------------------------------------------
        # Workflow 7: Cross-user isolation + Audit Log + DPDP Export + Delete Account
        # ------------------------------------------------------------------
        assert client.get(f"/api/certificates/{m1_id}", headers=headers_b).status_code == 404
        assert client.get(f"/api/certificates/{uploaded_cert_id}/quality-preview", headers=headers_b).status_code == 404
        assert client.delete(f"/api/certificates/{m1_id}", headers=headers_b).status_code == 404

        audit = client.get("/api/users/me/audit-log", headers=headers_a)
        assert audit.status_code == 200
        assert len(audit.json()["events"]) >= 2

        export = client.get("/api/users/me/export", headers=headers_a)
        assert export.status_code == 200
        assert export.json()["profile"]["id"] == uid_a

        del_b = client.delete("/api/users/me", headers=headers_b)
        assert del_b.status_code == 200
        assert client.get("/api/users/me", headers=headers_b).status_code in (401, 404)

    finally:
        for fp in created_file_paths:
            if fp and os.path.exists(fp):
                try:
                    os.remove(fp)
                except OSError:
                    pass
        with SessionLocal() as db:
            db.query(GeneratedReport).filter(GeneratedReport.user_id.in_([uid_a, uid_b])).delete(synchronize_session=False)
            db.query(ShareLink).filter(ShareLink.user_id.in_([uid_a, uid_b])).delete(synchronize_session=False)
            db.query(DocumentProcessingJob).filter(DocumentProcessingJob.user_id.in_([uid_a, uid_b])).delete(synchronize_session=False)
            db.query(StudentSkill).filter(StudentSkill.user_id.in_([uid_a, uid_b])).delete(synchronize_session=False)
            db.query(Certificate).filter(Certificate.user_id.in_([uid_a, uid_b])).delete(synchronize_session=False)
            db.query(User).filter(User.id.in_([uid_a, uid_b])).delete(synchronize_session=False)
            db.commit()
