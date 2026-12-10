"""
CertiNexus AI — Unified Normalized Document Schema & Extraction Envelope

Implements Section 4 requirements:
- Versioned, document-specific schemas with normalized field representation
- Every extracted field includes:
    * field name
    * extracted value
    * source text
    * page number
    * bounding box or source location
    * extraction method
    * confidence score
    * validation status
    * review-required flag
- Common document envelope containing document ID, owner ID, detected type,
  language, page count, processing status, extraction timestamp, model version,
  and structured subject/resume records.
"""

from dataclasses import dataclass, field, asdict
from typing import Any, Dict, List, Optional
import time


@dataclass
class NormalizedField:
    """Standardized representation of a single extracted document field."""
    field_name: str
    extracted_value: Any
    source_text: Optional[str] = None
    page_number: int = 1
    bounding_box: Optional[List[float]] = None
    extraction_method: str = "rule_ner"  # "ocr_regex", "rule_ner", "table_parser", "ml_classifier"
    confidence_score: float = 1.0
    validation_status: str = "valid"  # "valid", "review_required", "unverified", "missing"
    review_required: bool = False
    is_pii: bool = False
    is_calculated: bool = False
    calculation_method: Optional[str] = None

    def to_dict(self) -> Dict[str, Any]:
        return {
            "field_name": self.field_name,
            "extracted_value": self.extracted_value,
            "source_text": self.source_text,
            "page_number": self.page_number,
            "bounding_box": self.bounding_box,
            "extraction_method": self.extraction_method,
            "confidence_score": round(float(self.confidence_score), 3),
            "validation_status": self.validation_status,
            "review_required": self.review_required,
            "is_pii": self.is_pii,
            "is_calculated": self.is_calculated,
            "calculation_method": self.calculation_method,
        }


@dataclass
class DocumentEnvelope:
    """Common envelope encapsulating normalized results for any supported document."""
    document_id: str
    owner_id: str
    detected_type: str
    canonical_category: str
    language: str = "en"
    page_count: int = 1
    processing_status: str = "completed"
    extraction_timestamp: str = field(default_factory=lambda: time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()))
    model_version: str = "CertiNexus-UnifiedAI-v2.0"
    overall_confidence: float = 0.95
    fields: Dict[str, NormalizedField] = field(default_factory=dict)
    structured_records: Dict[str, Any] = field(default_factory=dict)  # e.g., subjects table, experience list
    warnings: List[str] = field(default_factory=list)

    def add_field(
        self,
        name: str,
        value: Any,
        source_text: Optional[str] = None,
        confidence: float = 1.0,
        method: str = "ocr_regex",
        page: int = 1,
        bbox: Optional[List[float]] = None,
        is_pii: bool = False,
        is_calculated: bool = False,
        calculation_method: Optional[str] = None,
    ):
        """Add or update a normalized field in the envelope."""
        review_needed = confidence < 0.60 or value is None
        status = "missing" if value is None else ("review_required" if review_needed else "valid")

        self.fields[name] = NormalizedField(
            field_name=name,
            extracted_value=value,
            source_text=source_text,
            page_number=page,
            bounding_box=bbox,
            extraction_method=method,
            confidence_score=confidence,
            validation_status=status,
            review_required=review_needed,
            is_pii=is_pii,
            is_calculated=is_calculated,
            calculation_method=calculation_method,
        )

    def to_dict(self) -> Dict[str, Any]:
        """Convert envelope to serializable dictionary."""
        return {
            "envelope_version": "2.0.0",
            "document_id": self.document_id,
            "owner_id": self.owner_id,
            "detected_type": self.detected_type,
            "canonical_category": self.canonical_category,
            "language": self.language,
            "page_count": self.page_count,
            "processing_status": self.processing_status,
            "extraction_timestamp": self.extraction_timestamp,
            "model_version": self.model_version,
            "overall_confidence": round(float(self.overall_confidence), 3),
            "fields": {k: v.to_dict() for k, v in self.fields.items()},
            "structured_records": self.structured_records,
            "warnings": self.warnings,
        }

    @classmethod
    def from_extraction_result(
        cls,
        document_id: str,
        owner_id: str,
        detected_type: str,
        canonical_category: str,
        extraction_data: Dict[str, Any],
        raw_text: str = "",
        regions: Optional[List[Dict[str, Any]]] = None,
    ) -> "DocumentEnvelope":
        """Factory method to construct an envelope from IndianDocumentExtractor or CategoryFieldExtractor output."""
        envelope = cls(
            document_id=document_id,
            owner_id=owner_id,
            detected_type=detected_type,
            canonical_category=canonical_category,
        )

        fields_dict = extraction_data.get("fields", {})
        conf_dict = extraction_data.get("confidences", {})
        prov_dict = extraction_data.get("provenance", {})

        # Distinguish structured sub-tables from primitive fields
        for k, v in fields_dict.items():
            if k == "subjects" and isinstance(v, list):
                envelope.structured_records["subjects_table"] = v
            elif k in ["education_degrees", "skills", "links"] and isinstance(v, list):
                envelope.structured_records[k] = v
                envelope.add_field(
                    name=k,
                    value=v,
                    confidence=conf_dict.get(k, 0.90),
                    method="table_parser" if k == "subjects" else "rule_ner",
                )
            else:
                conf = float(conf_dict.get(k, 0.90 if v else 0.0))
                source = prov_dict.get(k) or (str(v) if v else None)
                is_pii = k in ["aadhaar_number", "pan_number", "phone", "dl_number", "account_number"]
                envelope.add_field(
                    name=k,
                    value=v,
                    source_text=source,
                    confidence=conf,
                    is_pii=is_pii,
                    method="ocr_regex",
                )

        envelope.warnings = extraction_data.get("warnings", [])
        return envelope
