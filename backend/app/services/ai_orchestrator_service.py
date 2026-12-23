"""
CertiNexus AI — Conversational Workspace Orchestrator Facade

Delegates to `agent_graph_orchestrator.py` (bounded state-graph workflow routing,
7 AI modes, HITL expiring approval tokens, Zod-compatible Generative UI specs,
hybrid pgvector RAG citations, and dual SSE / Vercel AI SDK v7 streaming).
"""

from __future__ import annotations

from typing import AsyncGenerator, List, Optional

from sqlalchemy.orm import Session

from app.models.ai_assistant import AIAttachment, AIConversation, AIMessage
from app.models.user import User
from app.services.agent_graph_orchestrator import (
    ASSISTANT_MODES,
    get_or_create_user_settings,
    run_agent_graph_stream,
)


async def orchestrate_chat_stream(
    db: Session,
    user: User,
    conversation: AIConversation,
    user_message_obj: AIMessage,
    prompt_text: str,
    requested_provider: Optional[str] = None,
    requested_model: Optional[str] = None,
    requested_mode: Optional[str] = None,
    attachments: Optional[List[AIAttachment]] = None,
    explicit_approval: bool = False,
    protocol: str = "sse",
) -> AsyncGenerator[str, None]:
    async for chunk in run_agent_graph_stream(
        db=db,
        user=user,
        conversation=conversation,
        user_message_obj=user_message_obj,
        prompt_text=prompt_text,
        requested_provider=requested_provider,
        requested_model=requested_model,
        requested_mode=requested_mode,
        attachments=attachments,
        explicit_approval=explicit_approval,
        protocol=protocol,
    ):
        yield chunk


__all__ = [
    "ASSISTANT_MODES",
    "get_or_create_user_settings",
    "orchestrate_chat_stream",
]
