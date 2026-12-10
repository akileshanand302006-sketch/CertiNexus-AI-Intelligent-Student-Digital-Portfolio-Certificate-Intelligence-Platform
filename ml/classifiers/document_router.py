"""
CertiNexus AI — Hierarchical 24-Category Document Type Classifier & Router

Integrates MultiPageDocumentClassifier (layout features + text + optional trained ML/LayoutLMv3)
to route incoming documents across all 24 taxonomy categories while maintaining backward-compatible
`document_type` / `schema_family` routing keys.
"""

import os
import re
from typing import Any, Dict, List, Optional

from ml.classifiers.document_classifier import (
    CLASSIFIER_VERSION,
    DocumentClassificationResult,
    MultiPageDocumentClassifier,
)


class DocumentTypeRouter:
    """
    Layout-aware hierarchical router across 24 document categories with
    multi-page / mixed-page detection and `unknown` abstention.
    """

    DISPLAY_LABELS = {
        "aadhaar": "Aadhaar Card",
        "pan": "PAN Card",
        "voter_id": "Voter ID (EPIC)",
        "driving_licence": "Driving Licence",
        "vehicle_rc": "Vehicle RC",
        "vehicle_registration_certificate": "Vehicle Registration Certificate",
        "marksheet": "Academic Marksheet / Transcript",
        "academic_marksheet": "Academic Marksheet",
        "semester_result": "Semester Result",
        "transcript": "Academic Transcript",
        "timetable": "Timetable",
        "fee_receipt": "Fee Receipt",
        "passbook": "Bank Passbook",
        "bank_passbook_document": "Bank / Passbook Document",
        "patta": "Patta / Land Record",
        "property_patta_document": "Property / Patta Document",
        "income_certificate": "Income Certificate",
        "other_administrative_document": "Administrative Document",
        "resume": "Resume / CV",
        "degree_certificate": "Degree Certificate",
        "diploma_certificate": "Diploma Certificate",
        "course_certificate": "Course Certificate",
        "internship_certificate": "Internship Certificate",
        "experience_certificate": "Experience Certificate",
        "workshop_certificate": "Workshop Certificate",
        "seminar_conference_certificate": "Seminar / Conference Certificate",
        "hackathon_certificate": "Hackathon Certificate",
        "achievement_participation_certificate": "Achievement / Participation Certificate",
        "certificate": "Accredited Certificate",
        "unknown": "Unknown or Unsupported Document",
    }

    _PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    _DEFAULT_MODEL_PATH = os.path.join(_PROJECT_ROOT, "ml", "models", "production", "document_classifier_24.joblib")
    _DEFAULT_LAYOUTLM_DIR = os.path.join(_PROJECT_ROOT, "ml", "models", "layoutlmv3")

    def __init__(self, model_path: Optional[str] = None, layoutlmv3_path: Optional[str] = None):
        self.classifier = MultiPageDocumentClassifier(
            trained_model_path=model_path or self._DEFAULT_MODEL_PATH,
            layoutlmv3_path=layoutlmv3_path or self._DEFAULT_LAYOUTLM_DIR,
        )

    def route(
        self,
        text: str,
        filename: str = "",
        document_layout: Any = None,
    ) -> Dict[str, Any]:
        """
        Classify document text (and optional DocumentLayout) into the 24-category
        taxonomy and return routing metadata.
        """
        text = text or ""
        cls_res: DocumentClassificationResult = self.classifier.classify_document(
            text=text,
            document_layout=document_layout,
            filename=filename,
        )

        canonical = cls_res.predicted_class
        schema_family = cls_res.schema_family

        # Preserve backward-compatible `document_type` keys expected by existing schemas & tests
        legacy_doc_type = canonical
        if canonical in ("academic_marksheet", "semester_result", "transcript"):
            legacy_doc_type = "marksheet"
        elif canonical == "vehicle_registration_certificate":
            legacy_doc_type = "vehicle_rc"
        elif canonical == "property_patta_document":
            legacy_doc_type = "patta"
        elif canonical == "bank_passbook_document":
            legacy_doc_type = "passbook"
        elif canonical == "other_administrative_document":
            if re.search(r"\b(?:election\s*commission|elector\s*photo|epic\s*no|voter)\b|[A-Z]{3}[0-9]{7}", text, re.IGNORECASE) or "voter" in filename.lower():
                legacy_doc_type = "voter_id"
        elif canonical in (
            "course_certificate",
            "workshop_certificate",
            "seminar_conference_certificate",
            "hackathon_certificate",
            "achievement_participation_certificate",
            "degree_certificate",
            "diploma_certificate",
        ):
            legacy_doc_type = "certificate"

        scores = {}
        if cls_res.page_predictions and cls_res.page_predictions[0].top_candidates:
            for cand in cls_res.page_predictions[0].top_candidates:
                scores[cand["category"]] = round(float(cand["probability"]) * 10.0, 2)

        return {
            "document_type": legacy_doc_type,
            "canonical_type": canonical,
            "schema_family": schema_family,
            "confidence": cls_res.confidence,
            "is_certificate": schema_family == "certificate",
            "label": cls_res.display_label,
            "scores": scores,
            "requires_review": cls_res.requires_review,
            "is_mixed_document": cls_res.is_mixed_document,
            "mixed_page_alerts": cls_res.mixed_page_alerts,
            "page_predictions": [p.to_dict() for p in cls_res.page_predictions],
            "classifier_version": cls_res.classifier_version,
            "model_backend": cls_res.model_backend,
            "prediction_metadata": cls_res.prediction_metadata,
        }
