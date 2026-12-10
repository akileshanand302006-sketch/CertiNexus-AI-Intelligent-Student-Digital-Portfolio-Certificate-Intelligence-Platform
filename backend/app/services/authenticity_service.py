"""
CertiNexus AI — Multi-Layer Credential Authenticity & Document Forensics Service

Implements:
1. QR code & verification URL detection + SSRF-safe domain validation
2. Exact SHA-256 + Perceptual dHash/pHash duplicate candidate detection
3. PyMuPDF PDF structural/metadata forensic indicator checks

Non-negotiable principles:
- QR presence or reachable URL != independent credential verification.
- PDF metadata/font anomalies are informational indicators, NEVER proof of fraud.
- Legitimate re-uploads are flagged for review rather than silently blocked.
"""

from __future__ import annotations

import hashlib
import ipaddress
import logging
import os
import re
import socket
from typing import Any, Dict, List, Optional
from urllib.parse import urlparse

import cv2
import imagehash
import numpy as np
from PIL import Image

logger = logging.getLogger("certinexus.authenticity")

KNOWN_ISSUER_DOMAINS: Dict[str, str] = {
    "coursera.org": "Coursera",
    "www.coursera.org": "Coursera",
    "udemy.com": "Udemy",
    "ude.my": "Udemy",
    "edx.org": "edX",
    "courses.edx.org": "edX",
    "credly.com": "Credly",
    "www.credly.com": "Credly",
    "nptel.ac.in": "NPTEL / IIT",
    "archive.nptel.ac.in": "NPTEL / IIT",
    "swayam.gov.in": "SWAYAM",
    "digilocker.gov.in": "DigiLocker",
    "nad.digilocker.gov.in": "National Academic Depository (NAD)",
    "microsoft.com": "Microsoft Learn",
    "learn.microsoft.com": "Microsoft Learn",
    "aws.amazon.com": "AWS Training & Certification",
    "cloud.google.com": "Google Cloud",
    "hackerrank.com": "HackerRank",
    "www.hackerrank.com": "HackerRank",
    "kaggle.com": "Kaggle",
}


def compute_sha256(file_path: str) -> Optional[str]:
    if not file_path or not os.path.exists(file_path):
        return None
    h = hashlib.sha256()
    with open(file_path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def compute_perceptual_hash(file_path: str, file_type: str = "") -> Optional[str]:
    """Compute perceptual dHash for image or first page of PDF."""
    if not file_path or not os.path.exists(file_path):
        return None
    ext = os.path.splitext(file_path)[1].lower()
    mime = (file_type or "").lower()
    try:
        if mime == "application/pdf" or ext == ".pdf":
            import fitz
            doc = fitz.open(file_path)
            if len(doc) == 0:
                doc.close()
                return None
            pix = doc[0].get_pixmap(dpi=100)
            img_bytes = pix.tobytes("png")
            doc.close()
            arr = np.frombuffer(img_bytes, np.uint8)
            bgr = cv2.imdecode(arr, cv2.IMREAD_COLOR)
            if bgr is None:
                return None
            pil_img = Image.fromarray(cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB))
        else:
            pil_img = Image.open(file_path).convert("RGB")
        return str(imagehash.dhash(pil_img, hash_size=8))
    except Exception as e:
        logger.debug("Perceptual hash skipped for %s: %s", file_path, e)
        return None


def hamming_distance_hex(h1: Optional[str], h2: Optional[str]) -> Optional[int]:
    if not h1 or not h2:
        return None
    try:
        ih1 = imagehash.hex_to_hash(h1)
        ih2 = imagehash.hex_to_hash(h2)
        return int(ih1 - ih2)
    except Exception:
        return None


def validate_verification_url(url: str) -> Dict[str, Any]:
    """Validate URL format and enforce SSRF safety (reject private/loopback/local hosts)."""
    result: Dict[str, Any] = {
        "url": url,
        "valid_format": False,
        "safe_external": False,
        "domain": None,
        "known_issuer": None,
        "reason": None,
    }
    try:
        parsed = urlparse(url.strip())
        if parsed.scheme not in ("http", "https") or not parsed.netloc:
            result["reason"] = "Invalid HTTP(S) URL format"
            return result
        host = (parsed.hostname or "").lower()
        result["valid_format"] = True
        result["domain"] = host

        if host in ("localhost", "127.0.0.1", "::1") or host.endswith(".local"):
            result["reason"] = "Local/loopback host blocked"
            return result

        # Check literal IP
        try:
            ip = ipaddress.ip_address(host)
            if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved:
                result["reason"] = "Private or reserved IP blocked"
                return result
        except ValueError:
            pass

        result["safe_external"] = True
        for dom, issuer_name in KNOWN_ISSUER_DOMAINS.items():
            if host == dom or host.endswith(f".{dom}"):
                result["known_issuer"] = issuer_name
                break
        return result
    except Exception as e:
        result["reason"] = str(e)
        return result


def inspect_pdf_forensics(file_path: str) -> Dict[str, Any]:
    """
    Inspect PDF metadata, timestamps, fonts, embedded layers, and revision markers.
    Returns informational forensic indicators (never definitive fraud claims).
    """
    indicators: List[Dict[str, str]] = []
    info: Dict[str, Any] = {
        "is_pdf": False,
        "metadata": {},
        "page_count": 0,
        "unique_fonts_count": 0,
        "embedded_images_count": 0,
        "revision_markers_count": 0,
        "indicators": indicators,
        "disclaimer": (
            "Forensic indicators reflect PDF metadata and structural properties only. "
            "Anomalies may result from normal scanning, compression, or PDF export tools "
            "and do not constitute evidence of fraud."
        ),
    }
    if not file_path or not os.path.exists(file_path) or not file_path.lower().endswith(".pdf"):
        return info

    try:
        import fitz

        with open(file_path, "rb") as f:
            raw_bytes = f.read()
        eof_count = raw_bytes.count(b"%%EOF")
        info["revision_markers_count"] = eof_count

        doc = fitz.open(file_path)
        info["is_pdf"] = True
        info["page_count"] = len(doc)
        meta = doc.metadata or {}
        info["metadata"] = {
            "creator": meta.get("creator") or None,
            "producer": meta.get("producer") or None,
            "creation_date": meta.get("creationDate") or None,
            "mod_date": meta.get("modDate") or None,
        }

        fonts = set()
        img_count = 0
        text_pages = 0
        for page in doc:
            for fnt in page.get_fonts():
                if len(fnt) >= 4 and fnt[3]:
                    fonts.add(str(fnt[3]))
            imgs = page.get_images()
            img_count += len(imgs)
            if len(page.get_text("text").strip()) > 20:
                text_pages += 1

        doc.close()
        info["unique_fonts_count"] = len(fonts)
        info["embedded_images_count"] = img_count
        info["native_text_pages"] = text_pages

        producer_low = str(meta.get("producer") or "").lower()
        creator_low = str(meta.get("creator") or "").lower()
        editing_tools = ("photoshop", "gimp", "ilovepdf", "smallpdf", "foxit", "acrobat", "canva", "sejda")
        if any(t in producer_low or t in creator_low for t in editing_tools):
            indicators.append({
                "severity": "info",
                "code": "post_processing_tool_metadata",
                "message": f"Document metadata references tool '{meta.get('producer') or meta.get('creator')}'; may indicate PDF merging, compression, or editing.",
            })

        c_dt = meta.get("creationDate")
        m_dt = meta.get("modDate")
        if c_dt and m_dt and c_dt != m_dt:
            indicators.append({
                "severity": "info",
                "code": "timestamp_difference",
                "message": "PDF modification timestamp differs from creation timestamp.",
            })

        if eof_count > 1:
            indicators.append({
                "severity": "info",
                "code": "incremental_updates",
                "message": f"PDF contains {eof_count} incremental save markers (%%EOF).",
            })

        if len(fonts) > 12:
            indicators.append({
                "severity": "info",
                "code": "high_font_diversity",
                "message": f"Document uses {len(fonts)} distinct font descriptors across pages.",
            })

        if text_pages > 0 and img_count > 0:
            indicators.append({
                "severity": "info",
                "code": "hybrid_text_and_image_layers",
                "message": "Document mixes native vector text and embedded raster images (typical for logos, signatures, QR codes, or overlays).",
            })

    except Exception as e:
        indicators.append({
            "severity": "warning",
            "code": "pdf_inspection_error",
            "message": f"Partial forensic inspection error: {e}",
        })

    return info


def assess_document_authenticity(
    file_path: str,
    file_type: str = "",
    raw_text: str = "",
    document_layout: Any = None,
    existing_user_docs: Optional[List[Dict[str, Any]]] = None,
    check_url_live: bool = False,
) -> Dict[str, Any]:
    """
    Perform multi-layer authenticity, duplicate, QR/URL, and PDF forensic assessment.
    """
    sha256_hash = compute_sha256(file_path)
    phash = compute_perceptual_hash(file_path, file_type)

    # 1. Duplicate candidate checks (exact SHA-256 or perceptual dHash similarity)
    duplicate_candidates: List[Dict[str, Any]] = []
    for doc in (existing_user_docs or []):
        doc_sha = doc.get("sha256_hash")
        doc_phash = doc.get("perceptual_hash")
        if sha256_hash and doc_sha and sha256_hash == doc_sha:
            duplicate_candidates.append({
                "document_id": doc.get("id"),
                "title": doc.get("title"),
                "match_type": "exact_sha256",
                "hamming_distance": 0,
            })
        elif phash and doc_phash:
            dist = hamming_distance_hex(phash, doc_phash)
            if dist is not None and dist <= 6:
                duplicate_candidates.append({
                    "document_id": doc.get("id"),
                    "title": doc.get("title"),
                    "match_type": "perceptual_similarity",
                    "hamming_distance": dist,
                })

    # 2. QR Code & Verification URL detection
    qr_payloads: List[str] = []
    if document_layout is not None:
        for p in getattr(document_layout, "pages", []):
            for qr in getattr(p, "qr_codes", []):
                if qr.get("data"):
                    qr_payloads.append(str(qr["data"]))

    # Also check URLs embedded in OCR text
    url_matches = re.findall(r"https?://[^\s<>\"'\)\]]+", raw_text or "")
    candidate_urls = list(dict.fromkeys([u for u in qr_payloads if u.startswith("http")] + url_matches))

    verification_url_info = None
    verification_page_accessible = None
    if candidate_urls:
        # Prioritize URLs coming from QR codes or known verification domains
        prioritized = sorted(
            candidate_urls,
            key=lambda u: (
                any(d in u.lower() for d in KNOWN_ISSUER_DOMAINS),
                "verify" in u.lower() or "cert" in u.lower(),
                u in qr_payloads,
            ),
            reverse=True,
        )
        verification_url_info = validate_verification_url(prioritized[0])

        if check_url_live and verification_url_info.get("safe_external"):
            try:
                import httpx
                with httpx.Client(timeout=3.5, follow_redirects=False) as client:
                    resp = client.head(prioritized[0])
                    verification_page_accessible = 200 <= resp.status_code < 400
            except Exception:
                verification_page_accessible = False

    # 3. PDF Forensics
    pdf_forensics = inspect_pdf_forensics(file_path)

    # 4. Honest status hierarchy (never overclaim verification)
    qr_detected = len(qr_payloads) > 0
    url_extracted = verification_url_info is not None and verification_url_info.get("valid_format", False)
    issuer_identified = verification_url_info.get("known_issuer") if verification_url_info else None
    independently_verified = False  # Requires authoritative issuer API / cryptographic signature check

    if verification_page_accessible is True and issuer_identified:
        auth_status = "issuer_page_reachable"
    elif url_extracted:
        auth_status = "verification_url_extracted"
    elif qr_detected:
        auth_status = "qr_detected"
    else:
        auth_status = "unverified"

    return {
        "authenticity_status": auth_status,
        "qr_detected": qr_detected,
        "qr_payloads": qr_payloads,
        "verification_url_extracted": url_extracted,
        "verification_url": verification_url_info.get("url") if verification_url_info else None,
        "verification_url_validation": verification_url_info,
        "issuer_identified": issuer_identified,
        "verification_page_accessible": verification_page_accessible,
        "independently_verified": independently_verified,
        "sha256_hash": sha256_hash,
        "perceptual_hash": phash,
        "duplicate_candidates": duplicate_candidates,
        "has_duplicates": len(duplicate_candidates) > 0,
        "pdf_forensics": pdf_forensics,
    }
