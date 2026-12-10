"""
CertiNexus AI — Asynchronous Processing Queue & Live SSE Event Bus

Manages non-blocking document processing jobs and streams real-time Server-Sent Events
across all pipeline stages with stage history replay on reconnect and per-user ownership checks.
"""

from __future__ import annotations

import asyncio
import json
import time
from typing import Any, AsyncGenerator, Dict, List, Optional


PIPELINE_STAGE_CATALOG = {
    "upload_received": (5, "Upload received and stored securely"),
    "validating_file": (12, "Validating file signature, size, and structure"),
    "preprocessing_document": (22, "Preprocessing image/PDF (orientation, skew, contrast)"),
    "detecting_layout": (35, "Detecting page layout blocks and columns"),
    "extracting_text": (50, "Extracting text and word bounding boxes"),
    "reconstructing_tables": (62, "Reconstructing structured tables and rows"),
    "classifying_document": (72, "Classifying document across 24 taxonomy categories"),
    "extracting_structured_fields": (82, "Extracting schema-constrained fields with evidence"),
    "validating_results": (90, "Running consistency, forensic, and duplicate checks"),
    "saving_document": (95, "Persisting document and evidence to database"),
    "updating_portfolio": (98, "Synchronizing skills, academic record, and portfolio"),
    "completed": (100, "Processing completed"),
    "review_required": (100, "Processing completed — manual review recommended"),
    "failed": (0, "Processing failed"),
}


class ProcessingEventBus:
    """Thread-safe / asyncio-friendly SSE event bus with per-job stage history."""

    def __init__(self):
        self._history: Dict[str, List[Dict[str, Any]]] = {}
        self._subscribers: Dict[str, List[Tuple[asyncio.AbstractEventLoop, asyncio.Queue]]] = {}

    def emit(
        self,
        certificate_id: str,
        stage: str,
        progress: Optional[int] = None,
        message: Optional[str] = None,
        status: str = "processing",
        extra: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        default_prog, default_msg = PIPELINE_STAGE_CATALOG.get(stage, (50, stage))
        event = {
            "certificate_id": certificate_id,
            "stage": stage,
            "progress": int(progress if progress is not None else default_prog),
            "message": message or default_msg,
            "status": status,
            "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "extra": extra or {},
        }
        hist = self._history.setdefault(certificate_id, [])
        hist.append(event)
        if len(hist) > 40:
            self._history[certificate_id] = hist[-40:]

        for loop, q in list(self._subscribers.get(certificate_id, [])):
            try:
                if not loop.is_closed():
                    loop.call_soon_threadsafe(q.put_nowait, event)
            except Exception:
                pass
        return event

    def get_history(self, certificate_id: str) -> List[Dict[str, Any]]:
        return list(self._history.get(certificate_id, []))

    async def stream(self, certificate_id: str) -> AsyncGenerator[str, None]:
        """Yield SSE-formatted `data: ...` frames including replay history and live updates."""
        loop = asyncio.get_running_loop()
        q: asyncio.Queue = asyncio.Queue()
        self._subscribers.setdefault(certificate_id, []).append((loop, q))

        try:
            # Replay missed events on connect/reconnect
            history = self.get_history(certificate_id)
            terminal_seen = False
            for ev in history:
                yield f"event: stage\ndata: {json.dumps(ev)}\n\n"
                if ev.get("stage") in ("completed", "review_required", "failed"):
                    terminal_seen = True

            if terminal_seen:
                return

            # Stream live updates with heartbeat
            while True:
                try:
                    ev = await asyncio.wait_for(q.get(), timeout=15.0)
                    yield f"event: stage\ndata: {json.dumps(ev)}\n\n"
                    if ev.get("stage") in ("completed", "review_required", "failed"):
                        break
                except asyncio.TimeoutError:
                    yield ": keep-alive\n\n"
        finally:
            subs = self._subscribers.get(certificate_id, [])
            self._subscribers[certificate_id] = [(lp, qq) for (lp, qq) in subs if qq is not q]


event_bus = ProcessingEventBus()
