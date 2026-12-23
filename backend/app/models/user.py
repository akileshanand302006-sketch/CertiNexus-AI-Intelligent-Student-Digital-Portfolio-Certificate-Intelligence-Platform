"""
CertiNexus AI — User Database Models (Supabase PostgreSQL + SQLAlchemy)
"""

import uuid
from datetime import datetime

from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String, Text, Uuid
from sqlalchemy.orm import relationship

from app.database.connection import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Uuid(as_uuid=False), primary_key=True, default=lambda: str(uuid.uuid4()))
    auth_user_id = Column(Uuid(as_uuid=False), unique=True, nullable=True, index=True)
    institution_id = Column(Uuid(as_uuid=False), nullable=True, index=True)
    email = Column(String(255), unique=True, nullable=False, index=True)
    username = Column(String(100), unique=True, nullable=False, index=True)
    hashed_password = Column(String(255), nullable=False, default="")
    full_name = Column(String(255), nullable=True, default="")
    bio = Column(Text, nullable=True, default="")
    avatar_url = Column(String(500), nullable=True, default="")
    institution = Column(String(255), nullable=True, default="")
    department = Column(String(255), nullable=True, default="")
    graduation_year = Column(String(20), nullable=True, default="")
    role = Column(String(32), default="student")
    is_active = Column(Boolean, default=True)
    email_verified = Column(Boolean, default=False)
    token_version = Column(Integer, default=1)
    portfolio_public = Column(Boolean, default=True)
    portfolio_theme = Column(String(50), default="obsidian")

    # Timestamps
    created_at = Column(DateTime(timezone=True), default=datetime.utcnow)
    updated_at = Column(DateTime(timezone=True), default=datetime.utcnow, onupdate=datetime.utcnow)

    # Relationships
    certificates = relationship("Certificate", back_populates="user", cascade="all, delete-orphan")
    skills = relationship("StudentSkill", back_populates="user", cascade="all, delete-orphan")
    achievements = relationship("Achievement", back_populates="user", cascade="all, delete-orphan")
    conversations = relationship("Conversation", back_populates="user", cascade="all, delete-orphan")
    resumes = relationship("ResumeRecord", back_populates="user", cascade="all, delete-orphan")
