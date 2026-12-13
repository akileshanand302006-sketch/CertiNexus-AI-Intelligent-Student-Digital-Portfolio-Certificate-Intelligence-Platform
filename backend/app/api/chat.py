"""
CertiNexus AI — Semantic Portfolio RAG Assistant API

Answers user questions strictly from authorized user-owned portfolio records,
marksheet subjects, projects, skill graph evidence, and verification links,
returning source citations and distinguishing confirmed vs unconfirmed data.
"""

from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.auth import get_current_user_dep
from app.database.connection import get_db
from app.models.certificate import Certificate, ChatMessage, Conversation
from app.models.user import User
from app.services.academic_reconciliation_service import build_academic_trajectory
from app.services.rag_service import answer_portfolio_query
from app.services.skill_graph_service import build_skill_graph

router = APIRouter()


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
    """
    Retrieval-augmented query over the authenticated user's authorized documents.
    """
    if not data.message or not data.message.strip():
        raise HTTPException(status_code=400, detail="Message cannot be empty")

    certs = (
        db.query(Certificate)
        .filter(Certificate.user_id == user.id)
        .order_by(Certificate.created_at.desc())
        .all()
    )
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

    # Persist conversation turn cleanly to Supabase PostgreSQL
    try:
        conv = (
            db.query(Conversation)
            .filter(Conversation.user_id == user.id)
            .order_by(Conversation.updated_at.desc())
            .first()
        )
        if not conv:
            conv = Conversation(user_id=user.id, title=(data.message.strip()[:80] or "Career Advisor Chat"))
            db.add(conv)
            db.flush()
        db.add(ChatMessage(
            conversation_id=conv.id,
            user_id=user.id,
            role="user",
            content=data.message.strip(),
            context_certificate_ids=[r["id"] for r in referenced],
        ))
        db.add(ChatMessage(
            conversation_id=conv.id,
            user_id=user.id,
            role="assistant",
            content=rag_res["reply"],
            context_certificate_ids=[r["id"] for r in referenced],
        ))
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
    """Get evidence-oriented prompt suggestions for the current user's portfolio."""
    count = db.query(Certificate).filter(Certificate.user_id == user.id).count()
    if count == 0:
        return {
            "welcome": f"Hello {user.full_name or user.username or 'there'}! Upload marksheets, certificates, or your resume to query your verified portfolio with citations.",
            "suggestions": [
                "Summarize my academic performance across semesters",
                "Which skills have evidence from both projects and coursework?",
                "Find all credentials with accessible issuer verification links",
            ],
        }
    return {
        "welcome": f"Hello {user.full_name or user.username}! Your {count} authorized document(s) are indexed for citation-backed RAG queries.",
        "suggestions": [
            "Which skills have evidence from both projects and coursework?",
            "Summarize my academic performance across semesters",
            "Find my machine learning certifications",
            "Find all credentials with accessible issuer verification links",
        ],
    }
