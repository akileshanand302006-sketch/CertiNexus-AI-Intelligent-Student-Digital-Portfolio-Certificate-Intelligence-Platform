"""
CertiNexus AI — Certificate, Skill, Achievement, Conversation & ML Models
Aligned with Supabase PostgreSQL migration 001_supabase_schema.sql.
"""

import uuid
from datetime import datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
    Uuid,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import relationship

from app.database.connection import Base

JSONType = JSON().with_variant(JSONB(), "postgresql")


class Certificate(Base):
    __tablename__ = "certificates"

    id = Column(Uuid(as_uuid=False), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(Uuid(as_uuid=False), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)

    # File & Supabase Storage metadata
    original_filename = Column(String(255), default="")
    file_path = Column(String(500), default="")
    storage_bucket = Column(String(100), default="student-documents")
    storage_path = Column(String(500), default="")
    file_type = Column(String(50), default="")
    file_size = Column(BigInteger, default=0)
    file_sha256 = Column(String(64), default="")

    # Extracted info
    title = Column(String(500), default="")
    recipient_name = Column(String(500), default="")
    organization = Column(String(500), default="")
    institution = Column(String(500), default="")
    event = Column(String(500), default="")
    issue_date = Column(String(100), default="")
    duration = Column(String(100), default="")
    certificate_id_extracted = Column(String(200), default="")
    achievement_level = Column(String(100), default="")
    ai_summary = Column(Text, default="")

    # AI Classification & Document Type
    document_type = Column(String(50), default="certificate")
    category = Column(String(100), default="Unclassified")
    ai_category = Column(String(100), default="")
    ai_confidence = Column(Float, default=0.0)
    ai_confidence_level = Column(String(20), default="medium")
    ai_important_terms = Column(JSONType, default=list)

    # Status
    status = Column(String(50), default="uploaded")
    is_reviewed = Column(Boolean, default=False)
    is_correction = Column(Boolean, default=False)

    # OCR
    raw_ocr_text = Column(Text, default="")
    clean_text = Column(Text, default="")

    # Skills
    extracted_skills = Column(JSONType, default=list)

    # Metadata
    model_version = Column(String(50), default="1.0.0")
    processing_time_ms = Column(Float, default=0.0)
    ocr_engine = Column(String(50), default="")

    # Visibility
    is_public = Column(Boolean, default=True)

    # Advanced Intelligence & Document Pipeline
    ocr_regions = Column(JSONType, default=list)
    extraction_data = Column(JSONType, default=dict)
    explanation_data = Column(JSONType, default=dict)
    duplicate_hash = Column(String(64), default="", index=True)
    quality_score = Column(JSONType, default=dict)

    # Timestamps
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)
    updated_at = Column(DateTime(timezone=True), default=datetime.utcnow, onupdate=datetime.utcnow)

    # Relationships
    user = relationship("User", back_populates="certificates")
    entities = relationship("ExtractedEntity", back_populates="certificate", cascade="all, delete-orphan")
    regions = relationship("OCRRegion", back_populates="certificate", cascade="all, delete-orphan")
    corrections = relationship("UserCorrection", back_populates="certificate", cascade="all, delete-orphan")
    achievement = relationship("Achievement", back_populates="certificate", uselist=False, cascade="all, delete-orphan")


class StudentSkill(Base):
    __tablename__ = "student_skills"

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(Uuid(as_uuid=False), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    skill_name = Column(String(200), nullable=False)
    skill_category = Column(String(100), default="Technical")
    confidence = Column(Float, default=1.0)
    source_certificate_id = Column(Uuid(as_uuid=False), ForeignKey("certificates.id", ondelete="SET NULL"), nullable=True)
    proficiency = Column(String(50), default="intermediate")
    verified = Column(Boolean, default=False)
    first_detected = Column(DateTime(timezone=True), default=datetime.utcnow)
    last_detected = Column(DateTime(timezone=True), default=datetime.utcnow)
    occurrence_count = Column(Integer, default=1)

    user = relationship("User", back_populates="skills")


class ModelFeedback(Base):
    __tablename__ = "model_feedback"

    id = Column(Integer, primary_key=True, autoincrement=True)
    certificate_id = Column(Uuid(as_uuid=False), ForeignKey("certificates.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(Uuid(as_uuid=False), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    original_prediction = Column(String(100), default="")
    original_confidence = Column(Float, default=0.0)
    corrected_label = Column(String(100), default="")
    model_version = Column(String(50), default="")
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)


class Experiment(Base):
    __tablename__ = "experiments"

    id = Column(Integer, primary_key=True, autoincrement=True)
    experiment_id = Column(String(100), nullable=False, index=True)
    date = Column(String(50), default="")
    dataset_version = Column(String(50), default="")
    feature_set = Column(String(100), default="")
    model = Column(String(100), default="")
    parameters = Column(JSONType, default=dict)
    validation_accuracy = Column(Float, default=0.0)
    macro_f1 = Column(Float, default=0.0)
    training_time = Column(Float, default=0.0)
    observations = Column(Text, default="")


class OCRRegion(Base):
    __tablename__ = "ocr_regions"

    id = Column(Integer, primary_key=True, autoincrement=True)
    certificate_id = Column(Uuid(as_uuid=False), ForeignKey("certificates.id", ondelete="CASCADE"), nullable=False, index=True)
    text = Column(Text, default="")
    confidence = Column(Float, default=1.0)
    bbox = Column(JSONType, default=list)
    order_index = Column(Integer, default=0)
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)

    certificate = relationship("Certificate", back_populates="regions")


class ExtractedEntity(Base):
    __tablename__ = "extracted_entities"

    id = Column(Integer, primary_key=True, autoincrement=True)
    certificate_id = Column(Uuid(as_uuid=False), ForeignKey("certificates.id", ondelete="CASCADE"), nullable=False, index=True)
    entity_type = Column(String(50), nullable=False, index=True)
    text = Column(Text, nullable=False)
    confidence = Column(Float, default=1.0)
    source = Column(String(50), default="regex")
    start_char = Column(Integer, default=0)
    end_char = Column(Integer, default=0)
    metadata_json = Column(JSONType, default=dict)
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)

    certificate = relationship("Certificate", back_populates="entities")


class UserCorrection(Base):
    __tablename__ = "user_corrections"

    id = Column(Integer, primary_key=True, autoincrement=True)
    certificate_id = Column(Uuid(as_uuid=False), ForeignKey("certificates.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Uuid(as_uuid=False), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    field_name = Column(String(100), nullable=False)
    original_value = Column(Text, default="")
    corrected_value = Column(Text, default="")
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)

    certificate = relationship("Certificate", back_populates="corrections")


class Achievement(Base):
    __tablename__ = "achievements"

    id = Column(Uuid(as_uuid=False), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(Uuid(as_uuid=False), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    certificate_id = Column(Uuid(as_uuid=False), ForeignKey("certificates.id", ondelete="CASCADE"), unique=True, nullable=True)
    title = Column(String(500), nullable=False)
    category = Column(String(100), default="")
    organization = Column(String(500), default="")
    achievement_level = Column(String(100), default="")
    issue_date = Column(String(100), default="")
    verified = Column(Boolean, default=False)
    metadata_json = Column("metadata", JSONType, default=dict)
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)

    user = relationship("User", back_populates="achievements")
    certificate = relationship("Certificate", back_populates="achievement")


class Conversation(Base):
    __tablename__ = "conversations"

    id = Column(Uuid(as_uuid=False), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(Uuid(as_uuid=False), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(255), default="Career Advisor Chat")
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)
    updated_at = Column(DateTime(timezone=True), default=datetime.utcnow, onupdate=datetime.utcnow)

    user = relationship("User", back_populates="conversations")
    messages = relationship("ChatMessage", back_populates="conversation", cascade="all, delete-orphan")


class ChatMessage(Base):
    __tablename__ = "chat_messages"

    id = Column(Uuid(as_uuid=False), primary_key=True, default=lambda: str(uuid.uuid4()))
    conversation_id = Column(Uuid(as_uuid=False), ForeignKey("conversations.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Uuid(as_uuid=False), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    role = Column(String(30), nullable=False)
    content = Column(Text, nullable=False)
    context_certificate_ids = Column(JSONType, default=list)
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)

    conversation = relationship("Conversation", back_populates="messages")


class ResumeRecord(Base):
    __tablename__ = "resumes"

    id = Column(Uuid(as_uuid=False), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(Uuid(as_uuid=False), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(255), default="ATS Resume")
    target_role = Column(String(255), default="Software Developer")
    focus = Column(String(50), default="sde")
    template = Column(String(50), default="modern")
    template_id = Column(String(100), default="modern_two_column")
    status = Column(String(50), default="Draft")
    language = Column(String(20), default="en")
    region = Column(String(20), default="IN")
    page_size = Column(String(20), default="A4")
    page_count = Column(Integer, default=1)
    current_version = Column(Integer, default=1)
    is_master = Column(Boolean, default=False)
    last_exported_at = Column(DateTime(timezone=True), nullable=True)
    settings = Column(JSONType, default=dict)
    structured_data = Column(JSONType, default=dict)
    storage_bucket = Column(String(100), default="generated-resumes")
    storage_path = Column(String(500), default="")
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)
    updated_at = Column(DateTime(timezone=True), default=datetime.utcnow, onupdate=datetime.utcnow)

    user = relationship("User", back_populates="resumes")
    sections = relationship(
        "ResumeSection",
        back_populates="resume",
        cascade="all, delete-orphan",
        order_by="ResumeSection.display_order",
    )
    design_settings = relationship(
        "ResumeDesignSetting",
        back_populates="resume",
        uselist=False,
        cascade="all, delete-orphan",
    )
    versions = relationship(
        "ResumeVersion",
        back_populates="resume",
        cascade="all, delete-orphan",
        order_by="ResumeVersion.version_number.desc()",
    )
    exports = relationship(
        "ResumeExport",
        back_populates="resume",
        cascade="all, delete-orphan",
        order_by="ResumeExport.created_at.desc()",
    )


class GeneratedReport(Base):
    __tablename__ = "generated_reports"

    id = Column(Uuid(as_uuid=False), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(Uuid(as_uuid=False), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    certificate_id = Column(Uuid(as_uuid=False), ForeignKey("certificates.id", ondelete="SET NULL"), nullable=True)
    report_type = Column(String(50), default="portfolio")
    format = Column(String(20), default="pdf")
    storage_bucket = Column(String(100), default="generated-reports")
    storage_path = Column(String(500), default="")
    file_size = Column(BigInteger, default=0)
    report_sha256 = Column(String(64), default="", index=True)
    report_version = Column(String(32), default="3.0.0")
    summary_json = Column(JSONType, default=dict)
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)


class DocumentProcessingJob(Base):
    __tablename__ = "document_processing_jobs"

    id = Column(Uuid(as_uuid=False), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(Uuid(as_uuid=False), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    certificate_id = Column(Uuid(as_uuid=False), ForeignKey("certificates.id", ondelete="CASCADE"), nullable=False, index=True)
    job_type = Column(String(40), default="ingest_pipeline")
    status = Column(String(40), default="queued", index=True)
    stage = Column(String(64), default="upload_received")
    progress = Column(Integer, default=5)
    attempts = Column(Integer, default=0)
    max_attempts = Column(Integer, default=3)
    error_message = Column(Text, default="")
    cancelled = Column(Boolean, default=False)
    idempotency_key = Column(String(128), default="", index=True)
    metadata_json = Column(JSONType, default=dict)
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)
    updated_at = Column(DateTime(timezone=True), default=datetime.utcnow, onupdate=datetime.utcnow)
    completed_at = Column(DateTime(timezone=True), nullable=True)


class ShareLink(Base):
    __tablename__ = "share_links"

    id = Column(Uuid(as_uuid=False), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(Uuid(as_uuid=False), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token = Column(String(96), unique=True, nullable=False, index=True)
    title = Column(String(200), default="Verified Portfolio Snapshot")
    recruiter_mode = Column(Boolean, default=True)
    selected_certificate_ids = Column(JSONType, default=list)
    hide_identity_fields = Column(Boolean, default=True)
    is_active = Column(Boolean, default=True)
    expires_at = Column(DateTime(timezone=True), nullable=True)
    revoked_at = Column(DateTime(timezone=True), nullable=True)
    view_count = Column(Integer, default=0)
    last_viewed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)


class AuditEvent(Base):
    __tablename__ = "audit_events"

    id = Column(Uuid(as_uuid=False), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(Uuid(as_uuid=False), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    action = Column(String(80), nullable=False, index=True)
    resource_type = Column(String(60), default="")
    resource_id = Column(String(120), default="")
    details = Column(JSONType, default=dict)
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)
