"""
CertiNexus AI — Resume Studio Normalized SQLAlchemy ORM Models
Maps directly to Supabase PostgreSQL migration `004_resume_studio.sql`
while staying 100% SQLite-compatible for isolated unit tests.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
    Column,
    DateTime,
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


class ResumeTemplate(Base):
    __tablename__ = "resume_templates"

    id = Column(String(100), primary_key=True)
    name = Column(String(150), nullable=False)
    category = Column(String(80), nullable=False)
    layout_type = Column(String(50), default="single_column")
    preview_path = Column(String(500), default="")
    template_definition = Column(JSONType, default=dict)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)


class ResumeSection(Base):
    __tablename__ = "resume_sections"

    id = Column(Uuid(as_uuid=False), primary_key=True, default=lambda: str(uuid.uuid4()))
    resume_id = Column(Uuid(as_uuid=False), ForeignKey("resumes.id", ondelete="CASCADE"), nullable=False, index=True)
    section_type = Column(String(80), nullable=False)
    heading = Column(String(200), nullable=False)
    column_slot = Column(String(30), default="main")
    display_order = Column(Integer, default=0)
    is_visible = Column(Boolean, default=True)
    settings = Column(JSONType, default=dict)
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)
    updated_at = Column(DateTime(timezone=True), default=datetime.utcnow, onupdate=datetime.utcnow)

    resume = relationship("ResumeRecord", back_populates="sections")
    entries = relationship(
        "ResumeEntry",
        back_populates="section",
        cascade="all, delete-orphan",
        order_by="ResumeEntry.display_order",
    )


class ResumeEntry(Base):
    __tablename__ = "resume_entries"

    id = Column(Uuid(as_uuid=False), primary_key=True, default=lambda: str(uuid.uuid4()))
    section_id = Column(Uuid(as_uuid=False), ForeignKey("resume_sections.id", ondelete="CASCADE"), nullable=False, index=True)
    entry_type = Column(String(80), default="standard")
    content = Column(JSONType, default=dict)
    display_order = Column(Integer, default=0)
    is_visible = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)
    updated_at = Column(DateTime(timezone=True), default=datetime.utcnow, onupdate=datetime.utcnow)

    section = relationship("ResumeSection", back_populates="entries")


class ResumeDesignSetting(Base):
    __tablename__ = "resume_design_settings"

    id = Column(Uuid(as_uuid=False), primary_key=True, default=lambda: str(uuid.uuid4()))
    resume_id = Column(Uuid(as_uuid=False), ForeignKey("resumes.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    customization = Column(JSONType, default=dict)
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)
    updated_at = Column(DateTime(timezone=True), default=datetime.utcnow, onupdate=datetime.utcnow)

    resume = relationship("ResumeRecord", back_populates="design_settings")


class ResumeVersion(Base):
    __tablename__ = "resume_versions"

    id = Column(Uuid(as_uuid=False), primary_key=True, default=lambda: str(uuid.uuid4()))
    resume_id = Column(Uuid(as_uuid=False), ForeignKey("resumes.id", ondelete="CASCADE"), nullable=False, index=True)
    version_number = Column(Integer, default=1)
    label = Column(String(200), default="")
    snapshot = Column(JSONType, default=dict)
    changed_sections = Column(JSONType, default=list)
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)

    resume = relationship("ResumeRecord", back_populates="versions")


class CoverLetter(Base):
    __tablename__ = "cover_letters"

    id = Column(Uuid(as_uuid=False), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(Uuid(as_uuid=False), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    resume_id = Column(Uuid(as_uuid=False), ForeignKey("resumes.id", ondelete="SET NULL"), nullable=True, index=True)
    title = Column(String(255), default="Cover Letter")
    company = Column(String(255), default="")
    job_title = Column(String(255), default="")
    recipient_name = Column(String(255), default="Hiring Manager")
    content = Column(JSONType, default=dict)
    design_settings = Column(JSONType, default=dict)
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)
    updated_at = Column(DateTime(timezone=True), default=datetime.utcnow, onupdate=datetime.utcnow)


class ResumeImport(Base):
    __tablename__ = "resume_imports"

    id = Column(Uuid(as_uuid=False), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(Uuid(as_uuid=False), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    original_filename = Column(String(255), default="")
    storage_bucket = Column(String(100), default="student-documents")
    storage_path = Column(String(500), default="")
    extraction_status = Column(String(50), default="completed")
    extracted_content = Column(JSONType, default=dict)
    uncertain_fields = Column(JSONType, default=list)
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)


class ResumeExport(Base):
    __tablename__ = "resume_exports"

    id = Column(Uuid(as_uuid=False), primary_key=True, default=lambda: str(uuid.uuid4()))
    resume_id = Column(Uuid(as_uuid=False), ForeignKey("resumes.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Uuid(as_uuid=False), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    storage_bucket = Column(String(100), default="generated-resumes")
    file_path = Column(String(500), default="")
    format = Column(String(20), default="pdf")
    page_size = Column(String(20), default="A4")
    export_status = Column(String(50), default="completed")
    file_size = Column(BigInteger, default=0)
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)

    resume = relationship("ResumeRecord", back_populates="exports")
