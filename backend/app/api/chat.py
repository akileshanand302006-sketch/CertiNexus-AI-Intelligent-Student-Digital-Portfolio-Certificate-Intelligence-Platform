"""
CertiNexus AI — Complete AI Assistant Workspace API (FastAPI Streaming, RAG, Tools & Memory)

Preserves legacy `/message` and `/suggestions` endpoints while adding:
- Multi-LLM catalog & user settings (`/models`, `/settings`)
- Persistent conversation management (`/conversations`, search, folders, pin, archive, export MD/TXT/PDF)
- Multimodal attachment upload + OCR extraction (`/conversations/{id}/attachments`)
- Real-time SSE streaming with tool execution events & citations (`/conversations/{id}/stream`)
- Feedback, edit/resubmit, regenerate (preserving history), and continue generation
- User-approved Level-3 memory (`/memory`), RAG re-index, and real observability metrics (`/observability`)
"""

from __future__ import annotations

import io
import os
import re
import tempfile
import uuid
from collections import defaultdict, deque
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.responses import Response, StreamingResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.auth import get_current_user_dep
from app.core.config import settings
from app.database.connection import get_db
from app.models.ai_assistant import (
    AIAttachment,
    AIConversation,
    AIConversationSummary,
    AIMessage,
    AIObservabilityLog,
    AIToolExecution,
    AIUserMemory,
)
from app.models.certificate import Certificate, ChatMessage, Conversation, ResumeRecord
from app.models.user import User
from app.services.academic_reconciliation_service import build_academic_trajectory
from app.services.ai_orchestrator_service import (
    get_or_create_user_settings,
    orchestrate_chat_stream,
)
from app.services.hybrid_rag_service import build_document_aware_chunks, sync_user_document_chunks
from app.services.llm_gateway import get_model_catalog
from app.services.rag_service import answer_portfolio_query
from app.services.skill_graph_service import build_skill_graph
from app.services.supabase_service import delete_object, is_supabase_storage_enabled, upload_bytes

router = APIRouter()

# In-memory per-user sliding window limiter (40 streaming requests per 5 minutes)
_RATE_WINDOW_SEC = 300
_RATE_MAX_REQ = 40
_USER_REQ_TIMES: Dict[str, deque] = defaultdict(deque)

ALLOWED_ATTACHMENT_EXTS = {".pdf", ".docx", ".txt", ".md", ".png", ".jpg", ".jpeg", ".webp"}
MAX_ATTACHMENT_BYTES = 12 * 1024 * 1024


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _check_rate_limit(user_id: str) -> None:
    now = datetime.now(timezone.utc).timestamp()
    dq = _USER_REQ_TIMES[user_id]
    while dq and (now - dq[0]) > _RATE_WINDOW_SEC:
        dq.popleft()
    if len(dq) >= _RATE_MAX_REQ:
        raise HTTPException(status_code=429, detail="Rate limit exceeded. Please wait briefly before sending more prompts.")
    dq.append(now)


def _get_owned_conversation(db: Session, conv_id: str, user_id: str) -> AIConversation:
    conv = (
        db.query(AIConversation)
        .filter(AIConversation.id == conv_id, AIConversation.user_id == user_id)
        .first()
    )
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found")
    return conv


def _serialize_conversation(c: AIConversation, last_preview: str = "", message_count: int = 0) -> Dict[str, Any]:
    return {
        "id": c.id,
        "title": c.title,
        "folder_id": c.folder_id,
        "provider": c.provider,
        "model": c.model,
        "status": c.status,
        "is_pinned": bool(c.is_pinned),
        "is_archived": bool(c.is_archived),
        "last_preview": last_preview[:140],
        "message_count": message_count,
        "created_at": c.created_at.isoformat() if c.created_at else None,
        "updated_at": c.updated_at.isoformat() if c.updated_at else None,
    }


def _serialize_message(m: AIMessage) -> Dict[str, Any]:
    return {
        "id": m.id,
        "conversation_id": m.conversation_id,
        "parent_message_id": m.parent_message_id,
        "role": m.role,
        "content": m.content,
        "message_parts": m.message_parts or [],
        "status": m.status,
        "provider": m.provider,
        "model": m.model,
        "token_usage": m.token_usage or {},
        "latency_ms": float(m.latency_ms or 0.0),
        "first_token_ms": float(m.first_token_ms or 0.0),
        "feedback": m.feedback,
        "created_at": m.created_at.isoformat() if m.created_at else None,
        "completed_at": m.completed_at.isoformat() if m.completed_at else None,
    }


# =============================================================================
# Legacy Compatible Endpoints (/message, /suggestions)
# =============================================================================

class ChatMessageRequest(BaseModel):
    message: str
    history: Optional[List[Dict[str, str]]] = []


class ChatMessageResponse(BaseModel):
    reply: str
    suggested_questions: List[str]
    referenced_certificates: List[Dict[str, Any]] = []
    citations: List[Dict[str, Any]] = []
    retrieval_backend: str = "bm25_structured"


@router.post("/message", response_model=ChatMessageResponse)
async def chat_message(
    data: ChatMessageRequest,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Legacy compatible synchronous RAG endpoint."""
    if not data.message or not data.message.strip():
        raise HTTPException(status_code=400, detail="Message cannot be empty")

    certs = db.query(Certificate).filter(Certificate.user_id == user.id).order_by(Certificate.created_at.desc()).all()
    skill_graph = build_skill_graph(user.id, user.full_name or user.username, certs)
    academic = build_academic_trajectory(certs)
    rag_res = answer_portfolio_query(
        query=data.message,
        user_id=user.id,
        certificates=certs,
        skill_graph=skill_graph,
        academic_trajectory=academic,
    )
    suggestions = [
        "Which skills have evidence from both projects and coursework?",
        "Summarize my academic performance across semesters",
        "Find all credentials with accessible issuer verification links",
        "Show my internship experience",
    ]
    referenced = [
        {"id": c["document_id"], "title": c["title"], "page": c["page"], "is_confirmed": c["is_confirmed"]}
        for c in rag_res.get("citations", [])
    ]

    try:
        conv = db.query(Conversation).filter(Conversation.user_id == user.id).order_by(Conversation.updated_at.desc()).first()
        if not conv:
            conv = Conversation(user_id=user.id, title=(data.message.strip()[:80] or "Career Advisor Chat"))
            db.add(conv)
            db.flush()
        db.add(ChatMessage(conversation_id=conv.id, user_id=user.id, role="user", content=data.message.strip(), context_certificate_ids=[r["id"] for r in referenced]))
        db.add(ChatMessage(conversation_id=conv.id, user_id=user.id, role="assistant", content=rag_res["reply"], context_certificate_ids=[r["id"] for r in referenced]))
        db.commit()
    except Exception:
        db.rollback()

    return ChatMessageResponse(
        reply=rag_res["reply"],
        suggested_questions=suggestions,
        referenced_certificates=referenced,
        citations=rag_res.get("citations", []),
        retrieval_backend=rag_res.get("retrieval_backend", "bm25_structured"),
    )


@router.get("/suggestions")
async def get_initial_suggestions(
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    count = db.query(Certificate).filter(Certificate.user_id == user.id).count()
    categorized = {
        "Academic": [
            "Analyze my academic performance.",
            "Summarize my semester results.",
            "Identify my strongest subjects.",
            "Help me improve my academic progress.",
        ],
        "Documents": [
            "Summarize my uploaded certificates.",
            "Find important details in my documents.",
            "Explain the information in my marksheet.",
            "Identify missing information in my portfolio.",
        ],
        "Career": [
            "Review my resume.",
            "Suggest improvements for an SDE role.",
            "Identify skill gaps for software development.",
            "Help me prepare for placements.",
        ],
        "Projects": [
            "Analyze my projects.",
            "Suggest improvements to my portfolio.",
            "Identify technologies used across my projects.",
            "Help me explain my projects in interviews.",
        ],
    }
    flat = [categorized["Academic"][0], categorized["Documents"][0], categorized["Career"][0], categorized["Projects"][0]]
    return {
        "welcome": (
            f"Hello {user.full_name or user.username or 'there'}! Your {count} authorized record(s) are ready for hybrid RAG & tool analysis."
            if count > 0
            else f"Hello {user.full_name or user.username or 'there'}! Upload marksheets, certificates, or resumes—or attach a file below—to get started."
        ),
        "suggestions": flat,
        "categorized_prompts": categorized,
        "document_count": count,
    }


# =============================================================================
# Workspace Models & User AI Settings
# =============================================================================

@router.get("/models")
async def list_available_models(user: User = Depends(get_current_user_dep)):
    return await get_model_catalog(include_ollama_probe=True)


class UpdateAISettingsRequest(BaseModel):
    default_provider: Optional[str] = None
    default_model: Optional[str] = None
    response_style: Optional[str] = None
    temperature: Optional[float] = None
    max_tokens: Optional[int] = None
    streaming_enabled: Optional[bool] = None
    preferred_language: Optional[str] = None
    explanation_level: Optional[str] = None
    allow_external_for_private_docs: Optional[bool] = None
    allow_portfolio_rag: Optional[bool] = None
    allow_memory: Optional[bool] = None
    retention_days: Optional[int] = None


def _serialize_settings(s: Any) -> Dict[str, Any]:
    return {
        "default_provider": s.default_provider,
        "default_model": s.default_model,
        "response_style": s.response_style,
        "temperature": float(s.temperature),
        "max_tokens": int(s.max_tokens),
        "streaming_enabled": bool(s.streaming_enabled),
        "preferred_language": s.preferred_language,
        "explanation_level": s.explanation_level,
        "allow_external_for_private_docs": bool(s.allow_external_for_private_docs),
        "allow_portfolio_rag": bool(s.allow_portfolio_rag),
        "allow_memory": bool(s.allow_memory),
        "retention_days": int(s.retention_days),
    }


@router.get("/settings")
async def get_ai_settings(user: User = Depends(get_current_user_dep), db: Session = Depends(get_db)):
    return _serialize_settings(get_or_create_user_settings(db, user.id))


@router.put("/settings")
async def update_ai_settings(
    req: UpdateAISettingsRequest,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    st = get_or_create_user_settings(db, user.id)
    data = req.model_dump(exclude_unset=True)
    for k, v in data.items():
        if k == "temperature":
            v = max(0.0, min(1.5, float(v)))
        elif k == "max_tokens":
            v = max(256, min(4096, int(v)))
        elif k == "retention_days":
            v = max(1, min(3650, int(v)))
        setattr(st, k, v)
    db.commit()
    db.refresh(st)
    return _serialize_settings(st)


# =============================================================================
# Conversations CRUD, Search, Folders, Pin, Archive, Duplicate & Export
# =============================================================================

class CreateConversationRequest(BaseModel):
    title: Optional[str] = "New Conversation"
    folder_id: Optional[str] = "general"
    provider: Optional[str] = None
    model: Optional[str] = None


class PatchConversationRequest(BaseModel):
    title: Optional[str] = None
    folder_id: Optional[str] = None
    is_pinned: Optional[bool] = None
    is_archived: Optional[bool] = None
    provider: Optional[str] = None
    model: Optional[str] = None


@router.get("/conversations")
async def list_conversations(
    q: Optional[str] = Query(None),
    folder_id: Optional[str] = Query(None),
    archived: bool = Query(False),
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    query = db.query(AIConversation).filter(
        AIConversation.user_id == user.id,
        AIConversation.is_archived == archived,
    )
    if folder_id and folder_id != "all":
        query = query.filter(AIConversation.folder_id == folder_id)

    convs = query.order_by(AIConversation.is_pinned.desc(), AIConversation.updated_at.desc()).limit(100).all()

    q_clean = (q or "").strip().lower()
    out = []
    for c in convs:
        msgs = c.messages or []
        last_txt = msgs[-1].content if msgs else ""
        if q_clean:
            title_hit = q_clean in (c.title or "").lower()
            msg_hit = any(q_clean in (m.content or "").lower() for m in msgs)
            att_hit = any(q_clean in (a.filename or "").lower() for a in (c.attachments or []))
            if not (title_hit or msg_hit or att_hit):
                continue
        out.append(_serialize_conversation(c, last_preview=last_txt, message_count=len(msgs)))

    return {"conversations": out}


@router.post("/conversations")
async def create_conversation(
    req: CreateConversationRequest,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    st = get_or_create_user_settings(db, user.id)
    conv = AIConversation(
        user_id=user.id,
        title=(req.title or "New Conversation").strip()[:120] or "New Conversation",
        folder_id=(req.folder_id or "general").strip().lower(),
        provider=req.provider or st.default_provider,
        model=req.model or st.default_model,
    )
    db.add(conv)
    db.commit()
    db.refresh(conv)
    return _serialize_conversation(conv)


@router.get("/conversations/{conv_id}")
async def get_conversation_detail(
    conv_id: str,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    c = _get_owned_conversation(db, conv_id, user.id)
    summary_row = db.query(AIConversationSummary).filter(AIConversationSummary.conversation_id == c.id).first()
    memories = (
        db.query(AIUserMemory)
        .filter(AIUserMemory.user_id == user.id, AIUserMemory.is_active == True)  # noqa: E712
        .order_by(AIUserMemory.updated_at.desc())
        .all()
    )
    return {
        "conversation": _serialize_conversation(c, message_count=len(c.messages or [])),
        "messages": [_serialize_message(m) for m in (c.messages or [])],
        "attachments": [
            {
                "id": a.id,
                "filename": a.filename,
                "mime_type": a.mime_type,
                "file_size": a.file_size,
                "processing_status": a.processing_status,
                "extracted_preview": (a.extracted_text or "")[:240],
                "created_at": a.created_at.isoformat() if a.created_at else None,
            }
            for a in (c.attachments or [])
        ],
        "tool_executions": [
            {
                "id": t.id,
                "tool_name": t.tool_name,
                "status": t.status,
                "execution_time_ms": t.execution_time,
                "created_at": t.created_at.isoformat() if t.created_at else None,
            }
            for t in (c.tool_executions or [])[:25]
        ],
        "summary": summary_row.summary if summary_row else "",
        "memories": [
            {"id": m.id, "memory_content": m.memory_content, "memory_type": m.memory_type, "source": m.source}
            for m in memories
        ],
    }


@router.patch("/conversations/{conv_id}")
async def patch_conversation(
    conv_id: str,
    req: PatchConversationRequest,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    c = _get_owned_conversation(db, conv_id, user.id)
    for k, v in req.model_dump(exclude_unset=True).items():
        setattr(c, k, v)
    c.updated_at = _utcnow()
    db.commit()
    db.refresh(c)
    return _serialize_conversation(c, message_count=len(c.messages or []))


@router.delete("/conversations/{conv_id}")
async def delete_conversation(
    conv_id: str,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    c = _get_owned_conversation(db, conv_id, user.id)
    for att in list(c.attachments or []):
        if att.storage_path and is_supabase_storage_enabled():
            delete_object(att.storage_bucket or settings.SUPABASE_DOCS_BUCKET, att.storage_path)
    db.delete(c)
    db.commit()
    return {"status": "deleted", "id": conv_id}


@router.post("/conversations/{conv_id}/duplicate")
async def duplicate_conversation(
    conv_id: str,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    src = _get_owned_conversation(db, conv_id, user.id)
    copy_c = AIConversation(
        user_id=user.id,
        title=f"{src.title} (Copy)",
        folder_id=src.folder_id,
        provider=src.provider,
        model=src.model,
    )
    db.add(copy_c)
    db.flush()
    for m in src.messages or []:
        db.add(
            AIMessage(
                conversation_id=copy_c.id,
                user_id=user.id,
                role=m.role,
                content=m.content,
                message_parts=m.message_parts,
                status=m.status,
                provider=m.provider,
                model=m.model,
                token_usage=m.token_usage,
            )
        )
    db.commit()
    db.refresh(copy_c)
    return _serialize_conversation(copy_c, message_count=len(src.messages or []))


@router.get("/conversations/{conv_id}/export")
async def export_conversation(
    conv_id: str,
    format: str = Query("md", pattern="^(md|txt|pdf)$"),
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    c = _get_owned_conversation(db, conv_id, user.id)
    safe_name = "".join(ch if ch.isalnum() or ch in "-_" else "_" for ch in (c.title or "chat")).strip("_") or "chat"

    if format == "txt":
        lines = [f"CertiNexus AI Conversation: {c.title}", f"Folder: {c.folder_id} | Model: {c.provider}:{c.model}", "=" * 60, ""]
        for m in c.messages or []:
            lines.append(f"[{m.role.upper()}] ({m.created_at.strftime('%Y-%m-%d %H:%M') if m.created_at else ''})")
            lines.append(m.content or "")
            lines.append("")
        return Response(
            content="\n".join(lines).encode("utf-8"),
            media_type="text/plain; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="{safe_name}.txt"'},
        )

    if format == "pdf":
        from reportlab.lib.pagesizes import A4
        from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
        from reportlab.lib.units import mm
        from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer
        from xml.sax.saxutils import escape

        buf = io.BytesIO()
        doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm, topMargin=18 * mm, bottomMargin=18 * mm)
        styles = getSampleStyleSheet()
        story = [
            Paragraph(escape(c.title or "CertiNexus AI Conversation"), styles["Title"]),
            Paragraph(escape(f"Folder: {c.folder_id} • Model: {c.provider}:{c.model}"), styles["Normal"]),
            Spacer(1, 10),
        ]
        role_st = ParagraphStyle("Role", parent=styles["Heading3"], spaceBefore=8, spaceAfter=3)
        for m in c.messages or []:
            story.append(Paragraph(escape(f"{m.role.upper()}"), role_st))
            body_html = escape(m.content or "").replace("\n", "<br/>")
            story.append(Paragraph(body_html, styles["Normal"]))
        doc.build(story)
        return Response(
            content=buf.getvalue(),
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="{safe_name}.pdf"'},
        )

    md_lines = [f"# {c.title}", f"*Folder:* `{c.folder_id}` • *Model:* `{c.provider}:{c.model}`", ""]
    for m in c.messages or []:
        md_lines.append(f"### {'Student' if m.role == 'user' else 'CertiNexus AI'}")
        md_lines.append(m.content or "")
        md_lines.append("")
    return Response(
        content="\n".join(md_lines).encode("utf-8"),
        media_type="text/markdown; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{safe_name}.md"'},
    )


# =============================================================================
# Multimodal File Attachments (PDF, DOCX, TXT, PNG, JPG, WebP)
# =============================================================================

@router.post("/conversations/{conv_id}/attachments")
async def upload_chat_attachment(
    conv_id: str,
    file: UploadFile = File(...),
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    c = _get_owned_conversation(db, conv_id, user.id)
    filename = file.filename or "attachment"
    ext = os.path.splitext(filename)[1].lower()
    if ext not in ALLOWED_ATTACHMENT_EXTS:
        raise HTTPException(status_code=400, detail=f"Unsupported file type '{ext}'. Allowed: PDF, DOCX, TXT, PNG, JPG, WebP.")

    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(raw) > MAX_ATTACHMENT_BYTES:
        raise HTTPException(status_code=400, detail="File exceeds 12 MB limit.")

    # Basic signature sanity check to prevent masqueraded executables
    if ext == ".pdf" and not raw[:8].startswith(b"%PDF"):
        raise HTTPException(status_code=400, detail="Invalid PDF file header.")
    if ext == ".png" and not raw.startswith(b"\x89PNG"):
        raise HTTPException(status_code=400, detail="Invalid PNG file header.")

    extracted_text = ""
    meta: Dict[str, Any] = {"ext": ext}
    if ext in (".txt", ".md"):
        extracted_text = raw.decode("utf-8", errors="replace")
    elif ext == ".docx":
        import docx

        d = docx.Document(io.BytesIO(raw))
        extracted_text = "\n".join(p.text.strip() for p in d.paragraphs if p.text and p.text.strip())
    else:
        from ml.ocr.layout_engine import HybridLayoutEngine

        mime_map = {
            ".pdf": "application/pdf",
            ".png": "image/png",
            ".jpg": "image/jpeg",
            ".jpeg": "image/jpeg",
            ".webp": "image/webp",
        }
        fd, tmp = tempfile.mkstemp(suffix=ext)
        try:
            with os.fdopen(fd, "wb") as f:
                f.write(raw)
            eng = HybridLayoutEngine()
            dl = eng.process_file(tmp, mime_map.get(ext, "application/octet-stream"))
            extracted_text = (dl.reading_order_text or dl.full_text or "").strip()
            meta["page_count"] = dl.page_count
        finally:
            try:
                os.remove(tmp)
            except OSError:
                pass

    storage_path = f"{user.id}/chat_attachments/{c.id}/{uuid.uuid4()}_{os.path.basename(filename)}"
    if is_supabase_storage_enabled():
        try:
            upload_bytes(settings.SUPABASE_DOCS_BUCKET, storage_path, raw, file.content_type or "application/octet-stream")
        except Exception:
            pass

    att = AIAttachment(
        user_id=user.id,
        conversation_id=c.id,
        filename=filename,
        mime_type=file.content_type or "application/octet-stream",
        file_size=len(raw),
        storage_bucket=settings.SUPABASE_DOCS_BUCKET,
        storage_path=storage_path,
        processing_status="completed",
        extracted_text=extracted_text[:20000],
        metadata_json=meta,
    )
    db.add(att)
    db.commit()
    db.refresh(att)
    return {
        "id": att.id,
        "filename": att.filename,
        "mime_type": att.mime_type,
        "file_size": att.file_size,
        "processing_status": att.processing_status,
        "extracted_preview": att.extracted_text[:280],
        "metadata": att.metadata_json,
    }


# =============================================================================
# Real-time SSE Streaming Chat Endpoint (Stream + Regenerate + Edit + Continue)
# =============================================================================

class StreamChatRequest(BaseModel):
    message: str
    provider: Optional[str] = None
    model: Optional[str] = None
    attachment_ids: Optional[List[str]] = []
    regenerate_message_id: Optional[str] = None
    edit_message_id: Optional[str] = None
    explicit_approval: bool = False


@router.post("/conversations/{conv_id}/stream")
async def stream_conversation_reply(
    conv_id: str,
    req: StreamChatRequest,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    _check_rate_limit(user.id)
    conv = _get_owned_conversation(db, conv_id, user.id)
    prompt = (req.message or "").strip()
    if not prompt:
        raise HTTPException(status_code=400, detail="Message cannot be empty.")

    # Handle Edit & Resubmit cleanly without losing auditability
    if req.edit_message_id:
        old_u = db.query(AIMessage).filter(AIMessage.id == req.edit_message_id, AIMessage.conversation_id == conv.id, AIMessage.user_id == user.id).first()
        if old_u and old_u.role == "user":
            old_u.content = prompt
            db.commit()
            user_msg = old_u
        else:
            user_msg = AIMessage(conversation_id=conv.id, user_id=user.id, role="user", content=prompt, status="completed")
            db.add(user_msg)
            db.commit()
            db.refresh(user_msg)
    elif req.regenerate_message_id:
        # Preserve previous assistant variant inside old message_parts before appending regenerated turn
        prev_asst = db.query(AIMessage).filter(AIMessage.id == req.regenerate_message_id, AIMessage.conversation_id == conv.id, AIMessage.user_id == user.id).first()
        user_msg = None
        if prev_asst and prev_asst.parent_message_id:
            user_msg = db.query(AIMessage).filter(AIMessage.id == prev_asst.parent_message_id, AIMessage.conversation_id == conv.id).first()
        if prev_asst:
            parts = list(prev_asst.message_parts or [])
            parts.append({"type": "archived_variant_note", "archived_at": _utcnow().isoformat()})
            prev_asst.message_parts = parts
            db.commit()
        if not user_msg:
            user_msg = AIMessage(conversation_id=conv.id, user_id=user.id, role="user", content=prompt, status="completed")
            db.add(user_msg)
            db.commit()
            db.refresh(user_msg)
    else:
        user_msg = AIMessage(
            conversation_id=conv.id,
            user_id=user.id,
            role="user",
            content=prompt,
            message_parts=[{"type": "text", "text": prompt}],
            status="completed",
        )
        db.add(user_msg)
        db.commit()
        db.refresh(user_msg)

    atts = []
    if req.attachment_ids:
        atts = (
            db.query(AIAttachment)
            .filter(AIAttachment.user_id == user.id, AIAttachment.id.in_(req.attachment_ids))
            .all()
        )
        for a in atts:
            if not a.message_id:
                a.message_id = user_msg.id
        db.commit()

    return StreamingResponse(
        orchestrate_chat_stream(
            db=db,
            user=user,
            conversation=conv,
            user_message_obj=user_msg,
            prompt_text=prompt,
            requested_provider=req.provider,
            requested_model=req.model,
            attachments=atts or None,
            explicit_approval=req.explicit_approval,
        ),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


# =============================================================================
# Message Feedback, Deletion, Level-3 User Memory, RAG Sync & Observability
# =============================================================================

class FeedbackRequest(BaseModel):
    feedback: Optional[str] = None  # 'up' | 'down' | null


@router.post("/messages/{message_id}/feedback")
async def set_message_feedback(
    message_id: str,
    req: FeedbackRequest,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    m = db.query(AIMessage).filter(AIMessage.id == message_id, AIMessage.user_id == user.id).first()
    if not m:
        raise HTTPException(status_code=404, detail="Message not found")
    m.feedback = req.feedback if req.feedback in ("up", "down") else None
    db.commit()
    return {"id": m.id, "feedback": m.feedback}


@router.delete("/messages/{message_id}")
async def delete_message(
    message_id: str,
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    m = db.query(AIMessage).filter(AIMessage.id == message_id, AIMessage.user_id == user.id).first()
    if not m:
        raise HTTPException(status_code=404, detail="Message not found")
    db.delete(m)
    db.commit()
    return {"status": "deleted", "id": message_id}


class MemoryRequest(BaseModel):
    memory_content: str
    memory_type: str = "career"


@router.get("/memory")
async def list_user_memories(user: User = Depends(get_current_user_dep), db: Session = Depends(get_db)):
    rows = (
        db.query(AIUserMemory)
        .filter(AIUserMemory.user_id == user.id)
        .order_by(AIUserMemory.updated_at.desc())
        .all()
    )
    return {
        "memories": [
            {
                "id": r.id,
                "memory_content": r.memory_content,
                "memory_type": r.memory_type,
                "source": r.source,
                "is_active": bool(r.is_active),
                "updated_at": r.updated_at.isoformat() if r.updated_at else None,
            }
            for r in rows
        ]
    }


@router.post("/memory")
async def add_user_memory(req: MemoryRequest, user: User = Depends(get_current_user_dep), db: Session = Depends(get_db)):
    raw = (req.memory_content or "").strip()
    if not raw:
        raise HTTPException(status_code=400, detail="Memory content cannot be empty.")
    # Reject storing raw Aadhaar or PAN identity numbers in general-purpose memory
    if re.search(r"\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b", raw) or re.search(r"\b[A-Z]{5}\d{4}[A-Z]\b", raw):
        raise HTTPException(status_code=400, detail="Do not store sensitive identity numbers (Aadhaar/PAN) in assistant memory.")
    row = AIUserMemory(
        user_id=user.id,
        memory_content=raw[:400],
        memory_type=req.memory_type or "general",
        source="user_approved",
        is_active=True,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id, "memory_content": row.memory_content, "memory_type": row.memory_type, "source": row.source}


@router.delete("/memory/{mem_id}")
async def delete_user_memory(mem_id: str, user: User = Depends(get_current_user_dep), db: Session = Depends(get_db)):
    row = db.query(AIUserMemory).filter(AIUserMemory.id == mem_id, AIUserMemory.user_id == user.id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Memory item not found")
    db.delete(row)
    db.commit()
    return {"status": "deleted", "id": mem_id}


@router.post("/rag/reindex")
async def reindex_user_rag(user: User = Depends(get_current_user_dep), db: Session = Depends(get_db)):
    certs = db.query(Certificate).filter(Certificate.user_id == user.id).all()
    resumes = db.query(ResumeRecord).filter(ResumeRecord.user_id == user.id).all()
    atts = db.query(AIAttachment).filter(AIAttachment.user_id == user.id).all()
    sg = build_skill_graph(user.id, user.full_name or user.username, certs)
    acad = build_academic_trajectory(certs)
    chunks = build_document_aware_chunks(user.id, certs, resumes, atts, sg, acad)
    model_used = await sync_user_document_chunks(db, user.id, chunks)
    return {"indexed_chunks": len(chunks), "embedding_model": model_used}


@router.get("/observability")
async def get_ai_observability_metrics(user: User = Depends(get_current_user_dep), db: Session = Depends(get_db)):
    """Return real non-fabricated observability statistics for the authenticated user's assistant sessions."""
    logs = (
        db.query(AIObservabilityLog)
        .filter(AIObservabilityLog.user_id == user.id)
        .order_by(AIObservabilityLog.created_at.desc())
        .limit(100)
        .all()
    )
    if not logs:
        return {
            "total_requests": 0,
            "avg_first_token_ms": 0.0,
            "avg_latency_ms": 0.0,
            "avg_retrieval_ms": 0.0,
            "failure_rate_pct": 0.0,
            "total_tool_calls": 0,
            "providers_used": {},
        }
    n = len(logs)
    failures = sum(1 for l in logs if l.status == "error")
    prov_counts: Dict[str, int] = {}
    for l in logs:
        prov_counts[l.provider] = prov_counts.get(l.provider, 0) + 1
    return {
        "total_requests": n,
        "avg_first_token_ms": round(sum(float(l.first_token_ms or 0) for l in logs) / n, 1),
        "avg_latency_ms": round(sum(float(l.total_latency_ms or 0) for l in logs) / n, 1),
        "avg_retrieval_ms": round(sum(float(l.retrieval_ms or 0) for l in logs) / n, 1),
        "failure_rate_pct": round((failures / n) * 100.0, 1),
        "total_tool_calls": sum(int(l.tool_count or 0) for l in logs),
        "providers_used": prov_counts,
        "recent": [
            {
                "provider": l.provider,
                "model": l.model,
                "first_token_ms": l.first_token_ms,
                "latency_ms": l.total_latency_ms,
                "retrieval_count": l.retrieval_count,
                "tool_count": l.tool_count,
                "status": l.status,
                "created_at": l.created_at.isoformat() if l.created_at else None,
            }
            for l in logs[:10]
        ],
    }
