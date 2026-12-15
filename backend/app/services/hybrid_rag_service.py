"""
CertiNexus AI — Hybrid Vector (pgvector) + Full-Text / BM25 RAG Retrieval Engine

Handles document-aware chunking (preserving marksheet subject rows & sections),
PII masking for identity documents, persistent vector sync with automatic model-change
re-embedding, PostgreSQL pgvector + tsvector hybrid retrieval, SQLite cosine+BM25 parity,
and verified source citation generation.
"""

from __future__ import annotations

import logging
import re
import time
from typing import Any, Dict, List, Optional

import numpy as np
from rank_bm25 import BM25Okapi
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.models.ai_assistant import AIAttachment, AIDocumentChunk
from app.models.certificate import Certificate, ResumeRecord
from app.services.embedding_service import (
    EMBEDDING_DIM,
    cosine_similarity,
    generate_embeddings,
    get_active_embedding_model_name,
)

logger = logging.getLogger("certinexus.hybrid_rag")

SENSITIVE_DOC_TYPES = {"aadhaar", "pan", "driving_licence", "passbook", "voter_id", "voter"}


def _mask_sensitive_text(raw: str) -> str:
    txt = re.sub(r"\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b", "[MASKED_ID]", raw or "")
    txt = re.sub(r"\b[A-Z]{5}\d{4}[A-Z]\b", "[MASKED_PAN]", txt)
    return txt


def build_document_aware_chunks(
    user_id: str,
    certificates: List[Certificate],
    resumes: List[ResumeRecord],
    attachments: List[AIAttachment],
    skill_graph: Dict[str, Any],
    academic_trajectory: Dict[str, Any],
) -> List[Dict[str, Any]]:
    """Construct document-aware, non-splitting chunks with complete provenance metadata."""
    chunks: List[Dict[str, Any]] = []

    for cert in certificates:
        if getattr(cert, "user_id", user_id) != user_id:
            continue
        doc_id = str(cert.id)
        title = cert.title or cert.original_filename or "Document"
        doc_type = (cert.document_type or "certificate").lower()
        cat = cert.category or doc_type
        org = cert.organization or cert.institution or ""
        is_confirmed = bool(cert.is_reviewed)
        ext = cert.extraction_data if isinstance(cert.extraction_data, dict) else {}
        auth = ext.get("authenticity", {}) if isinstance(ext.get("authenticity"), dict) else {}
        fields = ext.get("fields", {}) if isinstance(ext.get("fields"), dict) else {}
        ver_status = str(auth.get("authenticity_status") or "unverified")
        ver_url = auth.get("verification_url")

        if doc_type in SENSITIVE_DOC_TYPES:
            chunks.append({
                "chunk_key": f"cert:{doc_id}:summary",
                "document_id": doc_id,
                "document_title": title,
                "document_type": doc_type,
                "page": 1,
                "section_name": "identity_metadata",
                "is_confirmed": is_confirmed,
                "verification_status": ver_status,
                "verification_url": None,
                "text": f"Uploaded identity/administrative document '{title}' (Category: {cat}). Sensitive identity numbers masked for privacy.",
            })
            continue

        skills = list(cert.extracted_skills or [])
        meta_line = (
            f"Document: {title} | Type: {doc_type} | Category: {cat} | Organization: {org or 'N/A'} | "
            f"Issue Date: {cert.issue_date or 'N/A'} | Status: {'Confirmed' if is_confirmed else 'Extracted (unconfirmed)'} | "
            f"Authenticity: {ver_status}"
        )
        if ver_url:
            meta_line += f" | Verification URL: {ver_url}"
        if skills:
            meta_line += f" | Skills: {', '.join(str(s) for s in skills)}"

        chunks.append({
            "chunk_key": f"cert:{doc_id}:meta",
            "document_id": doc_id,
            "document_title": title,
            "document_type": doc_type,
            "page": 1,
            "section_name": "document_summary",
            "is_confirmed": is_confirmed,
            "verification_status": ver_status,
            "verification_url": ver_url,
            "text": meta_line,
        })

        # Keep marksheet subject rows grouped per semester / page so tables never tear arbitrarily
        subjects = fields.get("subjects") if isinstance(fields.get("subjects"), list) else []
        if subjects:
            row_lines = []
            for s in subjects:
                if isinstance(s, dict):
                    row_lines.append(
                        f"{s.get('subject_code') or ''} {s.get('subject_name') or ''}: "
                        f"Internal={s.get('internal_marks')}, External={s.get('external_marks')}, "
                        f"Total={s.get('total_marks')}, Grade={s.get('grade')}, Result={s.get('result')}"
                    )
            for idx in range(0, len(row_lines), 8):
                batch = row_lines[idx : idx + 8]
                page_no = int(subjects[idx].get("source_page") or 1) if isinstance(subjects[idx], dict) else 1
                sem_lbl = fields.get("semester") or "Semester"
                chunks.append({
                    "chunk_key": f"cert:{doc_id}:subjects:{idx}",
                    "document_id": doc_id,
                    "document_title": title,
                    "document_type": "marksheet",
                    "page": page_no,
                    "section_name": f"Marks Table ({sem_lbl})",
                    "is_confirmed": is_confirmed,
                    "verification_status": ver_status,
                    "verification_url": ver_url,
                    "text": f"Marksheet '{title}' ({sem_lbl}) Subjects: " + " ; ".join(batch),
                })

        # Index projects cleanly
        for idx, proj in enumerate(fields.get("projects") if isinstance(fields.get("projects"), list) else []):
            if isinstance(proj, dict) and proj.get("title"):
                chunks.append({
                    "chunk_key": f"cert:{doc_id}:proj:{idx}",
                    "document_id": doc_id,
                    "document_title": title,
                    "document_type": "project",
                    "page": int(proj.get("source_page") or 1),
                    "section_name": f"Project: {proj['title']}",
                    "is_confirmed": is_confirmed,
                    "verification_status": ver_status,
                    "verification_url": ver_url,
                    "text": f"Project in '{title}': {proj['title']}. {proj.get('description') or ''} Technologies: {', '.join(str(t) for t in proj.get('technologies', []))}",
                })

        raw_txt = _mask_sensitive_text((cert.clean_text or cert.raw_ocr_text or "").strip())
        if raw_txt:
            for c_i in range(0, min(len(raw_txt), 4000), 900):
                chunks.append({
                    "chunk_key": f"cert:{doc_id}:ocr:{c_i}",
                    "document_id": doc_id,
                    "document_title": title,
                    "document_type": doc_type,
                    "page": 1,
                    "section_name": "extracted_text",
                    "is_confirmed": is_confirmed,
                    "verification_status": ver_status,
                    "verification_url": ver_url,
                    "text": f"[{title}] {raw_txt[c_i : c_i + 900]}",
                })

    # Saved Resume Studio records
    for res in resumes:
        if getattr(res, "user_id", user_id) != user_id:
            continue
        rid = str(res.id)
        sd = res.structured_data if isinstance(res.structured_data, dict) else {}
        summary = sd.get("summary_text") or ""
        role = getattr(res, "target_role", None) or "Resume"
        secs = sd.get("sections") or []
        sec_lines = []
        for s in secs:
            if not s.get("is_visible", True):
                continue
            head = s.get("heading") or s.get("section_type")
            ent_strs = []
            for e in s.get("entries") or []:
                c = e.get("content") or {}
                ent_strs.append(" ".join(str(v) for v in c.values() if v and not isinstance(v, (dict, bool))))
            if ent_strs:
                sec_lines.append(f"{head}: {' | '.join(ent_strs[:5])}")
        full_res_text = f"Resume Studio Document '{res.title}' (Target Role: {role}). Summary: {summary}. " + " || ".join(sec_lines)
        chunks.append({
            "chunk_key": f"resume:{rid}:full",
            "document_id": None,
            "document_title": f"Resume: {res.title}",
            "document_type": "resume_studio",
            "page": 1,
            "section_name": role,
            "is_confirmed": True,
            "verification_status": "user_authored",
            "verification_url": None,
            "resume_id": rid,
            "text": _mask_sensitive_text(full_res_text[:3000]),
        })

    # Uploaded chat attachments
    for att in attachments:
        if getattr(att, "user_id", user_id) != user_id:
            continue
        txt = _mask_sensitive_text((att.extracted_text or "").strip())
        if not txt:
            continue
        aid = str(att.id)
        for c_i in range(0, min(len(txt), 4500), 900):
            chunks.append({
                "chunk_key": f"att:{aid}:{c_i}",
                "document_id": None,
                "document_title": f"Attachment: {att.filename}",
                "document_type": "chat_attachment",
                "page": 1,
                "section_name": "uploaded_attachment",
                "is_confirmed": True,
                "verification_status": "chat_upload",
                "verification_url": None,
                "attachment_id": aid,
                "conversation_id": att.conversation_id,
                "text": f"[Attached file: {att.filename}] {txt[c_i : c_i + 900]}",
            })

    # Academic summary & skill graph anchors
    sems = academic_trajectory.get("semesters", []) if isinstance(academic_trajectory, dict) else []
    if sems:
        sem_txt = " | ".join(
            f"{s.get('semester_original')}: SGPA={s.get('sgpa_printed')}, CGPA={s.get('cgpa_printed')}, Result={s.get('result_status_printed')}"
            for s in sems
        )
        chunks.append({
            "chunk_key": "academic:trajectory",
            "document_id": str(sems[0].get("document_id")) if sems[0].get("document_id") else None,
            "document_title": "Academic Trajectory Summary",
            "document_type": "academic_summary",
            "page": 1,
            "section_name": "Semesters",
            "is_confirmed": any(s.get("is_reviewed") for s in sems),
            "verification_status": "reconciled",
            "verification_url": None,
            "text": f"Academic Trajectory across {len(sems)} semester(s): {sem_txt}",
        })

    for sk in skill_graph.get("skills", []) if isinstance(skill_graph, dict) else []:
        ev_refs = "; ".join(e.get("evidence_reference", "") for e in sk.get("evidence", [])[:4])
        src_doc = sk["evidence"][0].get("source_document_id") if sk.get("evidence") else None
        chunks.append({
            "chunk_key": f"skill:{sk['skill']}",
            "document_id": str(src_doc) if src_doc else None,
            "document_title": f"Skill Evidence: {sk['skill']}",
            "document_type": "skill_graph",
            "page": 1,
            "section_name": "Skill Graph",
            "is_confirmed": sk.get("evidence_tier") != "mentioned_only",
            "verification_status": str(sk.get("evidence_tier") or "extracted"),
            "verification_url": None,
            "text": f"Skill '{sk['skill']}' (Tier: {sk.get('evidence_tier')}, Score: {sk.get('evidence_score')}). Evidence: {ev_refs}",
        })

    return chunks


async def sync_user_document_chunks(
    db: Session,
    user_id: str,
    chunks: List[Dict[str, Any]],
) -> str:
    """
    Sync user chunks into `ai_document_chunks` with vector(384) embeddings.
    Automatically re-embeds stale chunks when active embedding model changes.
    """
    active_model = get_active_embedding_model_name()
    existing = (
        db.query(AIDocumentChunk)
        .filter(AIDocumentChunk.user_id == user_id)
        .all()
    )
    by_key = {row.chunk_key: row for row in existing}

    to_embed_indices: List[int] = []
    for idx, ch in enumerate(chunks):
        row = by_key.get(ch["chunk_key"])
        if (
            row is None
            or row.chunk_text != ch["text"]
            or row.embedding_model != active_model
            or int(row.embedding_dim or 0) != EMBEDDING_DIM
            or row.embedding is None
        ):
            to_embed_indices.append(idx)

    if to_embed_indices:
        texts_to_embed = [chunks[i]["text"] for i in to_embed_indices]
        vectors, used_model = await generate_embeddings(texts_to_embed)
        active_model = used_model
        for pos, vec in zip(to_embed_indices, vectors):
            ch = chunks[pos]
            meta = {
                "document_title": ch["document_title"],
                "is_confirmed": ch["is_confirmed"],
                "verification_status": ch["verification_status"],
                "verification_url": ch.get("verification_url"),
                "resume_id": ch.get("resume_id"),
                "attachment_id": ch.get("attachment_id"),
                "conversation_id": ch.get("conversation_id"),
            }
            row = by_key.get(ch["chunk_key"])
            if row is None:
                db.add(
                    AIDocumentChunk(
                        user_id=user_id,
                        document_id=ch.get("document_id"),
                        chunk_key=ch["chunk_key"],
                        chunk_text=ch["text"],
                        page_number=int(ch.get("page") or 1),
                        section_name=ch.get("section_name") or "general",
                        document_type=ch.get("document_type") or "certificate",
                        metadata_json=meta,
                        embedding=vec,
                        embedding_model=active_model,
                        embedding_dim=EMBEDDING_DIM,
                    )
                )
            else:
                row.document_id = ch.get("document_id")
                row.chunk_text = ch["text"]
                row.page_number = int(ch.get("page") or 1)
                row.section_name = ch.get("section_name") or "general"
                row.document_type = ch.get("document_type") or "certificate"
                row.metadata_json = meta
                row.embedding = vec
                row.embedding_model = active_model
                row.embedding_dim = EMBEDDING_DIM

    # Clean up deleted source chunks cleanly
    valid_keys = {c["chunk_key"] for c in chunks}
    for k, old_row in by_key.items():
        if k not in valid_keys:
            db.delete(old_row)

    try:
        db.commit()
    except Exception:
        db.rollback()
    return active_model


async def hybrid_retrieve(
    db: Session,
    user_id: str,
    query: str,
    chunks: List[Dict[str, Any]],
    top_k: int = 7,
    document_type_filter: Optional[str] = None,
    conversation_id: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Perform hybrid retrieval (Vector similarity + PostgreSQL FTS / BM25) over user-owned records.
    Returns ranked chunks, verified citations, retrieval latency, and backend name.
    """
    t0 = time.perf_counter()
    if not chunks:
        return {"chunks": [], "citations": [], "retrieval_ms": 0.0, "backend": "none"}

    active_model = await sync_user_document_chunks(db, user_id, chunks)
    q_vecs, _ = await generate_embeddings([query])
    q_vec = q_vecs[0]

    dialect_name = db.bind.dialect.name if db.bind else "sqlite"
    scored_results: List[Dict[str, Any]] = []

    if dialect_name == "postgresql":
        try:
            q_vec_str = "[" + ",".join(str(round(float(x), 6)) for x in q_vec) + "]"
            type_clause = "AND document_type = :dtype" if document_type_filter else ""
            sql = text(
                f"""
                SELECT
                    id::text,
                    document_id::text,
                    chunk_key,
                    chunk_text,
                    page_number,
                    section_name,
                    document_type,
                    metadata,
                    COALESCE(1.0 - (embedding <=> CAST(:qvec AS vector)), 0.0) AS vec_score,
                    COALESCE(ts_rank_cd(to_tsvector('english', chunk_text), plainto_tsquery('english', :qtxt)), 0.0) AS fts_score
                FROM public.ai_document_chunks
                WHERE user_id = CAST(:uid AS uuid)
                {type_clause}
                ORDER BY (0.58 * COALESCE(1.0 - (embedding <=> CAST(:qvec AS vector)), 0.0)
                        + 0.42 * LEAST(1.0, COALESCE(ts_rank_cd(to_tsvector('english', chunk_text), plainto_tsquery('english', :qtxt)), 0.0) * 2.5)) DESC
                LIMIT :lim
                """
            )
            params: Dict[str, Any] = {"uid": user_id, "qvec": q_vec_str, "qtxt": query, "lim": max(top_k * 2, 12)}
            if document_type_filter:
                params["dtype"] = document_type_filter
            rows = db.execute(sql, params).fetchall()
            for r in rows:
                meta = r[7] if isinstance(r[7], dict) else {}
                # Isolate conversation-specific attachments cleanly when conversation_id is provided
                if meta.get("attachment_id") and conversation_id and meta.get("conversation_id") != conversation_id:
                    continue
                v_sc = float(r[8] or 0.0)
                f_sc = min(1.0, float(r[9] or 0.0) * 2.5)
                att_boost = 0.14 if (meta.get("attachment_id") and meta.get("conversation_id") == conversation_id) else 0.0
                comb = round(0.58 * v_sc + 0.42 * f_sc + att_boost, 4)
                scored_results.append({
                    "chunk_key": r[2],
                    "document_id": r[1],
                    "document_title": meta.get("document_title") or "Document",
                    "document_type": r[6],
                    "page": int(r[4] or 1),
                    "section_name": r[5] or "general",
                    "is_confirmed": bool(meta.get("is_confirmed", False)),
                    "verification_status": str(meta.get("verification_status") or "unverified"),
                    "verification_url": meta.get("verification_url"),
                    "text": r[3],
                    "score": comb,
                })
            backend_name = f"pgvector+tsvector({active_model})"
        except Exception as exc:
            logger.info("Postgres vector query fallback to ORM BM25+cosine (%s)", exc)
            scored_results = []
            backend_name = f"cosine+bm25({active_model})"
    else:
        backend_name = f"cosine+bm25({active_model})"

    if not scored_results:
        filtered = [
            c
            for c in chunks
            if (not document_type_filter or c.get("document_type") == document_type_filter)
            and (not c.get("attachment_id") or not conversation_id or c.get("conversation_id") == conversation_id)
        ]
        if filtered:
            corpus = [re.findall(r"[a-z0-9]+", c["text"].lower()) for c in filtered]
            bm25 = BM25Okapi(corpus)
            q_toks = re.findall(r"[a-z0-9]+", query.lower())
            bm_arr = np.array(bm25.get_scores(q_toks), dtype=np.float32)
            if float(np.max(bm_arr)) > 0:
                bm_arr = bm_arr / float(np.max(bm_arr))
            row_map = {
                r.chunk_key: r.embedding
                for r in db.query(AIDocumentChunk).filter(AIDocumentChunk.user_id == user_id).all()
            }
            temp = []
            for idx, ch in enumerate(filtered):
                emb = row_map.get(ch["chunk_key"]) or []
                v_sc = cosine_similarity(q_vec, emb)
                b_sc = float(bm_arr[idx])
                att_boost = 0.14 if (ch.get("attachment_id") and ch.get("conversation_id") == conversation_id) else 0.0
                temp.append({**ch, "score": round(0.45 * v_sc + 0.55 * b_sc + att_boost, 4)})
            temp.sort(key=lambda x: x["score"], reverse=True)
            scored_results = temp[: max(top_k * 2, 10)]

    scored_results.sort(key=lambda x: x["score"], reverse=True)
    top_chunks = [c for c in scored_results[:top_k] if c["score"] > 0.04] or scored_results[: min(3, len(scored_results))]

    citations: List[Dict[str, Any]] = []
    seen = set()
    for ch in top_chunks:
        key = f"{ch.get('document_id') or ch.get('document_title')}:{ch.get('page', 1)}:{ch.get('section_name', '')}"
        if key in seen:
            continue
        seen.add(key)
        citations.append({
            "index": len(citations) + 1,
            "document_id": ch.get("document_id"),
            "title": ch.get("document_title") or "Document",
            "page": int(ch.get("page") or 1),
            "section_name": ch.get("section_name") or "general",
            "document_type": ch.get("document_type") or "certificate",
            "is_confirmed": bool(ch.get("is_confirmed", False)),
            "verification_status": ch.get("verification_status") or "unverified",
            "excerpt": (ch.get("text") or "")[:220],
            "score": ch.get("score", 0.0),
        })

    ms = round((time.perf_counter() - t0) * 1000.0, 2)
    return {
        "chunks": top_chunks,
        "citations": citations,
        "retrieval_ms": ms,
        "backend": backend_name,
    }
