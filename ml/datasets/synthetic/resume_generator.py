"""
CertiNexus AI — Synthetic Student Resume Generator (Single- and Two-Column Layouts)
"""

from __future__ import annotations

import os
import random
from typing import Any, Dict

from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from reportlab.lib import colors

from ml.datasets.synthetic.marksheet_generator import SYNTHETIC_NAMES, UNIVERSITIES_BY_SPLIT, pdf_to_scan_png


def generate_synthetic_resume(
    out_dir: str,
    doc_id: str,
    split: str,
    template_id: str = "resume_1col_v1",
    seed: int = 300,
    severity: str = "clean",
    two_column: bool = False,
) -> Dict[str, Any]:
    rng = random.Random(seed)
    styles = getSampleStyleSheet()
    name = rng.choice(SYNTHETIC_NAMES)
    handle = name.lower().replace(" ", ".")
    email = f"{handle}@example.edu"
    github = f"github.com/{handle.replace('.', '-')}"
    linkedin = f"linkedin.com/in/{handle.replace('.', '-')}"
    univ = rng.choice(UNIVERSITIES_BY_SPLIT.get(split, UNIVERSITIES_BY_SPLIT["train"]))
    cgpa = round(rng.uniform(7.6, 9.6), 2)
    skills = ["Python", "SQL", "FastAPI", "React", "PyTorch", "Docker"]

    os.makedirs(out_dir, exist_ok=True)
    pdf_path = os.path.join(out_dir, f"{doc_id}.pdf")
    png_path = os.path.join(out_dir, f"{doc_id}_scan.png")

    doc = SimpleDocTemplate(pdf_path, pagesize=A4, leftMargin=36, rightMargin=36, topMargin=36, bottomMargin=36)
    story = [
        Paragraph(f"<b>{name}</b>", styles["Title"]),
        Paragraph(f"{email} &nbsp;|&nbsp; +91-90000{rng.randint(10000,99999)} &nbsp;|&nbsp; {github} &nbsp;|&nbsp; {linkedin}", styles["Normal"]),
        Spacer(1, 10),
    ]

    if two_column:
        left_col = Paragraph(
            f"<b>EDUCATION</b><br/>{univ}<br/>M.Sc. Software Systems<br/>CGPA: {cgpa}<br/><br/>"
            f"<b>TECHNICAL SKILLS</b><br/>{', '.join(skills)}",
            styles["Normal"],
        )
        right_col = Paragraph(
            "<b>PROJECTS</b><br/>Document AI Analyzer: Built FastAPI &amp; OCR table extractor.<br/><br/>"
            "<b>EXPERIENCE</b><br/>ML Intern: Automated marksheet reconciliation and SQL analytics.",
            styles["Normal"],
        )
        t = Table([[left_col, right_col]], colWidths=[210, 300])
        t.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("LINEAFTER", (0, 0), (0, -1), 0.5, colors.grey)]))
        story.append(t)
    else:
        story.extend([
            Paragraph("<b>SUMMARY</b>", styles["Heading3"]),
            Paragraph("Graduate software systems engineer focused on Document AI and backend APIs.", styles["Normal"]),
            Paragraph("<b>EDUCATION</b>", styles["Heading3"]),
            Paragraph(f"{univ} — Integrated M.Sc. Software Systems (CGPA: {cgpa})", styles["Normal"]),
            Paragraph("<b>TECHNICAL SKILLS</b>", styles["Heading3"]),
            Paragraph(", ".join(skills), styles["Normal"]),
            Paragraph("<b>PROJECTS</b>", styles["Heading3"]),
            Paragraph("Layout-Aware Document Parser — Python, FastAPI, OpenCV, SQL", styles["Normal"]),
            Paragraph("<b>INTERNSHIPS &amp; EXPERIENCE</b>", styles["Heading3"]),
            Paragraph("Data Systems Intern (2025) — Built automated ETL checks and React dashboards.", styles["Normal"]),
        ])

    doc.build(story)
    scan_meta = pdf_to_scan_png(pdf_path, png_path, seed=seed, severity=severity)

    return {
        "document_id": doc_id,
        "source_dataset": "synthetic_indian_corpus",
        "source_version": "v2.0",
        "license": "CC-BY-SA-4.0 (Synthetic Fictional Only)",
        "split": split,
        "document_type": "resume",
        "template_id": template_id,
        "seed": seed,
        "pdf_path": pdf_path,
        "image_path": png_path,
        "augmentation": scan_meta,
        "ground_truth": {
            "full_name": name,
            "email": email,
            "github": f"https://{github}",
            "linkedin": f"https://{linkedin}",
            "institution": univ,
            "cgpa": cgpa,
            "skills": skills,
        },
    }
