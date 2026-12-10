"""
CertiNexus AI — Synthetic Academic Fee Receipt Generator
"""

from __future__ import annotations

import os
import random
from typing import Any, Dict

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from ml.datasets.synthetic.marksheet_generator import SYNTHETIC_NAMES, UNIVERSITIES_BY_SPLIT, pdf_to_scan_png


def generate_synthetic_fee_receipt(
    out_dir: str,
    doc_id: str,
    split: str,
    template_id: str = "fee_tmpl_v1",
    seed: int = 500,
    severity: str = "light",
) -> Dict[str, Any]:
    rng = random.Random(seed)
    styles = getSampleStyleSheet()
    univ = rng.choice(UNIVERSITIES_BY_SPLIT.get(split, UNIVERSITIES_BY_SPLIT["train"]))
    student = rng.choice(SYNTHETIC_NAMES)
    rcpt_no = f"RCPT-{rng.randint(2025000, 2025999)}"
    amount = rng.choice(["45000.00", "52500.00", "38000.00"])
    pay_date = f"{rng.randint(10, 28):02d}/07/2025"
    method = rng.choice(["UPI", "NEFT", "Net Banking"])
    tx_ref = f"SYNUTR{rng.randint(10000000, 99999999)}"

    os.makedirs(out_dir, exist_ok=True)
    pdf_path = os.path.join(out_dir, f"{doc_id}.pdf")
    png_path = os.path.join(out_dir, f"{doc_id}_scan.png")

    doc = SimpleDocTemplate(pdf_path, pagesize=A4)
    tbl = Table([
        ["Receipt No:", rcpt_no, "Payment Date:", pay_date],
        ["Student Name:", student, "Payment Method:", method],
        ["Fee Type:", "Semester Tuition & Lab Fee", "Transaction Ref:", tx_ref],
        ["Amount Paid:", f"INR {amount}", "Status:", "PAID"],
    ], colWidths=[95, 165, 100, 145])
    tbl.setStyle(TableStyle([
        ("GRID", (0, 0), (-1, -1), 0.6, colors.grey),
        ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
        ("FONTNAME", (2, 0), (2, -1), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 9),
    ]))
    story = [
        Paragraph(f"<b>{univ.upper()}</b>", styles["Title"]),
        Paragraph("<b>OFFICIAL TUITION FEE RECEIPT (SYNTHETIC)</b>", styles["Heading3"]),
        Spacer(1, 12),
        tbl,
    ]
    doc.build(story)
    scan_meta = pdf_to_scan_png(pdf_path, png_path, seed=seed, severity=severity)

    return {
        "document_id": doc_id,
        "source_dataset": "synthetic_indian_corpus",
        "source_version": "v2.0",
        "license": "CC-BY-SA-4.0 (Synthetic Fictional Only)",
        "split": split,
        "document_type": "fee_receipt",
        "template_id": template_id,
        "seed": seed,
        "pdf_path": pdf_path,
        "image_path": png_path,
        "augmentation": scan_meta,
        "ground_truth": {
            "institution": univ,
            "student_name": student,
            "receipt_number": rcpt_no,
            "amount_paid": f"INR {amount}",
            "payment_date": pay_date,
            "payment_method": method,
            "transaction_reference": tx_ref,
        },
    }
