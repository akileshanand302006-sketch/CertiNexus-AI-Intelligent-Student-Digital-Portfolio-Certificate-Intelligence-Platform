"""
CertiNexus AI — Certificate API

Handles upload, processing, CRUD, and AI classification.
"""

import asyncio
import json
import os
import sys
import uuid
from typing import Any, Dict, List, Optional
from datetime import datetime

from fastapi import APIRouter, BackgroundTasks, Depends, File, Header, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse, Response, StreamingResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.auth import get_current_user_dep
from app.database.connection import SessionLocal, get_db
from app.services.authenticity_service import assess_document_authenticity, validate_verification_url
from app.services.processing_queue import event_bus
from app.services.report_service import generate_document_report_docx, generate_document_report_pdf
from app.models.certificate import (
    Certificate,
    ExtractedEntity,
    ModelFeedback,
    OCRRegion,
    StudentSkill,
    UserCorrection,
)
from app.models.user import User
from app.schemas.schemas import (
    CertificateResponse,
    CertificateUpdate,
    CorrectionRequest,
    ExplanationResponse,
    ExtractionResponse,
    OCRDetailsResponse,
    ProcessingStatus,
)

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
for _p in [PROJECT_ROOT, os.path.join(PROJECT_ROOT, "backend")]:
    if _p not in sys.path:
        sys.path.insert(0, _p)

from app.services.entity_extractor import extract_certificate_entities
from app.repositories import (
    CertificateRepository,
    OCRRepository,
    EntityRepository,
    ClassificationRepository,
    CorrectionRepository,
    ProcessingJobRepository,
    SkillRepository,
)

router = APIRouter()

cert_repo = CertificateRepository()
ocr_repo = OCRRepository()
entity_repo = EntityRepository()
classification_repo = ClassificationRepository()
correction_repo = CorrectionRepository()
job_repo = ProcessingJobRepository()
skill_repo = SkillRepository()

ALLOWED_TYPES = {
    "application/pdf",
    "image/png",
    "image/jpeg",
    "image/webp",
    "image/tiff",
    "image/bmp",
    "text/plain",
    "text/csv",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.ms-excel",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "application/vnd.ms-powerpoint",
}
ALLOWED_EXTENSIONS = {
    ".pdf", ".png", ".jpg", ".jpeg", ".webp", ".tiff", ".tif", ".bmp",
    ".txt", ".csv", ".docx", ".doc", ".xlsx", ".xls", ".pptx", ".ppt"
}
MAX_FILE_SIZE = 15 * 1024 * 1024  # 15MB
MAX_PDF_PAGES = 50
UPLOAD_DIR = os.environ.get("STORAGE_PATH", os.path.join(PROJECT_ROOT, "backend", "storage", "uploads"))

_ocr_reader_cache = None
_layout_engine_cache = None


def _get_layout_engine():
    global _layout_engine_cache
    if _layout_engine_cache is None:
        from ml.ocr.layout_engine import HybridLayoutEngine
        _layout_engine_cache = HybridLayoutEngine()
    return _layout_engine_cache


def _validate_file_bytes(content: bytes, file_ext: str, content_type: str) -> None:
    """Validate file size, magic bytes, and PDF integrity/encryption/page limits."""
    if not content:
        raise HTTPException(400, "Uploaded file is empty")
    if len(content) > MAX_FILE_SIZE:
        raise HTTPException(400, "File too large (max 15MB)")

    if file_ext == ".pdf" or content_type == "application/pdf":
        if not content.lstrip()[:8].startswith(b"%PDF-"):
            raise HTTPException(400, "Invalid PDF signature")
        try:
            import fitz
            doc = fitz.open(stream=content, filetype="pdf")
            if doc.is_encrypted:
                doc.close()
                raise HTTPException(400, "Encrypted/password-protected PDFs are not supported")
            if len(doc) > MAX_PDF_PAGES:
                doc.close()
                raise HTTPException(400, f"PDF exceeds maximum page limit ({MAX_PDF_PAGES} pages)")
            doc.close()
        except HTTPException:
            raise
        except Exception:
            raise HTTPException(400, "Malformed or unreadable PDF file")
    elif file_ext == ".png" and not content.startswith(b"\x89PNG"):
        raise HTTPException(400, "Invalid PNG file signature")
    elif file_ext in (".jpg", ".jpeg") and not content.startswith(b"\xff\xd8\xff"):
        raise HTTPException(400, "Invalid JPEG file signature")
    elif file_ext in (".docx", ".xlsx", ".pptx") and not content.startswith(b"PK"):
        raise HTTPException(400, f"Invalid {file_ext.upper()} archive signature")


def _get_ocr_reader():
    global _ocr_reader_cache
    if _ocr_reader_cache is None:
        try:
            import easyocr
            _ocr_reader_cache = easyocr.Reader(['en'], gpu=False, verbose=False)
        except Exception as e:
            print(f"Could not initialize EasyOCR: {e}")
            return None
    return _ocr_reader_cache


def _run_process_in_new_session(cert_id: str) -> None:
    """Background worker entrypoint using an isolated SQLAlchemy session."""
    db = SessionLocal()
    try:
        cert = db.query(Certificate).filter(Certificate.id == cert_id).first()
        if cert:
            _process_certificate(cert, db)
    finally:
        db.close()


@router.post("/upload", response_model=CertificateResponse)
async def upload_certificate(
    file: UploadFile = File(...),
    async_mode: bool = Query(False, description="Process asynchronously and stream live SSE progress"),
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Upload a certificate or document for layout-aware AI processing."""
    file_ext = os.path.splitext(file.filename or "file")[1].lower()
    content_type = (file.content_type or "").lower()

    # Validate file type or extension
    if content_type not in ALLOWED_TYPES and file_ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(400, f"Unsupported file type: {file.content_type} ({file_ext})")

    # Read and validate file bytes
    content = await file.read()
    _validate_file_bytes(content, file_ext, content_type)

    # Save file securely outside DB
    os.makedirs(UPLOAD_DIR, exist_ok=True)
    file_ext = os.path.splitext(file.filename or "file")[1]
    file_id = str(uuid.uuid4())
    file_path = os.path.abspath(os.path.join(UPLOAD_DIR, f"{file_id}{file_ext}"))

    with open(file_path, "wb") as f:
        f.write(content)

    # Create default title from original filename
    base_title = os.path.splitext(file.filename or "Document")[0]
    clean_title = base_title.replace('_', ' ').replace('-', ' ').title()

    # Create certificate record
    cert = Certificate(
        user_id=user.id,
        title=clean_title,
        original_filename=file.filename,
        file_path=file_path,
        file_type=file.content_type,
        file_size=len(content),
        status="uploaded",
    )
    db.add(cert)
    db.commit()
    db.refresh(cert)

    event_bus.emit(cert.id, "upload_received", 5, "Upload received and stored securely")
    event_bus.emit(cert.id, "validating_file", 12, "File signature and limits validated")

    # Initialize MongoDB Atlas record & processing job
    try:
        job_repo.create_job(cert.id)
        cert_repo.create({
            "_id": cert.id,
            "id": cert.id,
            "user_id": user.id,
            "title": clean_title,
            "original_filename": file.filename,
            "file_path": file_path,
            "file_type": file.content_type,
            "file_size": len(content),
            "status": "uploaded",
        })
    except Exception as e:
        print(f"Notice: MongoDB Atlas initial cert persistence: {e}")

    if async_mode:
        asyncio.create_task(asyncio.to_thread(_run_process_in_new_session, cert.id))
        return cert




    # Synchronous mode (default for backwards compatibility with existing clients/tests)
    _process_certificate(cert, db)
    return cert





def _process_certificate(cert: Certificate, db: Session):
    """Process a document through the layout-aware Document AI pipeline and sync to DB."""
    import time
    import traceback

    start_time = time.time()

    try:
        # Step 1: Preprocessing, Layout Detection, OCR & Table Reconstruction
        cert.status = "ocr_processing"
        db.commit()
        try:
            job_repo.update_stage(cert.id, "ocr")
        except Exception:
            pass

        event_bus.emit(cert.id, "preprocessing_document", 22, "Preprocessing document (orientation, skew, contrast)")
        event_bus.emit(cert.id, "detecting_layout", 35, "Analyzing page layout blocks and columns")
        raw_text, ocr_engine, regions_data, quality_data, doc_layout = _run_ocr_pipeline_with_layout(cert.file_path, cert.file_type)
        event_bus.emit(cert.id, "extracting_text", 50, f"Extracted {len(raw_text or '')} characters via {ocr_engine}")
        table_cnt = len(doc_layout.all_tables) if doc_layout else 0
        event_bus.emit(cert.id, "reconstructing_tables", 62, f"Reconstructed {table_cnt} structured table(s)")

        cert.raw_ocr_text = raw_text
        cert.ocr_engine = ocr_engine
        cert.ocr_regions = regions_data
        cert.quality_score = quality_data
        db.commit()

        # Store OCRRegion rows in SQLite
        if regions_data:
            db.query(OCRRegion).filter(OCRRegion.certificate_id == cert.id).delete()
            for idx, r in enumerate(regions_data):
                reg = OCRRegion(
                    certificate_id=cert.id,
                    text=r.get("text", "")[:500],
                    confidence=r.get("confidence", 1.0),
                    bbox=r.get("bbox", []),
                    order_index=idx,
                )
                db.add(reg)

        # Step 2: Post-processing & NER
        cert.status = "extracting"
        db.commit()
        try:
            job_repo.update_stage(cert.id, "ner")
        except Exception:
            pass

        from ml.ocr.postprocessor import OCRPostProcessor
        postprocessor = OCRPostProcessor()
        postproc_result = postprocessor.process(raw_text)
        clean_text = postproc_result.cleaned_text or raw_text
        cert.clean_text = clean_text

        try:
            avg_conf = sum([float(r.get("confidence", 1.0)) for r in (regions_data or [])]) / max(len(regions_data or []), 1)
            ocr_repo.save_ocr_result({
                "certificate_id": cert.id,
                "detector": "LayoutEngine",
                "ocr_model": ocr_engine,
                "full_text": raw_text,
                "cleaned_text": clean_text,
                "average_confidence": avg_conf,
                "regions": regions_data or [],
                "quality_metrics": quality_data or {},
            })
        except Exception as e:
            print(f"Notice: MongoDB OCR persistence: {e}")

        # Duplicate text hash
        try:
            from ml.extraction.duplicate_detector import DuplicateDetector
            dup = DuplicateDetector()
            cert.duplicate_hash = dup.compute_text_hash(clean_text)
        except Exception as e:
            print(f"Duplicate hash notice: {e}")

        from ml.extraction.rule_ner import RuleBasedNER
        ner = RuleBasedNER()
        ner_result = ner.extract(clean_text)

        db.query(ExtractedEntity).filter(ExtractedEntity.certificate_id == cert.id).delete()
        for ent in ner_result.entities:
            ee = ExtractedEntity(
                certificate_id=cert.id,
                entity_type=ent.entity_type,
                text=ent.text,
                confidence=ent.confidence,
                source=ent.source,
                start_char=ent.start,
                end_char=ent.end,
                metadata_json=ent.metadata,
            )
            db.add(ee)

        try:
            entity_repo.save_entities(cert.id, [e.to_dict() for e in ner_result.entities])
        except Exception as e:
            print(f"Notice: MongoDB entity persistence: {e}")

        legacy_entities = extract_certificate_entities(raw_text, cert.original_filename or "")
        if legacy_entities.get("ai_summary"):
            cert.ai_summary = legacy_entities["ai_summary"]

        # Step 3: 24-Category Layout-Aware Document Classification
        cert.status = "classifying"
        db.commit()
        event_bus.emit(cert.id, "classifying_document", 72, "Classifying document across 24 taxonomy categories")
        try:
            job_repo.update_stage(cert.id, "classification")
        except Exception:
            pass

        from ml.classifiers.document_router import DocumentTypeRouter
        from ml.extraction.indian_doc_extractor import IndianDocumentExtractor

        doc_router = DocumentTypeRouter()
        route_info = doc_router.route(clean_text, cert.original_filename or "", document_layout=doc_layout)
        cert.document_type = route_info["document_type"]
        canonical_type = route_info.get("canonical_type", cert.document_type)
        clean_title = os.path.splitext(cert.original_filename or "Document")[0].replace('_', ' ').replace('-', ' ').title()

        text_for_extraction = (
            doc_layout.reading_order_text
            if doc_layout and getattr(doc_layout, "reading_order_text", None)
            else (raw_text if (raw_text and len(raw_text.strip()) > 10) else clean_text)
        )

        # Step 4: Schema-Constrained Extraction with Evidence Grounding
        event_bus.emit(cert.id, "extracting_structured_fields", 82, f"Extracting schema fields for {route_info['label']}")
        extractor = IndianDocumentExtractor()
        layout_pages_meta = [
            {
                "page_number": p.page_number,
                "width": p.width,
                "height": p.height,
                "engine_used": p.engine_used,
                "tables": [t.to_dict() for t in p.tables],
                "qr_codes": p.qr_codes,
            }
            for p in (doc_layout.pages if doc_layout else [])
        ]

        if canonical_type == "unknown":
            extracted_result = extractor.extract(text_for_extraction, "unknown", cert.original_filename or "", regions_data, document_layout=doc_layout)
            extracted_result["layout_pages"] = layout_pages_meta
            extracted_result["classification"] = route_info
            cert.ai_category = "Unknown / Needs Review"
            cert.category = "Unknown or Unsupported Document"
            cert.ai_confidence = route_info["confidence"]
            cert.ai_confidence_level = "low"
            cert.model_version = route_info.get("classifier_version", "CertiNexus-DocClassifier-v2.0")
            cert.extraction_data = extracted_result
            cert.status = "review_required"
            cert.is_reviewed = False
            cert.title = f"Unclassified Document — {clean_title}"
            cert.ai_summary = "Insufficient evidence for automatic classification. Preserved OCR and layout blocks for manual review."
            prediction = {
                "category": cert.category,
                "confidence": route_info["confidence"],
                "confidence_level": "low",
                "model": route_info.get("model_backend", "DocumentTypeRouter"),
                "model_version": cert.model_version,
                "important_terms": [],
                "all_probabilities": route_info.get("page_predictions", [{}])[0].get("top_candidates", []) if route_info.get("page_predictions") else [],
            }
            cert.ai_important_terms = []

        elif cert.document_type in [
            "aadhaar", "pan", "voter_id", "voter", "driving_licence", "vehicle_rc",
            "marksheet", "timetable", "fee_receipt", "passbook", "patta",
            "income_certificate", "other_administrative_document",
            "internship_certificate", "experience_certificate",
        ]:
            target_schema = canonical_type if canonical_type in ("internship_certificate", "experience_certificate", "income_certificate", "other_administrative_document") else cert.document_type
            extracted_result = extractor.extract(text_for_extraction, target_schema, cert.original_filename or "", regions_data, document_layout=doc_layout)
            extracted_result["layout_pages"] = layout_pages_meta
            extracted_result["classification"] = route_info
            fields = extracted_result.get("fields", {})

            cert.ai_category = route_info["label"]
            cert.category = route_info["label"]
            cert.ai_confidence = route_info["confidence"]
            cert.ai_confidence_level = "high" if route_info["confidence"] >= 0.90 else ("medium" if route_info["confidence"] >= 0.70 else "low")
            cert.model_version = route_info.get("classifier_version", "CertiNexus-DocAI-v2.0")
            cert.extraction_data = extracted_result
            cert.status = "completed" if not route_info["requires_review"] else "review_required"
            cert.is_reviewed = False

            cert.recipient_name = (
                fields.get("recipient_name")
                or fields.get("student_name")
                or fields.get("candidate_name")
                or fields.get("voter_name")
                or fields.get("owner_name")
                or fields.get("account_holder")
            )
            cert.organization = fields.get("institution") or fields.get("issuing_authority") or fields.get("bank_name") or fields.get("organization") or fields.get("issuer")
            if fields.get("institution"):
                cert.institution = fields["institution"]
            cert.issue_date = fields.get("issue_date") or fields.get("declaration_date") or (f"DOB: {fields['dob']}" if fields.get("dob") else None) or fields.get("payment_date")

            if cert.document_type == "marksheet":
                cert.event = fields.get("degree_program") or fields.get("degree_course") or route_info["label"]
                cert.certificate_id_extracted = fields.get("register_number") or fields.get("roll_number") or fields.get("certificate_id")
                cert.duration = fields.get("semester")
                cert.achievement_level = fields.get("sgpa_cgpa") or fields.get("result_status")
                if cert.event and cert.recipient_name:
                    cert.title = f"{cert.event} — {cert.recipient_name}"
                elif cert.recipient_name:
                    cert.title = f"Academic Marksheet — {cert.recipient_name}"
                else:
                    cert.title = f"Academic Marksheet — {clean_title}"
                cert.ai_summary = f"Structured marksheet extracted ({len(fields.get('subjects', []))} subject rows)."
            elif canonical_type in ("internship_certificate", "experience_certificate"):
                cert.event = fields.get("role_designation") or route_info["label"]
                cert.duration = fields.get("duration")
                cert.certificate_id_extracted = fields.get("certificate_id")
                cert.title = f"{route_info['label']} — {cert.organization or cert.recipient_name or clean_title}"
                cert.ai_summary = f"{route_info['label']} extracted with evidence provenance."
            else:
                cert.event = route_info["label"]
                cert.title = f"{route_info['label']} — {cert.recipient_name}" if cert.recipient_name else f"{route_info['label']} — {clean_title}"
                cert.ai_summary = f"{route_info['label']} extracted with PII masking and evidence provenance."

            prediction = {
                "category": route_info["label"],
                "confidence": route_info["confidence"],
                "confidence_level": cert.ai_confidence_level,
                "model": route_info.get("model_backend", "DocumentTypeRouter"),
                "model_version": cert.model_version,
                "important_terms": [{"term": k, "weight": float(v), "importance_pct": min(100.0, float(v) * 10.0)} for k, v in route_info.get("scores", {}).items() if v > 0],
                "all_probabilities": [{"category": route_info["label"], "probability": route_info["confidence"]}],
            }
            cert.ai_important_terms = prediction["important_terms"]

        elif cert.document_type == "resume":
            extracted_result = extractor.extract(text_for_extraction, "resume", cert.original_filename or "", regions_data, document_layout=doc_layout)
            extracted_result["layout_pages"] = layout_pages_meta
            extracted_result["classification"] = route_info
            fields = extracted_result.get("fields", {})

            cert.ai_category = "Resume / CV"
            cert.category = "Resume / CV"
            cert.ai_confidence = route_info["confidence"]
            cert.ai_confidence_level = "high" if route_info["confidence"] >= 0.90 else ("medium" if route_info["confidence"] >= 0.70 else "low")
            cert.model_version = route_info.get("classifier_version", "CertiNexus-DocAI-v2.0")
            cert.extraction_data = extracted_result
            cert.status = "completed" if not route_info["requires_review"] else "review_required"
            cert.is_reviewed = False

            if fields.get("full_name") or fields.get("candidate_name"):
                cert.recipient_name = fields.get("full_name") or fields.get("candidate_name")
            if fields.get("institution"):
                cert.organization = fields["institution"]
                cert.institution = fields["institution"]
            else:
                cert.organization = None

            if fields.get("education_degrees"):
                cert.event = f"{', '.join(fields['education_degrees'])} Profile"
            else:
                cert.event = "Student Portfolio & Skill Profile"
            if fields.get("cgpa"):
                cert.achievement_level = str(fields["cgpa"])

            cert.title = f"Resume — {cert.recipient_name}" if cert.recipient_name else f"Resume — {clean_title}"
            cert.ai_summary = f"Resume parsed across {len(fields.get('projects', []))} projects, {len(fields.get('education', []))} education entries, and {len(fields.get('technical_skills', []))} skills."

            # Synchronize confirmed/empty portfolio user fields safely
            owner = db.query(User).filter(User.id == cert.user_id).first()
            if owner:
                if not owner.full_name and cert.recipient_name:
                    owner.full_name = cert.recipient_name
                if not owner.institution and fields.get("institution"):
                    owner.institution = fields["institution"]
                if not owner.bio and fields.get("professional_summary"):
                    owner.bio = fields["professional_summary"]

            prediction = {
                "category": "Resume / CV",
                "confidence": route_info["confidence"],
                "confidence_level": cert.ai_confidence_level,
                "model": route_info.get("model_backend", "DocumentTypeRouter"),
                "model_version": cert.model_version,
                "important_terms": [{"term": "resume_layout", "weight": 1.0, "importance_pct": 95.0}],
                "all_probabilities": [{"category": "Resume / CV", "probability": route_info["confidence"]}],
            }
            cert.ai_important_terms = prediction["important_terms"]

        else:
            # Accredited Certificate — Run 11-category classifier + schema extractor
            from ml.inference.predictor import CertificateClassifier
            model_dir = os.path.join(PROJECT_ROOT, "ml", "models", "production")
            classifier = CertificateClassifier(model_dir=model_dir)
            classifier.load()
            prediction = classifier.predict(clean_text)

            cert.document_type = "certificate"
            cert.ai_category = prediction["category"]
            cert.category = prediction["category"]
            cert.ai_confidence = prediction["confidence"]
            cert.ai_confidence_level = prediction["confidence_level"]
            cert.ai_important_terms = prediction.get("important_terms", [])
            cert.model_version = prediction.get("model_version", "unknown")

            if cert.ai_confidence < 0.70 or route_info.get("requires_review"):
                cert.status = "review_required"
                cert.is_reviewed = False

        # Persist Classification to MongoDB Atlas
        try:
            classification_repo.save_classification({
                "certificate_id": cert.id,
                "category": cert.category,
                "confidence": cert.ai_confidence,
                "confidence_level": cert.ai_confidence_level,
                "model_name": prediction.get("model", "LinearSVC"),
                "model_version": cert.model_version,
                "important_terms": cert.ai_important_terms,
                "all_probabilities": prediction.get("all_probabilities", []),
                "top_3_predictions": [p for p in prediction.get("all_probabilities", [])[:3]],
            })
        except Exception as e:
            print(f"Notice: MongoDB classification persistence: {e}")

        # Category-specific field extraction for accredited certificates
        if cert.document_type == "certificate":
            try:
                job_repo.update_stage(cert.id, "metadata_extraction")
            except Exception:
                pass
            try:
                from ml.extraction.certificate_fields import CategoryFieldExtractor
                field_extractor = CategoryFieldExtractor()
                cat_fields = field_extractor.extract(text_for_extraction, category=cert.category, ner_result=ner_result)
                base_cert_ext = extractor.extract(text_for_extraction, "certificate", cert.original_filename or "", regions_data, document_layout=doc_layout)
                merged_fields = {**cat_fields.to_dict(), **{k: v for k, v in base_cert_ext.get("fields", {}).items() if v is not None}}
                cert.extraction_data = {
                    "fields": merged_fields,
                    "evidence_fields": base_cert_ext.get("evidence_fields", {}),
                    "structured_fields": cat_fields.to_dict(),
                    "completeness_score": cat_fields.completeness_score,
                    "entities": [e.to_dict() for e in ner_result.entities],
                    "layout_pages": layout_pages_meta,
                    "classification": route_info,
                }
                cert.recipient_name = cat_fields.holder_name or merged_fields.get("recipient_name") or legacy_entities.get("recipient_name")
                cert.organization = cat_fields.issuing_organization or merged_fields.get("issuer") or legacy_entities.get("organization")
                cert.issue_date = cat_fields.issue_date or merged_fields.get("issue_date") or legacy_entities.get("issue_date")
                cert.certificate_id_extracted = cat_fields.certificate_id or merged_fields.get("credential_id") or legacy_entities.get("certificate_id_extracted")
                cert.duration = cat_fields.duration or legacy_entities.get("duration")
                cert.event = cat_fields.event_name or legacy_entities.get("event")
            except Exception as e:
                print(f"Category extraction notice: {e}")
                cert.extraction_data = {
                    "structured_fields": {},
                    "completeness_score": 0.0,
                    "entities": [e.to_dict() for e in ner_result.entities],
                    "layout_pages": layout_pages_meta,
                    "classification": route_info,
                }

        # Step 5: Validation, Authenticity, QR & Duplicate Checks, PDF Forensics
        event_bus.emit(cert.id, "validating_results", 90, "Running QR, duplicate hash, and PDF forensic checks")
        other_docs = [
            {
                "id": d.id,
                "title": d.title,
                "sha256_hash": (d.extraction_data or {}).get("authenticity", {}).get("sha256_hash") if isinstance(d.extraction_data, dict) else None,
                "perceptual_hash": (d.extraction_data or {}).get("authenticity", {}).get("perceptual_hash") if isinstance(d.extraction_data, dict) else None,
            }
            for d in db.query(Certificate).filter(Certificate.user_id == cert.user_id, Certificate.id != cert.id).all()
        ]
        authenticity = assess_document_authenticity(
            file_path=cert.file_path,
            file_type=cert.file_type or "",
            raw_text=raw_text or "",
            document_layout=doc_layout,
            existing_user_docs=other_docs,
            check_url_live=False,
        )
        if isinstance(cert.extraction_data, dict):
            cert.extraction_data["authenticity"] = authenticity
            if route_info.get("is_mixed_document"):
                cert.extraction_data.setdefault("warnings", []).extend(route_info.get("mixed_page_alerts", []))
            if authenticity.get("has_duplicates"):
                cert.extraction_data.setdefault("warnings", []).append("Potential duplicate upload detected; flagged for user review.")

        # Build Explanation data
        pos_terms = [t for t in cert.ai_important_terms if t.get("weight", 0) > 0][:8]
        neg_terms = [t for t in cert.ai_important_terms if t.get("weight", 0) < 0][:5]
        all_probs = prediction.get("all_probabilities", [])
        alternatives = [p for p in all_probs if p.get("category") != cert.category][:3]
        cert.explanation_data = {
            "category": cert.category,
            "confidence": cert.ai_confidence,
            "confidence_level": cert.ai_confidence_level,
            "positive_terms": pos_terms,
            "negative_terms": neg_terms,
            "alternatives": alternatives,
            "explanation_text": f"Document classified as {cert.category} ({(cert.ai_confidence or 0):.1%} confidence).",
            "model_version": cert.model_version,
            "is_mixed_document": route_info.get("is_mixed_document", False),
            "page_predictions": route_info.get("page_predictions", []),
        }
        try:
            from ml.rvl_cdip.inference import RVLCDIPVisualClassifier
            resolved_visual = _resolve_existing_file_path(cert.file_path)
            rvl_clf = RVLCDIPVisualClassifier(root_dir=PROJECT_ROOT)
            if resolved_visual and rvl_clf.is_available():
                cert.explanation_data["rvl_cdip_visual"] = rvl_clf.predict(file_path=resolved_visual, top_k=3)
        except Exception:
            pass

        # Refine certificate title with extracted metadata
        is_non_cert = cert.document_type in [
            "aadhaar", "voter_id", "voter", "pan", "driving_licence",
            "vehicle_rc", "passbook", "patta", "fee_receipt", "timetable",
            "marksheet", "resume", "unknown", "income_certificate",
            "other_administrative_document", "internship_certificate", "experience_certificate",
        ]
        if not is_non_cert:
            if cert.event and cert.recipient_name:
                cert.title = f"{cert.event} — {cert.recipient_name}"
            elif cert.event and cert.organization:
                cert.title = f"{cert.event} — {cert.organization}"
            elif cert.event:
                cert.title = f"{cert.event} Certificate"
            elif cert.organization:
                cert.title = f"{cert.category} at {cert.organization}"

        # Step 6: Skill graph & portfolio synchronization
        event_bus.emit(cert.id, "saving_document", 95, "Saving structured extraction and evidence")
        cert.status = "analyzing"
        db.commit()

        event_bus.emit(cert.id, "updating_portfolio", 98, "Synchronizing skill graph and portfolio")
        is_identity_or_admin = cert.document_type in [
            "aadhaar", "voter_id", "voter", "pan", "driving_licence",
            "vehicle_rc", "passbook", "patta", "fee_receipt", "timetable",
            "income_certificate", "other_administrative_document", "unknown",
        ]

        if is_identity_or_admin:
            cert.extracted_skills = []
        else:
            from ml.extraction.skills import SkillDatabase
            skill_db = SkillDatabase()
            db_skills = [s.text for s in skill_db.extract_skills(clean_text)]
            extracted_skills = legacy_entities.get("extracted_skills", [])
            marksheet_skills = cert.extraction_data.get("fields", {}).get("technical_skills", []) if (cert.document_type == "marksheet" and isinstance(cert.extraction_data, dict)) else []
            resume_skills = cert.extraction_data.get("fields", {}).get("technical_skills", []) if (cert.document_type == "resume" and isinstance(cert.extraction_data, dict)) else []
            combined_skills = list(dict.fromkeys(db_skills + extracted_skills + marksheet_skills + resume_skills))
            cert.extracted_skills = combined_skills

            for skill_name in combined_skills:
                _update_student_skill(cert.user_id, skill_name, cert.id, db)
                try:
                    skill_repo.upsert_skill(cert.user_id, skill_name, cert.id)
                except Exception as e:
                    print(f"Notice: MongoDB skill persistence: {e}")

        processing_time = (time.time() - start_time) * 1000
        cert.processing_time_ms = processing_time
        needs_review = (
            route_info.get("requires_review", False)
            or canonical_type == "unknown"
            or (cert.ai_confidence or 0.0) < 0.70
            or authenticity.get("has_duplicates", False)
        )
        cert.status = "review_required" if needs_review else "completed"
        db.commit()

        event_bus.emit(
            cert.id,
            "review_required" if needs_review else "completed",
            100,
            "Manual review suggested for low-confidence or flagged items" if needs_review else "Processing complete",
            status=cert.status,
            extra={"document_type": cert.document_type, "category": cert.category},
        )

        # Update MongoDB Atlas certificate document & complete job
        try:
            job_repo.complete_job(cert.id)
            cert_repo.update(cert.id, {
                "title": cert.title,
                "category": cert.category,
                "document_type": cert.document_type,
                "recipient_name": cert.recipient_name,
                "organization": cert.organization,
                "institution": cert.institution,
                "event": cert.event,
                "issue_date": cert.issue_date,
                "duration": cert.duration,
                "certificate_id_extracted": cert.certificate_id_extracted,
                "achievement_level": cert.achievement_level,
                "ai_category": cert.ai_category,
                "ai_confidence": cert.ai_confidence,
                "ai_confidence_level": cert.ai_confidence_level,
                "ai_important_terms": cert.ai_important_terms,
                "status": cert.status,
                "processing_status": cert.status,
                "raw_ocr_text": cert.raw_ocr_text,
                "clean_text": cert.clean_text,
                "ocr_regions": cert.ocr_regions,
                "extracted_skills": cert.extracted_skills,
                "extraction_data": cert.extraction_data,
                "explanation_data": cert.explanation_data,
                "duplicate_hash": cert.duplicate_hash,
                "quality_score": cert.quality_score,
                "processing_time_ms": cert.processing_time_ms,
                "model_version": cert.model_version,
            })
        except Exception as e:
            print(f"Notice: MongoDB Atlas cert finalization: {e}")

    except Exception as e:
        traceback.print_exc()
        cert.status = "failed"
        db.commit()
        event_bus.emit(cert.id, "failed", 0, f"Processing failed: {e}", status="failed")
        try:
            job_repo.fail_job(cert.id, str(e))
        except Exception:
            pass
        print(f"Certificate processing failed: {e}")


def _resolve_existing_file_path(file_path: str) -> str:
    if file_path and os.path.exists(file_path):
        return file_path
    fname = os.path.basename(file_path or "")
    for base in [
        UPLOAD_DIR,
        os.path.join(PROJECT_ROOT, "storage", "uploads"),
        os.path.join(PROJECT_ROOT, "backend", "storage", "uploads"),
        PROJECT_ROOT,
        os.path.join(PROJECT_ROOT, "backend"),
    ]:
        cand = os.path.join(base, fname)
        if os.path.exists(cand):
            return cand
    return file_path


def _run_ocr_pipeline_with_layout(file_path: str, file_type: str):
    """Run unified HybridLayoutEngine and return `(text, engine, regions, quality, DocumentLayout)`."""
    resolved = _resolve_existing_file_path(file_path)
    try:
        ext = os.path.splitext(resolved)[1].lower()
        mime = (file_type or "").lower()
        engine = _get_layout_engine()
        doc_layout = engine.process_file(resolved, mime)
        regions = doc_layout.to_legacy_regions()
        engine_label = "+".join(doc_layout.engines_used)
        if ext == ".docx" and "python-docx" in engine_label:
            engine_label = "native-docx"
        quality = {
            "overall_quality": round(
                sum(float(p.quality_metrics.get("quality_score", 90.0)) for p in doc_layout.pages) / max(len(doc_layout.pages), 1),
                1,
            ),
            "page_count": doc_layout.page_count,
            "tables_detected": len(doc_layout.all_tables),
            "blocks_detected": len(doc_layout.all_blocks),
            "type": doc_layout.file_type,
        }
        return doc_layout.reading_order_text or doc_layout.full_text, engine_label, regions, quality, doc_layout
    except Exception as e:
        print(f"Layout OCR pipeline error: {e}")
        return f"[Text extraction error: {str(e)}]", "error", [], None, None


def _run_ocr_pipeline(file_path: str, file_type: str):
    """Backwards-compatible 4-tuple OCR helper for existing tests & callers."""
    text, engine, regions, quality, _ = _run_ocr_pipeline_with_layout(file_path, file_type)
    return text, engine, regions, quality


def _extract_skills(text: str) -> list:
    """Extract skills from certificate text using keyword matching."""
    SKILL_KEYWORDS = {
        "python": "Python", "java": "Java", "javascript": "JavaScript",
        "react": "React", "angular": "Angular", "node.js": "Node.js",
        "machine learning": "Machine Learning", "deep learning": "Deep Learning",
        "artificial intelligence": "Artificial Intelligence", "ai": "AI",
        "data science": "Data Science", "sql": "SQL", "nosql": "NoSQL",
        "cloud computing": "Cloud Computing", "aws": "AWS", "azure": "Azure",
        "docker": "Docker", "kubernetes": "Kubernetes", "devops": "DevOps",
        "cybersecurity": "Cybersecurity", "blockchain": "Blockchain",
        "flutter": "Flutter", "swift": "Swift", "kotlin": "Kotlin",
        "html": "HTML", "css": "CSS", "git": "Git",
        "agile": "Agile", "scrum": "Scrum", "project management": "Project Management",
        "leadership": "Leadership", "teamwork": "Teamwork",
        "communication": "Communication", "problem solving": "Problem Solving",
        "web development": "Web Development", "mobile development": "Mobile Development",
        "database": "Database", "networking": "Networking",
        "tensorflow": "TensorFlow", "pytorch": "PyTorch",
        "natural language processing": "NLP", "computer vision": "Computer Vision",
        "data analytics": "Data Analytics", "big data": "Big Data",
        "iot": "IoT", "internet of things": "IoT",
    }

    text_lower = text.lower()
    found_skills = []
    for keyword, skill_name in SKILL_KEYWORDS.items():
        if keyword in text_lower:
            if skill_name not in found_skills:
                found_skills.append(skill_name)

    return found_skills


def _update_student_skill(user_id: str, skill_name: str, cert_id: str, db: Session):
    """Update or create a student skill record."""
    existing = db.query(StudentSkill).filter(
        StudentSkill.user_id == user_id,
        StudentSkill.skill_name == skill_name,
    ).first()

    if existing:
        existing.occurrence_count += 1
        existing.last_detected = datetime.utcnow()
    else:
        skill = StudentSkill(
            user_id=user_id,
            skill_name=skill_name,
            source_certificate_id=cert_id,
        )
        db.add(skill)


@router.get("", response_model=list[CertificateResponse])
async def list_certificates(
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """List all certificates for the current user, synchronized with MongoDB Atlas."""
    certs = list(db.query(Certificate).filter(
        Certificate.user_id == user.id
    ).order_by(Certificate.created_at.desc()).all())

    try:
        mongo_certs = cert_repo.find_by_user(user.id)
        existing_ids = {c.id for c in certs}
        for m in mongo_certs:
            m_id = m.get("id") or str(m.get("_id"))
            if m_id and m_id not in existing_ids:
                new_c = Certificate(
                    id=m_id,
                    user_id=user.id,
                    title=m.get("title", ""),
                    original_filename=m.get("original_filename", ""),
                    file_path=m.get("file_path", ""),
                    file_type=m.get("file_type", ""),
                    file_size=m.get("file_size", 0),
                    category=m.get("category", ""),
                    document_type=m.get("document_type", "certificate"),
                    recipient_name=m.get("recipient_name", ""),
                    organization=m.get("organization", ""),
                    institution=m.get("institution", ""),
                    event=m.get("event", ""),
                    issue_date=m.get("issue_date", ""),
                    duration=m.get("duration", ""),
                    certificate_id_extracted=m.get("certificate_id_extracted", ""),
                    achievement_level=m.get("achievement_level", ""),
                    ai_category=m.get("ai_category", ""),
                    ai_confidence=m.get("ai_confidence", 0.0),
                    ai_confidence_level=m.get("ai_confidence_level", "medium"),
                    ai_important_terms=m.get("ai_important_terms", []),
                    status=m.get("status", "completed"),
                    is_reviewed=m.get("is_reviewed", False),
                    is_public=m.get("is_public", False),
                    raw_ocr_text=m.get("raw_ocr_text", ""),
                    clean_text=m.get("clean_text", ""),
                    ocr_regions=m.get("ocr_regions", []),
                    extracted_skills=m.get("extracted_skills") or m.get("skills", []),
                    extraction_data=m.get("extraction_data", {}),
                    explanation_data=m.get("explanation_data", {}),
                    duplicate_hash=m.get("duplicate_hash", ""),
                    quality_score=m.get("quality_score", {}),
                    processing_time_ms=m.get("processing_time_ms", 0.0),
                    model_version=m.get("model_version", "1.0.0"),
                )
                db.add(new_c)
                db.commit()
                db.refresh(new_c)
                certs.append(new_c)
                existing_ids.add(m_id)
    except Exception as e:
        print(f"Notice: MongoDB certs sync in list_certificates: {e}")

    return certs


@router.get("/{certificate_id}", response_model=CertificateResponse)
async def get_certificate(
    certificate_id: str,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Get a specific certificate."""
    cert = db.query(Certificate).filter(
        Certificate.id == certificate_id,
        Certificate.user_id == user.id,
    ).first()
    if not cert:
        # Check MongoDB Atlas fallback
        try:
            m = cert_repo.find_by_id(certificate_id)
            if m and (m.get("user_id") == user.id or m.get("is_public")):
                m_id = m.get("id") or str(m.get("_id"))
                new_c = Certificate(
                    id=m_id,
                    user_id=user.id,
                    title=m.get("title", ""),
                    original_filename=m.get("original_filename", ""),
                    file_path=m.get("file_path", ""),
                    file_type=m.get("file_type", ""),
                    file_size=m.get("file_size", 0),
                    category=m.get("category", ""),
                    document_type=m.get("document_type", "certificate"),
                    recipient_name=m.get("recipient_name", ""),
                    organization=m.get("organization", ""),
                    institution=m.get("institution", ""),
                    event=m.get("event", ""),
                    issue_date=m.get("issue_date", ""),
                    duration=m.get("duration", ""),
                    certificate_id_extracted=m.get("certificate_id_extracted", ""),
                    achievement_level=m.get("achievement_level", ""),
                    ai_category=m.get("ai_category", ""),
                    ai_confidence=m.get("ai_confidence", 0.0),
                    ai_confidence_level=m.get("ai_confidence_level", "medium"),
                    ai_important_terms=m.get("ai_important_terms", []),
                    status=m.get("status", "completed"),
                    is_reviewed=m.get("is_reviewed", False),
                    is_public=m.get("is_public", False),
                    raw_ocr_text=m.get("raw_ocr_text", ""),
                    clean_text=m.get("clean_text", ""),
                    ocr_regions=m.get("ocr_regions", []),
                    extracted_skills=m.get("extracted_skills") or m.get("skills", []),
                    extraction_data=m.get("extraction_data", {}),
                    explanation_data=m.get("explanation_data", {}),
                    duplicate_hash=m.get("duplicate_hash", ""),
                    quality_score=m.get("quality_score", {}),
                    processing_time_ms=m.get("processing_time_ms", 0.0),
                    model_version=m.get("model_version", "1.0.0"),
                )
                db.add(new_c)
                db.commit()
                db.refresh(new_c)
                return new_c
        except Exception:
            pass
        raise HTTPException(404, "Certificate not found")
    return cert





@router.patch("/{certificate_id}", response_model=CertificateResponse)
async def update_certificate(
    certificate_id: str,
    data: CertificateUpdate,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Update certificate details (human-in-the-loop correction)."""
    cert = db.query(Certificate).filter(
        Certificate.id == certificate_id,
        Certificate.user_id == user.id,
    ).first()
    if not cert:
        raise HTTPException(404, "Certificate not found")

    update_data = data.model_dump(exclude_unset=True)

    # Track category corrections for human-in-the-loop
    if "category" in update_data and update_data["category"] != cert.ai_category:
        feedback = ModelFeedback(
            certificate_id=cert.id,
            original_prediction=cert.ai_category,
            original_confidence=cert.ai_confidence,
            corrected_label=update_data["category"],
            model_version=cert.model_version,
        )
        db.add(feedback)
        cert.is_correction = True

    for field, value in update_data.items():
        setattr(cert, field, value)

    db.commit()
    db.refresh(cert)

    # Sync to MongoDB Atlas
    try:
        cert_repo.update(cert.id, update_data)
    except Exception as e:
        print(f"Notice: MongoDB cert update: {e}")

    return cert





@router.delete("/{certificate_id}")
async def delete_certificate(
    certificate_id: str,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Delete a certificate."""
    cert = db.query(Certificate).filter(
        Certificate.id == certificate_id,
        Certificate.user_id == user.id,
    ).first()
    if not cert:
        raise HTTPException(404, "Certificate not found")

    # Delete file
    if cert.file_path and os.path.exists(cert.file_path):
        os.remove(cert.file_path)

    db.delete(cert)
    db.commit()

    # Cascade delete in MongoDB Atlas
    try:
        cert_repo.delete(cert.id)
        ocr_repo.delete_by_certificate_id(cert.id)
        entity_repo.delete_by_certificate_id(cert.id)
        classification_repo.delete_by_certificate_id(cert.id)
    except Exception as e:
        print(f"Notice: MongoDB cert cascade delete: {e}")

    return {"status": "deleted"}


@router.get("/{certificate_id}/processing-status", response_model=ProcessingStatus)
async def get_processing_status(
    certificate_id: str,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Get the processing status of a certificate."""
    cert = db.query(Certificate).filter(
        Certificate.id == certificate_id,
        Certificate.user_id == user.id,
    ).first()
    if not cert:
        raise HTTPException(404, "Certificate not found")

    # Check MongoDB Atlas processing job record
    try:
        job = job_repo.get_by_certificate_id(certificate_id)
        if job:
            return ProcessingStatus(
                certificate_id=cert.id,
                status=job.get("status", cert.status),
                progress=int(job.get("progress", 0)),
                message=f"Stage: {job.get('current_stage', cert.status)} ({job.get('status', 'running')})",
            )
    except Exception:
        pass

    progress_map = {
        "uploaded": 10, "ocr_processing": 30, "extracting": 50,
        "classifying": 70, "analyzing": 85, "completed": 100,
        "failed": 0, "review_required": 100,
    }
    message_map = {
        "uploaded": "Document uploaded",
        "ocr_processing": "Extracting text via OCR...",
        "extracting": "Extracting information...",
        "classifying": "AI classification in progress...",
        "analyzing": "Analyzing skills and content...",
        "completed": "Processing complete",
        "failed": "Processing failed",
        "review_required": "Low confidence — manual review required",
    }

    return ProcessingStatus(
        certificate_id=cert.id,
        status=cert.status,
        progress=progress_map.get(cert.status, 0),
        message=message_map.get(cert.status, "Unknown status"),
    )


@router.get("/{certificate_id}/file")
async def get_certificate_file(
    certificate_id: str,
    token: Optional[str] = Query(None),
    authorization: Optional[str] = Header(None),
    db: Session = Depends(get_db),
):
    """Serve the raw certificate file (image or PDF) for browser preview with inline disposition."""
    import mimetypes
    from app.api.auth import verify_token
    
    raw_token = token
    if not raw_token and authorization and authorization.startswith("Bearer "):
        raw_token = authorization[7:]

    if not raw_token:
        raise HTTPException(status_code=401, detail="Authentication required")

    payload = verify_token(raw_token)
    user_id = payload.get("sub")

    cert = db.query(Certificate).filter(
        Certificate.id == certificate_id,
        Certificate.user_id == user_id,
    ).first()
    if not cert:
        raise HTTPException(404, "Certificate not found")

    file_path = cert.file_path
    if not file_path or not os.path.exists(file_path):
        fname = os.path.basename(cert.file_path or "")
        search_dirs = [
            os.path.join(PROJECT_ROOT, "storage", "uploads"),
            os.path.join(PROJECT_ROOT, "backend", "storage", "uploads"),
            os.path.join(PROJECT_ROOT, "storage"),
            os.path.join(PROJECT_ROOT, "backend", "storage"),
        ]
        for s_dir in search_dirs:
            candidate = os.path.join(s_dir, fname)
            if os.path.exists(candidate):
                file_path = candidate
                # Self-heal path in database
                cert.file_path = file_path
                try:
                    db.commit()
                except Exception:
                    pass
                break

    if not file_path or not os.path.exists(file_path):
        raise HTTPException(404, "Certificate file not found on disk")

    # Determine accurate media type
    media_type = cert.file_type
    if not media_type or media_type == "application/octet-stream":
        inferred, _ = mimetypes.guess_type(file_path)
        media_type = inferred or "application/pdf"

    return FileResponse(
        path=file_path,
        media_type=media_type,
        content_disposition_type="inline",
        filename=cert.original_filename or f"certificate-{cert.id}",
    )


@router.post("/{certificate_id}/confirm", response_model=CertificateResponse)
async def confirm_certificate(
    certificate_id: str,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Human-in-the-loop: Confirm and approve AI classification."""
    cert = db.query(Certificate).filter(
        Certificate.id == certificate_id,
        Certificate.user_id == user.id,
    ).first()
    if not cert:
        raise HTTPException(404, "Certificate not found")

    cert.status = "completed"
    cert.is_reviewed = True
    db.commit()
    db.refresh(cert)
    return cert





@router.get("/{certificate_id}/events")
async def stream_processing_events(
    certificate_id: str,
    token: Optional[str] = Query(None),
    authorization: Optional[str] = Header(None),
    db: Session = Depends(get_db),
):
    """Server-Sent Events stream for live document processing stages with per-user authorization."""
    from app.api.auth import verify_token

    raw_token = token
    if not raw_token and authorization and authorization.startswith("Bearer "):
        raw_token = authorization[7:]
    if not raw_token:
        raise HTTPException(status_code=401, detail="Authentication required")

    payload = verify_token(raw_token)
    user_id = payload.get("sub")
    cert = db.query(Certificate).filter(
        Certificate.id == certificate_id,
        Certificate.user_id == user_id,
    ).first()
    if not cert:
        raise HTTPException(404, "Certificate not found")

    # If no events recorded in memory (e.g. after server restart), synthesize current DB state
    if not event_bus.get_history(certificate_id):
        event_bus.emit(
            certificate_id,
            cert.status if cert.status in ("completed", "review_required", "failed") else "upload_received",
            status=cert.status,
        )

    return StreamingResponse(
        event_bus.stream(certificate_id),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.post("/{certificate_id}/reprocess", response_model=CertificateResponse)
async def reprocess_certificate(
    certificate_id: str,
    async_mode: bool = Query(False),
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Reprocess an existing certificate through the layout-aware ML/OCR intelligence pipeline."""
    cert = db.query(Certificate).filter(
        Certificate.id == certificate_id,
        Certificate.user_id == user.id,
    ).first()
    if not cert:
        raise HTTPException(404, "Certificate not found")

    if async_mode:
        cert.status = "uploaded"
        db.commit()
        event_bus.emit(cert.id, "upload_received", 5, "Reprocessing queued")
        asyncio.create_task(asyncio.to_thread(_run_process_in_new_session, cert.id))
        return cert




    _process_certificate(cert, db)
    db.refresh(cert)
    return cert





@router.get("/{certificate_id}/extraction", response_model=ExtractionResponse)
async def get_certificate_extraction(
    certificate_id: str,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Get rich entity extraction and category-specific fields for a certificate."""
    cert = db.query(Certificate).filter(
        Certificate.id == certificate_id,
        Certificate.user_id == user.id,
    ).first()
    if not cert:
        raise HTTPException(404, "Certificate not found")

    ext_data = cert.extraction_data or {}
    entities = ext_data.get("entities", [])
    if not entities and cert.entities:
        entities = [
            {
                "type": e.entity_type,
                "text": e.text,
                "confidence": e.confidence,
                "source": e.source,
                "start": e.start_char,
                "end": e.end_char,
            }
            for e in cert.entities
        ]

    return ExtractionResponse(
        certificate_id=cert.id,
        category=cert.category,
        completeness_score=ext_data.get("completeness_score", 0.0),
        entities=entities,
        structured_fields=ext_data.get("structured_fields", {}),
        skills=cert.extracted_skills or [],
    )


@router.get("/{certificate_id}/explanation", response_model=ExplanationResponse)
async def get_certificate_explanation(
    certificate_id: str,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Get ML explanation and feature attribution for the classification decision."""
    cert = db.query(Certificate).filter(
        Certificate.id == certificate_id,
        Certificate.user_id == user.id,
    ).first()
    if not cert:
        raise HTTPException(404, "Certificate not found")

    exp_data = cert.explanation_data or {}
    return ExplanationResponse(
        certificate_id=cert.id,
        category=cert.category or cert.ai_category or "Unclassified",
        confidence=cert.ai_confidence or 0.0,
        confidence_level=cert.ai_confidence_level or "medium",
        positive_terms=exp_data.get("positive_terms", []),
        negative_terms=exp_data.get("negative_terms", []),
        alternatives=exp_data.get("alternatives", []),
        explanation_text=exp_data.get("explanation_text", f"Classified as {cert.category}"),
        model_version=cert.model_version or "1.0",
    )


@router.get("/{certificate_id}/ocr", response_model=OCRDetailsResponse)
async def get_certificate_ocr(
    certificate_id: str,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Get detailed OCR output including bounding regions, raw text, and quality score."""
    cert = db.query(Certificate).filter(
        Certificate.id == certificate_id,
        Certificate.user_id == user.id,
    ).first()
    if not cert:
        raise HTTPException(404, "Certificate not found")

    regions = cert.ocr_regions or []
    if not regions and cert.regions:
        regions = [
            {
                "text": r.text,
                "confidence": r.confidence,
                "bbox": r.bbox,
                "order_index": r.order_index,
            }
            for r in cert.regions
        ]

    return OCRDetailsResponse(
        certificate_id=cert.id,
        ocr_engine=cert.ocr_engine or "easyocr",
        raw_text=cert.raw_ocr_text or "",
        clean_text=cert.clean_text or "",
        regions=regions,
        quality_score=cert.quality_score,
        num_regions=len(regions),
    )


@router.post("/{certificate_id}/correct", response_model=CertificateResponse)
async def correct_certificate_field(
    certificate_id: str,
    req: CorrectionRequest,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Record a human-in-the-loop field correction and update the certificate."""
    cert = db.query(Certificate).filter(
        Certificate.id == certificate_id,
        Certificate.user_id == user.id,
    ).first()
    if not cert:
        raise HTTPException(404, "Certificate not found")

    orig_val = getattr(cert, req.field_name, None)

    correction = UserCorrection(
        certificate_id=cert.id,
        user_id=user.id,
        field_name=req.field_name,
        original_value=str(orig_val) if orig_val is not None else "",
        corrected_value=req.corrected_value,
    )
    db.add(correction)

    if hasattr(cert, req.field_name):
        setattr(cert, req.field_name, req.corrected_value)

    if req.field_name == "category":
        cert.is_correction = True

    cert.is_reviewed = True
    db.commit()
    db.refresh(cert)

    # Sync to MongoDB Atlas user_corrections and certificates collections
    try:
        correction_repo.save_correction({
            "certificate_id": cert.id,
            "user_id": user.id,
            "field_name": req.field_name,
            "original_value": str(orig_val) if orig_val is not None else "",
            "corrected_value": req.corrected_value,
            "corrected_by": user.id,
        })
        cert_repo.update(cert.id, {
            req.field_name: req.corrected_value,
            "is_reviewed": True,
            "is_correction": cert.is_correction,
        })
    except Exception as e:
        print(f"Notice: MongoDB correction sync: {e}")

    return cert


class FieldReviewPayload(BaseModel):
    field_name: str
    value: Optional[Any] = None
    action: str = "correct"  # confirm | correct | reject | add_missing | not_applicable
    notes: Optional[str] = None
    subject_index: Optional[int] = None
    subject_row: Optional[Dict[str, Any]] = None
    approved_for_training: bool = False


@router.patch("/{certificate_id}/fields", response_model=CertificateResponse)
async def review_or_edit_extracted_field(
    certificate_id: str,
    req: FieldReviewPayload,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """
    Human-in-the-loop field-level review: confirm, correct, reject, add missing field,
    or edit marksheet subject rows. Records versioned UserCorrection history without
    blindly marking corrections as training labels.
    """
    cert = db.query(Certificate).filter(
        Certificate.id == certificate_id,
        Certificate.user_id == user.id,
    ).first()
    if not cert:
        raise HTTPException(404, "Certificate not found")

    ext_data = dict(cert.extraction_data or {})
    fields = dict(ext_data.get("fields", {}))
    ev_fields = dict(ext_data.get("evidence_fields", {}))

    if req.field_name == "subjects" and req.subject_index is not None and req.subject_row is not None:
        subjects = list(fields.get("subjects", []))
        orig_row = subjects[req.subject_index] if 0 <= req.subject_index < len(subjects) else None
        if 0 <= req.subject_index < len(subjects):
            subjects[req.subject_index] = {**subjects[req.subject_index], **req.subject_row}
        else:
            subjects.append(req.subject_row)
        fields["subjects"] = subjects
        db.add(UserCorrection(
            certificate_id=cert.id,
            user_id=user.id,
            field_name=f"subjects[{req.subject_index}]",
            original_value=json.dumps(orig_row) if orig_row else "",
            corrected_value=json.dumps(req.subject_row),
        ))
    else:
        orig_val = fields.get(req.field_name)
        status_map = {
            "confirm": "confirmed",
            "correct": "corrected",
            "add_missing": "corrected",
            "reject": "missing",
            "not_applicable": "not_applicable",
        }
        new_status = status_map.get(req.action, "corrected")
        new_val = None if req.action in ("reject", "not_applicable") else req.value
        if req.action == "confirm" and new_val is None:
            new_val = orig_val

        fields[req.field_name] = new_val
        ev_entry = dict(ev_fields.get(req.field_name, {}))
        ev_entry.update({
            "value": new_val,
            "normalized_value": new_val.strip().lower() if isinstance(new_val, str) else new_val,
            "review_status": new_status,
            "reviewed_at": datetime.utcnow().isoformat() + "Z",
            "approved_for_training": bool(req.approved_for_training and new_val is not None),
        })
        ev_fields[req.field_name] = ev_entry

        # Update top-level ORM mirror fields if applicable
        if req.field_name in ("recipient_name", "student_name", "candidate_name"):
            cert.recipient_name = str(new_val) if new_val is not None else None
        elif req.field_name in ("organization", "issuer", "institution"):
            cert.organization = str(new_val) if new_val is not None else None
            if req.field_name == "institution":
                cert.institution = cert.organization
        elif req.field_name in ("issue_date", "declaration_date"):
            cert.issue_date = str(new_val) if new_val is not None else None
        elif req.field_name in ("certificate_id", "credential_id", "register_number"):
            cert.certificate_id_extracted = str(new_val) if new_val is not None else None

        if req.action in ("correct", "add_missing", "reject"):
            db.add(UserCorrection(
                certificate_id=cert.id,
                user_id=user.id,
                field_name=req.field_name,
                original_value=str(orig_val) if orig_val is not None else "",
                corrected_value=str(new_val) if new_val is not None else "",
            ))
            cert.is_correction = True

    ext_data["fields"] = fields
    ext_data["evidence_fields"] = ev_fields
    cert.extraction_data = ext_data
    cert.is_reviewed = True
    cert.status = "completed"

    from sqlalchemy.orm.attributes import flag_modified
    flag_modified(cert, "extraction_data")
    db.commit()
    db.refresh(cert)
    return cert


@router.get("/{certificate_id}/corrections")
async def get_correction_history(
    certificate_id: str,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Return versioned human-in-the-loop correction history for a document."""
    cert = db.query(Certificate).filter(
        Certificate.id == certificate_id,
        Certificate.user_id == user.id,
    ).first()
    if not cert:
        raise HTTPException(404, "Certificate not found")

    rows = (
        db.query(UserCorrection)
        .filter(UserCorrection.certificate_id == cert.id)
        .order_by(UserCorrection.created_at.desc())
        .all()
    )
    return {
        "certificate_id": cert.id,
        "corrections": [
            {
                "id": r.id,
                "field_name": r.field_name,
                "original_value": r.original_value,
                "corrected_value": r.corrected_value,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ],
    }


@router.post("/{certificate_id}/verify-url")
async def check_verification_url(
    certificate_id: str,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Perform an explicit, SSRF-safe HTTP reachability check on the extracted verification URL."""
    cert = db.query(Certificate).filter(
        Certificate.id == certificate_id,
        Certificate.user_id == user.id,
    ).first()
    if not cert:
        raise HTTPException(404, "Certificate not found")

    ext_data = dict(cert.extraction_data or {})
    auth = dict(ext_data.get("authenticity", {}))
    url = auth.get("verification_url")
    if not url:
        raise HTTPException(400, "No verification URL detected on this document")

    val_info = validate_verification_url(url)
    if not val_info.get("safe_external"):
        raise HTTPException(400, f"Blocked unsafe verification URL: {val_info.get('reason')}")

    accessible = False
    status_code = None
    try:
        import httpx
        async with httpx.AsyncClient(timeout=5.0, follow_redirects=False) as client:
            resp = await client.head(url)
            status_code = resp.status_code
            accessible = 200 <= resp.status_code < 400
    except Exception:
        accessible = False

    auth["verification_page_accessible"] = accessible
    auth["last_checked_at"] = datetime.utcnow().isoformat() + "Z"
    auth["last_http_status"] = status_code
    if accessible and auth.get("issuer_identified"):
        auth["authenticity_status"] = "issuer_page_reachable"

    ext_data["authenticity"] = auth
    cert.extraction_data = ext_data
    from sqlalchemy.orm.attributes import flag_modified
    flag_modified(cert, "extraction_data")
    db.commit()
    return auth


@router.get("/{certificate_id}/report")
async def download_document_report(
    certificate_id: str,
    format: str = Query("pdf", pattern="^(pdf|docx)$"),
    disposition: str = Query("attachment", pattern="^(attachment|inline)$"),
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Generate and return a PDF or DOCX Document Intelligence Report from stored records."""
    cert = db.query(Certificate).filter(
        Certificate.id == certificate_id,
        Certificate.user_id == user.id,
    ).first()
    if not cert:
        raise HTTPException(404, "Certificate not found")

    safe_slug = (cert.id or "document")[:12]
    if format == "docx":
        data_bytes = generate_document_report_docx(cert)
        return Response(
            content=data_bytes,
            media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            headers={"Content-Disposition": f'{disposition}; filename="certinexus-report-{safe_slug}.docx"'},
        )

    pdf_bytes = generate_document_report_pdf(cert)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'{disposition}; filename="certinexus-report-{safe_slug}.pdf"'},
    )


