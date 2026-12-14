"""
CertiNexus AI — Unified Indian Document Structured Information Extractor

Extracts typed, schema-validated structured fields with PII masking for:
- Identity & Government: Aadhaar, PAN, Voter ID (EPIC), Driving Licence, Vehicle RC, Patta
- Academic & Educational: Marksheet / Transcript, Academic Timetable, Fee Receipt
- Financial: Bank Passbook
- Career: Resume / Curriculum Vitae
- Accredited Credentials: 11-category certificates

Zero-fabrication rule: If a field cannot be reliably detected from the document
content, return null / None with 0.0 confidence. Never return mock or placeholder
values like "Cardholder", "Candidate Profile", "Unknown", etc.
"""

import os
import re
from typing import Any, Dict, List, Optional, Tuple
from .schemas import (
    ExtractionSchemaRegistry,
    mask_aadhaar,
    mask_pan,
    mask_bank_account,
    mask_phone_number,
)
from .evidence_grounder import build_evidence_fields
from .table_marksheet_extractor import LayoutMarksheetExtractor
from .resume_extractor import LayoutResumeExtractor
from .gliner_extractor import GLiNEREntityExtractor


class IndianDocumentExtractor:
    """
    Extracts structured schema fields for Indian identity, academic,
    financial, career, and credential documents from layout + OCR text without fabrication.
    """

    def __init__(self, use_gliner: bool = False):
        self.registry = ExtractionSchemaRegistry()
        self.marksheet_extractor = LayoutMarksheetExtractor()
        self.resume_extractor = LayoutResumeExtractor()
        self.gliner = GLiNEREntityExtractor() if use_gliner else None

    def extract(
        self,
        text: str,
        document_type: str,
        filename: str = "",
        regions: Optional[List[Dict[str, Any]]] = None,
        document_layout: Any = None,
    ) -> Dict[str, Any]:
        """
        Extract structured fields for the given document_type.
        Returns a dictionary containing field values, evidence_fields,
        confidence scores, provenance, and warnings.
        """
        if not text:
            text = ""

        doc_type = (document_type or "unknown").lower().strip()
        self._current_layout = document_layout

        extractor_map = {
            "aadhaar": self._extract_aadhaar,
            "pan": self._extract_pan,
            "voter_id": self._extract_voter_id,
            "voter": self._extract_voter_id,
            "driving_licence": self._extract_driving_licence,
            "vehicle_rc": self._extract_vehicle_rc,
            "vehicle_registration_certificate": self._extract_vehicle_rc,
            "marksheet": self._extract_marksheet,
            "academic_marksheet": self._extract_marksheet,
            "semester_result": self._extract_marksheet,
            "transcript": self._extract_marksheet,
            "timetable": self._extract_timetable,
            "fee_receipt": self._extract_fee_receipt,
            "passbook": self._extract_passbook,
            "bank_passbook_document": self._extract_passbook,
            "patta": self._extract_patta,
            "property_patta_document": self._extract_patta,
            "income_certificate": self._extract_income_certificate,
            "other_administrative_document": self._extract_administrative,
            "resume": self._extract_resume,
            "internship_certificate": self._extract_internship_experience,
            "experience_certificate": self._extract_internship_experience,
            "certificate": self._extract_certificate,
            "course_certificate": self._extract_certificate,
            "degree_certificate": self._extract_certificate,
            "diploma_certificate": self._extract_certificate,
            "workshop_certificate": self._extract_certificate,
            "seminar_conference_certificate": self._extract_certificate,
            "hackathon_certificate": self._extract_certificate,
            "achievement_participation_certificate": self._extract_certificate,
            "unknown": self._extract_generic,
        }

        handler = extractor_map.get(doc_type, self._extract_generic)
        extracted_data = handler(text, filename, regions)

        # Vision + OpenBharatOCR enrichment for Indian ID/KYC images when file_path is available
        img_path = getattr(document_layout, "file_path", None) if document_layout is not None else None
        if (
            img_path
            and doc_type in (
                "aadhaar", "pan", "driving_licence", "voter_id", "voter",
                "vehicle_rc", "vehicle_registration_certificate", "other_administrative_document",
            )
            and str(img_path).lower().endswith((".png", ".jpg", ".jpeg", ".webp", ".bmp"))
            and os.path.isfile(str(img_path))
        ):
            try:
                from ml.extraction.indian_id_vision import get_indian_id_vision_pipeline

                vis = get_indian_id_vision_pipeline().extract_fields_from_image(str(img_path), doc_type)
                f_cur = extracted_data.setdefault("fields", {})
                c_cur = extracted_data.setdefault("confidences", {})
                p_cur = extracted_data.setdefault("provenance", {})
                for fk, fv in (vis.get("fields") or {}).items():
                    if fv is None:
                        continue
                    v_conf = float((vis.get("confidences") or {}).get(fk, 0.85))
                    if f_cur.get(fk) is None or v_conf > float(c_cur.get(fk, 0.0)):
                        f_cur[fk] = fv
                        c_cur[fk] = v_conf
                        if fk in (vis.get("provenance") or {}):
                            p_cur[fk] = vis["provenance"][fk]
                if vis.get("boxes"):
                    extracted_data["vision_boxes"] = vis["boxes"]
                    p_cur["vision_pipeline"] = f"YOLO+OpenBharatOCR ({len(vis['boxes'])} regions)"
            except Exception:
                pass

        fields = extracted_data.get("fields", {})
        provenance = extracted_data.get("provenance", {})
        confidences = extracted_data.get("confidences", {})

        evidence_fields = build_evidence_fields(
            fields=fields,
            confidences=confidences,
            provenance=provenance,
            document_layout=document_layout,
            extraction_method=extracted_data.get("extraction_method", "layout_aware_extraction"),
        )

        return {
            "document_type": doc_type,
            "fields": fields,
            "evidence_fields": evidence_fields,
            "confidences": confidences,
            "provenance": provenance,
            "warnings": extracted_data.get("warnings", []),
            "raw_text_length": len(text),
        }

    # =========================================================================
    # 1. Aadhaar Extractor
    # =========================================================================
    def _extract_aadhaar(self, text: str, filename: str, regions: Optional[List]) -> Dict[str, Any]:
        fields: Dict[str, Any] = {}
        confidences: Dict[str, float] = {}
        provenance: Dict[str, str] = {}
        warnings: List[str] = []

        lines = [l.strip() for l in text.splitlines() if l.strip()]

        # Helper to score name candidates
        def score_name_candidate(raw: str) -> Tuple[Optional[str], float]:
            if any(ch.isdigit() or ch in "':;\"`~@#$%^*()+=/\\<>{}" for ch in raw):
                return None, 0.0
            clean = re.sub(r'[^A-Za-z\s._]', '', raw).strip()
            if not clean:
                return None, 0.0
            clean = re.sub(r'^([A-Z])_([A-Z])', r'\1. \2', clean)
            clean = re.sub(r'^([A-Z])([A-Z][a-z]+)$', r'\1. \2', clean)
            clean = re.sub(r'\s+', ' ', clean)
            cand_lower = clean.lower()

            noise = [
                'government', 'india', 'authority', 'uidai', 'male', 'female', 'dob',
                'address', 'proof', 'aadhaar', 'card', 'valid', 'state', 'district',
                'pin', 'street', 'mobile', 'help', 'enrollment', 'enrolment', 'vid',
                'not of', 'citizenship', 'download', 'services', 'regulations', 'information'
            ]
            if any(k in cand_lower for k in noise):
                return None, 0.0

            words = clean.split()
            if not (1 <= len(words) <= 4) or len(clean) < 3:
                return None, 0.0

            if len(words) == 1 and raw.isupper() and len(clean) <= 4:
                return None, 0.0
            if len(words) == 1 and len(clean) < 5:
                return None, 0.0

            vowels = len(re.findall(r'[aeiou]', cand_lower))
            total_chars = max(len(re.findall(r'[a-z]', cand_lower)), 1)
            vowel_ratio = vowels / total_chars
            if vowel_ratio < 0.22 or vowel_ratio > 0.65:
                return None, 0.0

            # Reject repetitive chars or long consonant clusters
            if re.search(r'(.)\1{2,}', cand_lower):
                return None, 0.0
            if re.search(r'[bcdfghjklmnpqrstvwxyz]{4,}', cand_lower):
                return None, 0.0

            score = 1.0
            if re.match(r'^[A-Z](\.|\s)[A-Z][a-z]+', clean):
                score += 4.0
            if len(words) >= 2:
                score += 3.0
            if raw.istitle() or any(w.istitle() for w in raw.split()):
                score += 2.0

            main_token = max(words, key=len).lower()
            token_occurrences = len(re.findall(rf'\b{re.escape(main_token)}\b', text.lower()))
            if token_occurrences >= 2:
                score += 6.0

            return clean.title(), score

        # 1. Aadhaar UID: 12 digits (often spaced as 4 4 4)
        uid_match = re.search(r"\b(\d{4}\s\d{4}\s\d{4})\b", text)
        if not uid_match:
            uid_match = re.search(r"\b(\d{12})\b", text)

        if uid_match:
            raw_uid = uid_match.group(1).replace(" ", "")
            fields["aadhaar_number"] = mask_aadhaar(raw_uid)
            confidences["aadhaar_number"] = 0.98
            provenance["aadhaar_number"] = uid_match.group(0)
        else:
            fields["aadhaar_number"] = None
            confidences["aadhaar_number"] = 0.0
            warnings.append("Aadhaar 12-digit UID not detected")

        # 2. Date / Year of Birth
        dob_match = re.search(
            r"(?:DOB|D\.O\.B|MALDOB|FEMDOB|Date\s*of\s*Birth|பிறந்த\s*தேதி|जन्म\s*तारीख|जन्म\s*तिथि)\s*[:\s-]?\s*(?:\n|\r|\s)*([0-3]?\d[/-][0-1]?\d[/-]\d{4})",
            text,
            re.IGNORECASE,
        )
        if not dob_match:
            dob_match = re.search(
                r"(?:Year\s*of\s*Birth|जन्म\s*का\s*साल|YOB)\s*[:\s-]?\s*(\d{4})",
                text,
                re.IGNORECASE,
            )

        if dob_match:
            fields["dob"] = dob_match.group(1).strip()
            confidences["dob"] = 0.95
            provenance["dob"] = dob_match.group(0)
        else:
            gen_date = re.search(r"\b([0-3]?\d[/-][0-1]?\d[/-](?:19\d\d|20\d\d))\b", text)
            if gen_date:
                fields["dob"] = gen_date.group(1)
                confidences["dob"] = 0.75
                provenance["dob"] = gen_date.group(0)
            else:
                fields["dob"] = None
                confidences["dob"] = 0.0

        # 3. Gender (Handles MALE, FEMALE, MALDOB, FEMDOB, Oi MAL, Tamil ஆண்/பெண்)
        gender_match = re.search(
            r"\b(Male|Female|Transgender|ஆண்|பெண்|पुरुष|महिला)\b|MALDOB|FEMDOB|Oi\s*MAL|Oi\s*FEM",
            text,
            re.IGNORECASE,
        )
        if gender_match:
            raw_g = gender_match.group(0).upper()
            val = "Female" if ("FEM" in raw_g or "பெண்" in raw_g or "महिला" in raw_g) else "Male"
            fields["gender"] = val
            confidences["gender"] = 0.96
            provenance["gender"] = gender_match.group(0)
        else:
            fields["gender"] = None
            confidences["gender"] = 0.0

        # 4. Recipient Name: Multi-Anchor Resolution & Cross-Agreement
        candidates_bottom = []
        for i, l in enumerate(lines):
            if any(k in l.lower() for k in ['maldob', 'femdob', 'dob:']) and 'not of citizenship' not in l.lower():
                for cand_line in lines[max(0, i - 8):i]:
                    c_name, s = score_name_candidate(cand_line)
                    if c_name:
                        candidates_bottom.append((c_name, s))

        candidates_top = []
        for i, l in enumerate(lines):
            if re.search(r'\b(?:S[/I|!10]O|C[/I|!10]O|D[/I|!10]O|W[/I|!10]O|Father)\b\s*[:\s-]', l, re.IGNORECASE):
                for cand_line in lines[max(0, i - 10):i]:
                    c_name, s = score_name_candidate(cand_line)
                    if c_name:
                        candidates_top.append((c_name, s))

        # Explicit Name / To label fallback (supports bilingual "Name / ... \nFull Name")
        name_label_match = re.search(
            r"(?<!Father's\s)\b(?:Name|To|श्री|பெயர்|பெறுநர்)\b(?:\s*/[^\n:]{0,15})?\s*[:\-]\s*(?:\r?\n\s*)?([A-Za-z][A-Za-z.\s]{2,45})(?:\n|DOB|D\.O\.B|MALDOB|Date\s*of\s*Birth|S/O|SIO|C/O|D/O|W/O|Enrolment|$)",
            text,
            re.IGNORECASE,
        )
        candidates_label = []
        if name_label_match:
            c_name, s = score_name_candidate(name_label_match.group(1).strip())
            if c_name:
                candidates_label.append((c_name, s + 3.0))

        # Combine and rank with cross-agreement bonus
        all_cands: Dict[str, float] = {}
        for c_name, s in candidates_bottom:
            all_cands[c_name] = all_cands.get(c_name, 0.0) + s
        for c_name, s in candidates_top:
            matched_existing = False
            for existing in list(all_cands.keys()):
                if c_name.split()[-1].lower() in existing.lower() or existing.split()[-1].lower() in c_name.lower():
                    all_cands[existing] += s + 6.0
                    matched_existing = True
                    break
            if not matched_existing:
                all_cands[c_name] = all_cands.get(c_name, 0.0) + s
        for c_name, s in candidates_label:
            all_cands[c_name] = all_cands.get(c_name, 0.0) + s

        resolved_name = None
        if all_cands:
            best_cand, best_score = max(all_cands.items(), key=lambda x: x[1])
            if best_score >= 2.0:
                resolved_name = best_cand

        if resolved_name:
            fields["recipient_name"] = resolved_name
            confidences["recipient_name"] = 0.96
            provenance["recipient_name"] = resolved_name
        else:
            fields["recipient_name"] = None
            confidences["recipient_name"] = 0.0

        # 5. Guardian Name (Handles S/O, SIO, C/O, CIO, D/O, W/O, Father, Tamil த/பெ, க/பெ)
        guardian_match = re.search(
            r"\b(?:S[/I|!10]O|C[/I|!10]O|D[/I|!10]O|W[/I|!10]O|Care\s*of|Father|Father's\s*Name|த/பெ|க/பெ)\b\s*[:\s-]?\s*([A-Za-z\s]+?)(?:;|,|\n|\d|Address|$)",
            text,
            re.IGNORECASE,
        )
        guardian_cand = guardian_match.group(1).strip().title() if guardian_match else None
        if not guardian_cand or len(guardian_cand) < 3:
            guardian_match2 = re.search(r"(?:Address|sddresur)?\s*[:\s-]?\s*([A-Za-z\s]+?);\s*\d+[/,-]", text, re.IGNORECASE)
            if guardian_match2:
                guardian_cand = guardian_match2.group(1).strip().title()

        if guardian_cand and len(guardian_cand) >= 3 and not any(k in guardian_cand.lower() for k in ['address', 'government', 'india', 'road', 'street']):
            fields["guardian_name"] = guardian_cand
            confidences["guardian_name"] = 0.92
            provenance["guardian_name"] = guardian_cand
        else:
            fields["guardian_name"] = None
            confidences["guardian_name"] = 0.0

        # 6. Mobile Number
        mob_match = re.search(r"(?:Mobile|Mob|Phone|செல்)\s*[:\s-]?\s*([6-9]\d{9})\b", text, re.IGNORECASE)
        if mob_match:
            fields["mobile"] = mask_phone_number(mob_match.group(1))
            confidences["mobile"] = 0.92
            provenance["mobile"] = mob_match.group(0)
        else:
            fields["mobile"] = None
            confidences["mobile"] = 0.0

        # 7. Virtual ID (VID) & Enrolment Number
        vid_match = re.search(r"\bVID\s*[:\s-]?\s*(\d{4}\s\d{4}\s\d{4}\s\d{4})\b", text, re.IGNORECASE)
        fields["vid"] = vid_match.group(1).strip() if vid_match else None
        confidences["vid"] = 0.95 if vid_match else 0.0

        enrol_match = re.search(r"(?:Enrolment|Enrollment|பதிவு\s*எண்)\s*No\.?\s*[:\s-]+\s*([0-9/_-]+)", text, re.IGNORECASE)
        fields["enrolment_no"] = enrol_match.group(1).strip() if enrol_match else None
        confidences["enrolment_no"] = 0.95 if enrol_match else 0.0

        # 8. Residential Address (Excludes disclaimer text and reconstructs clean address)
        door_no = None
        for l in lines:
            m_door = re.search(r'\b(\d{1,4}[/-]\d{1,4}[A-Za-z]?)\b', l)
            if m_door and not re.search(r'\d{2}[/-]\d{2}[/-]\d{4}', l):
                door_no = m_door.group(1)
                break

        addr_parts = []
        if door_no:
            addr_parts.append(door_no)

        seen_terms = set()
        for l in lines:
            l_clean = re.sub(r'^[^\w\s/]+', '', l).strip('; ,')
            if any(k in l_clean.lower() for k in ['street', 'nagar', 'vtc', 'po:', 'sub dist', 'district', 'dist:', 'state:', 'tamil nadu', 'pin code', '641603']):
                if not any(noise in l_clean.lower() for noise in ['should be', 'alter every', 'proof of', 'not of', 'avail ol', 'validity', 'identity']):
                    c = re.sub(r'^[A-Za-z]+;\s*', '', l_clean)
                    c = re.sub(r'^\d+[/,-]\d+,\s*', '', c)
                    c = re.sub(r'[^\w\s:,-]', '', c).strip(' ,;')
                    if c and c.lower() not in seen_terms and len(c) > 3 and not re.search(r'^\d+$', c):
                        seen_terms.add(c.lower())
                        addr_parts.append(c)

        if addr_parts:
            # Deduplicate substrings
            deduped = []
            for p in addr_parts:
                if not any(p.lower() != o.lower() and p.lower() in o.lower() for o in addr_parts):
                    if p not in deduped:
                        deduped.append(p)
            fields["address"] = ", ".join(deduped)
            confidences["address"] = 0.90
        else:
            fields["address"] = None
            confidences["address"] = 0.0

        # 9. Issuing Authority
        if any(k in text.lower() for k in ["uidai", "unique identification", "government of india", "भारत सरकार"]):
            fields["issuing_authority"] = "Unique Identification Authority of India (UIDAI)"
            confidences["issuing_authority"] = 0.99
        else:
            fields["issuing_authority"] = None
            confidences["issuing_authority"] = 0.0

        return {
            "fields": fields,
            "confidences": confidences,
            "provenance": provenance,
            "warnings": warnings,
        }

    # =========================================================================
    # 2. PAN Card Extractor
    # =========================================================================
    def _extract_pan(self, text: str, filename: str, regions: Optional[List]) -> Dict[str, Any]:
        fields: Dict[str, Any] = {}
        confidences: Dict[str, float] = {}
        provenance: Dict[str, str] = {}
        warnings: List[str] = []

        lines = [l.strip() for l in text.splitlines() if l.strip()]

        # 1. PAN Number: 5 uppercase letters + 4 digits + 1 letter
        pan_match = re.search(r"\b([A-Z]{5}[0-9]{4}[A-Z])\b", text.upper())
        if pan_match:
            raw_pan = pan_match.group(1)
            fields["pan_number"] = mask_pan(raw_pan)
            confidences["pan_number"] = 0.99
            provenance["pan_number"] = pan_match.group(0)
        else:
            fields["pan_number"] = None
            confidences["pan_number"] = 0.0
            warnings.append("Standard 10-character PAN alphanumeric structure not detected")

        # 2. DOB / Date of Incorporation
        dob_match = re.search(
            r"\b([0-3]?\d[/-][0-1]?\d[/-](?:19\d\d|20\d\d))\b",
            text,
        )
        if dob_match:
            fields["dob"] = dob_match.group(1)
            confidences["dob"] = 0.92
            provenance["dob"] = dob_match.group(0)
        else:
            fields["dob"] = None
            confidences["dob"] = 0.0

        # 3. Father's Name
        father_match = re.search(
            r"(?:Father['’]?s\s*Name|पिता\s*का\s*नाम)(?:\s*/[^\n:]{0,15})?\s*[:\-]?\s*(?:\r?\n\s*)?([A-Za-z][A-Za-z.\s]{2,45})(?:\n|DOB|D\.O\.B|Date|$)",
            text,
            re.IGNORECASE,
        )
        if father_match:
            f_cand = father_match.group(1).strip()
            if len(f_cand) >= 2 and not any(k in f_cand.lower() for k in ["income tax", "department", "govt", "india"]):
                fields["guardian_name"] = f_cand.title()
                confidences["guardian_name"] = 0.88
                provenance["guardian_name"] = father_match.group(0)
            else:
                fields["guardian_name"] = None
                confidences["guardian_name"] = 0.0
        else:
            fields["guardian_name"] = None
            confidences["guardian_name"] = 0.0

        # 4. Cardholder Name (supports bilingual "Name / ... \nFULL NAME")
        name_found = None
        # Explicit name label match avoiding Father's Name / Husband's Name
        name_label_match = re.search(
            r"(?<!Father's\s)(?<!Father’s\s)\b(?:Cardholder\s*Name|Name|नाम)\b(?:\s*/[^\n:]{0,15})?\s*[:\-]?\s*(?:\r?\n\s*|\s+)([A-Za-z][A-Za-z\s.]{2,45})(?:\n|Father|Father['’]?s\s*Name|पिता|DOB|Date|Permanent|$)",
            text,
            re.IGNORECASE,
        )
        if name_label_match:
            cand = re.sub(r"[^A-Za-z.\s]", " ", name_label_match.group(1)).strip()
            cand = re.sub(r"\s+", " ", cand)
            if 2 <= len(cand.split()) <= 4 and not any(k in cand.lower() for k in ["income tax", "department", "govt", "india", "permanent", "name"]):
                name_found = cand

        if not name_found:
            for line in lines:
                if any(ch.isdigit() or ch in "/:()" for ch in line):
                    continue
                if any(k in line.lower() for k in ["income tax", "department", "govt", "india", "permanent", "account", "name", "father", "date", "signature"]):
                    continue
                words = line.split()
                if 2 <= len(words) <= 4:
                    name_found = line
                    break

        if name_found:
            fields["recipient_name"] = name_found.strip().title()
            confidences["recipient_name"] = 0.85
            provenance["recipient_name"] = name_found
        else:
            fields["recipient_name"] = None
            confidences["recipient_name"] = 0.0

        if any(k in text.lower() for k in ["income tax", "permanent account number", "govt. of india", "आयकर विभाग"]):
            fields["issuing_authority"] = "Income Tax Department, Government of India"
            confidences["issuing_authority"] = 0.99
        else:
            fields["issuing_authority"] = None
            confidences["issuing_authority"] = 0.0

        return {
            "fields": fields,
            "confidences": confidences,
            "provenance": provenance,
            "warnings": warnings,
        }

    # =========================================================================
    # 2B. Voter ID (EPIC) Extractor
    # =========================================================================
    def _extract_voter_id(self, text: str, filename: str, regions: Optional[List]) -> Dict[str, Any]:
        fields: Dict[str, Any] = {}
        confidences: Dict[str, float] = {}
        provenance: Dict[str, str] = {}
        warnings: List[str] = []

        lines = [l.strip() for l in text.splitlines() if l.strip()]

        # 1. EPIC Number (3 letters + 7 digits, handling OCR O/0 confusion cleanly)
        epic_match = re.search(r"\b([A-Z]{3}[0-9O]{1}[0-9]{6})\b", text.upper())
        if not epic_match:
            epic_match = re.search(r"\b([A-Z]{2,3}[/ -]?[0-9]{7,8})\b", text.upper())

        if epic_match:
            raw_ep = epic_match.group(1).replace(" ", "").replace("-", "").replace("/", "")
            if len(raw_ep) == 10 and raw_ep[3] == "O":
                raw_ep = raw_ep[:3] + "0" + raw_ep[4:]
            fields["epic_number"] = raw_ep
            confidences["epic_number"] = 0.97
            provenance["epic_number"] = epic_match.group(0)
        else:
            fields["epic_number"] = None
            confidences["epic_number"] = 0.0
            warnings.append("Voter EPIC identity number not detected")

        # 2. Voter / Elector Name (exclude Father's/Husband's/Guardian's Name and handle bilingual "/")
        name_match = re.search(
            r"(?<!Father's\s)(?<!Father’s\s)(?<!Husband's\s)(?<!Husband’s\s)(?<!Guardian's\s)\b(?:Elector['’]?s\s*Name|Voter\s*Name|Name|பெயர்)\b(?:\s*/[^\n:]{0,18})?\s*[:\-]\s*(?:\r?\n\s*)?([A-Za-z][A-Za-z.\s]{2,45})(?:\n|Father|Husband|Guardian|DOB|Age|Gender|Sex|$)",
            text,
            re.IGNORECASE,
        )
        if name_match:
            cand = re.sub(r"[^A-Za-z.\s]", " ", name_match.group(1)).strip()
            cand = re.sub(r"\s+", " ", cand)
            if 1 <= len(cand.split()) <= 4 and not any(k in cand.lower() for k in ["election", "commission", "india", "name"]):
                fields["voter_name"] = cand.title()
                fields["recipient_name"] = cand.title()
                confidences["voter_name"] = 0.92
                confidences["recipient_name"] = 0.92
                provenance["voter_name"] = name_match.group(0)
            else:
                fields["voter_name"] = None
                fields["recipient_name"] = None
                confidences["voter_name"] = 0.0
                confidences["recipient_name"] = 0.0
        else:
            fields["voter_name"] = None
            fields["recipient_name"] = None
            confidences["voter_name"] = 0.0
            confidences["recipient_name"] = 0.0

        # 3. Father's / Husband's / Guardian's Name
        guardian_match = re.search(
            r"(?:Father['’]?s\s*Name|Husband['’]?s\s*Name|Guardian['’]?s\s*Name|தந்தை\s*பெயர்)\s*[:\s-]?\s*([A-Za-z\s]+?)(?:\n|DOB|Age|Gender|Sex|Address|$)",
            text,
            re.IGNORECASE,
        )
        if guardian_match:
            g_cand = guardian_match.group(1).strip()
            if 1 <= len(g_cand.split()) <= 4 and not any(k in g_cand.lower() for k in ["election", "commission", "india"]):
                fields["guardian_name"] = g_cand.title()
                confidences["guardian_name"] = 0.88
                provenance["guardian_name"] = guardian_match.group(0)
            else:
                fields["guardian_name"] = None
                confidences["guardian_name"] = 0.0
        else:
            fields["guardian_name"] = None
            confidences["guardian_name"] = 0.0

        # 4. Gender
        gender_match = re.search(r"\b(Male|Female|Transgender|ஆண்|பெண்)\b", text, re.IGNORECASE)
        if gender_match:
            g = gender_match.group(1).capitalize()
            if g in ["ஆண்"]: g = "Male"
            elif g in ["பெண்"]: g = "Female"
            fields["gender"] = g
            confidences["gender"] = 0.95
        else:
            fields["gender"] = None
            confidences["gender"] = 0.0

        # 5. DOB / Age
        dob_match = re.search(r"\b([0-3]?\d[/-][0-1]?\d[/-](?:19\d\d|20\d\d))\b", text)
        age_match = re.search(r"(?:Age|வயது)\s*[:\s-]?\s*(\d{1,3})", text, re.IGNORECASE)
        if dob_match:
            fields["dob"] = dob_match.group(1)
            confidences["dob"] = 0.92
        elif age_match:
            fields["dob"] = f"Age: {age_match.group(1)}"
            confidences["dob"] = 0.80
        else:
            fields["dob"] = None
            confidences["dob"] = 0.0

        # 6. State / District
        for st in ["Tamil Nadu", "Kerala", "Karnataka", "Maharashtra", "Delhi", "Uttar Pradesh", "West Bengal", "Gujarat", "Andhra Pradesh", "Telangana"]:
            if re.search(rf"\b{st}\b", text, re.IGNORECASE):
                fields["state"] = st
                confidences["state"] = 0.92
                break
        else:
            fields["state"] = None
            confidences["state"] = 0.0

        if any(k in text.lower() for k in ["election commission", "elector photo", "தேர்தல் ஆணையம்", "eci"]):
            fields["issuing_authority"] = "Election Commission of India"
            confidences["issuing_authority"] = 0.98
        else:
            fields["issuing_authority"] = None
            confidences["issuing_authority"] = 0.0

        return {
            "fields": fields,
            "confidences": confidences,
            "provenance": provenance,
            "warnings": warnings,
        }

    # =========================================================================
    # 3. Driving Licence Extractor
    # =========================================================================
    def _extract_driving_licence(self, text: str, filename: str, regions: Optional[List]) -> Dict[str, Any]:
        fields: Dict[str, Any] = {}
        confidences: Dict[str, float] = {}
        provenance: Dict[str, str] = {}
        warnings: List[str] = []

        dl_match = re.search(r"\b([A-Z]{2}[- ]?\d{2}[- ]?(?:19|20)\d{2}\s?\d{7})\b", text)
        if not dl_match:
            dl_match = re.search(r"\b([A-Z]{2}[- ]?\d{13,15})\b", text)

        if dl_match:
            raw_dl = dl_match.group(1)
            clean = re.sub(r"\s+", "", raw_dl)
            fields["dl_number"] = f"{clean[:4]}****{clean[-4:]}" if len(clean) >= 8 else clean
            confidences["dl_number"] = 0.95
            provenance["dl_number"] = dl_match.group(0)
        else:
            fields["dl_number"] = None
            confidences["dl_number"] = 0.0
            warnings.append("Driving Licence number not detected")

        # Name
        name_match = re.search(r"(?:Name|Holder\s*Name)\s*[:\s-]?\s*([A-Za-z\s]+?)(?:\n|S/D/W|DOB|$)", text, re.IGNORECASE)
        if name_match:
            cand = name_match.group(1).strip()
            if 1 <= len(cand.split()) <= 4:
                fields["recipient_name"] = cand.title()
                confidences["recipient_name"] = 0.85
            else:
                fields["recipient_name"] = None
                confidences["recipient_name"] = 0.0
        else:
            fields["recipient_name"] = None
            confidences["recipient_name"] = 0.0

        # Vehicle Classes (MCWG, LMV, etc.)
        classes = []
        for cls in ["MCWG", "LMV", "MCWOG", "HMV", "3W-CAB", "TRANS"]:
            if re.search(rf"\b{cls}\b", text):
                classes.append(cls)
        fields["vehicle_classes"] = classes if classes else None
        confidences["vehicle_classes"] = 0.9 if classes else 0.0

        val_match = re.search(r"(?:Valid\s*Till|Validity|Expiry)\s*[:\s-]?\s*([0-3]?\d[/-][0-1]?\d[/-]\d{4})", text, re.IGNORECASE)
        fields["validity_date"] = val_match.group(1) if val_match else None
        confidences["validity_date"] = 0.9 if val_match else 0.0

        if any(k in text.lower() for k in ["licensing authority", "transport department", "motor vehicles"]):
            fields["issuing_rto"] = "Licensing Authority, Transport Department"
            confidences["issuing_rto"] = 0.95
        else:
            fields["issuing_rto"] = None
            confidences["issuing_rto"] = 0.0

        return {
            "fields": fields,
            "confidences": confidences,
            "provenance": provenance,
            "warnings": warnings,
        }

    # =========================================================================
    # 4. Vehicle RC Extractor
    # =========================================================================
    def _extract_vehicle_rc(self, text: str, filename: str, regions: Optional[List]) -> Dict[str, Any]:
        fields: Dict[str, Any] = {}
        confidences: Dict[str, float] = {}
        provenance: Dict[str, str] = {}
        warnings: List[str] = []

        reg_match = re.search(r"\b([A-Z]{2}[ -]?\d{1,2}[ -]?[A-Z]{1,3}[ -]?\d{4})\b", text.upper())
        if reg_match:
            fields["registration_number"] = reg_match.group(1).replace(" ", "")
            confidences["registration_number"] = 0.97
            provenance["registration_number"] = reg_match.group(0)
        else:
            fields["registration_number"] = None
            confidences["registration_number"] = 0.0
            warnings.append("Vehicle registration number not detected")

        owner_match = re.search(r"(?:Owner\s*Name|Name)\s*[:\s-]?\s*([A-Za-z\s]+?)(?:\n|S/O|W/O|Chassis|$)", text, re.IGNORECASE)
        if owner_match:
            cand = owner_match.group(1).strip()
            if 1 <= len(cand.split()) <= 4:
                fields["owner_name"] = cand.title()
                confidences["owner_name"] = 0.85
            else:
                fields["owner_name"] = None
                confidences["owner_name"] = 0.0
        else:
            fields["owner_name"] = None
            confidences["owner_name"] = 0.0

        maker_match = re.search(
            r"\b(Maruti|Hyundai|Tata|Mahindra|Honda|Toyota|Kia|Bajaj|Hero|TVS|Yamaha|Royal\s*Enfield|Volkswagen|Ford)\b(?:\s+[A-Za-z0-9]+)?",
            text,
            re.IGNORECASE,
        )
        if maker_match:
            fields["maker_model"] = maker_match.group(0).title()
            confidences["maker_model"] = 0.88
        else:
            fields["maker_model"] = None
            confidences["maker_model"] = 0.0

        fuel_match = re.search(r"\b(PETROL|DIESEL|CNG|ELECTRIC|HYBRID)\b", text, re.IGNORECASE)
        if fuel_match:
            fields["fuel_type"] = fuel_match.group(1).upper()
            confidences["fuel_type"] = 0.9
        else:
            fields["fuel_type"] = None
            confidences["fuel_type"] = 0.0

        if any(k in text.lower() for k in ["motor vehicles", "registration certificate", "morth", "form 23"]):
            fields["issuing_authority"] = "Ministry of Road Transport and Highways (MoRTH)"
            confidences["issuing_authority"] = 0.95
        else:
            fields["issuing_authority"] = None
            confidences["issuing_authority"] = 0.0

        return {
            "fields": fields,
            "confidences": confidences,
            "provenance": provenance,
            "warnings": warnings,
        }

    # =========================================================================
    # 5. Marksheet / Academic Transcript Extractor (Layout & Table-Aware)
    # =========================================================================
    def _extract_marksheet(self, text: str, filename: str, regions: Optional[List]) -> Dict[str, Any]:
        res = self.marksheet_extractor.extract(
            text=text,
            document_layout=getattr(self, "_current_layout", None),
            filename=filename,
        )
        res["extraction_method"] = "layout_table_marksheet"
        return res

    # =========================================================================
    # 6. Academic Timetable Extractor
    # =========================================================================
    def _extract_timetable(self, text: str, filename: str, regions: Optional[List]) -> Dict[str, Any]:
        fields: Dict[str, Any] = {}
        confidences: Dict[str, float] = {}
        provenance: Dict[str, str] = {}
        warnings: List[str] = []

        inst_match = re.search(r"\b([A-Za-z\s]+(?:University|College|Institute|Department))\b", text, re.IGNORECASE)
        fields["institution"] = inst_match.group(1).strip().title() if inst_match else None
        confidences["institution"] = 0.85 if inst_match else 0.0

        sem_match = re.search(r"\b(?:Semester|Sem)\s*[:\-]?\s*([IVX1-8]+)\b", text, re.IGNORECASE)
        fields["semester"] = sem_match.group(1) if sem_match else None
        confidences["semester"] = 0.85 if sem_match else 0.0

        course_match = re.search(r"(?:Course|Programme|Branch)\s*[:\-]\s*([A-Za-z0-9\s.&\-]{3,60})", text, re.IGNORECASE)
        fields["course"] = course_match.group(1).strip() if course_match else None
        confidences["course"] = 0.82 if course_match else 0.0

        exam_type_m = re.search(r"\b(End\s*Semester|Mid\s*Semester|Internal|Practical|Lab|Regular)\s*(?:Exam|Examination|Timetable)?\b", text, re.IGNORECASE)
        fields["examination_type"] = exam_type_m.group(0).strip() if exam_type_m else None
        confidences["examination_type"] = 0.80 if exam_type_m else 0.0

        slots: List[Dict[str, Any]] = []
        layout = getattr(self, "_current_layout", None)
        tables = getattr(layout, "all_tables", []) if layout is not None else []
        for tbl in tables:
            headers = [h.lower() for h in (tbl.headers if hasattr(tbl, "headers") else tbl.get("headers", []))]
            rows = tbl.rows if hasattr(tbl, "rows") else tbl.get("rows", [])
            for row in rows:
                if any(str(c).strip() for c in row):
                    slot_obj = {
                        "date": row[0] if len(row) > 0 else None,
                        "time": row[1] if len(row) > 1 else None,
                        "subject_code": row[2] if len(row) > 2 else None,
                        "subject": row[3] if len(row) > 3 else (row[-1] if row else None),
                        "venue_room": row[4] if len(row) > 4 else None,
                    }
                    slots.append(slot_obj)

        if not slots:
            for line in [l.strip() for l in text.splitlines() if l.strip()]:
                if any(day in line.upper() for day in ["MON", "TUE", "WED", "THU", "FRI", "SAT"]) or re.search(r"\d{1,2}[:.]\d{2}", line):
                    dt_m = re.search(r"\b(\d{1,2}[/-]\d{1,2}[/-]20\d{2})\b", line)
                    tm_m = re.search(r"\b(\d{1,2}[:.]\d{2}\s*(?:AM|PM)?(?:\s*[-–]\s*\d{1,2}[:.]\d{2}\s*(?:AM|PM)?)?)\b", line, re.IGNORECASE)
                    code_m = re.search(r"\b([0-9]{2}[A-Z]{2,4}[0-9]{2,4}|[A-Z]{2,4}[0-9]{3,4})\b", line)
                    slots.append({
                        "date": dt_m.group(1) if dt_m else None,
                        "time": tm_m.group(1) if tm_m else None,
                        "subject_code": code_m.group(1) if code_m else None,
                        "subject": line,
                        "venue_room": None,
                    })

        fields["schedule_slots"] = slots[:25]
        confidences["schedule_slots"] = 0.85 if slots else 0.0

        return {
            "fields": fields,
            "confidences": confidences,
            "provenance": provenance,
            "warnings": warnings,
        }

    # =========================================================================
    # 7. Fee Receipt Extractor
    # =========================================================================
    def _extract_fee_receipt(self, text: str, filename: str, regions: Optional[List]) -> Dict[str, Any]:
        fields: Dict[str, Any] = {}
        confidences: Dict[str, float] = {}
        provenance: Dict[str, str] = {}
        warnings: List[str] = []

        rcpt_match = re.search(r"(?:Receipt\s*No\.?|Voucher\s*No\.?|Challan\s*No\.?)\s*[:\s-]?\s*([A-Za-z0-9/_-]+)", text, re.IGNORECASE)
        fields["receipt_number"] = rcpt_match.group(1).strip() if rcpt_match else None
        confidences["receipt_number"] = 0.9 if rcpt_match else 0.0

        amt_match = re.search(r"(?:Rs\.?|INR|Amount\s*Paid|Total\s*Paid|Amount)\s*[:\s-]?\s*([0-9,]+(?:\.[0-9]{2})?)", text, re.IGNORECASE)
        fields["amount_paid"] = f"INR {amt_match.group(1)}" if amt_match else None
        confidences["amount_paid"] = 0.92 if amt_match else 0.0

        date_match = re.search(r"\b([0-3]?\d[/-][0-1]?\d[/-](?:19\d\d|20\d\d))\b", text)
        fields["payment_date"] = date_match.group(1) if date_match else None
        confidences["payment_date"] = 0.88 if date_match else 0.0

        name_match = re.search(r"(?:Student\s*Name|Name|Received\s*From)\s*[:\s-]?\s*([A-Za-z\s]+?)(?:\n|Roll|Amount|$)", text, re.IGNORECASE)
        fields["student_name"] = name_match.group(1).strip().title() if name_match else None
        confidences["student_name"] = 0.85 if name_match else 0.0

        inst_m = re.search(r"\b([A-Za-z\s.&]+?(?:University|Institute|College|School))\b", text, re.IGNORECASE)
        fields["institution"] = inst_m.group(1).strip().title() if inst_m else None
        confidences["institution"] = 0.85 if inst_m else 0.0

        fee_type_m = re.search(r"(?:Fee\s*Type|Particulars|Towards)\s*[:\-]\s*([A-Za-z\s&]{3,60})", text, re.IGNORECASE)
        fields["fee_type"] = fee_type_m.group(1).strip() if fee_type_m else None
        confidences["fee_type"] = 0.80 if fee_type_m else 0.0

        mode_m = re.search(r"\b(UPI|NEFT|RTGS|IMPS|Net\s*Banking|Card|Cash|DD|Cheque)\b", text, re.IGNORECASE)
        fields["payment_method"] = mode_m.group(1).upper() if mode_m else None
        confidences["payment_method"] = 0.88 if mode_m else 0.0

        tx_m = re.search(r"(?:Transaction\s*(?:ID|Ref|Reference)|UTR|Ref\.?\s*No\.?)\s*[:\-]?\s*([A-Za-z0-9_-]{6,32})", text, re.IGNORECASE)
        if tx_m:
            raw_tx = tx_m.group(1)
            fields["transaction_reference"] = f"****{raw_tx[-4:]}" if len(raw_tx) > 6 else raw_tx
            confidences["transaction_reference"] = 0.88
        else:
            fields["transaction_reference"] = None
            confidences["transaction_reference"] = 0.0

        return {
            "fields": fields,
            "confidences": confidences,
            "provenance": provenance,
            "warnings": warnings,
        }

    # =========================================================================
    # 8. Bank Passbook Extractor
    # =========================================================================
    def _extract_passbook(self, text: str, filename: str, regions: Optional[List]) -> Dict[str, Any]:
        fields: Dict[str, Any] = {}
        confidences: Dict[str, float] = {}
        provenance: Dict[str, str] = {}
        warnings: List[str] = []

        bank_match = re.search(
            r"\b(State\s*Bank\s*of\s*India|HDFC\s*Bank|ICICI\s*Bank|Axis\s*Bank|Punjab\s*National\s*Bank|Canara\s*Bank|Bank\s*of\s*Baroda|Union\s*Bank)\b",
            text,
            re.IGNORECASE,
        )
        fields["bank_name"] = bank_match.group(0).title() if bank_match else None
        confidences["bank_name"] = 0.95 if bank_match else 0.0

        acc_match = re.search(r"(?:A/C|Account\s*No\.?)\s*[:\s-]?\s*(\d{9,18})", text, re.IGNORECASE)
        if acc_match:
            fields["account_number"] = mask_bank_account(acc_match.group(1))
            confidences["account_number"] = 0.96
            provenance["account_number"] = acc_match.group(0)
        else:
            fields["account_number"] = None
            confidences["account_number"] = 0.0

        ifsc_match = re.search(r"\b([A-Z]{4}0[A-Z0-9]{6})\b", text)
        fields["ifsc_code"] = ifsc_match.group(1) if ifsc_match else None
        confidences["ifsc_code"] = 0.95 if ifsc_match else 0.0

        name_match = re.search(r"(?:Account\s*Holder|Name)\s*[:\s-]?\s*([A-Za-z\s]+?)(?:\n|A/C|Account|$)", text, re.IGNORECASE)
        fields["account_holder"] = name_match.group(1).strip().title() if name_match else None
        confidences["account_holder"] = 0.85 if name_match else 0.0

        return {
            "fields": fields,
            "confidences": confidences,
            "provenance": provenance,
            "warnings": warnings,
        }

    # =========================================================================
    # 9. Patta / Land Record Extractor
    # =========================================================================
    def _extract_patta(self, text: str, filename: str, regions: Optional[List]) -> Dict[str, Any]:
        fields: Dict[str, Any] = {}
        confidences: Dict[str, float] = {}
        provenance: Dict[str, str] = {}
        warnings: List[str] = []

        patta_match = re.search(r"(?:Patta\s*No\.?|பட்டா\s*எண்)\s*[:\s-]?\s*([0-9]+)", text, re.IGNORECASE)
        fields["patta_number"] = patta_match.group(1) if patta_match else None
        confidences["patta_number"] = 0.9 if patta_match else 0.0

        survey_match = re.search(r"(?:Survey\s*No\.?|புல\s*எண்)\s*[:\s-]?\s*([0-9/A-Za-z]+)", text, re.IGNORECASE)
        fields["survey_number"] = survey_match.group(1) if survey_match else None
        confidences["survey_number"] = 0.9 if survey_match else 0.0

        owner_match = re.search(r"(?:Pattadar|Owner|உரிமையாளர்)\s*[:\s-]?\s*([A-Za-z\s]+?)(?:\n|Survey|$)", text, re.IGNORECASE)
        fields["owner_name"] = owner_match.group(1).strip().title() if owner_match else None
        confidences["owner_name"] = 0.85 if owner_match else 0.0

        return {
            "fields": fields,
            "confidences": confidences,
            "provenance": provenance,
            "warnings": warnings,
        }

    # =========================================================================
    # 10. Resume / CV Extractor (Layout-Aware + Optional GLiNER)
    # =========================================================================
    def _extract_resume(self, text: str, filename: str, regions: Optional[List]) -> Dict[str, Any]:
        res = self.resume_extractor.extract(
            text=text,
            document_layout=getattr(self, "_current_layout", None),
            filename=filename,
        )
        if self.gliner is not None:
            g_out = self.gliner.extract_entities(text, doc_family="resume")
            res["gliner_entities"] = g_out
        res["extraction_method"] = "layout_aware_resume"
        return res

    # =========================================================================
    # 10B. Internship & Experience Certificate Extractor
    # =========================================================================
    def _extract_internship_experience(self, text: str, filename: str, regions: Optional[List]) -> Dict[str, Any]:
        fields: Dict[str, Any] = {}
        confidences: Dict[str, float] = {}
        provenance: Dict[str, str] = {}
        warnings: List[str] = []

        # Candidate name
        m_name = re.search(
            r"(?:certify\s+that|awarded\s+to|this\s+is\s+to\s+certify\s+that)\s+(?:Mr\.|Ms\.|Mrs\.)?\s*([A-Za-z\s.]{2,50}?)(?:\s+(?:has|worked|completed|was|bearing|from|is|,|\n)|$)",
            text,
            re.IGNORECASE,
        )
        cand = m_name.group(1).strip().title() if m_name and 1 <= len(m_name.group(1).split()) <= 4 else None
        fields["candidate_name"] = cand
        fields["recipient_name"] = cand
        confidences["candidate_name"] = 0.90 if cand else 0.0

        # Organization
        m_org = re.search(
            r"(?:at|with|issued\s+by|organization|company)\s*[:\-]?\s*([A-Za-z0-9\s&.,\-]{3,70}?(?:Pvt\.?\s*Ltd\.?|Ltd\.?|Inc\.?|Technologies|Systems|Solutions|Labs|Corporation|University|Institute))",
            text,
            re.IGNORECASE,
        )
        org = m_org.group(1).strip(" ,.") if m_org else None
        fields["organization"] = org
        fields["issuer"] = org
        confidences["organization"] = 0.87 if org else 0.0

        # Department
        m_dept = re.search(r"(?:Department\s*of|in\s+the\s+department\s+of)\s+([A-Za-z\s&]{3,60}?)(?:\.|,|\n|from|$)", text, re.IGNORECASE)
        fields["department"] = m_dept.group(1).strip() if m_dept else None
        confidences["department"] = 0.82 if fields["department"] else 0.0

        # Role / Designation
        m_role = re.search(r"(?:as\s+(?:an?|the)\s+|Role\s*[:\-]\s*|Designation\s*[:\-]\s*)([A-Za-z\s/\-]{3,55}?)(?=\s+(?:from|for|in|at|during|with)|\.|,|\n|$)", text, re.IGNORECASE)
        fields["role_designation"] = m_role.group(1).strip() if m_role else None
        confidences["role_designation"] = 0.86 if fields["role_designation"] else 0.0

        fields["engagement_type"] = "internship" if "intern" in text.lower() else "employment"
        confidences["engagement_type"] = 0.90

        # Start / End dates & duration (never inferred from unrelated text)
        m_range = re.search(
            r"\bfrom\s+([0-3]?\d[/-][0-1]?\d[/-]\d{2,4}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},?\s+20\d{2})\s+(?:to|till|until)\s+([0-3]?\d[/-][0-1]?\d[/-]\d{2,4}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},?\s+20\d{2})",
            text,
            re.IGNORECASE,
        )
        fields["start_date"] = m_range.group(1).strip() if m_range else None
        fields["end_date"] = m_range.group(2).strip() if m_range else None
        confidences["start_date"] = 0.90 if fields["start_date"] else 0.0
        confidences["end_date"] = 0.90 if fields["end_date"] else 0.0

        m_dur = re.search(r"\b(\d+\s*(?:months?|weeks?|years?|days?))\b", text, re.IGNORECASE)
        fields["duration"] = m_dur.group(1) if m_dur else None
        confidences["duration"] = 0.88 if fields["duration"] else 0.0

        m_stip = re.search(r"(?:Stipend|Compensation)\s*[:\-]?\s*((?:Rs\.?|INR|₹)\s*[0-9,]+(?:/month)?)", text, re.IGNORECASE)
        fields["stipend"] = m_stip.group(1).strip() if m_stip else None
        confidences["stipend"] = 0.90 if fields["stipend"] else 0.0

        m_sup = re.search(r"(?:Supervisor|Mentor|Reporting\s*Manager|Guide)\s*[:\-]\s*([A-Za-z\s.]{3,50})", text, re.IGNORECASE)
        fields["supervisor"] = m_sup.group(1).strip() if m_sup else None
        confidences["supervisor"] = 0.82 if fields["supervisor"] else 0.0

        m_sig = re.search(r"(?:Authorized\s*Signatory|HR\s*Manager|Director|Signed\s*by)\s*[:\-]?\s*([A-Za-z\s.]{3,50})", text, re.IGNORECASE)
        fields["signatory"] = m_sig.group(1).strip() if m_sig else None
        confidences["signatory"] = 0.80 if fields["signatory"] else 0.0

        m_id = re.search(r"(?:Certificate\s*ID|Ref\.?\s*No\.?|Credential\s*ID)\s*[:\-]?\s*([A-Za-z0-9/_-]{4,30})", text, re.IGNORECASE)
        fields["certificate_id"] = m_id.group(1).strip() if m_id else None
        confidences["certificate_id"] = 0.90 if fields["certificate_id"] else 0.0

        m_idt = re.search(r"(?:Issue\s*Date|Date\s*of\s*Issue|Issued\s*on)\s*[:\-]?\s*([0-3]?\d[/-][0-1]?\d[/-]20\d{2})", text, re.IGNORECASE)
        fields["issue_date"] = m_idt.group(1) if m_idt else None
        confidences["issue_date"] = 0.88 if fields["issue_date"] else 0.0

        from ml.extraction.skills import SkillDatabase
        skill_db = SkillDatabase()
        fields["skills"] = [s.text for s in skill_db.extract_skills(text)]
        confidences["skills"] = 0.85 if fields["skills"] else 0.0

        fields["responsibilities"] = []
        fields["projects"] = []
        m_proj = re.search(r"(?:worked\s+on\s+(?:the\s+)?project|Project\s*[:\-])\s*([A-Za-z0-9\s\-:&]{4,80})", text, re.IGNORECASE)
        if m_proj:
            fields["projects"] = [m_proj.group(1).strip()]

        return {
            "fields": fields,
            "confidences": confidences,
            "provenance": provenance,
            "warnings": warnings,
        }

    # =========================================================================
    # 10C. Income & Administrative Extractors
    # =========================================================================
    def _extract_income_certificate(self, text: str, filename: str, regions: Optional[List]) -> Dict[str, Any]:
        fields: Dict[str, Any] = {}
        confidences: Dict[str, float] = {}
        m_name = re.search(r"(?:certify\s+that|Applicant\s*Name|Name)\s*[:\-]?\s*([A-Za-z\s.]{3,50})", text, re.IGNORECASE)
        fields["recipient_name"] = m_name.group(1).strip().title() if m_name else None
        confidences["recipient_name"] = 0.85 if fields["recipient_name"] else 0.0
        m_inc = re.search(r"(?:Annual\s*(?:Family\s*)?Income)\s*[:\-]?\s*((?:Rs\.?|INR|₹)\s*[0-9,]+)", text, re.IGNORECASE)
        fields["annual_income"] = m_inc.group(1).strip() if m_inc else None
        confidences["annual_income"] = 0.90 if fields["annual_income"] else 0.0
        m_cno = re.search(r"(?:Certificate\s*No\.?|Reference\s*No\.?)\s*[:\-]?\s*([A-Za-z0-9/_-]{5,30})", text, re.IGNORECASE)
        fields["certificate_number"] = f"****{m_cno.group(1)[-4:]}" if m_cno else None
        confidences["certificate_number"] = 0.88 if fields["certificate_number"] else 0.0
        fields["issuing_authority"] = "State Revenue Department" if "revenue" in text.lower() or "tahsildar" in text.lower() else None
        confidences["issuing_authority"] = 0.85 if fields["issuing_authority"] else 0.0
        return {"fields": fields, "confidences": confidences, "provenance": {}, "warnings": []}

    def _extract_administrative(self, text: str, filename: str, regions: Optional[List]) -> Dict[str, Any]:
        if re.search(r"\b(?:election\s*commission|elector|epic|voter)\b|[A-Z]{3}[0-9]{7}", text, re.IGNORECASE):
            return self._extract_voter_id(text, filename, regions)
        return self._extract_income_certificate(text, filename, regions)

    # =========================================================================
    # 11. Generic Certificate Extractor (Accredited Credentials)
    # =========================================================================
    def _extract_certificate(self, text: str, filename: str, regions: Optional[List]) -> Dict[str, Any]:
        fields: Dict[str, Any] = {}
        confidences: Dict[str, float] = {}
        provenance: Dict[str, str] = {}
        warnings: List[str] = []

        # Credential ID
        id_match = re.search(
            r"(?:Certificate\s*ID|Credential\s*ID|Verification\s*Code|Cert\s*No\.?)\s*[:\s-]?\s*([A-Za-z0-9/_-]+)",
            text,
            re.IGNORECASE,
        )
        if id_match:
            fields["credential_id"] = id_match.group(1).strip()
            confidences["credential_id"] = 0.95
        else:
            fields["credential_id"] = None
            confidences["credential_id"] = 0.0

        # Issue Date
        date_match = re.search(r"\b([0-3]?\d[/-][0-1]?\d[/-](?:19\d\d|20\d\d))\b", text)
        if date_match:
            fields["issue_date"] = date_match.group(1)
            confidences["issue_date"] = 0.90
        else:
            fields["issue_date"] = None
            confidences["issue_date"] = 0.0

        # Recipient Name from award clause
        name_match = re.search(
            r"(?:certify\s+that|awarded\s+to|presented\s+to|conferred\s+upon)\s+([A-Za-z\s]+?)(?:\s+has|\s+for|\s+of|,|\.|\n|$)",
            text,
            re.IGNORECASE,
        )
        if name_match:
            cand = name_match.group(1).strip()
            if 1 <= len(cand.split()) <= 4:
                fields["recipient_name"] = cand.title()
                confidences["recipient_name"] = 0.88
            else:
                fields["recipient_name"] = None
                confidences["recipient_name"] = 0.0
        else:
            fields["recipient_name"] = None
            confidences["recipient_name"] = 0.0

        # Issuing Organization
        org_match = re.search(
            r"(?:organized\s+by|conducted\s+by|issued\s+by|institution|university|academy)\s*[:\-]?\s*([A-Za-z\s]+?)(?:\.|\n|,|$)",
            text,
            re.IGNORECASE,
        )
        if org_match:
            fields["issuer"] = org_match.group(1).strip().title()
            confidences["issuer"] = 0.85
        else:
            fields["issuer"] = None
            confidences["issuer"] = 0.0

        fields["title"] = None
        confidences["title"] = 0.0

        return {
            "fields": fields,
            "confidences": confidences,
            "provenance": provenance,
            "warnings": warnings,
        }

    def _extract_generic(self, text: str, filename: str, regions: Optional[List]) -> Dict[str, Any]:
        return {
            "fields": {"document_text_length": len(text)},
            "confidences": {"document_text_length": 1.0},
            "provenance": {},
            "warnings": ["Unspecified schema format"],
        }
