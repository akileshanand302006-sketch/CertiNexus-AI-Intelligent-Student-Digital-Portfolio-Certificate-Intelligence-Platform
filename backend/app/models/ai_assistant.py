"""
CertiNexus AI — Production AI Assistant Workspace ORM Models

Maps Supabase PostgreSQL tables (including pgvector embeddings via dialect-aware TypeDecorator)
with full SQLite unit-test compatibility.
"""

from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    BigInteger,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import relationship
from sqlalchemy.types import TypeDecorator, UserDefinedType

from app.database.connection import Base

JSONType = JSON().with_variant(JSONB(), "postgresql")


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class _PGVector384(UserDefinedType):
    cache_ok = True

    def get_col_spec(self, **kw) -> str:
        return "vector(384)"


class Vector384Type(TypeDecorator):
    """Stores float[384] as pgvector(384) in Postgres and JSON string in SQLite."""

    impl = Text
    cache_ok = True

    def load_dialect_impl(self, dialect):
        if dialect.name == "postgresql":
            return dialect.type_descriptor(_PGVector384())
        return dialect.type_descriptor(Text())

    def process_bind_param(self, value, dialect):
        if value is None:
            return None
        if isinstance(value, str):
            return value
        arr = [round(float(x), 6) for x in value]
        if dialect.name == "postgresql":
            return "[" + ",".join(str(x) for x in arr) + "]"
        return json.dumps(arr)

    def process_result_value(self, value, dialect):
        if value is None:
            return None
        if isinstance(value, list):
            return [float(x) for x in value]
        if isinstance(value, str):
            s = value.strip()
            if s.startswith("["):
                try:
                    return [float(x) for x in json.loads(s)]
                except Exception:
                    return None
        return None


class AIConversation(Base):
    __tablename__ = "ai_conversations"

    id = Column(Uuid(as_uuid=False), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(Uuid(as_uuid=False), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(Text, nullable=False, default="New Conversation")
    folder_id = Column(String(64), nullable=False, default="general")
    provider = Column(String(64), nullable=False, default="certinexus")
    model = Column(String(128), nullable=False, default="certinexus-rag-v2")
    status = Column(String(32), nullable=False, default="active")
    mode = Column(String(48), nullable=False, default="general")
    is_pinned = Column(Boolean, nullable=False, default=False)
    is_archived = Column(Boolean, nullable=False, default=False)
    is_shared = Column(Boolean, nullable=False, default=False)
    share_token = Column(String(96), nullable=True, unique=True)
    labels = Column(JSONType, nullable=False, default=list)
    settings = Column(JSONType, nullable=False, default=dict)
    created_at = Column(DateTime(timezone=True), nullable=False, default=_utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow)

    messages = relationship(
        "AIMessage",
        back_populates="conversation",
        cascade="all, delete-orphan",
        order_by="AIMessage.created_at",
    )
    attachments = relationship(
        "AIAttachment",
        back_populates="conversation",
        cascade="all, delete-orphan",
    )
    tool_executions = relationship(
        "AIToolExecution",
        back_populates="conversation",
        cascade="all, delete-orphan",
        order_by="AIToolExecution.created_at",
    )


class AIMessage(Base):
    __tablename__ = "ai_messages"

    id = Column(Uuid(as_uuid=False), primary_key=True, default=lambda: str(uuid.uuid4()))
    conversation_id = Column(
        Uuid(as_uuid=False),
        ForeignKey("ai_conversations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id = Column(Uuid(as_uuid=False), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    parent_message_id = Column(Uuid(as_uuid=False), ForeignKey("ai_messages.id", ondelete="SET NULL"), nullable=True)
    role = Column(String(32), nullable=False)
    content = Column(Text, nullable=False, default="")
    message_parts = Column(JSONType, nullable=False, default=list)
    status = Column(String(32), nullable=False, default="completed")
    provider = Column(String(64), nullable=False, default="certinexus")
    model = Column(String(128), nullable=False, default="certinexus-rag-v2")
    token_usage = Column(JSONType, nullable=False, default=dict)
    latency_ms = Column(Float, nullable=False, default=0.0)
    first_token_ms = Column(Float, nullable=False, default=0.0)
    feedback = Column(String(16), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=_utcnow)
    completed_at = Column(DateTime(timezone=True), nullable=True)

    conversation = relationship("AIConversation", back_populates="messages")


class AIAttachment(Base):
    __tablename__ = "ai_attachments"

    id = Column(Uuid(as_uuid=False), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(Uuid(as_uuid=False), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    conversation_id = Column(
        Uuid(as_uuid=False),
        ForeignKey("ai_conversations.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    message_id = Column(Uuid(as_uuid=False), ForeignKey("ai_messages.id", ondelete="SET NULL"), nullable=True)
    filename = Column(String(255), nullable=False)
    mime_type = Column(String(128), nullable=False, default="application/octet-stream")
    file_size = Column(BigInteger, nullable=False, default=0)
    storage_bucket = Column(String(100), nullable=False, default="student-documents")
    storage_path = Column(String(500), nullable=False, default="")
    processing_status = Column(String(32), nullable=False, default="completed")
    extracted_text = Column(Text, nullable=False, default="")
    metadata_json = Column("metadata", JSONType, nullable=False, default=dict)
    created_at = Column(DateTime(timezone=True), nullable=False, default=_utcnow)

    conversation = relationship("AIConversation", back_populates="attachments")


class AIToolExecution(Base):
    __tablename__ = "ai_tool_executions"

    id = Column(Uuid(as_uuid=False), primary_key=True, default=lambda: str(uuid.uuid4()))
    conversation_id = Column(
        Uuid(as_uuid=False),
        ForeignKey("ai_conversations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    message_id = Column(Uuid(as_uuid=False), ForeignKey("ai_messages.id", ondelete="SET NULL"), nullable=True)
    user_id = Column(Uuid(as_uuid=False), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    tool_name = Column(String(100), nullable=False)
    input = Column(JSONType, nullable=False, default=dict)
    output = Column(JSONType, nullable=False, default=dict)
    status = Column(String(32), nullable=False, default="completed")
    execution_time = Column(Float, nullable=False, default=0.0)
    created_at = Column(DateTime(timezone=True), nullable=False, default=_utcnow)

    conversation = relationship("AIConversation", back_populates="tool_executions")


class AIConversationSummary(Base):
    __tablename__ = "ai_conversation_summaries"

    id = Column(Uuid(as_uuid=False), primary_key=True, default=lambda: str(uuid.uuid4()))
    conversation_id = Column(
        Uuid(as_uuid=False),
        ForeignKey("ai_conversations.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
    )
    user_id = Column(Uuid(as_uuid=False), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    summary = Column(Text, nullable=False, default="")
    turns_summarized = Column(Integer, nullable=False, default=0)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow)


class AIUserMemory(Base):
    __tablename__ = "ai_user_memory"

    id = Column(Uuid(as_uuid=False), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(Uuid(as_uuid=False), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    memory_content = Column(Text, nullable=False)
    memory_type = Column(String(32), nullable=False, default="general")
    source = Column(String(64), nullable=False, default="user_approved")
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=_utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow)


class AIDocumentChunk(Base):
    __tablename__ = "ai_document_chunks"
    __table_args__ = (UniqueConstraint("user_id", "chunk_key", name="uq_ai_chunks_user_key"),)

    id = Column(Uuid(as_uuid=False), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(Uuid(as_uuid=False), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    document_id = Column(Uuid(as_uuid=False), nullable=True, index=True)
    chunk_key = Column(String(200), nullable=False)
    chunk_text = Column(Text, nullable=False)
    page_number = Column(Integer, nullable=False, default=1)
    section_name = Column(String(120), nullable=False, default="general")
    document_type = Column(String(64), nullable=False, default="certificate")
    metadata_json = Column("metadata", JSONType, nullable=False, default=dict)
    embedding = Column(Vector384Type(), nullable=True)
    embedding_model = Column(String(128), nullable=False, default="local-hash-ngram-384v1")
    embedding_dim = Column(Integer, nullable=False, default=384)
    created_at = Column(DateTime(timezone=True), nullable=False, default=_utcnow)


class AIUserSettings(Base):
    __tablename__ = "ai_user_settings"

    user_id = Column(Uuid(as_uuid=False), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    default_provider = Column(String(64), nullable=False, default="certinexus")
    default_model = Column(String(128), nullable=False, default="certinexus-rag-v2")
    default_mode = Column(String(48), nullable=False, default="general")
    response_style = Column(String(32), nullable=False, default="balanced")
    temperature = Column(Float, nullable=False, default=0.35)
    max_tokens = Column(Integer, nullable=False, default=1500)
    streaming_enabled = Column(Boolean, nullable=False, default=True)
    preferred_language = Column(String(32), nullable=False, default="en")
    explanation_level = Column(String(32), nullable=False, default="university")
    allow_external_for_private_docs = Column(Boolean, nullable=False, default=False)
    allow_portfolio_rag = Column(Boolean, nullable=False, default=True)
    allow_memory = Column(Boolean, nullable=False, default=True)
    retention_days = Column(Integer, nullable=False, default=180)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow)


class AIObservabilityLog(Base):
    __tablename__ = "ai_observability_logs"

    id = Column(Uuid(as_uuid=False), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(Uuid(as_uuid=False), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    conversation_id = Column(
        Uuid(as_uuid=False),
        ForeignKey("ai_conversations.id", ondelete="SET NULL"),
        nullable=True,
    )
    provider = Column(String(64), nullable=False, default="certinexus")
    model = Column(String(128), nullable=False, default="certinexus-rag-v2")
    first_token_ms = Column(Float, nullable=False, default=0.0)
    total_latency_ms = Column(Float, nullable=False, default=0.0)
    retrieval_ms = Column(Float, nullable=False, default=0.0)
    input_tokens = Column(Integer, nullable=False, default=0)
    output_tokens = Column(Integer, nullable=False, default=0)
    retrieval_count = Column(Integer, nullable=False, default=0)
    tool_count = Column(Integer, nullable=False, default=0)
    retry_count = Column(Integer, nullable=False, default=0)
    status = Column(String(32), nullable=False, default="completed")
    error_code = Column(String(128), nullable=False, default="")
    created_at = Column(DateTime(timezone=True), nullable=False, default=_utcnow)


class AIToolApproval(Base):
    __tablename__ = "ai_tool_approvals"

    id = Column(Uuid(as_uuid=False), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(Uuid(as_uuid=False), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    conversation_id = Column(
        Uuid(as_uuid=False),
        ForeignKey("ai_conversations.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    message_id = Column(Uuid(as_uuid=False), ForeignKey("ai_messages.id", ondelete="SET NULL"), nullable=True)
    approval_token = Column(String(96), nullable=False, unique=True)
    action_type = Column(String(64), nullable=False)
    tool_name = Column(String(100), nullable=False)
    target_resource_type = Column(String(64), nullable=False, default="workspace")
    target_resource_id = Column(String(128), nullable=False, default="")
    action_description = Column(Text, nullable=False, default="")
    consequences = Column(Text, nullable=False, default="")
    proposed_payload = Column(JSONType, nullable=False, default=dict)
    status = Column(String(32), nullable=False, default="pending")
    execution_result = Column(JSONType, nullable=False, default=dict)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    resolved_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=_utcnow)


class AIAgentRun(Base):
    __tablename__ = "ai_agent_runs"

    id = Column(Uuid(as_uuid=False), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(Uuid(as_uuid=False), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    conversation_id = Column(
        Uuid(as_uuid=False),
        ForeignKey("ai_conversations.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    message_id = Column(Uuid(as_uuid=False), ForeignKey("ai_messages.id", ondelete="SET NULL"), nullable=True)
    workflow_name = Column(String(64), nullable=False, default="general")
    assistant_mode = Column(String(48), nullable=False, default="general")
    status = Column(String(32), nullable=False, default="running")
    step_count = Column(Integer, nullable=False, default=0)
    max_steps = Column(Integer, nullable=False, default=6)
    total_latency_ms = Column(Float, nullable=False, default=0.0)
    error_message = Column(Text, nullable=False, default="")
    created_at = Column(DateTime(timezone=True), nullable=False, default=_utcnow)
    completed_at = Column(DateTime(timezone=True), nullable=True)

    events = relationship(
        "AIAgentEvent",
        back_populates="run",
        cascade="all, delete-orphan",
        order_by="AIAgentEvent.step_index",
    )


class AIAgentEvent(Base):
    __tablename__ = "ai_agent_events"

    id = Column(Uuid(as_uuid=False), primary_key=True, default=lambda: str(uuid.uuid4()))
    run_id = Column(
        Uuid(as_uuid=False),
        ForeignKey("ai_agent_runs.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id = Column(Uuid(as_uuid=False), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    step_index = Column(Integer, nullable=False, default=0)
    node_name = Column(String(64), nullable=False)
    summary = Column(Text, nullable=False, default="")
    status = Column(String(32), nullable=False, default="completed")
    metadata_json = Column("metadata", JSONType, nullable=False, default=dict)
    duration_ms = Column(Float, nullable=False, default=0.0)
    created_at = Column(DateTime(timezone=True), nullable=False, default=_utcnow)

    run = relationship("AIAgentRun", back_populates="events")


class AISavedPrompt(Base):
    __tablename__ = "ai_saved_prompts"

    id = Column(Uuid(as_uuid=False), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(Uuid(as_uuid=False), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(Text, nullable=False)
    prompt_text = Column(Text, nullable=False)
    mode = Column(String(48), nullable=False, default="general")
    category = Column(String(64), nullable=False, default="general")
    created_at = Column(DateTime(timezone=True), nullable=False, default=_utcnow)


class AISavedResponse(Base):
    __tablename__ = "ai_saved_responses"

    id = Column(Uuid(as_uuid=False), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(Uuid(as_uuid=False), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    conversation_id = Column(
        Uuid(as_uuid=False),
        ForeignKey("ai_conversations.id", ondelete="SET NULL"),
        nullable=True,
    )
    source_message_id = Column(Uuid(as_uuid=False), ForeignKey("ai_messages.id", ondelete="SET NULL"), nullable=True)
    title = Column(Text, nullable=False)
    content = Column(Text, nullable=False)
    citations = Column(JSONType, nullable=False, default=list)
    created_at = Column(DateTime(timezone=True), nullable=False, default=_utcnow)
