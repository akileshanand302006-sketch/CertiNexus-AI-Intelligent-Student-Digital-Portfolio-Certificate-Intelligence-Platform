"""
CertiNexus AI — Synthetic Indian Marksheet, Transcript & Arrear Result Generator

Generates visual ReportLab PDFs + OpenCV-degraded scan PNGs across isolated templates:
- University statement of marks (multiple column designs & merged headers)
- Semester results & multi-page academic transcripts
- Arrear / Supplementary reappearance marksheets preserving exam attempt metadata
- Synthetic seals, diagonal watermarks, signature placeholders, and scan distortions
- Exact ground-truth JSON written alongside every generated sample
"""

from __future__ import annotations

import os
import random
from typing import Any, Dict, List, Optional, Tuple

import cv2
import fitz
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from reportlab.lib.styles import getSampleStyleSheet

from ml.datasets.synthetic.scan_augmentation import apply_scan_augmentation

SYNTHETIC_NAMES = [
    "Aarav Menon", "Diya Nair", "Karthik Subramanian", "Sneha Kulkarni",
    "Rohan Deshmukh", "Ananya Iyer", "Vikramadhitya Rao", "Meera Krishnan",
    "Siddharth Verma", "Nithya Rajan", "Pranav Joshi", "Harini Balasubramanian",
]

UNIVERSITIES_BY_SPLIT = {
    "train": [
        "Bharathiar Technical University, Coimbatore",
        "Deccan Institute of Engineering & Technology, Pune",
        "Kaveri State Technological University, Mysuru",
    ],
    "validation": [
        "Vindhya National University of Technology, Bhopal",
        "Coromandel Maritime & Engineering Academy, Chennai",
    ],
    "test": [
        "Sahyadri Open University of Systems, Nashik",
        "Nilgiri Autonomous College of Science, Ooty",
    ],
}

SUBJECT_BANK = [
    ("CS3401", "Algorithms & Data Structures", 4),
    ("CS3402", "Database Management Systems", 4),
    ("CS3451", "Operating Systems", 3),
    ("CS3491", "Artificial Intelligence", 3),
    ("CS3492", "Machine Learning Foundations", 4),
    ("MA3452", "Probability & Linear Algebra", 4),
    ("CS3501", "Distributed Cloud Systems", 3),
    ("CS3591", "Computer Networks", 3),
    ("CS3601", "Natural Language Processing", 3),
    ("CS3691", "Embedded Software Engineering", 3),
]


def pdf_to_scan_png(
    pdf_path: str,
    png_path: str,
    seed: int,
    severity: str = "medium",
    dpi: int = 140,
) -> Dict[str, Any]:
    """Render first page of PDF to degraded smartphone-style scan PNG."""
    doc = fitz.open(pdf_path)
    try:
        pix = doc[0].get_pixmap(dpi=dpi)
        import numpy as np
        arr = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, pix.n)
        bgr = cv2.cvtColor(arr, cv2.COLOR_RGBA2BGR if pix.n == 4 else cv2.COLOR_RGB2BGR)
        aug_bgr, aug_meta = apply_scan_augmentation(bgr, seed=seed, severity=severity)
        os.makedirs(os.path.dirname(os.path.abspath(png_path)), exist_ok=True)
        cv2.imwrite(png_path, aug_bgr)
        return {"pages": len(doc), "width": aug_bgr.shape[1], "height": aug_bgr.shape[0], "augmentation": aug_meta}
    finally:
        doc.close()


def _grade_for_total(total: int) -> Tuple[str, int, str]:
    if total >= 91:
        return "O", 10, "PASS"
    if total >= 81:
        return "A+", 9, "PASS"
    if total >= 71:
        return "A", 8, "PASS"
    if total >= 61:
        return "B+", 7, "PASS"
    if total >= 50:
        return "B", 6, "PASS"
    return "RA", 0, "FAIL"


def _draw_seal_and_watermark(canvas, doc, watermark_text: str):
    canvas.saveState()
    canvas.setFont("Helvetica-Bold", 34)
    canvas.setFillColor(colors.Color(0.85, 0.88, 0.94, alpha=0.30))
    canvas.translate(300, 420)
    canvas.rotate(35)
    canvas.drawCentredString(0, 0, watermark_text)
    canvas.restoreState()

    canvas.saveState()
    canvas.setStrokeColor(colors.Color(0.2, 0.35, 0.65, alpha=0.45))
    canvas.circle(110, 82, 26)
    canvas.setFont("Helvetica", 6.5)
    canvas.drawCentredString(110, 84, "CONTROLLER")
    canvas.drawCentredString(110, 76, "SYNTHETIC SEAL")
    canvas.setStrokeColor(colors.black)
    canvas.line(390, 92, 520, 92)
    canvas.setFont("Helvetica", 8)
    canvas.drawCentredString(455, 80, "Controller of Examinations (Synthetic)")
    canvas.restoreState()


def generate_synthetic_marksheet(
    out_dir: str,
    doc_id: str,
    split: str,
    doc_category: str = "academic_marksheet",
    template_id: str = "ms_tmpl_v1",
    seed: int = 100,
    severity: str = "medium",
) -> Dict[str, Any]:
    """
    Generate synthetic marksheet / semester_result / transcript / arrear_marksheet PDF + PNG scan.
    """
    rng = random.Random(seed)
    styles = getSampleStyleSheet()
    univ = rng.choice(UNIVERSITIES_BY_SPLIT.get(split, UNIVERSITIES_BY_SPLIT["train"]))
    student = rng.choice(SYNTHETIC_NAMES)
    reg_no = f"SYN{rng.randint(21, 25)}{rng.randint(100000, 999999)}"
    sem_num = rng.choice(["III", "IV", "V", "VI", "VII"])
    acad_year = rng.choice(["2023-2024", "2024-2025", "2025-2026"])
    is_arrear = doc_category == "arrear_marksheet"
    is_transcript = doc_category == "transcript"
    attempt_num = rng.choice([2, 3]) if is_arrear else 1

    picked_subjects = rng.sample(SUBJECT_BANK, k=6 if is_transcript else 5)
    subjects_gt: List[Dict[str, Any]] = []
    tot_cr, weighted_gp = 0, 0
    for idx_s, (code, name, credits) in enumerate(picked_subjects):
        cia = rng.randint(18, 40)
        if is_arrear and idx_s == 0:
            ese = rng.randint(10, 22) if attempt_num == 2 and rng.random() < 0.35 else rng.randint(36, 55)
        else:
            ese = rng.randint(34, 58)
        total = cia + ese
        grade, gp, res = _grade_for_total(total)
        tot_cr += credits
        weighted_gp += credits * gp
        subjects_gt.append({
            "subject_code": code,
            "subject_name": name,
            "credits": credits,
            "internal_marks": cia,
            "external_marks": ese,
            "total_marks": total,
            "maximum_marks": 100,
            "grade": grade,
            "grade_points": gp,
            "result": res,
        })

    sgpa = round(weighted_gp / max(1, tot_cr), 2)
    cgpa = round(min(9.95, max(5.2, sgpa - rng.uniform(-0.15, 0.2))), 2) if not any(s["result"] == "FAIL" for s in subjects_gt) else None
    overall_res = "FAIL / ARREAR" if any(s["result"] == "FAIL" for s in subjects_gt) else "PASS"

    os.makedirs(out_dir, exist_ok=True)
    pdf_path = os.path.join(out_dir, f"{doc_id}.pdf")
    png_path = os.path.join(out_dir, f"{doc_id}_scan.png")

    doc = SimpleDocTemplate(pdf_path, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm, topMargin=18 * mm, bottomMargin=22 * mm)
    story = [
        Paragraph(f"<b>{univ.upper()}</b>", styles["Title"]),
        Paragraph(
            f"<b>{'CONSOLIDATED ACADEMIC TRANSCRIPT' if is_transcript else ('ARREAR / SUPPLEMENTARY STATEMENT OF MARKS' if is_arrear else 'STATEMENT OF MARKS / SEMESTER RESULT')}</b>",
            styles["Heading2"],
        ),
        Spacer(1, 6),
        Paragraph(
            f"Student Name: <b>{student}</b> &nbsp;&nbsp;|&nbsp;&nbsp; Register Number: <b>{reg_no}</b><br/>"
            f"Programme: B.Tech Computer Science &amp; Engineering &nbsp;&nbsp;|&nbsp;&nbsp; Semester: <b>{sem_num}</b> &nbsp;&nbsp;|&nbsp;&nbsp; Academic Year: {acad_year}<br/>"
            f"Examination Attempt: <b>Attempt {attempt_num}</b>",
            styles["Normal"],
        ),
        Spacer(1, 10),
    ]

    # Use header merging layout on alternate template_id
    tbl_data = [
        ["Code", "Subject Name", "Credits", "Internal", "External", "Total", "Max", "Grade", "Result"],
    ]
    for s in subjects_gt:
        tbl_data.append([
            s["subject_code"], s["subject_name"], str(s["credits"]),
            str(s["internal_marks"]), str(s["external_marks"]), str(s["total_marks"]),
            str(s["maximum_marks"]), s["grade"], s["result"],
        ])

    t = Table(tbl_data, colWidths=[48, 155, 38, 42, 42, 38, 34, 38, 46])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1e3a5f")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 8),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.grey),
        ("ALIGN", (2, 1), (-1, -1), "CENTER"),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f4f7fb")]),
    ]))
    story.append(t)
    story.append(Spacer(1, 12))
    gpa_line = f"SGPA: <b>{sgpa}</b>" + (f" &nbsp;&nbsp;|&nbsp;&nbsp; CGPA: <b>{cgpa}</b>" if cgpa is not None else "")
    story.append(Paragraph(f"{gpa_line} &nbsp;&nbsp;|&nbsp;&nbsp; Overall Result: <b>{overall_res}</b>", styles["Normal"]))

    if is_transcript:
        # Force second page continuation to exercise multi-page PDFs
        from reportlab.platypus import PageBreak
        story.append(PageBreak())
        story.append(Paragraph("<b>TRANSCRIPT GRADING KEY &amp; CONSOLIDATION NOTES</b>", styles["Heading3"]))
        story.append(Paragraph("Credit-weighted 10-point grading system (O=10, A+=9, A=8, B+=7, B=6, RA=Reappear).", styles["Normal"]))

    doc.build(story, onFirstPage=lambda c, d: _draw_seal_and_watermark(c, d, "SYNTHETIC MARKSHEET"), onLaterPages=lambda c, d: _draw_seal_and_watermark(c, d, "SYNTHETIC PAGE 2"))
    scan_meta = pdf_to_scan_png(pdf_path, png_path, seed=seed, severity=severity)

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
        "ground_truth": {
            "student_name": student,
            "register_number": reg_no,
            "university_board": univ,
            "semester": sem_num,
            "academic_year": acad_year,
            "examination_attempt": attempt_num,
            "sgpa": sgpa,
            "cgpa": cgpa,
            "result": overall_res,
            "subjects": subjects_gt,
        },
    }
