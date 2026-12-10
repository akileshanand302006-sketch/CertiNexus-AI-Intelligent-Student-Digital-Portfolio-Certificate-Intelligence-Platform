"""
CertiNexus AI — Synthetic Examination Timetable Generator
"""

from __future__ import annotations

import os
import random
from typing import Any, Dict

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from ml.datasets.synthetic.marksheet_generator import UNIVERSITIES_BY_SPLIT, pdf_to_scan_png


def generate_synthetic_timetable(
    out_dir: str,
    doc_id: str,
    split: str,
    template_id: str = "tt_tmpl_v1",
    seed: int = 400,
    severity: str = "light",
) -> Dict[str, Any]:
    rng = random.Random(seed)
    styles = getSampleStyleSheet()
    univ = rng.choice(UNIVERSITIES_BY_SPLIT.get(split, UNIVERSITIES_BY_SPLIT["train"]))
    sem = rng.choice(["IV", "V", "VI"])

    slots = [
        {"date": "12/05/2026", "time": "10:00 AM - 01:00 PM", "subject_code": "CS3401", "subject": "Algorithms & Data Structures", "venue": "LH-201"},
        {"date": "14/05/2026", "time": "10:00 AM - 01:00 PM", "subject_code": "CS3402", "subject": "Database Management Systems", "venue": "LH-202"},
        {"date": "16/05/2026", "time": "02:00 PM - 05:00 PM", "subject_code": "CS3492", "subject": "Machine Learning Foundations", "venue": "AB-105"},
    ]

    os.makedirs(out_dir, exist_ok=True)
    pdf_path = os.path.join(out_dir, f"{doc_id}.pdf")
    png_path = os.path.join(out_dir, f"{doc_id}_scan.png")

    doc = SimpleDocTemplate(pdf_path, pagesize=A4)
    tbl_data = [["Date", "Session Time", "Subject Code", "Subject Name", "Venue"]]
    for s in slots:
        tbl_data.append([s["date"], s["time"], s["subject_code"], s["subject"], s["venue"]])

    t = Table(tbl_data, colWidths=[72, 118, 72, 175, 58])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1e293b")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.grey),
        ("FONTSIZE", (0, 0), (-1, -1), 8.5),
    ]))
    story = [
        Paragraph(f"<b>{univ.upper()}</b>", styles["Title"]),
        Paragraph(f"<b>END SEMESTER EXAMINATION TIMETABLE — SEMESTER {sem}</b>", styles["Heading3"]),
        Spacer(1, 10),
        t,
    ]
    doc.build(story)
    scan_meta = pdf_to_scan_png(pdf_path, png_path, seed=seed, severity=severity)

    return {
        "document_id": doc_id,
        "source_dataset": "synthetic_indian_corpus",
        "source_version": "v2.0",
        "license": "CC-BY-SA-4.0 (Synthetic Fictional Only)",
        "split": split,
        "document_type": "timetable",
        "template_id": template_id,
        "seed": seed,
        "pdf_path": pdf_path,
        "image_path": png_path,
        "augmentation": scan_meta,
        "ground_truth": {"institution": univ, "semester": sem, "examination_type": "End Semester", "slots": slots},
    }
