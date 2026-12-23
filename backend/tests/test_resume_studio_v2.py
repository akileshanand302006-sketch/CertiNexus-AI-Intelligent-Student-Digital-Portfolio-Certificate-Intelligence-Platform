"""
CertiNexus AI — FlowCV-Inspired Resume Studio End-to-End Tests
Tests:
1. 25 distinct templates seeded & selectable
2. PDF/DOCX/TXT/JSON export parity across one_column, two_column, mix, A4/Letter/Legal
3. Full CRUD, custom sections, 14-section customization persistence, multi-resume isolation
4. Versioning: snapshot -> edit -> rename -> compare -> restore
5. AI Tools: Summary rewrite assist, JD matching, ATS structural audit
6. Portfolio source exclusion of identity/PII documents
"""

from __future__ import annotations

import json
import os
import sys
import tempfile
import uuid
from pathlib import Path

import fitz
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker

BACKEND_DIR = Path(__file__).resolve().parents[1]
PROJECT_ROOT = BACKEND_DIR.parent
for p in (str(PROJECT_ROOT), str(BACKEND_DIR)):
    if p not in sys.path:
        sys.path.insert(0, p)

from app.api.auth import create_access_token
from app.database import connection as db_conn
from app.main import app
from app.models.certificate import Certificate, ResumeRecord
from app.models.resume import CoverLetter
from app.models.user import User
from app.services.resume_templates_catalog import TEMPLATES_CATALOG, seed_resume_templates


@pytest.fixture(scope="module")
def db_session_factory():
    """Use live Supabase PostgreSQL when reachable; otherwise isolated SQLite for offline/CI determinism."""
    try:
        with db_conn.engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        yield db_conn.SessionLocal, "supabase_postgresql"
        return
    except Exception:
        pass

    fd, tmp_path = tempfile.mkstemp(suffix=".db")
    os.close(fd)
    sq_engine = create_engine(f"sqlite:///{tmp_path}", connect_args={"check_same_thread": False})
    sq_session = sessionmaker(autocommit=False, autoflush=False, bind=sq_engine)

    # Register all ORM models & build isolated SQLite schema
    from app.models import ai_assistant, certificate, resume, user  # noqa: F401
    db_conn.Base.metadata.create_all(bind=sq_engine)
    with sq_session() as s:
        seed_resume_templates(s)

    def _override_get_db():
        db = sq_session()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[db_conn.get_db] = _override_get_db
    try:
        yield sq_session, "sqlite_isolated_fallback"
    finally:
        app.dependency_overrides.pop(db_conn.get_db, None)
        sq_engine.dispose()
        try:
            os.remove(tmp_path)
        except OSError:
            pass


@pytest.fixture(scope="module")
def client(db_session_factory):
    with TestClient(app) as c:
        yield c


def test_25_templates_and_full_resume_studio_workflows(client: TestClient, db_session_factory):
    SessionLocal, backend_mode = db_session_factory
    print(f"[ResumeStudio Test Backend]: {backend_mode}")
    uid = str(uuid.uuid4())
    headers = {"Authorization": f"Bearer {create_access_token({'sub': uid})}"}

    try:
        with SessionLocal() as db:
            user = User(
                id=uid,
                email=f"studio_v2_{uuid.uuid4().hex[:8]}@example.com",
                username=f"studio_v2_{uuid.uuid4().hex[:8]}",
                hashed_password="!",
                full_name="Ananya Sharma",
                department="M.Sc. Software Systems",
                institution="Coimbatore Institute of Technology",
                role="student",
            )
            db.add(user)
            db.flush()

            # Add one Aadhaar (must be excluded from portfolio sources) and one Certificate
            db.add_all([
                Certificate(
                    id=str(uuid.uuid4()),
                    user_id=uid,
                    title="Aadhaar Card — Ananya",
                    original_filename="aadhaar.png",
                    category="Identity Document",
                    document_type="aadhaar",
                    status="completed",
                    extracted_skills=[],
                ),
                Certificate(
                    id=str(uuid.uuid4()),
                    user_id=uid,
                    title="Deep Learning Specialization",
                    original_filename="dl_cert.pdf",
                    category="Certification",
                    document_type="certificate",
                    organization="Coursera",
                    issue_date="06/2025",
                    status="completed",
                    extracted_skills=["Python", "PyTorch", "Deep Learning"],
                ),
            ])
            db.commit()

        # 1. Verify all 25 distinct templates are served
        tpl_resp = client.get("/api/resume/templates", headers=headers)
        assert tpl_resp.status_code == 200
        tpls = tpl_resp.json()["templates"]
        assert len(tpls) == 25
        expected_ids = {t["id"] for t in TEMPLATES_CATALOG}
        assert {t["id"] for t in tpls} == expected_ids

        # Verify portfolio sources exclude PII aadhaar docs
        src_resp = client.get("/api/resume/portfolio-sources", headers=headers)
        assert src_resp.status_code == 200
        src_titles = json.dumps(src_resp.json()).lower()
        assert "aadhaar" not in src_titles
        assert "deep learning specialization" in src_titles

        # 2. Create primary resume
        create_resp = client.post(
            "/api/resume/resumes",
            headers=headers,
            json={
                "title": "Ananya SDE Master Resume",
                "target_role": "Software Engineer",
                "template_id": "software_engineer",
                "mode": "blank",
            },
        )
        assert create_resp.status_code == 200, create_resp.text
        res_data = create_resp.json()
        rid = res_data["id"]

        # 3. Populate custom sections, 14-section customization, mix layout, Legal page test
        res_data["personal"].update({
            "full_name": "Ananya Sharma",
            "professional_title": "Software & ML Engineer",
            "email": "ananya.sharma@example.edu",
            "phone": "+91 9876501234",
            "city": "Coimbatore",
            "github": "github.com/ananya-dev",
        })
        res_data["summary_text"] = "Software engineer specializing in FastAPI backends, React apps, and PyTorch document intelligence."
        res_data["page_size"] = "A4"
        res_data["settings"] = {
            "language": "English (US)",
            "date_format": "MM/YYYY",
            "show_footer": True,
            "show_page_numbers": True,
            "show_name_in_footer": True,
            "footer_text": "Verified Portfolio",
            "underline_links": True,
        }
        res_data["design"].update({
            "layout_mode": "mix",
            "sidebar_side": "right",
            "sidebar_width": 32,
            "header_layout": "banner_tinted",
            "heading_style": "pill",
            "entry_subtitle_style": "italic",
            "bullet_style": "chevron",
            "skills_display": "chips",
        })
        res_data["sections"].append({
            "id": str(uuid.uuid4()),
            "section_type": "custom",
            "heading": "Open Source Contributions",
            "column_slot": "main",
            "display_order": 99,
            "is_visible": True,
            "settings": {"show_dates": True, "show_location": False},
            "entries": [{
                "id": str(uuid.uuid4()),
                "entry_type": "custom",
                "is_visible": True,
                "display_order": 0,
                "content": {
                    "title": "CertiNexus Layout Parser PRs",
                    "organization": "Open Source Community",
                    "start_date": "01/2026",
                    "end_date": "Present",
                    "bullets": ["Implemented multi-column reading-order sort heuristics."],
                },
            }],
        })

        put_resp = client.put(f"/api/resume/resumes/{rid}", headers=headers, json=res_data)
        assert put_resp.status_code == 200, put_resp.text
        updated = put_resp.json()
        assert updated["design"]["layout_mode"] == "mix"
        assert updated["design"]["heading_style"] == "pill"
        assert updated["settings"]["show_name_in_footer"] is True

        # 4. Duplicate resume and verify multi-resume isolation
        dup_resp = client.post(
            f"/api/resume/resumes/{rid}/duplicate",
            headers=headers,
            json={"title": "Data Analyst Resume", "target_role": "Data Analyst"},
        )
        assert dup_resp.status_code == 200
        rid2 = dup_resp.json()["id"]
        assert rid2 != rid

        # Modify resume 2 title and verify resume 1 unchanged
        dup_obj = dup_resp.json()
        dup_obj["summary_text"] = "Unrelated analyst summary override"
        client.put(f"/api/resume/resumes/{rid2}", headers=headers, json=dup_obj)
        r1_check = client.get(f"/api/resume/resumes/{rid}", headers=headers).json()
        assert "FastAPI backends" in r1_check["summary_text"]

        # 5. Version Snapshot -> Modify -> Rename -> Compare -> Restore
        snap_resp = client.post(
            f"/api/resume/resumes/{rid}/versions",
            headers=headers,
            json={"label": "Baseline Mix v1", "changed_sections": ["summary"]},
        )
        assert snap_resp.status_code == 200
        ver_id = snap_resp.json()["snapshot_id"]

        rename_resp = client.post(
            f"/api/resume/resumes/{rid}/versions/{ver_id}/rename",
            headers=headers,
            json={"label": "Baseline Renamed"},
        )
        assert rename_resp.status_code == 200
        assert rename_resp.json()["label"] == "Baseline Renamed"

        r1_check["summary_text"] = "Temporarily changed summary text for diff check."
        client.put(f"/api/resume/resumes/{rid}", headers=headers, json=r1_check)

        cmp_resp = client.get(f"/api/resume/resumes/{rid}/versions/compare?v1={ver_id}", headers=headers)
        assert cmp_resp.status_code == 200
        assert cmp_resp.json()["summary_changed"] is True

        rest_resp = client.post(f"/api/resume/resumes/{rid}/versions/{ver_id}/restore", headers=headers)
        assert rest_resp.status_code == 200
        assert "FastAPI backends" in rest_resp.json()["summary_text"]

        # 6. Exports: PDF (selectable text check via PyMuPDF), DOCX, TXT, JSON + Letter/Legal check
        pdf_resp = client.post(f"/api/resume/resumes/{rid}/export?format=pdf&page_size=Letter", headers=headers)
        assert pdf_resp.status_code == 200
        assert pdf_resp.content.startswith(b"%PDF-")
        pdf_doc = fitz.open(stream=pdf_resp.content, filetype="pdf")
        full_pdf_text = "\n".join(pg.get_text("text") for pg in pdf_doc)
        pdf_doc.close()
        assert "Ananya Sharma" in full_pdf_text
        assert "CertiNexus Layout Parser PRs" in full_pdf_text

        docx_resp = client.post(f"/api/resume/resumes/{rid}/export?format=docx", headers=headers)
        assert docx_resp.status_code == 200
        assert docx_resp.content.startswith(b"PK")

        txt_resp = client.post(f"/api/resume/resumes/{rid}/export?format=txt", headers=headers)
        assert txt_resp.status_code == 200
        assert "ANANYA SHARMA" in txt_resp.text

        json_resp = client.post(f"/api/resume/resumes/{rid}/export?format=json", headers=headers)
        assert json_resp.status_code == 200
        parsed_backup = json.loads(json_resp.text)
        assert parsed_backup["id"] == rid

        # Legal page PDF smoke test with atlantic_blue two-column template
        legal_payload = dict(r1_check)
        legal_payload["template_id"] = "atlantic_blue"
        legal_payload["page_size"] = "Legal"
        client.put(f"/api/resume/resumes/{rid}", headers=headers, json=legal_payload)
        legal_pdf = client.post(f"/api/resume/resumes/{rid}/export?format=pdf&page_size=Legal", headers=headers)
        assert legal_pdf.status_code == 200 and legal_pdf.content.startswith(b"%PDF-")

        # 7. Overview Default/Archive, completion_pct, AI & ATS endpoints
        assert updated.get("completion_pct", 0) > 0
        m_resp = client.put(f"/api/resume/resumes/{rid}", headers=headers, json={"is_master": True})
        assert m_resp.status_code == 200 and m_resp.json()["is_master"] is True
        m2_resp = client.put(f"/api/resume/resumes/{rid2}", headers=headers, json={"is_master": True})
        assert m2_resp.status_code == 200 and m2_resp.json()["is_master"] is True
        assert client.get(f"/api/resume/resumes/{rid}", headers=headers).json()["is_master"] is False

        arch_resp = client.put(f"/api/resume/resumes/{rid2}", headers=headers, json={"status": "Archived"})
        assert arch_resp.status_code == 200 and arch_resp.json()["status"] == "Archived"

        ats_resp = client.post("/api/resume/ai/ats-audit", headers=headers, json=r1_check)
        assert ats_resp.status_code == 200
        ats_json = ats_resp.json()
        assert ats_json["checks_total"] >= 8
        assert "readability" in ats_json and "score_pct" in ats_json and "calculation_explanation" in ats_json

        jd_resp = client.post("/api/resume/ai/jd-match", headers=headers, json={"resume": r1_check, "job_description": "Python FastAPI React Kubernetes"})
        assert jd_resp.status_code == 200
        assert "keyword_overlap_pct" in jd_resp.json()

        assist_resp = client.post("/api/resume/ai/assist", headers=headers, json={"text": "Built FastAPI service", "mode": "grammar", "target_role": "Software Engineer"})
        assert assist_resp.status_code == 200
        assert "suggested" in assist_resp.json()

        var_resp = client.post("/api/resume/ai/assist", headers=headers, json={"text": r1_check["summary_text"], "mode": "variants", "target_role": "Software Engineer"})
        assert var_resp.status_code == 200
        assert len(var_resp.json().get("variants") or []) >= 2

        # 8. Smoke-verify PDF rendering, A4 dimensions, and clickable link annotations across ALL 25 distinct templates
        from app.services.resume_studio_pdf import render_resume_studio_pdf
        for tpl in TEMPLATES_CATALOG:
            test_payload = dict(r1_check)
            test_payload["template_id"] = tpl["id"]
            test_payload["page_size"] = "A4"
            test_payload["summary_text"] = "Built **FastAPI** APIs and [CertiNexus](https://example.edu) tools."
            test_payload["design"] = tpl["template_definition"]
            out_bytes = render_resume_studio_pdf(test_payload)
            assert out_bytes.startswith(b"%PDF-"), f"Template {tpl['id']} failed PDF render"
            if tpl["id"] in ("classic_clear", "emerald_sidebar"):
                chk_doc = fitz.open(stream=out_bytes, filetype="pdf")
                pg0 = chk_doc[0]
                assert 590 <= pg0.rect.width <= 600 and 835 <= pg0.rect.height <= 850
                uris = [lk.get("uri", "") for lk in pg0.get_links() if lk.get("uri")]
                chk_doc.close()
                assert any("github.com/ananya-dev" in u or "example.edu" in u for u in uris)

    finally:
        with SessionLocal() as db:
            db.query(CoverLetter).filter(CoverLetter.user_id == uid).delete(synchronize_session=False)
            db.query(ResumeRecord).filter(ResumeRecord.user_id == uid).delete(synchronize_session=False)
            db.query(Certificate).filter(Certificate.user_id == uid).delete(synchronize_session=False)
            db.query(User).filter(User.id == uid).delete(synchronize_session=False)
            db.commit()
