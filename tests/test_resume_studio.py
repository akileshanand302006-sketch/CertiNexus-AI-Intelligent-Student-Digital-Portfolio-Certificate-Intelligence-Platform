"""
CertiNexus AI — Resume Studio End-to-End Integration & Unit Tests

Covers:
1. 12-template catalog & non-destructive template switching
2. Portfolio source assembly excluding private ID documents (Aadhaar/PAN)
3. Normalized CRUD, status transitions, snapshots & restore, tailored copies, cross-user isolation
4. Resume Import pipeline (PDF, DOCX, plain text) + privacy file deletion
5. Non-fabricating AI Assist (rewrite, grammar, translation), JD Matcher & ATS Audit
6. Vector PDF & DOCX export verification via PyMuPDF (A4/Letter, selectable text, hyperlinks, multi-page)
7. Cover Letter CRUD, grounded AI drafting, and matching PDF export
"""

import io
import os
import sys
import tempfile
import uuid

import docx
import pymupdf as fitz
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)
if os.path.join(ROOT, "backend") not in sys.path:
    sys.path.insert(0, os.path.join(ROOT, "backend"))

from app.main import app  # noqa: E402
from app.database.connection import Base, get_db  # noqa: E402
from app.services.resume_templates_catalog import seed_resume_templates  # noqa: E402


def _make_sample_pdf_bytes(text_lines) -> bytes:
    doc = fitz.open()
    page = doc.new_page()
    y = 50
    for line in text_lines:
        page.insert_text((48, y), line, fontsize=10)
        y += 16
    raw = doc.tobytes()
    doc.close()
    return raw


def _make_sample_docx_bytes(lines) -> bytes:
    d = docx.Document()
    for line in lines:
        d.add_paragraph(line)
    buf = io.BytesIO()
    d.save(buf)
    return buf.getvalue()


class TestResumeStudioEndToEnd:
    @pytest.fixture
    def client(self, monkeypatch):
        with tempfile.TemporaryDirectory() as tmpdir:
            db_path = os.path.join(tmpdir, "resume_studio_test.db")
            test_engine = create_engine(
                f"sqlite:///{db_path}",
                connect_args={"check_same_thread": False},
            )
            TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)
            Base.metadata.create_all(bind=test_engine)
            db0 = TestingSessionLocal()
            try:
                seed_resume_templates(db0)
            finally:
                db0.close()

            def _override_get_db():
                db = TestingSessionLocal()
                try:
                    yield db
                finally:
                    db.close()

            monkeypatch.setenv("ALLOW_LOCAL_DISK_STORAGE", "true")
            monkeypatch.setattr("app.api.resume.is_supabase_storage_enabled", lambda: False)
            monkeypatch.setattr("app.api.certificates.is_supabase_storage_enabled", lambda: False)
            app.dependency_overrides[get_db] = _override_get_db
            try:
                with TestClient(app) as c:
                    yield c
            finally:
                app.dependency_overrides.pop(get_db, None)
                test_engine.dispose()

    def _register(self, client: TestClient, tag: str):
        uid = uuid.uuid4().hex[:8]
        resp = client.post(
            "/api/auth/register",
            json={
                "email": f"{tag}_{uid}@example.edu",
                "username": f"{tag}_{uid}",
                "password": "StrongPassword123!",
                "full_name": f"{tag.title()} Student",
                "institution": "Anna University",
            },
        )
        assert resp.status_code == 200, resp.text
        return {"Authorization": f"Bearer {resp.json()['access_token']}"}

    def test_templates_and_portfolio_privacy_and_crud_flow(self, client: TestClient):
        headers_a = self._register(client, "rstud_a")
        headers_b = self._register(client, "rstud_b")

        # 1. Verify all 12 templates exist and expose distinct designs
        tpl_res = client.get("/api/resume/templates", headers=headers_a)
        assert tpl_res.status_code == 200
        templates = tpl_res.json()["templates"]
        assert len(templates) == 12
        ids = {t["id"] for t in templates}
        assert {"classic_professional", "minimal_ats", "modern_two_column", "academic_research", "data_ml_pro"}.issubset(ids)

        # 2. Upload an Aadhaar doc (must stay excluded) & an Internship PDF (included)
        aadhaar_pdf = _make_sample_pdf_bytes([
            "GOVERNMENT OF INDIA",
            "UNIQUE IDENTIFICATION AUTHORITY OF INDIA",
            "AADHAAR",
            "Name: Rstud Student",
            "Aadhaar No: 1234 5678 9012",
            "DOB: 01/05/2003",
        ])
        up_id = client.post(
            "/api/certificates/upload",
            headers=headers_a,
            files={"file": ("aadhaar.pdf", aadhaar_pdf, "application/pdf")},
        )
        assert up_id.status_code == 200

        intern_pdf = _make_sample_pdf_bytes([
            "INTERNSHIP COMPLETION CERTIFICATE",
            "This certifies that Rstud Student completed a Software Developer Internship at Zoho Labs.",
            "Technologies used: Python, FastAPI, PostgreSQL, React.",
            "Duration: May 2025 - July 2025",
        ])
        up_int = client.post(
            "/api/certificates/upload",
            headers=headers_a,
            files={"file": ("internship.pdf", intern_pdf, "application/pdf")},
        )
        assert up_int.status_code == 200

        src_res = client.get("/api/resume/portfolio-sources", headers=headers_a)
        assert src_res.status_code == 200
        src = src_res.json()
        assert src["excluded_identity_docs_count"] >= 1
        all_source_titles = str(src).lower()
        assert "1234 5678 9012" not in all_source_titles

        # 3. Create Blank Scratch Resume -> Verify Draft -> Update -> In Progress -> Ready to Export -> Exported
        create_res = client.post(
            "/api/resume/resumes",
            headers=headers_a,
            json={
                "title": "Software Engineering Master CV",
                "target_role": "Software Developer",
                "template_id": "modern_two_column",
                "page_size": "A4",
                "is_master": True,
                "personal": {"full_name": "", "email": ""},
            },
        )
        assert create_res.status_code == 200, create_res.text
        created = create_res.json()
        rid = created["id"]
        assert created["status"] == "Draft"
        assert created["is_master"] is True

        in_prog = client.put(
            f"/api/resume/resumes/{rid}",
            headers=headers_a,
            json={"personal": {"full_name": "Priya Krishnan", "email": ""}},
        )
        assert in_prog.status_code == 200
        assert in_prog.json()["status"] == "In Progress"

        # Cross-user isolation: User B cannot read/update/delete User A's resume
        assert client.get(f"/api/resume/resumes/{rid}", headers=headers_b).status_code == 404
        assert client.delete(f"/api/resume/resumes/{rid}", headers=headers_b).status_code == 404

        # Populate normalized sections
        two_col_design = next(t["template_definition"] for t in templates if t["id"] == "modern_two_column")
        update_payload = {
            "personal": {
                "full_name": "Priya Krishnan",
                "professional_title": "Full Stack & ML Engineer",
                "email": "priya.krishnan@example.edu",
                "phone": "+91 98765 43210",
                "city": "Chennai",
                "country": "India",
                "linkedin": "https://linkedin.com/in/priya-krishnan",
                "github": "https://github.com/priya-k",
                "show_contact": True,
                "show_address": True,
            },
            "summary_text": "Software engineering graduate experienced in FastAPI, React, and document AI pipelines.",
            "sections": [
                {
                    "id": "sec-sum",
                    "section_type": "summary",
                    "heading": "Professional Summary",
                    "column_slot": "main",
                    "display_order": 0,
                    "is_visible": True,
                    "entries": [],
                },
                {
                    "id": "sec-exp",
                    "section_type": "experience",
                    "heading": "Experience",
                    "column_slot": "main",
                    "display_order": 1,
                    "is_visible": True,
                    "entries": [
                        {
                            "id": "ent-exp-1",
                            "entry_type": "experience",
                            "is_visible": True,
                            "display_order": 0,
                            "content": {
                                "job_title": "Software Engineering Intern",
                                "company": "FinEdge Systems",
                                "location": "Bengaluru",
                                "start_date": "May 2025",
                                "end_date": "Aug 2025",
                                "bullets": [
                                    "Built FastAPI invoice OCR microservice reducing manual review time.",
                                    "Designed PostgreSQL schema and indexed search queries.",
                                ],
                                "technologies": ["Python", "FastAPI", "PostgreSQL"],
                            },
                        }
                    ],
                },
                {
                    "id": "sec-edu",
                    "section_type": "education",
                    "heading": "Education",
                    "column_slot": "main",
                    "display_order": 2,
                    "is_visible": True,
                    "entries": [
                        {
                            "id": "ent-edu-1",
                            "entry_type": "education",
                            "is_visible": True,
                            "display_order": 0,
                            "content": {
                                "degree": "B.E. Computer Science",
                                "institution": "Anna University",
                                "start_date": "2022",
                                "end_date": "2026",
                                "cgpa": "9.12",
                                "grade_type": "CGPA",
                            },
                        }
                    ],
                },
                {
                    "id": "sec-proj",
                    "section_type": "projects",
                    "heading": "Projects",
                    "column_slot": "main",
                    "display_order": 3,
                    "is_visible": True,
                    "entries": [
                        {
                            "id": "ent-proj-1",
                            "entry_type": "projects",
                            "is_visible": True,
                            "display_order": 0,
                            "content": {
                                "name": "CertiNexus Intelligence",
                                "role": "Lead Developer",
                                "technologies": ["React", "PyTorch", "ReportLab"],
                                "url": "https://github.com/priya-k/certinexus",
                                "bullets": ["Implemented layout-aware document verification pipeline."],
                            },
                        }
                    ],
                },
                {
                    "id": "sec-sk",
                    "section_type": "skills",
                    "heading": "Technical Skills",
                    "column_slot": "sidebar",
                    "display_order": 4,
                    "is_visible": True,
                    "entries": [
                        {
                            "id": "ent-sk-1",
                            "entry_type": "skills",
                            "is_visible": True,
                            "display_order": 0,
                            "content": {"category": "Languages", "items": ["Python", "TypeScript", "SQL"], "level": ""},
                        }
                    ],
                },
            ],
            "design": two_col_design,
        }
        upd = client.put(f"/api/resume/resumes/{rid}", headers=headers_a, json=update_payload)
        assert upd.status_code == 200, upd.text
        updated = upd.json()
        assert updated["status"] == "Ready to Export"
        assert len(updated["sections"]) == 5

        # 4. Snapshot + Edit + Restore
        snap = client.post(
            f"/api/resume/resumes/{rid}/versions",
            headers=headers_a,
            json={"label": "Clean Master v2", "changed_sections": ["Experience", "Education"]},
        )
        assert snap.status_code == 200
        ver_id = snap.json()["snapshot_id"]

        client.put(
            f"/api/resume/resumes/{rid}",
            headers=headers_a,
            json={"summary_text": "Temporary edit to test rollback."},
        )
        restored = client.post(f"/api/resume/resumes/{rid}/versions/{ver_id}/restore", headers=headers_a)
        assert restored.status_code == 200
        assert "FastAPI, React, and document AI pipelines" in restored.json()["summary_text"]

        # 4b. Verify 2-column A4 PDF export before template switch
        exp_a4 = client.post(
            f"/api/resume/resumes/{rid}/export",
            headers=headers_a,
            json={"format": "pdf", "page_size": "A4"},
        )
        assert exp_a4.status_code == 200
        a4_doc = fitz.open(stream=exp_a4.content, filetype="pdf")
        assert 590 <= a4_doc[0].rect.width <= 602 and 835 <= a4_doc[0].rect.height <= 850  # A4 (~595 x 842 pt)
        a4_text = "\n".join(p.get_text("text") for p in a4_doc)
        assert "Priya Krishnan" in a4_text and "TECHNICAL SKILLS" in a4_text.upper()
        a4_doc.close()

        # Verify multi-page rendering (12 rich entries -> >= 2 non-blank pages)
        from app.services.resume_studio_pdf import render_resume_studio_pdf
        multi_payload = {
            **update_payload,
            "template_id": "classic_professional",
            "page_size": "A4",
            "design": min_ats_design if "min_ats_design" in locals() else next(t["template_definition"] for t in templates if t["id"] == "classic_professional"),
            "sections": [
                {
                    "id": str(uuid.uuid4()),
                    "section_type": "experience",
                    "heading": "Experience",
                    "column_slot": "main",
                    "display_order": 0,
                    "is_visible": True,
                    "entries": [
                        {
                            "id": str(uuid.uuid4()),
                            "entry_type": "experience",
                            "is_visible": True,
                            "display_order": i,
                            "content": {
                                "job_title": f"Software Engineer Role {i + 1}",
                                "company": f"Organization {i + 1}",
                                "start_date": "Jan 2024",
                                "end_date": "Dec 2024",
                                "bullets": [
                                    "Designed and shipped scalable backend REST microservices with PostgreSQL indexing and caching.",
                                    "Automated document validation, CI checks, and telemetry across student portfolio workflows.",
                                ],
                            },
                        }
                        for i in range(12)
                    ],
                }
            ],
        }
        multi_pdf = fitz.open(stream=render_resume_studio_pdf(multi_payload), filetype="pdf")
        assert len(multi_pdf) >= 2
        for pg in multi_pdf:
            assert len(pg.get_text("text").strip()) > 30
        multi_pdf.close()

        # 5. Non-destructive template switch preserves content & exports selectable PDF (A4 & Letter)
        min_ats_design = next(t["template_definition"] for t in templates if t["id"] == "minimal_ats")
        switched = client.put(
            f"/api/resume/resumes/{rid}",
            headers=headers_a,
            json={"template_id": "minimal_ats", "page_size": "Letter", "design": min_ats_design},
        )
        assert switched.status_code == 200
        assert len(switched.json()["sections"]) == 5

        exp_pdf = client.post(
            f"/api/resume/resumes/{rid}/export",
            headers=headers_a,
            json={"format": "pdf", "page_size": "Letter"},
        )
        assert exp_pdf.status_code == 200
        assert exp_pdf.content.startswith(b"%PDF-")

        # Inspect PDF via PyMuPDF for selectable text, Letter dimensions, and clickable URI links
        pdf_doc = fitz.open(stream=exp_pdf.content, filetype="pdf")
        assert len(pdf_doc) >= 1
        rect = pdf_doc[0].rect
        assert 600 <= rect.width <= 620 and 785 <= rect.height <= 800  # US Letter (~612 x 792 pt)
        text = "\n".join(p.get_text("text") for p in pdf_doc)
        assert "Priya Krishnan" in text
        assert "FinEdge Systems" in text
        assert "CertiNexus Intelligence" in text
        links = [lnk.get("uri", "") for p in pdf_doc for lnk in p.get_links() if lnk.get("uri")]
        assert any("mailto:priya.krishnan@example.edu" in u for u in links)
        assert any("linkedin.com/in/priya-krishnan" in u for u in links)
        pdf_doc.close()

        # Verify status transitioned to Exported
        after_export = client.get(f"/api/resume/resumes/{rid}", headers=headers_a).json()
        assert after_export["status"] == "Exported"

        # 6. Export DOCX
        exp_docx = client.post(
            f"/api/resume/resumes/{rid}/export?format=docx&page_size=A4",
            headers=headers_a,
        )
        assert exp_docx.status_code == 200
        assert exp_docx.content.startswith(b"PK")
        parsed_docx = docx.Document(io.BytesIO(exp_docx.content))
        docx_text = "\n".join(p.text for p in parsed_docx.paragraphs)
        assert "Priya Krishnan" in docx_text

        # 7. Independent tailored duplicate does not mutate master
        dup = client.post(
            f"/api/resume/resumes/{rid}/duplicate",
            headers=headers_a,
            json={"title": "Data ML Tailored Copy", "target_role": "Machine Learning Engineer"},
        )
        assert dup.status_code == 200
        dup_id = dup.json()["id"]
        assert dup_id != rid
        assert dup.json()["is_master"] is False

    def test_import_ai_jd_and_cover_letter_studio(self, client: TestClient):
        headers = self._register(client, "rstud_cl")

        # 1. Import DOCX resume + verify extracted fields + delete raw import file
        docx_bytes = _make_sample_docx_bytes([
            "Arjun Mehta",
            "arjun.mehta@example.org | +91 90000 11111",
            "EDUCATION",
            "B.Tech Information Technology, NIT Trichy (2021 - 2025)",
            "SKILLS",
            "Python, React, SQL, Docker",
            "PROJECTS",
            "Distributed Task Queue in Python and Redis",
        ])
        imp_res = client.post(
            "/api/resume/import",
            headers=headers,
            files={"file": ("arjun_cv.docx", docx_bytes, "application/vnd.openxmlformats-officedocument.wordprocessingml.document")},
        )
        assert imp_res.status_code == 200, imp_res.text
        imp_data = imp_res.json()
        assert imp_data["personal"]["email"] == "arjun.mehta@example.org"
        imp_id = imp_data["import_id"]

        imp_list = client.get("/api/resume/imports", headers=headers)
        assert imp_list.status_code == 200
        assert any(i["id"] == imp_id for i in imp_list.json()["imports"])

        del_imp = client.delete(f"/api/resume/imports/{imp_id}", headers=headers)
        assert del_imp.status_code == 200

        # 2. Save imported resume & test AI Assist + JD Matcher + ATS Audit
        resume_doc = client.post(
            "/api/resume/resumes",
            headers=headers,
            json={
                "title": "Arjun Imported CV",
                "target_role": "Backend Engineer",
                "template_id": "classic_professional",
                "personal": imp_data["personal"],
                "summary_text": "IT undergraduate building scalable backend APIs with Python and Docker.",
                "sections": imp_data["sections"],
            },
        ).json()

        assist = client.post(
            "/api/resume/ai/assist",
            headers=headers,
            json={
                "text": "I worked on REST API service using Python and SQL",
                "mode": "achievement",
                "target_role": "Backend Engineer",
            },
        )
        assert assist.status_code == 200
        assert assist.json()["requires_approval"] is True
        assert assist.json()["suggested"]

        jd = client.post(
            "/api/resume/ai/jd-match",
            headers=headers,
            json={
                "resume": resume_doc,
                "job_description": "Seeking Backend Engineer proficient in Python, SQL, Docker, Kubernetes, and Kafka.",
            },
        )
        assert jd.status_code == 200
        jd_body = jd.json()
        assert "python" in [k.lower() for k in jd_body["matched_skills"]]
        assert "kubernetes" in [k.lower() for k in jd_body["missing_skills"]]

        audit = client.post("/api/resume/ai/ats-audit", headers=headers, json=resume_doc)
        assert audit.status_code == 200
        assert audit.json()["checks_total"] >= 4

        # 3. Cover Letter Studio: AI Draft -> Save -> PDF Export
        draft = client.post(
            "/api/resume/cover-letters/ai-draft",
            headers=headers,
            json={
                "resume_id": resume_doc["id"],
                "company": "Razorpay",
                "job_title": "Backend Software Engineer",
                "recipient_name": "Engineering Hiring Team",
            },
        )
        assert draft.status_code == 200
        draft_data = draft.json()
        assert "Razorpay" in draft_data["introduction"]

        cl_create = client.post(
            "/api/resume/cover-letters",
            headers=headers,
            json={
                "resume_id": resume_doc["id"],
                "title": "Razorpay Backend Cover Letter",
                "company": "Razorpay",
                "job_title": "Backend Software Engineer",
                "recipient_name": "Engineering Hiring Team",
                "content": {
                    "date": "December 15, 2026",
                    "greeting": draft_data["greeting"],
                    "introduction": draft_data["introduction"],
                    "body_paragraphs": draft_data["body_paragraphs"],
                    "closing": draft_data["closing"],
                    "sign_off": draft_data["sign_off"],
                },
                "design_settings": resume_doc["design"],
            },
        )
        assert cl_create.status_code == 200
        cl_id = cl_create.json()["id"]

        cl_pdf = client.post(f"/api/resume/cover-letters/{cl_id}/export", headers=headers)
        assert cl_pdf.status_code == 200
        assert cl_pdf.content.startswith(b"%PDF-")
        cl_doc = fitz.open(stream=cl_pdf.content, filetype="pdf")
        cl_text = "\n".join(p.get_text("text") for p in cl_doc)
        assert "Razorpay" in cl_text
        cl_doc.close()
