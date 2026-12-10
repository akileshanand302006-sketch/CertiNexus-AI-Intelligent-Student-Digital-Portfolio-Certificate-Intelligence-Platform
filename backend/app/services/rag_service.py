"""
CertiNexus AI — Per-User Evidence-Backed Portfolio RAG Assistant

Retrieves over confirmed portfolio records, marksheet subjects, projects, skill graph,
and document chunks belonging strictly to the authenticated user.
Evaluates `BAAI/bge-small-en-v1.5` (via `sentence-transformers`) when cached locally,
combined with BM25 lexical scoring so retrieval works deterministically offline too.
Never fabricates credentials, marks, or verification statuses.
"""

from __future__ import annotations

import logging
import re
from typing import Any, Dict, List, Optional

import numpy as np
from rank_bm25 import BM25Okapi

logger = logging.getLogger("certinexus.rag")

_EMBEDDER_CACHE = None
_EMBEDDER_ATTEMPTED = False


def _get_bge_embedder():
    global _EMBEDDER_CACHE, _EMBEDDER_ATTEMPTED
    if _EMBEDDER_ATTEMPTED:
        return _EMBEDDER_CACHE
    _EMBEDDER_ATTEMPTED = True
    try:
        from sentence_transformers import SentenceTransformer
        _EMBEDDER_CACHE = SentenceTransformer("BAAI/bge-small-en-v1.5", local_files_only=True)
        logger.info("Loaded BAAI/bge-small-en-v1.5 embedding model.")
    except Exception as e:
        logger.info("BAAI/bge-small-en-v1.5 not cached locally (%s); using BM25 + structured evidence retrieval.", e)
        _EMBEDDER_CACHE = None
    return _EMBEDDER_CACHE


def build_user_rag_chunks(
    user_id: str,
    certificates: List[Any],
    skill_graph: Dict[str, Any],
    academic_trajectory: Dict[str, Any],
) -> List[Dict[str, Any]]:
    """
    Build per-user authorized chunks with explicit confirmation/verification flags
    and document/page provenance.
    """
    chunks: List[Dict[str, Any]] = []

    for cert in certificates:
        if getattr(cert, "user_id", user_id) != user_id:
            continue  # Strict per-user access boundary
        doc_id = getattr(cert, "id", None)
        title = getattr(cert, "title", None) or "Document"
        doc_type = (getattr(cert, "document_type", None) or "certificate").lower()
        cat = getattr(cert, "category", None) or doc_type
        org = getattr(cert, "organization", None) or getattr(cert, "institution", None) or ""
        is_confirmed = bool(getattr(cert, "is_reviewed", False))
        ext = getattr(cert, "extraction_data", None) or {}
        auth = ext.get("authenticity", {}) if isinstance(ext, dict) else {}
        fields = ext.get("fields", {}) if isinstance(ext, dict) else {}

        # Mask sensitive identity docs in RAG context
        if doc_type in ("aadhaar", "pan", "driving_licence", "passbook"):
            chunks.append({
                "chunk_id": f"{doc_id}:summary",
                "user_id": user_id,
                "document_id": doc_id,
                "document_title": title,
                "document_type": doc_type,
                "page": 1,
                "is_confirmed": is_confirmed,
                "verification_status": auth.get("authenticity_status", "unverified"),
                "text": f"Document '{title}' (Category: {cat}). Sensitive identity/financial record; PII masked.",
            })
            continue

        skills = getattr(cert, "extracted_skills", None) or []
        ver_url = auth.get("verification_url")
        ver_status = auth.get("authenticity_status", "unverified")
        accessible = auth.get("verification_page_accessible")

        summary_line = (
            f"Document: {title} | Type: {doc_type} | Category: {cat} | Issuer/Organization: {org or 'N/A'} | "
            f"Date: {getattr(cert, 'issue_date', None) or 'N/A'} | Status: {'Confirmed' if is_confirmed else 'Extracted (unconfirmed)'} | "
            f"Authenticity: {ver_status}"
        )
        if ver_url:
            summary_line += f" | Verification URL: {ver_url} (accessible={accessible})"
        if skills:
            summary_line += f" | Skills: {', '.join(str(s) for s in skills)}"

        chunks.append({
            "chunk_id": f"{doc_id}:meta",
            "user_id": user_id,
            "document_id": doc_id,
            "document_title": title,
            "document_type": doc_type,
            "page": 1,
            "is_confirmed": is_confirmed,
            "verification_status": ver_status,
            "verification_url": ver_url,
            "text": summary_line,
        })

        # Index marksheet subjects per row
        for idx, subj in enumerate(fields.get("subjects", []) if isinstance(fields, dict) else []):
            if not isinstance(subj, dict):
                continue
            stext = (
                f"Marksheet '{title}' ({fields.get('semester') or ''}): Subject {subj.get('subject_code') or ''} "
                f"{subj.get('subject_name') or ''} — Internal: {subj.get('internal_marks')}, "
                f"External: {subj.get('external_marks')}, Total: {subj.get('total_marks')}, "
                f"Grade: {subj.get('grade')}, Result: {subj.get('result')}"
            )
            chunks.append({
                "chunk_id": f"{doc_id}:subj:{idx}",
                "user_id": user_id,
                "document_id": doc_id,
                "document_title": title,
                "document_type": doc_type,
                "page": subj.get("source_page") or 1,
                "is_confirmed": is_confirmed,
                "verification_status": ver_status,
                "text": stext,
            })

        # Index resume projects & experience
        for idx, proj in enumerate(fields.get("projects", []) if isinstance(fields, dict) else []):
            if isinstance(proj, dict) and proj.get("title"):
                chunks.append({
                    "chunk_id": f"{doc_id}:proj:{idx}",
                    "user_id": user_id,
                    "document_id": doc_id,
                    "document_title": title,
                    "document_type": "project",
                    "page": proj.get("source_page") or 1,
                    "is_confirmed": is_confirmed,
                    "verification_status": ver_status,
                    "text": f"Project in '{title}': {proj['title']}. {proj.get('description') or ''} Technologies: {', '.join(proj.get('technologies', []))}",
                })

        raw_txt = (getattr(cert, "clean_text", None) or getattr(cert, "raw_ocr_text", None) or "").strip()
        if raw_txt:
            for c_i in range(0, min(len(raw_txt), 4000), 800):
                chunks.append({
                    "chunk_id": f"{doc_id}:ocr:{c_i}",
                    "user_id": user_id,
                    "document_id": doc_id,
                    "document_title": title,
                    "document_type": doc_type,
                    "page": 1,
                    "is_confirmed": is_confirmed,
                    "verification_status": ver_status,
                    "text": f"[{title}] {raw_txt[c_i:c_i+800]}",
                })

    # Index skill graph summaries
    for sk in skill_graph.get("skills", []):
        ev_refs = "; ".join(e.get("evidence_reference", "") for e in sk.get("evidence", [])[:5])
        chunks.append({
            "chunk_id": f"skill:{sk['skill']}",
            "user_id": user_id,
            "document_id": sk["evidence"][0]["source_document_id"] if sk.get("evidence") else None,
            "document_title": f"Skill Graph: {sk['skill']}",
            "document_type": "skill_graph",
            "page": 1,
            "is_confirmed": sk.get("evidence_tier") != "mentioned_only",
            "verification_status": sk.get("evidence_tier"),
            "text": f"Skill '{sk['skill']}' (Tier: {sk['evidence_tier']}, Score: {sk['evidence_score']}). Evidence: {ev_refs}",
        })

    return chunks


def answer_portfolio_query(
    query: str,
    user_id: str,
    certificates: List[Any],
    skill_graph: Dict[str, Any],
    academic_trajectory: Dict[str, Any],
    top_k: int = 6,
) -> Dict[str, Any]:
    """
    Answer a user question strictly from retrieved, user-authorized evidence chunks.
    Returns structured reply, citations, retrieved chunks, and embedding backend used.
    """
    q = (query or "").strip()
    q_low = q.lower()

    if not certificates:
        return {
            "reply": "You have not uploaded any documents yet. Upload certificates, marksheets, or a resume so I can answer questions with source citations.",
            "citations": [],
            "retrieved_chunks": [],
            "retrieval_backend": "none",
        }

    chunks = build_user_rag_chunks(user_id, certificates, skill_graph, academic_trajectory)
    if not chunks:
        return {
            "reply": "No indexable portfolio records were found for your account.",
            "citations": [],
            "retrieved_chunks": [],
            "retrieval_backend": "none",
        }

    # Lexical BM25 retrieval
    tokenized_corpus = [re.findall(r"[a-z0-9]+", c["text"].lower()) for c in chunks]
    bm25 = BM25Okapi(tokenized_corpus)
    q_tokens = re.findall(r"[a-z0-9]+", q_low)
    bm25_scores = np.array(bm25.get_scores(q_tokens), dtype=np.float32)
    if float(np.max(bm25_scores)) > 0:
        bm25_scores = bm25_scores / float(np.max(bm25_scores))

    backend = "bm25_structured"
    embedder = _get_bge_embedder()
    if embedder is not None:
        try:
            q_emb = embedder.encode([q], normalize_embeddings=True)[0]
            c_embs = embedder.encode([c["text"] for c in chunks], normalize_embeddings=True)
            cos_scores = np.dot(c_embs, q_emb)
            final_scores = 0.6 * cos_scores + 0.4 * bm25_scores
            backend = "bge-small-en-v1.5+bm25"
        except Exception:
            final_scores = bm25_scores
    else:
        final_scores = bm25_scores

    ranked_indices = np.argsort(final_scores)[::-1][:top_k]
    top_chunks = [
        {**chunks[int(i)], "score": round(float(final_scores[int(i)]), 4)}
        for i in ranked_indices
        if float(final_scores[int(i)]) > 0.05
    ]

    # Targeted structured synthesis for common evidence queries
    lines: List[str] = []
    citations: List[Dict[str, Any]] = []
    seen_cites = set()

    def _add_cite(doc_id: Optional[str], title: str, page: int, confirmed: bool, ver_status: str):
        if not doc_id or doc_id in seen_cites:
            return
        seen_cites.add(doc_id)
        citations.append({
            "document_id": doc_id,
            "title": title,
            "page": page,
            "is_confirmed": confirmed,
            "verification_status": ver_status,
        })

    if any(k in q_low for k in ("verification link", "issuer verification", "qr", "verified link")):
        matched = [
            c for c in chunks
            if c.get("verification_url")
        ]
        if matched:
            lines.append("Credentials with extracted verification URLs:")
            for m in matched:
                status_tag = "Confirmed" if m["is_confirmed"] else "Extracted (unconfirmed)"
                lines.append(f"- **{m['document_title']}** ({status_tag}) — `{m['verification_url']}` [Status: {m['verification_status']}]")
                _add_cite(m["document_id"], m["document_title"], m["page"], m["is_confirmed"], m["verification_status"])
        else:
            lines.append("No credentials in your portfolio currently have an extracted issuer verification URL.")

    elif any(k in q_low for k in ("semester", "academic performance", "sgpa", "cgpa", "arrear", "marksheet")):
        sems = academic_trajectory.get("semesters", [])
        if sems:
            lines.append("Academic performance across stored marksheets:")
            for s in sems:
                status_tag = "Confirmed" if s.get("is_reviewed") else "Extracted (unconfirmed)"
                lines.append(
                    f"- **{s.get('semester_original')}** ({s.get('degree_program') or 'Program N/A'}) — "
                    f"SGPA: {s.get('sgpa_printed') if s.get('sgpa_printed') is not None else 'N/A'}, "
                    f"CGPA: {s.get('cgpa_printed') if s.get('cgpa_printed') is not None else 'N/A'}, "
                    f"Result: {s.get('result_status_printed') or 'N/A'} [{status_tag}]"
                )
                _add_cite(s.get("document_id"), s.get("title") or "Marksheet", 1, bool(s.get("is_reviewed")), "extracted")
        else:
            lines.append("No marksheets or semester results are stored in your portfolio yet.")

    elif any(k in q_low for k in ("both projects and coursework", "both project", "corroborated")):
        corroborated = [
            sk for sk in skill_graph.get("skills", [])
            if sk.get("has_project") and sk.get("has_coursework")
        ]
        if corroborated:
            lines.append("Skills supported by both coursework and project evidence:")
            for sk in corroborated:
                refs = ", ".join(e.get("evidence_reference", "") for e in sk.get("evidence", [])[:4])
                lines.append(f"- **{sk['skill']}** ({sk['evidence_tier']}): {refs}")
                for e in sk.get("evidence", [])[:2]:
                    _add_cite(e.get("source_document_id"), e.get("document_title", "Document"), e.get("source_page", 1), True, e.get("verification_status", "unverified"))
        else:
            lines.append("No skills currently have combined evidence from both coursework and projects in your stored documents.")

    else:
        if top_chunks:
            lines.append("Here is what was found in your authorized portfolio records:")
            for ch in top_chunks:
                status_tag = "Confirmed" if ch["is_confirmed"] else "Extracted (unconfirmed)"
                lines.append(f"- **[{ch['document_title']} | Page {ch['page']} | {status_tag}]**: {ch['text'][:240]}")
                _add_cite(ch.get("document_id"), ch.get("document_title", "Document"), ch.get("page", 1), ch["is_confirmed"], ch.get("verification_status", "unverified"))
        else:
            lines.append("Information unavailable: none of your uploaded portfolio records matched that query.")

    return {
        "reply": "\n".join(lines),
        "citations": citations,
        "retrieved_chunks": top_chunks,
        "retrieval_backend": backend,
    }
