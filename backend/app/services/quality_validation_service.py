"""
CertiNexus AI — Document Quality Assessment, Non-Destructive Preview & Format Validation

Provides:
1. Document quality scoring (blur, glare, resolution, skew, contrast, compression, edge cropping)
   with explicit issue descriptions and actionable capture recommendations.
2. Side-by-side Original vs Corrected image rendering (without overwriting original files).
3. Verhoeff Aadhaar checksum, PAN structure, Indian date, email/phone, and academic grade validation.
   Explicitly distinguishes syntax/format validity from institutional/government authenticity.
"""

from __future__ import annotations

import logging
import os
import re
from typing import Any, Dict, List, Optional, Tuple

import cv2
import numpy as np

logger = logging.getLogger("certinexus.quality_validation")

# Verhoeff algorithm tables (official UIDAI Aadhaar check-digit standard)
_VERHOEFF_D = [
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
    [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
    [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
    [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
    [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
    [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
    [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
    [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
    [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
]
_VERHOEFF_P = [
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
    [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
    [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
    [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
    [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
    [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
    [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
]


def verhoeff_validate(number_str: str) -> bool:
    """Validate 12-digit unmasked Aadhaar number via Verhoeff checksum."""
    digits = re.sub(r"[\s-]", "", str(number_str or ""))
    if not re.fullmatch(r"\d{12}", digits):
        return False
    c = 0
    for i, ch in enumerate(reversed(digits)):
        c = _VERHOEFF_D[c][_VERHOEFF_P[i % 8][int(ch)]]
    return c == 0


def _load_first_page_bgr(file_path: str, file_type: str = "", dpi: int = 180) -> Optional[np.ndarray]:
    if not file_path or not os.path.exists(file_path):
        return None
    ext = os.path.splitext(file_path)[1].lower()
    mime = (file_type or "").lower()
    if ext == ".pdf" or mime == "application/pdf":
        import fitz
        doc = fitz.open(file_path)
        if len(doc) == 0:
            doc.close()
            return None
        pix = doc[0].get_pixmap(dpi=dpi)
        data = pix.tobytes("png")
        doc.close()
        return cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    return cv2.imread(file_path, cv2.IMREAD_COLOR)


def assess_document_quality(file_path: str, file_type: str = "") -> Dict[str, Any]:
    """
    Evaluate image/PDF visual quality before OCR using documented OpenCV features.
    Returns numeric metrics, issue diagnostics, and actionable capture recommendations.
    """
    bgr = _load_first_page_bgr(file_path, file_type)
    if bgr is None or bgr.size == 0:
        return {
            "overall_quality": None,
            "assessed": False,
            "reason": "Non-raster or unreadable document input",
            "issues": [],
            "recommendations": [],
        }

    h, w = bgr.shape[:2]
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)

    # 1. Blur (variance of Laplacian)
    blur_var = float(cv2.Laplacian(gray, cv2.CV_64F).var())

    # 2. Glare / blown-out highlights (fraction of pixels near 255 in local dense clusters)
    bright_mask = (gray >= 250).astype(np.uint8)
    glare_ratio = float(np.mean(bright_mask))

    # 3. Contrast (stddev of luminance)
    contrast_std = float(np.std(gray))

    # 4. Skew / rotation estimate from foreground text edges
    edges = cv2.Canny(gray, 50, 150)
    coords = np.column_stack(np.where(edges > 0))
    skew_deg = 0.0
    if len(coords) > 250:
        rect = cv2.minAreaRect(coords[:4000])
        ang = float(rect[-1])
        if ang < -45:
            ang += 90.0
        elif ang > 45:
            ang -= 90.0
        if abs(ang) < 35.0:
            skew_deg = round(ang, 2)

    # 5. Edge cropping risk (dark foreground content touching image perimeter)
    border_band = np.concatenate([gray[:2, :].ravel(), gray[-2:, :].ravel(), gray[:, :2].ravel(), gray[:, -2:].ravel()])
    edge_dark_ratio = float(np.mean(border_band < 80))

    # 6. Compression / ringing heuristic (high-frequency blockiness on 8x8 boundaries)
    block_diff = np.mean(np.abs(np.diff(gray.astype(np.float32), axis=1))[:, 7::8]) if w >= 16 else 0.0
    intra_diff = np.mean(np.abs(np.diff(gray.astype(np.float32), axis=1))) + 1e-5
    blockiness = round(float(block_diff / intra_diff), 3)

    issues: List[Dict[str, str]] = []
    penalty = 0.0

    min_dim = min(h, w)
    if min_dim < 700:
        penalty += 22.0
        issues.append({
            "code": "low_resolution",
            "severity": "high" if min_dim < 480 else "medium",
            "message": f"Low image resolution ({w}×{h} px).",
            "recommendation": "Re-scan or upload at >= 300 DPI (minimum 1000 px on the shortest side).",
        })

    if blur_var < 65.0:
        penalty += 24.0
        issues.append({
            "code": "blur",
            "severity": "high" if blur_var < 30.0 else "medium",
            "message": f"Motion or focus blur detected (Laplacian variance: {blur_var:.1f}).",
            "recommendation": "Hold camera steady in bright lighting and tap to focus before capture.",
        })

    if glare_ratio > 0.72 and contrast_std < 48:
        penalty += 12.0
        issues.append({
            "code": "glare_or_overexposure",
            "severity": "medium",
            "message": f"High bright-spot / glare ratio ({glare_ratio:.1%}).",
            "recommendation": "Avoid direct overhead flash or laminated reflection at an angle.",
        })

    if contrast_std < 26.0:
        penalty += 18.0
        issues.append({
            "code": "low_contrast",
            "severity": "medium",
            "message": f"Low tonal contrast (std: {contrast_std:.1f}).",
            "recommendation": "Preprocessing CLAHE contrast enhancement applied automatically.",
        })

    if abs(skew_deg) > 2.2:
        penalty += min(12.0, abs(skew_deg) * 1.4)
        issues.append({
            "code": "skew_or_rotation",
            "severity": "low" if abs(skew_deg) < 6 else "medium",
            "message": f"Document tilted by {skew_deg:+.1f}°.",
            "recommendation": "Automatic deskew correction applied in preprocessed OCR branch.",
        })

    if edge_dark_ratio > 0.25:
        penalty += 10.0
        issues.append({
            "code": "possible_cropping",
            "severity": "low",
            "message": "Text or borders appear close to the frame edge.",
            "recommendation": "Ensure all four document corners are visible with a clean margin.",
        })

    score = round(max(15.0, min(99.5, 98.0 - penalty)), 1)
    recommendations = [iss["recommendation"] for iss in issues]
    if not recommendations:
        recommendations.append("Capture quality is crisp and well-aligned for OCR.")

    return {
        "assessed": True,
        "overall_quality": score,
        "needs_retake": score < 55.0,
        "resolution": {"width": int(w), "height": int(h)},
        "metrics": {
            "blur_laplacian": round(blur_var, 2),
            "glare_ratio": round(glare_ratio, 4),
            "contrast_std": round(contrast_std, 2),
            "skew_angle_deg": skew_deg,
            "edge_dark_ratio": round(edge_dark_ratio, 3),
            "compression_blockiness": blockiness,
        },
        "issues": issues,
        "recommendations": recommendations,
    }


def render_quality_preview_bytes(file_path: str, file_type: str = "", mode: str = "corrected") -> Tuple[Optional[bytes], str]:
    """
    Render PNG preview bytes of either original first page or non-destructive
    preprocessed image (deskew + contrast + denoise) without touching the original file.
    """
    bgr = _load_first_page_bgr(file_path, file_type, dpi=180)
    if bgr is None or bgr.size == 0:
        return None, "image/png"

    out_img = bgr
    if mode == "corrected":
        try:
            from ml.ocr.preprocessing import ImagePreprocessor
            pre = ImagePreprocessor()
            res = pre.preprocess(bgr)
            if res.processed_image is not None and res.processed_image.size > 0:
                out_img = res.processed_image
        except Exception as e:
            logger.debug("Fallback preview rendering: %s", e)

    ok, encoded = cv2.imencode(".png", out_img)
    if not ok:
        return None, "image/png"
    return encoded.tobytes(), "image/png"


def validate_document_fields(doc_type: str, fields: Dict[str, Any], raw_text: str = "") -> Dict[str, Any]:
    """
    Deterministic format and academic rule validation for extracted fields.
    Format validation NEVER implies legal or institutional authenticity.
    """
    checks: List[Dict[str, Any]] = []
    dt = (doc_type or "").lower()
    f = fields or {}

    def _add(field_name: str, status: str, detail: str, normalized: Optional[str] = None):
        checks.append({
            "field": field_name,
            "status": status,  # valid | warning | invalid | not_applicable
            "detail": detail,
            "normalized": normalized,
        })

    # 1. Aadhaar check
    aadhaar_raw = f.get("aadhaar_number")
    if dt == "aadhaar" or aadhaar_raw:
        val = str(aadhaar_raw or "")
        digits = re.sub(r"[\s-]", "", val)
        if re.fullmatch(r"\d{12}", digits):
            ok = verhoeff_validate(digits)
            masked = f"XXXX-XXXX-{digits[-4:]}"
            _add("aadhaar_number", "valid" if ok else "invalid",
                 "Verhoeff 12-digit checksum passed (format only)." if ok else "Failed Verhoeff 12-digit Aadhaar checksum.",
                 masked)
        elif re.fullmatch(r"[Xx\*]{4}[-\s]?[Xx\*]{4}[-\s]?\d{4}", val.strip()):
            _add("aadhaar_number", "valid", "Masked UIDAI format validated (last 4 digits preserved for privacy).", val.strip().upper())
        elif aadhaar_raw:
            _add("aadhaar_number", "warning", "Aadhaar pattern partial or ambiguous.", val)

    # 2. PAN check
    pan_raw = f.get("pan_number")
    if dt == "pan" or pan_raw:
        p = str(pan_raw or "").strip().upper()
        if re.fullmatch(r"[A-Z]{3}[ABCFGHLJPT][A-Z]\d{4}[A-Z]", p):
            _add("pan_number", "valid", "Income Tax PAN 10-character alphanumeric structure valid (format only).", p)
        elif pan_raw:
            _add("pan_number", "invalid", "Does not match standard 10-character PAN structure (e.g., ABCDE1234F).", p)

    # 3. Email & Phone normalization
    email_val = f.get("email")
    if email_val:
        em = str(email_val).strip().lower()
        ok = bool(re.fullmatch(r"[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}", em))
        _add("email", "valid" if ok else "warning", "Valid email syntax." if ok else "Unusual email format.", em)

    phone_val = f.get("phone") or f.get("mobile")
    if phone_val:
        digits = re.sub(r"\D", "", str(phone_val))
        if len(digits) == 12 and digits.startswith("91"):
            digits = digits[2:]
        if re.fullmatch(r"[6-9]\d{9}", digits):
            _add("phone", "valid", "Valid 10-digit Indian mobile number.", f"+91-{digits}")
        elif digits:
            _add("phone", "warning", "Phone digits captured (non-standard length).", str(phone_val))

    # 4. Date check
    date_val = f.get("issue_date") or f.get("declaration_date") or f.get("dob")
    if date_val and str(date_val).lower() not in ("not specified", "not detected", "none"):
        dv = str(date_val).strip()
        has_date = bool(re.search(r"(\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/\.]\d{1,2}[-/\.]\d{2,4}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2},?\s+\d{4})", dv, re.I))
        _add("date", "valid" if has_date else "warning", "Recognizable date format." if has_date else "Non-standard date string; verify manually.", dv)

    # 5. Academic CGPA / SGPA / Subject marks range validation
    for gpa_key in ("sgpa", "cgpa", "sgpa_cgpa"):
        gv = f.get(gpa_key)
        if gv is not None and str(gv).strip():
            m_num = re.search(r"(\d+(?:\.\d+)?)", str(gv))
            if m_num:
                num = float(m_num.group(1))
                if 0.0 <= num <= 10.0:
                    _add(gpa_key, "valid", f"{gpa_key.upper()} value {num} within 0–10 academic scale.", f"{num}")
                else:
                    _add(gpa_key, "invalid", f"{gpa_key.upper()} value {num} outside valid 0–10 scale.", f"{num}")

    subjects = f.get("subjects")
    if isinstance(subjects, list) and subjects:
        bad_marks = 0
        for s in subjects:
            if not isinstance(s, dict):
                continue
            try:
                tot = float(s["total_marks"]) if s.get("total_marks") is not None else None
                mx = float(s["max_marks"]) if s.get("max_marks") is not None else None
                if tot is not None and (tot < 0 or (mx is not None and tot > mx)):
                    bad_marks += 1
            except (TypeError, ValueError):
                continue
        _add(
            "subjects",
            "invalid" if bad_marks > 0 else "valid",
            f"{bad_marks} subject row(s) exceed maximum marks." if bad_marks else f"All {len(subjects)} extracted subject rows within valid mark bounds.",
            f"{len(subjects)} rows",
        )

    invalid_cnt = sum(1 for c in checks if c["status"] == "invalid")
    warning_cnt = sum(1 for c in checks if c["status"] == "warning")
    overall = "failed" if invalid_cnt > 0 else ("needs_review" if warning_cnt > 0 else ("passed" if checks else "unvalidated"))

    return {
        "overall_status": overall,
        "checks": checks,
        "invalid_count": invalid_cnt,
        "warning_count": warning_cnt,
        "authenticity_disclaimer": "Format and range validation checks syntax only and does not verify institutional authenticity.",
    }
