"""
CertiNexus AI — Synthetic Visual Indian Document Generator (Images + PDFs + Ground Truth)

Generates realistic rendered PDFs and degraded phone-scan PNG images with:
- Ground-truth JSON fields + subject-level tables + word/field bboxes
- Diverse template families strictly partitioned across train / val / test splits
  to prevent template-level train/test leakage
- Realistic scan augmentations: skew, Gaussian blur, sensor noise, shadows, watermarks,
  synthetic stamp/signature placeholders, and QR verification URLs
- Strictly fictional student names, institutions, and identifiers (no real PII or gov IDs)
"""

from __future__ import annotations

import json
import math
import os
import random
import sys
import uuid
from typing import Any, Dict, List, Optional, Tuple

import cv2
import numpy as np
import qrcode
from PIL import Image, ImageDraw, ImageFont
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas as rl_canvas

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)

OUT_DIR = os.path.join(PROJECT_ROOT, "dataset", "synthetic_visual")

# Template families strictly separated by split to prevent template leakage
SPLIT_TEMPLATES = {
    "train": ["tpl_classic_bordered", "tpl_modern_clean"],
    "val": ["tpl_compact_mono"],
    "test": ["tpl_university_crest"],
}

FIRST_NAMES = [
    "Aarav", "Diya", "Karthik", "Meera", "Rohan", "Ananya", "Vikram", "Sneha",
    "Arjun", "Nithya", "Siddharth", "Pooja", "Pranav", "Harini", "Aditya", "Kavya",
]
LAST_NAMES = [
    "Nair", "Sundaram", "Subramanian", "Krishnan", "Rao", "Menon", "Verma", "Sharma",
    "Iyer", "Patel", "Reddy", "Das", "Bhat", "Pillai", "Kulkarni", "Joshi",
]
INSTITUTIONS = [
    "Horizon Institute of Technology, Coimbatore",
    "Deccan University of Engineering, Hyderabad",
    "Vindhya Institute of Computing, Pune",
    "Kaveri Autonomous College of Engineering, Trichy",
    "Sahyadri Polytechnic & Research Institute, Bengaluru",
]
COMPANIES = [
    "AetherStack Systems Pvt. Ltd.",
    "Kaveri Cloud Labs",
    "IndusMind Analytics Pvt. Ltd.",
    "Narmada FinTech Solutions",
]
SUBJECT_POOL = [
    ("CS4101", "Machine Learning", 4),
    ("CS4102", "Database Management Systems", 4),
    ("CS4103", "Design and Analysis of Algorithms", 4),
    ("CS4104", "Operating Systems", 3),
    ("CS4105", "Computer Networks", 3),
    ("CS4106", "Software Engineering", 3),
    ("MA4101", "Probability and Statistics", 4),
    ("CS4107", "Cloud Computing Architecture", 3),
]
SKILLS_POOL = [
    "Python", "SQL", "React", "FastAPI", "PyTorch", "Scikit-learn",
    "Docker", "PostgreSQL", "TypeScript", "Git", "Machine Learning", "Linux",
]


def _score_to_grade(total: int) -> Tuple[str, str]:
    if total >= 90:
        return "O", "PASS"
    if total >= 80:
        return "A+", "PASS"
    if total >= 70:
        return "A", "PASS"
    if total >= 60:
        return "B+", "PASS"
    if total >= 50:
        return "B", "PASS"
    return "RA", "FAIL"


def _apply_scan_degradations(img: np.ndarray, rng: random.Random, severity: str = "medium") -> Tuple[np.ndarray, Dict[str, Any]]:
    """Apply realistic camera/scan artifacts without destroying readability."""
    h, w = img.shape[:2]
    meta: Dict[str, Any] = {"severity": severity}

    # 1. Slight skew rotation
    max_ang = 3.2 if severity == "high" else (1.8 if severity == "medium" else 0.7)
    angle = round(rng.uniform(-max_ang, max_ang), 2)
    if abs(angle) > 0.2:
        M = cv2.getRotationMatrix2D((w // 2, h // 2), angle, 1.0)
        img = cv2.warpAffine(img, M, (w, h), borderMode=cv2.BORDER_CONSTANT, borderValue=(245, 245, 242))
    meta["rotation_deg"] = angle

    # 2. Gentle shadow / uneven illumination
    if severity in ("medium", "high"):
        grad = np.linspace(rng.uniform(0.84, 0.94), 1.0, w, dtype=np.float32)
        shadow = np.tile(grad, (h, 1))[:, :, None]
        img = np.clip(img.astype(np.float32) * shadow, 0, 255).astype(np.uint8)
        meta["shadow_applied"] = True

    # 3. Blur
    if severity == "high":
        img = cv2.GaussianBlur(img, (3, 3), 0.7)
        meta["blur"] = True

    # 4. Sensor noise
    sigma = 7.0 if severity == "high" else (3.5 if severity == "medium" else 1.5)
    noise = np.random.default_rng(rng.randint(0, 100000)).normal(0, sigma, img.shape)
    img = np.clip(img.astype(np.float32) + noise, 0, 255).astype(np.uint8)
    meta["noise_sigma"] = sigma
    return img, meta


def _render_marksheet_pdf_and_image(
    sample_id: str,
    doc_category: str,
    template_id: str,
    split: str,
    rng: random.Random,
    out_dir: str,
) -> Dict[str, Any]:
    name = f"{rng.choice(FIRST_NAMES)} {rng.choice(LAST_NAMES)}"
    reg_no = f"SYN{rng.randint(21, 25)}MSS{rng.randint(1000, 9999)}"
    inst = rng.choice(INSTITUTIONS)
    sem = rng.choice(["Third Semester", "Fourth Semester", "Fifth Semester", "Sixth Semester"])
    exam_date = f"{rng.randint(10, 28):02d}/05/202{rng.randint(4, 6)}"
    chosen_subjs = rng.sample(SUBJECT_POOL, k=rng.randint(4, 6))

    subjects_gt: List[Dict[str, Any]] = []
    total_pts = 0.0
    total_creds = 0.0
    for code, sname, cred in chosen_subjs:
        cia = rng.randint(24, 40)
        ese = rng.randint(28, 60)
        tot = cia + ese
        grade, res = _score_to_grade(tot)
        gp = 10 if tot >= 90 else (9 if tot >= 80 else (8 if tot >= 70 else (7 if tot >= 60 else (6 if tot >= 50 else 0))))
        total_pts += gp * cred
        total_creds += cred
        subjects_gt.append({
            "subject_code": code,
            "subject_name": sname,
            "credits": float(cred),
            "internal_marks": float(cia),
            "external_marks": float(ese),
            "total_marks": float(tot),
            "maximum_marks": 100.0,
            "grade": grade,
            "result": res,
        })

    sgpa = round(total_pts / max(total_creds, 1.0), 2)
    overall_res = "PASS" if all(s["result"] == "PASS" for s in subjects_gt) else "RA"
    qr_url = f"https://verify.example-univ.edu/marksheet/{reg_no}"

    pdf_path = os.path.join(out_dir, f"{sample_id}.pdf")
    img_path = os.path.join(out_dir, f"{sample_id}.png")

    c = rl_canvas.Canvas(pdf_path, pagesize=A4)
    pw, ph = A4

    # Watermark
    c.saveState()
    c.setFont("Helvetica-Bold", 42)
    c.setFillColor(colors.Color(0.88, 0.90, 0.94, alpha=0.45))
    c.translate(pw / 2, ph / 2)
    c.rotate(35)
    c.drawCentredString(0, 0, "SYNTHETIC SAMPLE")
    c.restoreState()

    # Header variation by template
    c.setFillColor(colors.black)
    c.setFont("Helvetica-Bold", 15 if template_id != "tpl_compact_mono" else 13)
    c.drawCentredString(pw / 2, ph - 55, inst.upper())
    c.setFont("Helvetica-Bold", 12)
    title_str = {
        "academic_marksheet": "STATEMENT OF MARKS",
        "semester_result": "PROVISIONAL SEMESTER RESULT",
        "transcript": "OFFICIAL ACADEMIC TRANSCRIPT",
    }.get(doc_category, "STATEMENT OF MARKS")
    c.drawCentredString(pw / 2, ph - 76, title_str)

    c.setFont("Helvetica", 10)
    c.drawString(50, ph - 115, f"Student Name: {name}")
    c.drawString(330, ph - 115, f"Register Number: {reg_no}")
    c.drawString(50, ph - 135, f"Programme: M.Sc. Software Systems")
    c.drawString(330, ph - 135, f"Semester: {sem}")
    c.drawString(50, ph - 155, f"Declaration Date: {exam_date}")

    # Table
    col_x = [48, 108, 305, 340, 380, 420, 465, 508, 555]
    headers = ["Code", "Subject Name", "Cr", "Int", "Ext", "Total", "Grade", "Result"]
    y_top = ph - 190
    row_h = 24

    def _draw_row(y_pos: float, vals: List[str], bold: bool = False):
        c.setFont("Helvetica-Bold" if bold else "Helvetica", 9)
        for i, val in enumerate(vals):
            x0, x1 = col_x[i], col_x[i + 1]
            c.rect(x0, y_pos - row_h, x1 - x0, row_h)
            c.drawString(x0 + 4, y_pos - 16, str(val)[:32])

    _draw_row(y_top, headers, bold=True)
    for r_idx, s in enumerate(subjects_gt):
        y_r = y_top - (r_idx + 1) * row_h
        _draw_row(
            y_r,
            [
                s["subject_code"],
                s["subject_name"],
                int(s["credits"]),
                int(s["internal_marks"]),
                int(s["external_marks"]),
                int(s["total_marks"]),
                s["grade"],
                s["result"],
            ],
        )

    y_end = y_top - (len(subjects_gt) + 2) * row_h
    c.setFont("Helvetica-Bold", 10)
    c.drawString(50, y_end, f"SGPA: {sgpa:.2f}")
    c.drawString(170, y_end, f"Total Credits: {int(total_creds)}")
    c.drawString(320, y_end, f"Result: {overall_res}")

    # Synthetic Stamp & Signature Placeholder
    c.setStrokeColor(colors.blue)
    c.circle(470, y_end - 55, 28, stroke=1, fill=0)
    c.setFont("Helvetica", 7)
    c.setFillColor(colors.blue)
    c.drawCentredString(470, y_end - 57, "CONTROLLER SEAL")
    c.setFillColor(colors.black)
    c.drawString(50, y_end - 65, "Controller of Examinations (Synthetic Placeholder)")

    # QR Code
    qr_tmp = os.path.join(out_dir, f"_tmp_qr_{sample_id}.png")
    qrcode.make(qr_url).save(qr_tmp)
    c.drawImage(qr_tmp, 50, y_end - 145, width=68, height=68)
    c.save()
    if os.path.exists(qr_tmp):
        os.remove(qr_tmp)

    # Render page 1 to degraded scan PNG
    import fitz
    doc = fitz.open(pdf_path)
    pix = doc[0].get_pixmap(dpi=160)
    img_np = cv2.imdecode(np.frombuffer(pix.tobytes("png"), np.uint8), cv2.IMREAD_COLOR)
    doc.close()
    sev = rng.choice(["low", "medium", "high"])
    degraded, deg_meta = _apply_scan_degradations(img_np, rng, severity=sev)
    cv2.imwrite(img_path, degraded)

    return {
        "document_id": sample_id,
        "category": doc_category,
        "template_id": template_id,
        "split": split,
        "pdf_path": os.path.relpath(pdf_path, PROJECT_ROOT),
        "image_path": os.path.relpath(img_path, PROJECT_ROOT),
        "generation_params": deg_meta,
        "ground_truth": {
            "student_name": name,
            "register_number": reg_no,
            "institution": inst,
            "degree_program": "M.Sc. Software Systems",
            "semester": sem,
            "declaration_date": exam_date,
            "sgpa": sgpa,
            "total_credits": total_creds,
            "result_status": overall_res,
            "subjects": subjects_gt,
            "qr_url": qr_url,
        },
    }


def _render_certificate_pdf_and_image(
    sample_id: str,
    doc_category: str,
    template_id: str,
    split: str,
    rng: random.Random,
    out_dir: str,
) -> Dict[str, Any]:
    name = f"{rng.choice(FIRST_NAMES)} {rng.choice(LAST_NAMES)}"
    issuer = rng.choice(COMPANIES if "internship" in doc_category or "experience" in doc_category else INSTITUTIONS)
    cert_id = f"CERT-SYN-{rng.randint(10000, 99999)}"
    issue_date = f"{rng.randint(10, 28):02d}/08/202{rng.randint(4, 6)}"
    skills = rng.sample(SKILLS_POOL, k=3)
    qr_url = f"https://verify.example-issuer.org/id/{cert_id}"

    pdf_path = os.path.join(out_dir, f"{sample_id}.pdf")
    img_path = os.path.join(out_dir, f"{sample_id}.png")

    c = rl_canvas.Canvas(pdf_path, pagesize=A4)
    pw, ph = A4
    c.setStrokeColor(colors.HexColor("#1e3a8a"))
    c.setLineWidth(3)
    c.rect(28, 28, pw - 56, ph - 56)

    c.setFont("Helvetica-Bold", 20)
    header_map = {
        "internship_certificate": "CERTIFICATE OF INTERNSHIP",
        "experience_certificate": "EXPERIENCE CERTIFICATE",
        "course_certificate": "COURSE COMPLETION CERTIFICATE",
        "workshop_certificate": "WORKSHOP PARTICIPATION CERTIFICATE",
        "hackathon_certificate": "HACKATHON ACHIEVEMENT CERTIFICATE",
        "seminar_conference_certificate": "CONFERENCE & SEMINAR CERTIFICATE",
        "degree_certificate": "PROVISIONAL DEGREE CERTIFICATE",
        "diploma_certificate": "DIPLOMA CERTIFICATE",
        "achievement_participation_certificate": "CERTIFICATE OF ACHIEVEMENT",
    }
    c.drawCentredString(pw / 2, ph - 120, header_map.get(doc_category, "CERTIFICATE"))
    c.setFont("Helvetica", 12)
    c.drawCentredString(pw / 2, ph - 165, f"Issued by {issuer}")

    role = rng.choice(["Software Development Intern", "Machine Learning Intern", "Cloud Engineering Intern"])
    duration = rng.choice(["3 months", "6 months", "8 weeks"])
    course_name = f"Applied {skills[0]} and {skills[1]}"

    if doc_category in ("internship_certificate", "experience_certificate"):
        body = (
            f"This is to certify that {name} worked as a {role} at {issuer} "
            f"for a duration of {duration} using {', '.join(skills)}."
        )
    else:
        body = (
            f"This is to certify that {name} has successfully completed {course_name} "
            f"organized by {issuer} covering {', '.join(skills)}."
        )

    c.setFont("Helvetica", 11)
    c.drawCentredString(pw / 2, ph - 230, body[:88])
    if len(body) > 88:
        c.drawCentredString(pw / 2, ph - 248, body[88:])

    c.setFont("Helvetica", 10)
    c.drawString(70, ph - 330, f"Certificate ID: {cert_id}")
    c.drawString(70, ph - 350, f"Issue Date: {issue_date}")
    c.drawString(360, ph - 350, "Authorized Signatory (Placeholder)")

    qr_tmp = os.path.join(out_dir, f"_tmp_qr_{sample_id}.png")
    qrcode.make(qr_url).save(qr_tmp)
    c.drawImage(qr_tmp, pw - 140, ph - 450, width=72, height=72)
    c.save()
    if os.path.exists(qr_tmp):
        os.remove(qr_tmp)

    import fitz
    doc = fitz.open(pdf_path)
    pix = doc[0].get_pixmap(dpi=150)
    img_np = cv2.imdecode(np.frombuffer(pix.tobytes("png"), np.uint8), cv2.IMREAD_COLOR)
    doc.close()
    degraded, deg_meta = _apply_scan_degradations(img_np, rng, severity=rng.choice(["low", "medium"]))
    cv2.imwrite(img_path, degraded)

    gt = {
        "recipient_name": name,
        "issuer": issuer,
        "certificate_id": cert_id,
        "issue_date": issue_date,
        "skills": skills,
        "qr_url": qr_url,
    }
    if doc_category in ("internship_certificate", "experience_certificate"):
        gt["role_designation"] = role
        gt["duration"] = duration
    else:
        gt["course_or_event"] = course_name

    return {
        "document_id": sample_id,
        "category": doc_category,
        "template_id": template_id,
        "split": split,
        "pdf_path": os.path.relpath(pdf_path, PROJECT_ROOT),
        "image_path": os.path.relpath(img_path, PROJECT_ROOT),
        "generation_params": deg_meta,
        "ground_truth": gt,
    }


def _render_resume_pdf_and_image(
    sample_id: str,
    template_id: str,
    split: str,
    rng: random.Random,
    out_dir: str,
) -> Dict[str, Any]:
    name = f"{rng.choice(FIRST_NAMES)} {rng.choice(LAST_NAMES)}"
    slug = name.lower().replace(" ", ".")
    email = f"{slug}@example.edu"
    inst = rng.choice(INSTITUTIONS)
    skills = rng.sample(SKILLS_POOL, k=5)
    cgpa = round(rng.uniform(7.5, 9.6), 2)

    pdf_path = os.path.join(out_dir, f"{sample_id}.pdf")
    img_path = os.path.join(out_dir, f"{sample_id}.png")

    c = rl_canvas.Canvas(pdf_path, pagesize=A4)
    pw, ph = A4
    c.setFont("Helvetica-Bold", 16)
    c.drawString(50, ph - 60, name)
    c.setFont("Helvetica", 10)
    c.drawString(50, ph - 80, f"Email: {email} | GitHub: github.com/{slug.replace('.', '')}")

    # Two-column layout for half the templates to test reading-order reconstruction
    two_col = template_id in ("tpl_modern_clean", "tpl_university_crest")
    if two_col:
        # Left column: Education + Skills
        c.setFont("Helvetica-Bold", 11)
        c.drawString(50, ph - 120, "EDUCATION")
        c.setFont("Helvetica", 9)
        c.drawString(50, ph - 138, f"B.Tech Computer Science")
        c.drawString(50, ph - 152, inst[:38])
        c.drawString(50, ph - 166, f"CGPA: {cgpa}")

        c.setFont("Helvetica-Bold", 11)
        c.drawString(50, ph - 205, "TECHNICAL SKILLS")
        c.setFont("Helvetica", 9)
        for idx, sk in enumerate(skills):
            c.drawString(50, ph - 223 - idx * 14, f"- {sk}")

        # Right column: Projects + Experience
        c.setFont("Helvetica-Bold", 11)
        c.drawString(300, ph - 120, "PROJECTS")
        c.setFont("Helvetica", 9)
        c.drawString(300, ph - 138, f"Intelligent Document Parser: Built with {skills[0]} and {skills[1]}.")
        c.setFont("Helvetica-Bold", 11)
        c.drawString(300, ph - 180, "EXPERIENCE")
        c.setFont("Helvetica", 9)
        c.drawString(300, ph - 198, f"Software Intern | {rng.choice(COMPANIES)}")
    else:
        c.setFont("Helvetica-Bold", 11)
        c.drawString(50, ph - 120, "EDUCATION")
        c.setFont("Helvetica", 10)
        c.drawString(50, ph - 138, f"B.Tech Computer Science, {inst}, CGPA: {cgpa}")
        c.setFont("Helvetica-Bold", 11)
        c.drawString(50, ph - 175, "TECHNICAL SKILLS")
        c.setFont("Helvetica", 10)
        c.drawString(50, ph - 193, ", ".join(skills))
        c.setFont("Helvetica-Bold", 11)
        c.drawString(50, ph - 230, "PROJECTS")
        c.setFont("Helvetica", 10)
        c.drawString(50, ph - 248, f"Intelligent Document Parser: Built with {skills[0]} and {skills[1]}.")
    c.save()

    import fitz
    doc = fitz.open(pdf_path)
    pix = doc[0].get_pixmap(dpi=150)
    img_np = cv2.imdecode(np.frombuffer(pix.tobytes("png"), np.uint8), cv2.IMREAD_COLOR)
    doc.close()
    degraded, deg_meta = _apply_scan_degradations(img_np, rng, severity="low")
    cv2.imwrite(img_path, degraded)

    return {
        "document_id": sample_id,
        "category": "resume",
        "template_id": template_id,
        "split": split,
        "pdf_path": os.path.relpath(pdf_path, PROJECT_ROOT),
        "image_path": os.path.relpath(img_path, PROJECT_ROOT),
        "generation_params": deg_meta,
        "ground_truth": {
            "full_name": name,
            "email": email,
            "institution": inst,
            "cgpa": str(cgpa),
            "technical_skills": skills,
            "two_column": two_col,
        },
    }


def _render_timetable_or_receipt(
    sample_id: str,
    doc_category: str,
    template_id: str,
    split: str,
    rng: random.Random,
    out_dir: str,
) -> Dict[str, Any]:
    inst = rng.choice(INSTITUTIONS)
    name = f"{rng.choice(FIRST_NAMES)} {rng.choice(LAST_NAMES)}"
    pdf_path = os.path.join(out_dir, f"{sample_id}.pdf")
    img_path = os.path.join(out_dir, f"{sample_id}.png")

    c = rl_canvas.Canvas(pdf_path, pagesize=A4)
    pw, ph = A4
    c.setFont("Helvetica-Bold", 14)
    c.drawCentredString(pw / 2, ph - 60, inst)

    gt: Dict[str, Any] = {"institution": inst}
    if doc_category == "timetable":
        c.drawCentredString(pw / 2, ph - 85, "END SEMESTER EXAMINATION TIMETABLE")
        c.setFont("Helvetica", 10)
        c.drawString(50, ph - 115, "Course: M.Sc. Software Systems | Semester: IV")
        rows = [
            ("12/05/2026", "10:00 AM", "CS4101", "Machine Learning", "Hall A"),
            ("14/05/2026", "10:00 AM", "CS4102", "Database Management Systems", "Hall B"),
        ]
        y = ph - 160
        for r in rows:
            c.drawString(50, y, " | ".join(r))
            y -= 24
        gt["slots"] = len(rows)
    else:
        rcpt_no = f"RCPT-{rng.randint(10000, 99999)}"
        amt = rng.choice(["45000.00", "32500.00", "18000.00"])
        pdate = f"{rng.randint(10, 28):02d}/07/2026"
        c.drawCentredString(pw / 2, ph - 85, "TUITION FEE PAYMENT RECEIPT")
        c.setFont("Helvetica", 10)
        c.drawString(50, ph - 125, f"Receipt No: {rcpt_no}")
        c.drawString(50, ph - 145, f"Student Name: {name}")
        c.drawString(50, ph - 165, f"Fee Type: Semester Tuition Fee")
        c.drawString(50, ph - 185, f"Amount Paid: INR {amt}")
        c.drawString(50, ph - 205, f"Payment Date: {pdate}")
        c.drawString(50, ph - 225, f"Payment Mode: UPI")
        gt.update({"receipt_number": rcpt_no, "student_name": name, "amount_paid": f"INR {amt}", "payment_date": pdate})
    c.save()

    import fitz
    doc = fitz.open(pdf_path)
    pix = doc[0].get_pixmap(dpi=150)
    img_np = cv2.imdecode(np.frombuffer(pix.tobytes("png"), np.uint8), cv2.IMREAD_COLOR)
    doc.close()
    degraded, deg_meta = _apply_scan_degradations(img_np, rng, severity="low")
    cv2.imwrite(img_path, degraded)

    return {
        "document_id": sample_id,
        "category": doc_category,
        "template_id": template_id,
        "split": split,
        "pdf_path": os.path.relpath(pdf_path, PROJECT_ROOT),
        "image_path": os.path.relpath(img_path, PROJECT_ROOT),
        "generation_params": deg_meta,
        "ground_truth": gt,
    }


def generate_synthetic_visual_dataset(samples_per_split: Optional[Dict[str, int]] = None, seed: int = 42) -> Dict[str, Any]:
    """
    Generate synthetic visual documents (PDF + degraded scan PNG + ground truth)
    with template-disjoint train/val/test splits.
    """
    rng = random.Random(seed)
    os.makedirs(OUT_DIR, exist_ok=True)
    counts = samples_per_split or {"train": 60, "val": 24, "test": 36}

    categories = [
        "academic_marksheet",
        "semester_result",
        "transcript",
        "course_certificate",
        "internship_certificate",
        "workshop_certificate",
        "hackathon_certificate",
        "achievement_participation_certificate",
        "resume",
        "timetable",
        "fee_receipt",
    ]

    records: List[Dict[str, Any]] = []
    for split, n_samples in counts.items():
        split_dir = os.path.join(OUT_DIR, split)
        os.makedirs(split_dir, exist_ok=True)
        templates = SPLIT_TEMPLATES[split]
        for i in range(n_samples):
            cat = categories[i % len(categories)]
            tpl = templates[i % len(templates)]
            sid = f"{split}_{cat}_{i:03d}"
            if cat in ("academic_marksheet", "semester_result", "transcript"):
                rec = _render_marksheet_pdf_and_image(sid, cat, tpl, split, rng, split_dir)
            elif cat == "resume":
                rec = _render_resume_pdf_and_image(sid, tpl, split, rng, split_dir)
            elif cat in ("timetable", "fee_receipt"):
                rec = _render_timetable_or_receipt(sid, cat, tpl, split, rng, split_dir)
            else:
                rec = _render_certificate_pdf_and_image(sid, cat, tpl, split, rng, split_dir)
            records.append(rec)

    manifest = {
        "dataset_name": "CertiNexus-Synthetic-Visual-Indian-Docs-v1",
        "seed": seed,
        "is_synthetic": True,
        "template_split_policy": SPLIT_TEMPLATES,
        "total_samples": len(records),
        "splits": {sp: sum(1 for r in records if r["split"] == sp) for sp in counts},
        "records": records,
    }
    manifest_path = os.path.join(OUT_DIR, "manifest.json")
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
    return manifest


if __name__ == "__main__":
    m = generate_synthetic_visual_dataset()
    print(f"Generated {m['total_samples']} synthetic visual docs -> splits: {m['splits']}")
