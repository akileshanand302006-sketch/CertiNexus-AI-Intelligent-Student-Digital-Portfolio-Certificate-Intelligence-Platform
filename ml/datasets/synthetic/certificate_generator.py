"""
CertiNexus AI — Synthetic Certificate & Administrative Document Generator
Covers: degree_certificate, course_certificate, internship_certificate,
experience_certificate, workshop_certificate, hackathon_certificate, and
other_administrative_document (synthetic bonafide/scholarship attestation, no real PII).
"""

from __future__ import annotations

import os
import random
from typing import Any, Dict

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer

from ml.datasets.synthetic.marksheet_generator import SYNTHETIC_NAMES, pdf_to_scan_png

ISSUERS_BY_SPLIT = {
    "train": ["NPTEL IIT Madras Consortium", "CloudNative Foundation Training", "Vertex Systems Pvt Ltd"],
    "validation": ["Coursera Academic Partner Hub", "TechVista Analytics Bengaluru"],
    "test": ["Swayam Open Learning Consortium", "Meridian AI Research Labs Pune"],
}


def generate_synthetic_certificate(
    out_dir: str,
    doc_id: str,
    split: str,
    doc_category: str = "course_certificate",
    template_id: str = "cert_tmpl_v1",
    seed: int = 200,
    severity: str = "light",
) -> Dict[str, Any]:
    rng = random.Random(seed)
    styles = getSampleStyleSheet()
    recipient = rng.choice(SYNTHETIC_NAMES)
    issuer = rng.choice(ISSUERS_BY_SPLIT.get(split, ISSUERS_BY_SPLIT["train"]))
    cert_id = f"SYN-CERT-{rng.randint(100000, 999999)}"
    issue_date = f"2025-{rng.randint(1, 12):02d}-{rng.randint(10, 28):02d}"

    titles = {
        "degree_certificate": ("DEGREE CONVOCATION CERTIFICATE", "Bachelor of Technology in Computer Science & Engineering"),
        "course_certificate": ("CERTIFICATE OF COURSE COMPLETION", "Applied Deep Learning & Document Intelligence"),
        "internship_certificate": ("INTERNSHIP COMPLETION CERTIFICATE", "Software & ML Engineering Intern (12 Weeks)"),
        "experience_certificate": ("EXPERIENCE & RELIEVING CERTIFICATE", "Junior Data Systems Engineer"),
        "workshop_certificate": ("TECHNICAL WORKSHOP CERTIFICATE", "Hands-on FastAPI & LayoutLMv3 Pipelines"),
        "hackathon_certificate": ("HACKATHON FINALIST CERTIFICATE", "National Smart Campus AI Hackathon 2025"),
        "other_administrative_document": ("BONAFIDE STUDENT ATTESTATION CERTIFICATE", "Academic Enrollment & Good Standing Record"),
    }
    heading, course_or_role = titles.get(doc_category, titles["course_certificate"])

    os.makedirs(out_dir, exist_ok=True)
    pdf_path = os.path.join(out_dir, f"{doc_id}.pdf")
    png_path = os.path.join(out_dir, f"{doc_id}_scan.png")

    pagesize = A4 if doc_category in ("degree_certificate", "internship_certificate", "experience_certificate", "other_administrative_document") else landscape(A4)
    doc = SimpleDocTemplate(pdf_path, pagesize=pagesize, leftMargin=45, rightMargin=45, topMargin=48, bottomMargin=42)

    body_text = (
        f"This is to certify that <b>{recipient}</b> (Synthetic ID: {cert_id}) has successfully "
        f"{'fulfilled academic requirements for' if doc_category == 'degree_certificate' else 'completed'} "
        f"<b>{course_or_role}</b> issued under <b>{issuer}</b> on <b>{issue_date}</b>."
    )
    if doc_category in ("internship_certificate", "experience_certificate"):
        body_text += "<br/><br/>Start Date: 2025-05-01 &nbsp;|&nbsp; End Date: 2025-07-31 &nbsp;|&nbsp; Department: AI Engineering &nbsp;|&nbsp; Skills: Python, FastAPI, SQL."

    story = [
        Paragraph(f"<b>{issuer.upper()}</b>", styles["Heading2"]),
        Spacer(1, 10),
        Paragraph(f"<b>{heading}</b>", styles["Title"]),
        Spacer(1, 16),
        Paragraph(body_text, styles["BodyText"]),
        Spacer(1, 24),
        Paragraph(f"Certificate ID: <b>{cert_id}</b> &nbsp;&nbsp;|&nbsp;&nbsp; Date of Issue: <b>{issue_date}</b>", styles["Normal"]),
    ]

    def _decor(canvas, d):
        canvas.saveState()
        canvas.setStrokeColor(colors.HexColor("#1e3a5f"))
        canvas.setLineWidth(2)
        canvas.rect(20, 20, pagesize[0] - 40, pagesize[1] - 40)
        canvas.restoreState()

    doc.build(story, onFirstPage=_decor)
    scan_meta = pdf_to_scan_png(pdf_path, png_path, seed=seed, severity=severity)

    gt = {
        "recipient_name": recipient,
        "issuer": issuer,
        "certificate_id": cert_id,
        "issue_date": issue_date,
        "course_or_role": course_or_role,
    }
    if doc_category in ("internship_certificate", "experience_certificate"):
        gt.update({
            "organization": issuer,
            "role_designation": course_or_role,
            "start_date": "2025-05-01",
            "end_date": "2025-07-31",
            "department": "AI Engineering",
        })

    return {
        "document_id": doc_id,
        "source_dataset": "synthetic_indian_corpus",
        "source_version": "v2.0",
        "license": "CC-BY-SA-4.0 (Synthetic Fictional Only)",
        "split": split,
        "document_type": doc_category,
        "template_id": template_id,
        "seed": seed,
        "pdf_path": pdf_path,
        "image_path": png_path,
        "augmentation": scan_meta,
        "ground_truth": gt,
    }
