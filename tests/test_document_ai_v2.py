"""
CertiNexus AI — Comprehensive Unit, Integration, and Regression Test Suite (v2)

Tests:
1. Multi-column reading-order reconstruction (two-column resume gutter)
2. Layout-aware marksheet table extraction & arithmetic discrepancy detection
3. Zero-fabrication & removal of legacy hardcoded names/marks
4. 24-category classification, mixed-page detection, and `unknown` abstention
5. Authenticity layer: QR decoding, SSRF-safe URL validation, SHA-256 + dHash duplicates, PDF forensics
6. Academic trajectory & arrear reconciliation (historical attempts preserved)
7. Evidence-backed skill graph (tiers & source citations)
8. FastAPI integration: auth, cross-user isolation, file validation, SSE events,
   field review, report PDF/DOCX, ATS compile/export, RAG citations, ML overview
"""

import io
import os
import sys
import tempfile
import uuid

import cv2
import fitz
import numpy as np
import pytest
import qrcode
from fastapi.testclient import TestClient

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)
if os.path.join(ROOT, "backend") not in sys.path:
    sys.path.insert(0, os.path.join(ROOT, "backend"))

from ml.classifiers.document_router import DocumentTypeRouter
from ml.extraction.indian_doc_extractor import IndianDocumentExtractor
from ml.ocr.layout_engine import HybridLayoutEngine, LayoutReconstructor, LayoutWord
from backend.app.services.academic_reconciliation_service import build_academic_trajectory
from backend.app.services.authenticity_service import (
    assess_document_authenticity,
    inspect_pdf_forensics,
    validate_verification_url,
)
from backend.app.services.skill_graph_service import build_skill_graph
from backend.app.main import app


# =============================================================================
# 1. Unit & Regression Tests: Layout, Tables, Classification, Zero-Fabrication
# =============================================================================

class TestLayoutAndExtractionV2:
    def test_two_column_reading_order_preservation(self):
        """Left column items must be ordered before right column items, after top header."""
        words = [
            LayoutWord("AARAV NAIR", [50, 20, 300, 45], [0.08, 0.025, 0.50, 0.056], 0.99, 1),
            # Left column
            LayoutWord("EDUCATION", [40, 150, 140, 170], [0.06, 0.18, 0.23, 0.21], 0.99, 1),
            LayoutWord("B.Tech CS", [40, 185, 160, 205], [0.06, 0.23, 0.26, 0.25], 0.99, 1),
            LayoutWord("SKILLS", [40, 220, 120, 240], [0.06, 0.27, 0.20, 0.30], 0.99, 1),
            LayoutWord("Python, SQL", [40, 250, 160, 270], [0.06, 0.31, 0.26, 0.34], 0.99, 1),
            LayoutWord("CGPA 9.1", [40, 285, 140, 305], [0.06, 0.35, 0.23, 0.38], 0.99, 1),
            # Right column
            LayoutWord("PROJECTS", [340, 150, 450, 170], [0.56, 0.18, 0.75, 0.21], 0.99, 1),
            LayoutWord("Document Parser", [340, 185, 500, 205], [0.56, 0.23, 0.83, 0.25], 0.99, 1),
            LayoutWord("EXPERIENCE", [340, 220, 460, 240], [0.56, 0.27, 0.76, 0.30], 0.99, 1),
            LayoutWord("ML Intern", [340, 250, 470, 270], [0.56, 0.31, 0.78, 0.34], 0.99, 1),
            LayoutWord("2025-2026", [340, 285, 450, 305], [0.56, 0.35, 0.75, 0.38], 0.99, 1),
        ]
        blocks = LayoutReconstructor.reconstruct_reading_order(words, width=600, height=800, page_number=1)
        texts = [b.text for b in blocks]
        assert texts.index("CGPA 9.1") < texts.index("PROJECTS"), f"Column order scrambled: {texts}"

    def test_no_hardcoded_marksheet_names_or_marks(self):
        """Ensure legacy hardcoded personal marks/names are completely gone."""
        ext = IndianDocumentExtractor()
        text = "Tamil Science Social Science TOTAL 444 Father Mother Date of Birth"
        res = ext.extract(text, "marksheet")
        fields = res["fields"]
        assert fields.get("father_name") is None
        assert fields.get("mother_name") is None
        assert fields.get("subjects") == []
        assert "444 / 500" not in str(fields.get("sgpa_cgpa") or "")

    def test_marksheet_arithmetic_discrepancy_flagged(self):
        """Detect internal + external != total discrepancy without overwriting printed values."""
        doc = fitz.open()
        page = doc.new_page()
        page.insert_text((50, 50), "DECCAN UNIVERSITY\nSTATEMENT OF MARKS\nStudent Name: Diya Menon\nRegister Number: SYN2401")
        shape = page.new_shape()
        rows = [
            ["Code", "Subject Name", "Internal", "External", "Total", "Grade", "Result"],
            ["CS101", "Operating Systems", "30", "45", "80", "A+", "PASS"],  # 30+45=75 != 80
        ]
        for r_i, r in enumerate(rows):
            x = 50
            widths = [65, 170, 55, 55, 55, 50, 55]
            for c_i, val in enumerate(r):
                shape.draw_rect(fitz.Rect(x, 150 + r_i * 24, x + widths[c_i], 150 + (r_i + 1) * 24))
                page.insert_text((x + 4, 150 + r_i * 24 + 16), val, fontsize=9)
                x += widths[c_i]
        shape.finish(color=(0, 0, 0), width=0.5)
        shape.commit()

        with tempfile.NamedTemporaryFile(suffix=".pdf", delete=False) as tmp:
            p = tmp.name
        doc.save(p)
        doc.close()
        try:
            layout = HybridLayoutEngine().process_file(p, "application/pdf")
            res = IndianDocumentExtractor().extract(layout.reading_order_text, "academic_marksheet", "ms.pdf", document_layout=layout)
            subj = res["fields"]["subjects"][0]
            assert subj["total_marks"] == 80.0  # Printed value preserved
            assert subj["arithmetic_valid"] is False
            assert any("Arithmetic discrepancy" in w for w in res["warnings"])
        finally:
            os.remove(p)

    def test_mixed_page_detection_and_unknown_abstention(self):
        """Mixed page PDFs must trigger mixed alert; gibberish text must abstain to unknown."""
        router = DocumentTypeRouter()
        unk = router.route("qwerty asdf zxcv random string 123", "notes.txt")
        assert unk["canonical_type"] == "unknown"
        assert unk["requires_review"] is True

        # Multi-page PDF: page 1 marksheet + page 2 resume
        doc = fitz.open()
        p1 = doc.new_page()
        p1.insert_text((50, 50), "STATEMENT OF MARKS\nController of Examinations\nSGPA: 8.50\nCourse Code CS101")
        p2 = doc.new_page()
        p2.insert_text((50, 50), "CURRICULUM VITAE\nWork Experience\nTechnical Skills: Python, React\nProjects\nEducation\nEmail: a@b.com github.com/ab")
        with tempfile.NamedTemporaryFile(suffix=".pdf", delete=False) as tmp:
            p = tmp.name
        doc.save(p)
        doc.close()
        try:
            layout = HybridLayoutEngine().process_file(p, "application/pdf")
            res = router.route(layout.reading_order_text, "mixed.pdf", document_layout=layout)
            assert res["is_mixed_document"] is True
            assert res["requires_review"] is True
            assert len(res["mixed_page_alerts"]) >= 1
        finally:
            os.remove(p)


# =============================================================================
# 2. Authenticity, Academic Reconciliation & Skill Graph Tests
# =============================================================================

class TestAuthenticityAcademicSkillGraph:
    def test_ssrf_url_validation_and_qr_detection(self):
        assert validate_verification_url("http://127.0.0.1:8000/admin")["safe_external"] is False
        assert validate_verification_url("http://192.168.1.5/verify")["safe_external"] is False
        ok = validate_verification_url("https://www.coursera.org/verify/ABC123")
        assert ok["safe_external"] is True
        assert ok["known_issuer"] == "Coursera"

        # Generate QR image and detect via HybridLayoutEngine
        qr_img = qrcode.make("https://www.coursera.org/verify/XYZ999").convert("RGB")
        with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tmp:
            p = tmp.name
        qr_img.save(p)
        try:
            layout = HybridLayoutEngine().process_file(p, "image/png")
            auth = assess_document_authenticity(p, "image/png", layout.full_text, document_layout=layout)
            assert auth["qr_detected"] is True
            assert auth["verification_url"] == "https://www.coursera.org/verify/XYZ999"
            assert auth["issuer_identified"] == "Coursera"
            assert auth["independently_verified"] is False  # Never claimed without live verification
        finally:
            os.remove(p)

    def test_arrear_reconciliation_preserves_history(self):
        class MockDoc:
            def __init__(self, doc_id, sem, subj_list, created_at):
                self.id = doc_id
                self.document_type = "marksheet"
                self.category = "Academic Marksheet"
                self.title = f"Marksheet {sem}"
                self.institution = "Test Univ"
                self.issue_date = created_at
                self.created_at = created_at
                self.is_reviewed = True
                self.extraction_data = {
                    "fields": {
                        "semester": sem,
                        "subjects": subj_list,
                        "sgpa": 7.5,
                    }
                }

        d1 = MockDoc("m1", "Semester III", [
            {"subject_code": "CS301", "subject_name": "Algorithms", "total_marks": 35, "grade": "RA", "result": "FAIL"}
        ], "2025-01-01")
        d2 = MockDoc("m2", "Semester IV", [
            {"subject_code": "CS301", "subject_name": "Algorithms", "total_marks": 78, "grade": "A", "result": "PASS"}
        ], "2025-06-01")

        traj = build_academic_trajectory([d1, d2])
        assert traj["arrear_reconciliation"]["cleared_arrears"] == 1
        assert traj["arrear_reconciliation"]["pending_arrears"] == 0
        cs301 = traj["subject_history"][0]
        assert len(cs301["attempts"]) == 2
        assert cs301["attempts"][0]["passed"] is False
        assert cs301["attempts"][1]["passed"] is True
        assert cs301["reconciled_status"] == "CLEARED_IN_ATTEMPT_2"

    def test_skill_graph_distinguishes_mention_vs_corroborated(self):
        class MockCert:
            def __init__(self, doc_id, doc_type, skills, projects=None):
                self.id = doc_id
                self.document_type = doc_type
                self.category = doc_type
                self.title = f"Doc {doc_id}"
                self.organization = "Org"
                self.issue_date = "2026-01-01"
                self.is_reviewed = True
                self.extracted_skills = skills
                self.extraction_data = {"fields": {"projects": projects or []}}

        c_resume = MockCert("r1", "resume", ["SQL", "Figma"], projects=[{"title": "DB App", "technologies": ["SQL"]}])
        c_ms = MockCert("m1", "marksheet", ["SQL"])
        sg = build_skill_graph("u1", "Student", [c_resume, c_ms])
        by_sk = {s["skill"]: s for s in sg["skills"]}
        assert by_sk["SQL"]["evidence_tier"] == "multi_source_corroborated"
        assert by_sk["Figma"]["evidence_tier"] == "mentioned_only"
        assert by_sk["SQL"]["evidence_score"] > by_sk["Figma"]["evidence_score"]


# =============================================================================
# 3. FastAPI End-to-End Integration & Security Tests
# =============================================================================

class TestFastAPIEndToEndV2:
    @pytest.fixture
    def client(self):
        return TestClient(app)

    def _register_and_headers(self, client, tag: str) -> dict:
        uid = uuid.uuid4().hex[:8]
        email = f"{tag}_{uid}@example.edu"
        resp = client.post("/api/auth/register", json={
            "email": email,
            "username": f"{tag}_{uid}",
            "password": "StrongPassword123!",
            "full_name": f"Test {tag.title()}",
            "institution": "Test Institute",
        })
        assert resp.status_code == 200, resp.text
        tok = resp.json()["access_token"]
        return {"Authorization": f"Bearer {tok}"}, tok

    def test_full_pipeline_security_review_reports_ats_rag(self, client):
        headers_a, tok_a = self._register_and_headers(client, "alice")
        headers_b, _ = self._register_and_headers(client, "bob")

        # 1. Invalid file signature rejected
        bad_pdf = client.post(
            "/api/certificates/upload",
            headers=headers_a,
            files={"file": ("fake.pdf", b"not-a-pdf", "application/pdf")},
        )
        assert bad_pdf.status_code == 400

        # 2. Valid native PDF marksheet upload -> extraction -> preview -> review -> report
        doc = fitz.open()
        page = doc.new_page()
        page.insert_text((50, 50), "HORIZON UNIVERSITY\nSTATEMENT OF MARKS\nStudent Name: Alice Test\nRegister Number: REG99001\nSemester: Fourth Semester\nSGPA: 9.10\nResult: PASS")
        shape = page.new_shape()
        rows = [
            ["Code", "Subject Name", "Internal", "External", "Total", "Grade", "Result"],
            ["CS401", "Database Management Systems", "39", "55", "94", "O", "PASS"],
        ]
        for r_i, r in enumerate(rows):
            x = 50
            widths = [65, 190, 55, 55, 50, 50, 55]
            for c_i, val in enumerate(r):
                shape.draw_rect(fitz.Rect(x, 170 + r_i * 24, x + widths[c_i], 170 + (r_i + 1) * 24))
                page.insert_text((x + 4, 170 + r_i * 24 + 16), val, fontsize=9)
                x += widths[c_i]
        shape.finish(color=(0, 0, 0), width=0.5)
        shape.commit()
        pdf_bytes = doc.tobytes()
        doc.close()

        up_resp = client.post(
            "/api/certificates/upload",
            headers=headers_a,
            files={"file": ("marksheet.pdf", pdf_bytes, "application/pdf")},
        )
        assert up_resp.status_code == 200, up_resp.text
        cert = up_resp.json()
        cert_id = cert["id"]
        assert cert["document_type"] == "marksheet"
        assert cert["extraction_data"]["fields"]["subjects"][0]["subject_code"] == "CS401"

        # 3. Cross-user authorization check: Bob CANNOT access Alice's cert, file, or report
        assert client.get(f"/api/certificates/{cert_id}", headers=headers_b).status_code == 404
        assert client.get(f"/api/certificates/{cert_id}/file", headers=headers_b).status_code == 404
        assert client.get(f"/api/certificates/{cert_id}/report", headers=headers_b).status_code == 404

        # 4. Preview file returns PDF inline
        file_resp = client.get(f"/api/certificates/{cert_id}/file", headers=headers_a)
        assert file_resp.status_code == 200
        assert file_resp.headers["content-type"] == "application/pdf"

        # 5. SSE events endpoint replays completion event
        sse_resp = client.get(f"/api/certificates/{cert_id}/events?token={tok_a}")
        assert sse_resp.status_code == 200
        assert "event: stage" in sse_resp.text

        # 6. Field-level review & correction history
        rev_resp = client.patch(
            f"/api/certificates/{cert_id}/fields",
            headers=headers_a,
            json={"field_name": "student_name", "value": "Alice M. Test", "action": "correct"},
        )
        assert rev_resp.status_code == 200
        assert rev_resp.json()["extraction_data"]["evidence_fields"]["student_name"]["review_status"] == "corrected"

        hist_resp = client.get(f"/api/certificates/{cert_id}/corrections", headers=headers_a)
        assert hist_resp.status_code == 200
        assert len(hist_resp.json()["corrections"]) >= 1

        # 7. PDF & DOCX Report Generation
        rep_pdf = client.get(f"/api/certificates/{cert_id}/report?format=pdf", headers=headers_a)
        assert rep_pdf.status_code == 200
        assert rep_pdf.content.startswith(b"%PDF-")

        rep_docx = client.get(f"/api/certificates/{cert_id}/report?format=docx", headers=headers_a)
        assert rep_docx.status_code == 200
        assert rep_docx.content.startswith(b"PK")

        # 8. Skill graph, Academic Trajectory, ATS Resume Compile/Export, RAG Citations, ML Overview
        sg_resp = client.get("/api/portfolio/skill-graph", headers=headers_a)
        assert sg_resp.status_code == 200
        assert sg_resp.json()["total_skills"] >= 1

        acad_resp = client.get("/api/portfolio/academic-trajectory", headers=headers_a)
        assert acad_resp.status_code == 200
        assert acad_resp.json()["total_marksheets"] == 1

        ats_resp = client.post("/api/resume/ats-compile", headers=headers_a, json={"focus": "data_ml"})
        assert ats_resp.status_code == 200
        assert ats_resp.json()["layout_mode"] == "single_column_ats"

        ats_pdf = client.post("/api/resume/ats-export?format=pdf", headers=headers_a, json={"focus": "sde"})
        assert ats_pdf.status_code == 200
        assert ats_pdf.content.startswith(b"%PDF-")

        rag_resp = client.post("/api/chat/message", headers=headers_a, json={"message": "Summarize my academic performance across semesters"})
        assert rag_resp.status_code == 200
        assert len(rag_resp.json()["citations"]) >= 1

        # Bob's RAG must NOT see Alice's marksheet
        bob_rag = client.post("/api/chat/message", headers=headers_b, json={"message": "Summarize my academic performance"})
        assert bob_rag.status_code == 200
        assert bob_rag.json()["citations"] == []

        ml_resp = client.get("/api/ml/evaluation-overview", headers=headers_a)
        assert ml_resp.status_code == 200
        assert "comprehensive_evaluation" in ml_resp.json()
