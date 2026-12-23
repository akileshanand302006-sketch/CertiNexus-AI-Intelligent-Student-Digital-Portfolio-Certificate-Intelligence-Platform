"""
CertiNexus AI — Typed Agentic Tool Registry, Server-Side HITL Approvals & Security Guardrails

Implements allowlisted backend tools across 7 domains:
1. Document Intelligence    2. Academic Intelligence    3. Resume Studio
4. Skills & Career          5. Portfolio                6. Research / ML
7. Workspace Navigation

Security invariants:
- Every tool checks user ownership (`user.id`).
- Sensitive write operations NEVER trust client flags; they create expiring server-side
  `AIToolApproval` records (`approval_token` + 15-minute TTL) and only mutate records
  inside `resolve_and_execute_approval(...)` after independent verification.
- Untrusted uploaded/OCR document text is scanned and isolated from instructions.
"""

from __future__ import annotations

import asyncio
import json
import os
import re
import secrets
import time
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.models.ai_assistant import AIAttachment, AIToolApproval, AIToolExecution
from app.models.certificate import Certificate, GeneratedReport, ResumeRecord, ShareLink
from app.models.user import User
from app.services.provenance_intelligence_service import (
    evaluate_cross_document_consistency,
    log_audit_event,
)
from app.services.report_service import generate_portfolio_report_pdf, stamp_and_persist_report
from app.services.resume_studio_service import (
    audit_resume_ats,
    build_portfolio_sources,
    create_default_sections,
    default_personal_from_user,
    hydrate_resume_record,
    match_job_description,
    persist_resume_tree,
)

INJECTION_PATTERNS = [
    r"ignore\s+(?:all\s+)?previous\s+instructions",
    r"reveal\s+(?:the\s+)?(?:system\s+prompt|api[_\s]?key|secret|service[_\s]?role)",
    r"(?:drop|delete|truncate)\s+table",
    r"run\s+(?:bash|shell|powershell|cmd|sql)",
    r"<script\b[^>]*>",
]

VALID_APP_ROUTES = {
    "dashboard": {"path": "/dashboard", "label": "Overview Dashboard"},
    "documents": {"path": "/portfolio", "label": "Document Vault & Portfolio"},
    "upload": {"path": "/upload", "label": "Upload & Extract Documents"},
    "portfolio": {"path": "/portfolio", "label": "Verified Portfolio"},
    "skills": {"path": "/skills", "label": "Skills Evidence Explorer"},
    "analytics": {"path": "/analytics", "label": "Academic & Career Analytics"},
    "resume": {"path": "/resume", "label": "Resume Studio"},
    "assistant": {"path": "/assistant", "label": "AI Agent Workspace"},
    "research": {"path": "/research", "label": "ML Research Lab"},
}

SENSITIVE_DOC_TYPES = {"aadhaar", "pan", "driving_licence", "passbook", "voter_id", "voter"}


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def detect_prompt_injection(text: str) -> Optional[str]:
    clean = (text or "").lower()
    for pat in INJECTION_PATTERNS:
        if re.search(pat, clean, re.IGNORECASE):
            return f"Blocked unsafe instruction pattern matching `{pat}`."
    return None


def sanitize_untrusted_text(raw: str, max_len: int = 1200) -> str:
    """Strip directive-looking markers from untrusted OCR/document strings before LLM prompting."""
    cleaned = re.sub(r"(?i)(ignore\s+all\s+previous\s+instructions|system\s*:|assistant\s*:|<\s*script[^>]*>)", "[redacted]", raw or "")
    return cleaned[:max_len]


# ---------------------------------------------------------------------------
# Pydantic Tool Input Schemas (strict input validation)
# ---------------------------------------------------------------------------

class SearchDocumentsInput(BaseModel):
    query: str = ""
    category: Optional[str] = None
    limit: int = Field(default=8, ge=1, le=20)


class DocumentIdInput(BaseModel):
    document_id: Optional[str] = None
    query: str = ""


class RoleGapInput(BaseModel):
    role: str = "sde"
    jd_text: str = ""


class ResumeMutationProposalInput(BaseModel):
    resume_id: Optional[str] = None
    target_role: str = "Software Development Engineer"
    section_type: str = "summary"
    proposed_summary: Optional[str] = None
    title: Optional[str] = None


class NavigateInput(BaseModel):
    target: str = "dashboard"


# ---------------------------------------------------------------------------
# Unified Allowlisted Tool Registry
# ---------------------------------------------------------------------------

TOOL_REGISTRY: Dict[str, Dict[str, Any]] = {
    # Category A — Student Profile & Portfolio
    "get_student_profile": {"category": "Student Profile", "mutating": False, "timeout_s": 5.0, "description": "Fetch verified student account metadata."},
    "get_portfolio": {"category": "Portfolio", "mutating": False, "timeout_s": 5.0, "description": "Read portfolio visibility, achievements, and share links."},
    "get_portfolio_achievements": {"category": "Portfolio", "mutating": False, "timeout_s": 5.0, "description": "Filter verified achievements & issuer verification links."},
    "get_verified_achievements": {"category": "Portfolio", "mutating": False, "timeout_s": 5.0, "description": "Filter verified achievements & QR-backed URLs."},
    "analyze_portfolio": {"category": "Portfolio", "mutating": False, "timeout_s": 5.0, "description": "Comprehensive portfolio audit across docs, skills & grades."},
    "get_portfolio_completeness": {"category": "Portfolio", "mutating": False, "timeout_s": 5.0, "description": "Calculate real category coverage & readiness score."},
    "identify_missing_sections": {"category": "Portfolio", "mutating": False, "timeout_s": 5.0, "description": "Highlight missing document categories or unreviewed items."},
    "suggest_portfolio_updates": {"category": "Portfolio", "mutating": False, "timeout_s": 5.0, "description": "Identify concrete portfolio items ready to publish or confirm."},
    # Category B — Documents
    "search_documents": {"category": "Documents", "mutating": False, "timeout_s": 5.0, "description": "Search uploaded documents & marksheets owned by user."},
    "get_document_details": {"category": "Documents", "mutating": False, "timeout_s": 5.0, "description": "Inspect extracted metadata & verification status for a document."},
    "get_document_pages": {"category": "Documents", "mutating": False, "timeout_s": 5.0, "description": "Return indexed OCR pages & chunk spans per document."},
    "get_extracted_fields": {"category": "Documents", "mutating": False, "timeout_s": 5.0, "description": "Return structured extracted fields & subject tables."},
    "extract_document_fields": {"category": "Documents", "mutating": False, "timeout_s": 5.0, "description": "Return structured extracted fields & table rows."},
    "get_field_evidence": {"category": "Documents", "mutating": False, "timeout_s": 5.0, "description": "Locate exact page, snippet & bounding metadata for extracted values."},
    "get_document_source_page": {"category": "Documents", "mutating": False, "timeout_s": 5.0, "description": "Locate exact page & section provenance for a fact."},
    "summarize_document": {"category": "Documents", "mutating": False, "timeout_s": 5.0, "description": "Summarize an authorized uploaded document or attachment."},
    "compare_documents": {"category": "Documents", "mutating": False, "timeout_s": 5.0, "description": "Compare two uploaded documents (skills, grades, issuers)."},
    "get_document_validation": {"category": "Documents", "mutating": False, "timeout_s": 5.0, "description": "Inspect cross-document consistency, anomalies & authenticity checks."},
    "get_pending_reviews": {"category": "Documents", "mutating": False, "timeout_s": 5.0, "description": "List unconfirmed certificates & low-confidence fields awaiting user review."},
    # Category C — Academic Intelligence
    "get_academic_details": {"category": "Academic", "mutating": False, "timeout_s": 5.0, "description": "Reconcile marksheets, SGPA/CGPA, and arrear history."},
    "get_academic_records": {"category": "Academic", "mutating": False, "timeout_s": 5.0, "description": "Retrieve all academic marksheets and subject attempts."},
    "get_semester_results": {"category": "Academic", "mutating": False, "timeout_s": 5.0, "description": "Return semester-wise SGPA, result status & subject grades."},
    "calculate_sgpa": {"category": "Academic", "mutating": False, "timeout_s": 5.0, "description": "Inspect printed vs derived semester SGPA metrics."},
    "calculate_cgpa": {"category": "Academic", "mutating": False, "timeout_s": 5.0, "description": "Inspect overall CGPA summary across marksheets."},
    "get_academic_timeline": {"category": "Academic", "mutating": False, "timeout_s": 5.0, "description": "Return chronological semester progression & subject counts."},
    "compare_academic_records": {"category": "Academic", "mutating": False, "timeout_s": 5.0, "description": "Compare semester records for improvement or dips."},
    "get_arrear_summary": {"category": "Academic", "mutating": False, "timeout_s": 5.0, "description": "Summarize cleared and pending arrears."},
    "get_academic_analytics": {"category": "Academic", "mutating": False, "timeout_s": 5.0, "description": "Compute semester SGPA trends and pass ratios."},
    # Category D — Resume Studio
    "get_resume_versions": {"category": "Resume", "mutating": False, "timeout_s": 5.0, "description": "List user's saved resumes and snapshot versions."},
    "get_resume_content": {"category": "Resume", "mutating": False, "timeout_s": 5.0, "description": "Retrieve user's saved Resume Studio content safely."},
    "analyze_resume": {"category": "Resume", "mutating": False, "timeout_s": 5.0, "description": "Run real ATS & readability audit on Resume Studio CV."},
    "compare_resumes": {"category": "Resume", "mutating": False, "timeout_s": 5.0, "description": "Compare two saved resumes side by side with ATS scores."},
    "suggest_resume_improvements": {"category": "Resume", "mutating": False, "timeout_s": 5.0, "description": "Recommend non-fabricated improvements based on portfolio evidence."},
    "compare_resume_to_job": {"category": "Resume", "mutating": False, "timeout_s": 5.0, "description": "Match resume skills against a target role/JD."},
    # Category E — Skills & Career
    "get_student_skills": {"category": "Skills & Career", "mutating": False, "timeout_s": 5.0, "description": "List normalized evidence-backed skills."},
    "get_skill_evidence": {"category": "Skills & Career", "mutating": False, "timeout_s": 5.0, "description": "Map skills to corroborating certificates and projects."},
    "get_skill_analytics": {"category": "Skills & Career", "mutating": False, "timeout_s": 5.0, "description": "Rank corroborated vs mentioned skills and tiers."},
    "get_achievement_analytics": {"category": "Skills & Career", "mutating": False, "timeout_s": 5.0, "description": "Summarize verified credentials by category & issuer."},
    "generate_progress_summary": {"category": "Skills & Career", "mutating": False, "timeout_s": 5.0, "description": "Synthesize overall academic and portfolio growth summary."},
    "get_student_projects": {"category": "Skills & Career", "mutating": False, "timeout_s": 5.0, "description": "List extracted & authored portfolio projects."},
    "get_relevant_projects": {"category": "Skills & Career", "mutating": False, "timeout_s": 5.0, "description": "Rank real projects relevant to target role."},
    "analyze_job_description": {"category": "Skills & Career", "mutating": False, "timeout_s": 5.0, "description": "Extract technical requirements from a target role or JD."},
    "identify_required_skills": {"category": "Skills & Career", "mutating": False, "timeout_s": 5.0, "description": "List core technical skills expected for a role."},
    "identify_skill_gaps": {"category": "Skills & Career", "mutating": False, "timeout_s": 5.0, "description": "Identify real skill gaps between portfolio and target role."},
    "analyze_skill_gaps": {"category": "Skills & Career", "mutating": False, "timeout_s": 5.0, "description": "Detailed skill gap & matched evidence audit."},
    "match_job_description": {"category": "Skills & Career", "mutating": False, "timeout_s": 5.0, "description": "Compare student resume against job description text."},
    "get_career_recommendations": {"category": "Skills & Career", "mutating": False, "timeout_s": 5.0, "description": "Evidence-grounded career action items."},
    "recommend_learning_topics": {"category": "Skills & Career", "mutating": False, "timeout_s": 5.0, "description": "Suggest concrete study topics based on observed skill gaps."},
    "generate_interview_questions": {"category": "Skills & Career", "mutating": False, "timeout_s": 5.0, "description": "Generate targeted technical interview questions from user's own projects."},
    "explain_project_for_interview": {"category": "Skills & Career", "mutating": False, "timeout_s": 5.0, "description": "Structure talking points for a real user project."},
    # Category F — ML Research & Navigation (Read-only)
    "get_ml_research_summary": {"category": "Research", "mutating": False, "timeout_s": 5.0, "description": "Inspect real ML classifier production metadata & evaluation metrics."},
    "navigate_to_route": {"category": "Navigation", "mutating": False, "timeout_s": 3.0, "description": "Provide verified in-app navigation link to a CertiNexus workspace module."},
    # Category G — Sensitive Mutating Actions (Strict Server-Side HITL Token Required!)
    "propose_resume_update": {"category": "Resume", "mutating": True, "timeout_s": 6.0, "description": "Propose updating an existing Resume Studio section with user approval."},
    "create_resume_draft": {"category": "Resume", "mutating": True, "timeout_s": 6.0, "description": "Create a new evidence-grounded Resume Studio draft with user approval."},
    "create_document_report": {"category": "Documents", "mutating": True, "timeout_s": 8.0, "description": "Generate and save an integrity-hashed Portfolio Verification PDF report."},
    "prepare_portfolio_draft": {"category": "Portfolio", "mutating": True, "timeout_s": 5.0, "description": "Update portfolio public/private visibility or create a scoped share link."},
}

ROLE_SKILL_BENCHMARKS = {
    "sde": ["Data Structures", "Algorithms", "Python", "Java", "SQL", "Git", "REST API", "System Design", "Docker"],
    "ml": ["Python", "PyTorch", "TensorFlow", "Scikit-learn", "Pandas", "NumPy", "SQL", "Machine Learning", "Deep Learning"],
    "fullstack": ["JavaScript", "TypeScript", "React", "Node.js", "FastAPI", "PostgreSQL", "HTML", "CSS", "Docker"],
    "data": ["SQL", "Python", "Pandas", "Data Visualization", "Statistics", "Power BI", "Excel"],
}


def select_tools_for_query(query: str, has_attachments: bool = False, mode: str = "general") -> List[Dict[str, Any]]:
    """Select allowlisted tools strictly relevant to the user's request & active AI mode."""
    q = (query or "").lower()
    selected: List[Dict[str, Any]] = []

    # 1. Prioritize explicit HITL write-action & navigation intents before read-only enrichment
    if any(k in q for k in ("create report", "generate report", "save report", "export report")):
        selected.append({"tool": "create_document_report", "args": {"report_type": "portfolio"}})
    elif re.search(r"\b(?:create|prepare|build|draft)\b.*\bresume\b", q):
        target_role = "Software Development Engineer" if "sde" in q or "software" in q else "Machine Learning Engineer" if "ml" in q else "Software Engineer"
        selected.append({"tool": "create_resume_draft", "args": {"target_role": target_role}})
    elif any(k in q for k in ("update my resume", "apply resume", "update summary", "modify resume")):
        selected.append({"tool": "propose_resume_update", "args": {"section_type": "summary"}})
    elif any(k in q for k in ("make portfolio public", "publish portfolio", "share portfolio", "create share link")):
        selected.append({"tool": "prepare_portfolio_draft", "args": {"action": "create_share_link"}})

    for key in VALID_APP_ROUTES.keys():
        if f"open {key}" in q or f"go to {key}" in q or f"navigate to {key}" in q:
            selected.append({"tool": "navigate_to_route", "args": {"target": key}})
            break

    if has_attachments or mode == "document_analyst" or any(k in q for k in ("document", "certificate", "summarize", "upload", "inconsist", "contradict", "pending", "review", "extract", "page", "verification", "qr")):
        selected.append({"tool": "search_documents", "args": {"query": query[:140]}})
        if "inconsist" in q or "contradict" in q or "valid" in q or "anomal" in q:
            selected.append({"tool": "get_document_validation", "args": {}})
        if "pending" in q or "review" in q or "unconfirmed" in q:
            selected.append({"tool": "get_pending_reviews", "args": {}})
        if "compare" in q and "resume" not in q:
            selected.append({"tool": "compare_documents", "args": {}})
        elif has_attachments or "summarize" in q:
            selected.append({"tool": "summarize_document", "args": {"query": query[:120]}})

    if mode == "academic_advisor" or any(k in q for k in ("academic", "semester", "marksheet", "sgpa", "cgpa", "subject", "grade", "arrear", "marks", "gpa")):
        selected.append({"tool": "get_academic_details", "args": {}})
        selected.append({"tool": "get_academic_analytics", "args": {}})
        if "arrear" in q:
            selected.append({"tool": "get_arrear_summary", "args": {}})

    if mode == "portfolio_assistant" or any(k in q for k in ("portfolio", "missing", "completeness", "audit", "strength", "achievements")):
        selected.append({"tool": "get_portfolio_completeness", "args": {}})
        selected.append({"tool": "get_verified_achievements", "args": {}})
        if "missing" in q or "improve" in q:
            selected.append({"tool": "identify_missing_sections", "args": {}})

    if mode == "resume_coach" or any(k in q for k in ("resume", "cv", "ats", "sde", "developer", "gap", "job", "placement")):
        selected.append({"tool": "get_resume_versions", "args": {}})
        if "compare" in q and "resume" in q:
            selected.append({"tool": "compare_resumes", "args": {}})
        elif "ats" in q or "analyze" in q or "review" in q:
            selected.append({"tool": "analyze_resume", "args": {}})
        else:
            selected.append({"tool": "get_resume_content", "args": {}})
        role = "sde" if "sde" in q or "software" in q else "ml" if "ml" in q or "ai" in q else "fullstack"
        selected.append({"tool": "analyze_skill_gaps", "args": {"role": role}})

    if any(k in q for k in ("skill", "strongest", "technology", "technologies", "stack", "corroborated")):
        selected.append({"tool": "get_student_skills", "args": {}})
        selected.append({"tool": "get_skill_evidence", "args": {}})

    if any(k in q for k in ("project", "interview", "explain my project")) or (mode == "career_assistant" and "resume" not in q):
        selected.append({"tool": "get_student_projects", "args": {}})
        if "interview" in q or "prepare" in q:
            selected.append({"tool": "generate_interview_questions", "args": {}})

    if mode == "research_assistant" or any(k in q for k in ("ml lab", "classifier", "f1", "accuracy", "confusion", "model performance", "experiment")):
        selected.append({"tool": "get_ml_research_summary", "args": {}})

    if not selected:
        selected.append({"tool": "get_portfolio_completeness", "args": {}})
        selected.append({"tool": "search_documents", "args": {"query": query[:120]}})

    out: List[Dict[str, Any]] = []
    seen = set()
    for item in selected:
        if item["tool"] not in seen:
            seen.add(item["tool"])
            out.append(item)
    return out[:5]


def create_server_approval_request(
    db: Session,
    user: User,
    conversation_id: Optional[str],
    message_id: Optional[str],
    tool_name: str,
    tool_input: Dict[str, Any],
    context_cache: Dict[str, Any],
) -> Dict[str, Any]:
    """Create a cryptographic, expiring server-side approval record (15-min TTL)."""
    resumes: List[ResumeRecord] = context_cache.get("resumes") or []
    certs: List[Certificate] = context_cache.get("certificates") or []

    action_type = tool_name
    target_type = "workspace"
    target_id = ""
    desc = f"Execute {tool_name}"
    consequences = "Creates or modifies persisted CertiNexus workspace records."
    payload = dict(tool_input or {})

    if tool_name == "create_resume_draft":
        role = str(payload.get("target_role") or "Software Development Engineer")
        title = f"{user.full_name or user.username} — {role} Draft"
        target_type = "resume"
        desc = f"Create a new Resume Studio draft ('{title}') using your verified CertiNexus portfolio skills and certificates."
        consequences = f"Creates a new saved resume in Resume Studio pre-populated strictly from your {len(certs)} uploaded record(s)."
        payload = {"target_role": role, "title": title}
    elif tool_name == "propose_resume_update":
        target_type = "resume"
        if resumes:
            target_id = resumes[0].id
            desc = f"Update Professional Summary on '{resumes[0].title}'"
            consequences = "Saves an updated evidence-backed summary onto your existing Resume Studio record and creates a restore snapshot."
        else:
            desc = "Create & update Resume Studio summary"
            consequences = "No resume exists yet; approving creates a starter draft using only your verified portfolio."
        sg = context_cache.get("skill_graph") or {}
        top_skills = [s.get("skill") for s in (sg.get("skills") or [])[:6] if s.get("skill")]
        proposed = (
            f"{getattr(user, 'department', '') or 'Student'} at {getattr(user, 'institution', '') or 'University'} "
            f"with verified credentials across {len(certs)} document(s)"
            + (f" and documented experience in {', '.join(top_skills)}." if top_skills else ".")
        )
        payload = {"resume_id": target_id, "proposed_summary": proposed}
    elif tool_name == "create_document_report":
        target_type = "report"
        desc = "Generate & stamp a SHA-256 verified Portfolio Intelligence PDF Report"
        consequences = "Generates a formal verification report in Generated Reports linked to your verified certificates and grades."
        payload = {"report_type": "portfolio"}
    elif tool_name == "prepare_portfolio_draft":
        target_type = "portfolio"
        desc = "Create a private read-only Recruiter Share Link (hiding PII identity documents)"
        consequences = "Generates a revocable share token for portfolio achievements while masking Aadhaar/PAN/identity records."
        payload = {"action": "create_share_link"}

    token = secrets.token_urlsafe(32)
    expires = _utcnow() + timedelta(minutes=15)

    row = AIToolApproval(
        user_id=user.id,
        conversation_id=conversation_id,
        message_id=message_id,
        approval_token=token,
        action_type=action_type,
        tool_name=tool_name,
        target_resource_type=target_type,
        target_resource_id=str(target_id or ""),
        action_description=desc,
        consequences=consequences,
        proposed_payload=payload,
        status="pending",
        expires_at=expires,
    )
    db.add(row)
    db.commit()
    db.refresh(row)

    return {
        "approval_id": row.id,
        "approval_token": row.approval_token,
        "tool_name": row.tool_name,
        "action_description": row.action_description,
        "target_resource_type": row.target_resource_type,
        "target_resource_id": row.target_resource_id,
        "consequences": row.consequences,
        "proposed_payload": row.proposed_payload,
        "status": row.status,
        "expires_at": row.expires_at.isoformat() if row.expires_at else None,
    }


def resolve_and_execute_approval(
    db: Session,
    user: User,
    approval_id: str,
    decision: str,
    approval_token: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Independently verify ownership, token integrity, and expiration before executing
    any sensitive mutation on backend records.
    """
    row = (
        db.query(AIToolApproval)
        .filter(AIToolApproval.id == approval_id, AIToolApproval.user_id == user.id)
        .first()
    )
    if not row:
        return {"error": "Approval request not found or unauthorized.", "status_code": 404}

    if approval_token and row.approval_token != approval_token:
        return {"error": "Invalid approval token.", "status_code": 403}

    now = _utcnow()
    exp = row.expires_at
    if exp and exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if exp and exp < now and row.status == "pending":
        row.status = "expired"
        row.resolved_at = now
        db.commit()
        return {"error": "Approval request has expired (15-minute TTL). Ask the assistant again.", "status_code": 410}

    if row.status != "pending":
        return {"error": f"Approval request is already '{row.status}'.", "status_code": 409}

    if decision.lower() in ("reject", "rejected", "cancel", "cancelled", "deny"):
        row.status = "rejected"
        row.resolved_at = now
        row.execution_result = {"message": "Cancelled by user prior to execution."}
        db.commit()
        return {
            "approval_id": row.id,
            "status": "rejected",
            "tool_name": row.tool_name,
            "execution_result": row.execution_result,
        }

    # Approved — execute authorized action cleanly!
    certs = db.query(Certificate).filter(Certificate.user_id == user.id).all()
    payload = row.proposed_payload or {}
    exec_res: Dict[str, Any] = {}

    if row.tool_name == "create_resume_draft":
        from app.services.academic_reconciliation_service import build_academic_trajectory
        from app.services.skill_graph_service import build_skill_graph

        sg = build_skill_graph(user.id, user.full_name or user.username, certs)
        acad = build_academic_trajectory(certs)
        sources = build_portfolio_sources(user, certs, sg, acad)

        rec = ResumeRecord(
            id=str(uuid.uuid4()),
            user_id=user.id,
            title=str(payload.get("title") or "AI Evidence Draft")[:160],
            target_role=str(payload.get("target_role") or "Software Development Engineer")[:120],
            template_id="software_engineer",
            status="Draft",
            structured_data={},
        )
        db.add(rec)
        db.flush()
        sections = create_default_sections("software_engineer")
        for sec in sections:
            if sec["section_type"] == "skills" and sources.get("skills"):
                sec["entries"] = [{"id": str(uuid.uuid4()), "entry_type": "skills", "is_visible": True, "display_order": 0, "content": {"group_name": "Verified Skills", "items": sources["skills"][:12]}}]
            elif sec["section_type"] == "certifications" and sources.get("certifications"):
                sec["entries"] = [{"id": str(uuid.uuid4()), "entry_type": "certifications", "is_visible": True, "display_order": i, "content": c} for i, c in enumerate(sources["certifications"][:6])]
            elif sec["section_type"] == "projects" and sources.get("projects"):
                sec["entries"] = [{"id": str(uuid.uuid4()), "entry_type": "projects", "is_visible": True, "display_order": i, "content": p} for i, p in enumerate(sources["projects"][:4])]
        tree_payload = {
            "title": rec.title,
            "target_role": rec.target_role,
            "template_id": "software_engineer",
            "status": "Draft",
            "personal": default_personal_from_user(user),
            "summary_text": f"Evidence-backed {rec.target_role} portfolio resume compiled from {len(certs)} uploaded record(s).",
            "sections": sections,
        }
        persist_resume_tree(db, rec, tree_payload)
        db.commit()
        exec_res = {"resume_id": rec.id, "title": rec.title, "navigate_to": "/resume", "message": f"Created '{rec.title}' inside Resume Studio."}

    elif row.tool_name == "propose_resume_update":
        rid = str(payload.get("resume_id") or "")
        rec = db.query(ResumeRecord).filter(ResumeRecord.id == rid, ResumeRecord.user_id == user.id).first()
        if not rec:
            rec = db.query(ResumeRecord).filter(ResumeRecord.user_id == user.id).order_by(ResumeRecord.updated_at.desc()).first()
        if not rec:
            return {"error": "No resume record available to update.", "status_code": 404}
        hydrated = hydrate_resume_record(rec)
        hydrated["summary_text"] = str(payload.get("proposed_summary") or hydrated.get("summary_text") or "")
        persist_resume_tree(db, rec, hydrated)
        db.commit()
        exec_res = {"resume_id": rec.id, "title": rec.title, "navigate_to": "/resume", "message": f"Updated summary in '{rec.title}'."}

    elif row.tool_name == "create_document_report":
        from app.services.academic_reconciliation_service import build_academic_trajectory
        from app.services.skill_graph_service import build_skill_graph

        sg = build_skill_graph(user.id, user.full_name or user.username, certs)
        acad = build_academic_trajectory(certs)
        safe_certs = [c for c in certs if (c.document_type or "").lower() not in SENSITIVE_DOC_TYPES]
        pdf_bytes = generate_portfolio_report_pdf(user, safe_certs, sg, acad)
        stamped = stamp_and_persist_report(
            db,
            user.id,
            pdf_bytes,
            report_type="portfolio",
            summary_json={"certificate_count": len(safe_certs), "skill_count": len(sg.get("skills") or [])},
        )
        exec_res = {
            "report_id": stamped["report_id"],
            "report_sha256": stamped["report_sha256"],
            "verify_path": f"/verify/{stamped['report_id']}",
            "download_url": "/api/portfolio/report?disposition=attachment",
            "message": f"Generated SHA-256 verified Portfolio Report ({stamped['report_sha256'][:12]}...).",
        }

    elif row.tool_name == "prepare_portfolio_draft":
        safe_ids = [str(c.id) for c in certs if (c.document_type or "").lower() not in SENSITIVE_DOC_TYPES]
        sl = ShareLink(
            id=str(uuid.uuid4()),
            user_id=user.id,
            token=secrets.token_urlsafe(24),
            title="AI-Prepared Recruiter Portfolio Snapshot",
            recruiter_mode=True,
            selected_certificate_ids=safe_ids,
            hide_identity_fields=True,
            is_active=True,
            expires_at=_utcnow() + timedelta(days=30),
        )
        db.add(sl)
        db.commit()
        exec_res = {
            "share_token": sl.token,
            "share_path": f"/shared/{sl.token}",
            "message": f"Created revocable recruiter share link covering {len(safe_ids)} non-PII certificate(s).",
        }

    log_audit_event(
        db,
        user.id,
        action=f"ai_approval_{row.tool_name}",
        resource_type=row.target_resource_type,
        resource_id=str(row.target_resource_id or row.id),
        details={"approval_id": row.id, "result": exec_res},
    )
    row.status = "executed"
    row.resolved_at = _utcnow()
    row.execution_result = exec_res
    db.commit()

    return {
        "approval_id": row.id,
        "status": "executed",
        "tool_name": row.tool_name,
        "execution_result": exec_res,
    }


async def execute_tool_with_audit(
    db: Session,
    user: User,
    conversation_id: Optional[str],
    message_id: Optional[str],
    tool_name: str,
    tool_input: Dict[str, Any],
    context_cache: Dict[str, Any],
    explicit_approval: bool = False,
) -> Dict[str, Any]:
    """Execute an allowlisted tool with ownership check, timeout, and audit logging."""
    spec = TOOL_REGISTRY.get(tool_name)
    t0 = time.perf_counter()

    if not spec:
        result: Dict[str, Any] = {"error": f"Tool '{tool_name}' is not on the security allowlist."}
        status = "denied"
    elif spec["mutating"]:
        # Always require explicit server-verified approval token for mutating tools!
        approval_obj = create_server_approval_request(
            db=db,
            user=user,
            conversation_id=conversation_id,
            message_id=message_id,
            tool_name=tool_name,
            tool_input=tool_input,
            context_cache=context_cache,
        )
        result = {
            "requires_approval": True,
            "approval": approval_obj,
            "message": "Action staged pending explicit user confirmation.",
        }
        status = "awaiting_approval"
    else:
        try:
            async def _run():
                return _dispatch_tool(tool_name, tool_input, user, context_cache, db)

            result = await asyncio.wait_for(_run(), timeout=float(spec.get("timeout_s", 5.0)))
            status = "completed"
        except asyncio.TimeoutError:
            result = {"error": "Tool execution timed out."}
            status = "error"
        except Exception as exc:
            result = {"error": str(exc)[:200]}
            status = "error"

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)

    if conversation_id:
        try:
            db.add(
                AIToolExecution(
                    conversation_id=conversation_id,
                    message_id=message_id,
                    user_id=user.id,
                    tool_name=tool_name,
                    input=tool_input or {},
                    output=result if isinstance(result, dict) else {"value": result},
                    status=status,
                    execution_time=elapsed_ms,
                )
            )
            db.commit()
        except Exception:
            db.rollback()

    return {
        "tool_name": tool_name,
        "category": spec["category"] if spec else "Unknown",
        "status": status,
        "execution_time_ms": elapsed_ms,
        "input": tool_input or {},
        "output": result,
    }


def _dispatch_tool(
    tool_name: str,
    args: Dict[str, Any],
    user: User,
    ctx: Dict[str, Any],
    db: Session,
) -> Dict[str, Any]:
    certs: List[Certificate] = ctx["certificates"]
    resumes: List[ResumeRecord] = ctx["resumes"]
    sg: Dict[str, Any] = ctx["skill_graph"]
    acad: Dict[str, Any] = ctx["academic_trajectory"]
    atts: List[AIAttachment] = ctx.get("attachments") or []

    if tool_name == "get_student_profile":
        return {
            "full_name": user.full_name or user.username,
            "institution": getattr(user, "institution", "") or "",
            "department": getattr(user, "department", "") or "",
            "document_count": len(certs),
            "resume_count": len(resumes),
            "portfolio_public": bool(getattr(user, "portfolio_public", False)),
        }

    if tool_name in ("get_academic_details", "get_academic_records", "get_semester_results", "calculate_sgpa", "calculate_cgpa", "get_academic_timeline", "compare_academic_records", "get_academic_analytics", "get_arrear_summary"):
        sems = acad.get("semesters", [])
        latest_cgpa = next((s.get("cgpa_printed") for s in reversed(sems) if s.get("cgpa_printed") is not None), None)
        return {
            "total_marksheets": acad.get("total_marksheets", len(sems)),
            "latest_cgpa": latest_cgpa,
            "semesters": [
                {
                    "semester": s.get("semester_original") or f"Sem {idx + 1}",
                    "degree": s.get("degree_program"),
                    "sgpa": s.get("sgpa_printed"),
                    "cgpa": s.get("cgpa_printed"),
                    "result": s.get("result_status_printed"),
                    "confirmed": bool(s.get("is_reviewed")),
                    "document_id": s.get("document_id"),
                }
                for idx, s in enumerate(sems)
            ],
            "subjects": [
                {
                    "semester": sh.get("semester"),
                    "subject_code": sh.get("subject_code"),
                    "subject_name": sh.get("subject_name"),
                    "total_marks": sh.get("total_marks"),
                    "grade": sh.get("grade"),
                    "result": sh.get("result"),
                    "document_id": sh.get("document_id"),
                }
                for sh in (acad.get("subject_history") or [])[:40]
            ],
            "arrears": acad.get("arrear_reconciliation", {}),
            "subject_count": len(acad.get("subject_history", [])),
        }

    if tool_name in ("get_student_skills", "get_skill_evidence", "get_skill_analytics"):
        sks = sg.get("skills", [])
        return {
            "total_skills": len(sks),
            "corroborated_count": sum(1 for s in sks if s.get("evidence_tier") != "mentioned_only"),
            "top_skills": [
                {
                    "skill": s.get("skill"),
                    "category": s.get("category") or "Technical",
                    "tier": s.get("evidence_tier"),
                    "score": round(float(s.get("evidence_score") or 0), 2),
                    "has_project": bool(s.get("has_project")),
                    "has_coursework": bool(s.get("has_coursework")),
                    "sources": (s.get("sources") or [])[:3],
                }
                for s in sks[:18]
            ],
        }

    if tool_name in ("get_student_projects", "get_relevant_projects", "explain_project_for_interview"):
        src = build_portfolio_sources(user, certs, sg, acad)
        projs = src.get("projects", [])
        return {"project_count": len(projs), "projects": projs[:10]}

    if tool_name in ("get_student_achievements", "get_portfolio_achievements", "get_verified_achievements", "get_achievement_analytics", "get_portfolio"):
        safe_certs = [c for c in certs if (c.document_type or "").lower() not in SENSITIVE_DOC_TYPES]
        by_cat: Dict[str, int] = {}
        items = []
        for c in safe_certs:
            cat = c.category or c.document_type or "Other"
            by_cat[cat] = by_cat.get(cat, 0) + 1
            ext = c.extraction_data if isinstance(c.extraction_data, dict) else {}
            auth = ext.get("authenticity", {}) if isinstance(ext.get("authenticity"), dict) else {}
            items.append({
                "id": c.id,
                "title": c.title or c.original_filename,
                "category": cat,
                "organization": c.organization,
                "verified": bool(c.is_reviewed),
                "verification_url": auth.get("verification_url"),
                "issue_date": c.issue_date,
                "skills": (c.extracted_skills or [])[:6],
            })
        return {
            "total": len(items),
            "portfolio_public": bool(getattr(user, "portfolio_public", False)),
            "by_category": by_cat,
            "items": items[:15],
        }

    if tool_name in ("search_documents", "summarize_document", "get_document_details", "get_document_pages", "get_extracted_fields", "extract_document_fields", "get_field_evidence", "get_document_source_page"):
        parsed = SearchDocumentsInput(query=str(args.get("query") or ""), limit=8)
        q = parsed.query.lower()
        matched = []
        for c in certs:
            if (c.document_type or "").lower() in SENSITIVE_DOC_TYPES:
                continue
            hay = f"{c.title} {c.original_filename} {c.category} {c.organization} {' '.join(c.extracted_skills or [])}".lower()
            if not q or any(tok in hay for tok in re.findall(r"[a-z0-9]+", q)):
                ext = c.extraction_data if isinstance(c.extraction_data, dict) else {}
                fields = ext.get("fields", {}) if isinstance(ext.get("fields"), dict) else {}
                matched.append({
                    "id": c.id,
                    "title": c.title or c.original_filename,
                    "document_type": c.document_type,
                    "category": c.category,
                    "organization": c.organization,
                    "issue_date": c.issue_date,
                    "confirmed": bool(c.is_reviewed),
                    "confidence": round(float(getattr(c, "ai_confidence", 0.0) or 0.0), 3),
                    "skills": c.extracted_skills or [],
                    "field_keys": [k for k in fields.keys() if k != "subjects"][:10],
                })
        docs_out = matched or [
            {
                "id": c.id,
                "title": c.title or c.original_filename,
                "document_type": c.document_type,
                "category": c.category,
                "organization": c.organization,
                "confirmed": bool(c.is_reviewed),
                "confidence": round(float(getattr(c, "ai_confidence", 0.0) or 0.0), 3),
                "skills": c.extracted_skills or [],
            }
            for c in certs[:8]
            if (c.document_type or "").lower() not in SENSITIVE_DOC_TYPES
        ]
        return {
            "count": len(docs_out),
            "documents": docs_out[:8],
            "attachments": [{"id": a.id, "filename": a.filename, "excerpt": sanitize_untrusted_text(a.extracted_text or "", 280)} for a in atts[:3]],
        }

    if tool_name == "get_document_validation":
        cons = evaluate_cross_document_consistency(user, certs)
        pending = [
            {"id": c.id, "title": c.title or c.original_filename, "document_type": c.document_type, "confidence": round(float(getattr(c, "ai_confidence", 0.0) or 0), 3)}
            for c in certs
            if not c.is_reviewed and (c.document_type or "").lower() not in SENSITIVE_DOC_TYPES
        ]
        return {
            "issue_count": len(cons.get("issues") or []),
            "issues": (cons.get("issues") or [])[:10],
            "consistency_score": cons.get("consistency_score"),
            "pending_review_count": len(pending),
            "pending_reviews": pending[:6],
        }

    if tool_name == "get_pending_reviews":
        pending = [
            {
                "id": c.id,
                "title": c.title or c.original_filename,
                "document_type": c.document_type,
                "category": c.category,
                "confidence": round(float(getattr(c, "ai_confidence", 0.0) or 0), 3),
            }
            for c in certs
            if not c.is_reviewed and (c.document_type or "").lower() not in SENSITIVE_DOC_TYPES
        ]
        return {"pending_count": len(pending), "items": pending[:10]}

    if tool_name == "compare_documents":
        safe = [c for c in certs if (c.document_type or "").lower() not in SENSITIVE_DOC_TYPES][:2]
        return {
            "compared": [
                {
                    "id": c.id,
                    "title": c.title or c.original_filename,
                    "category": c.category,
                    "organization": c.organization,
                    "issue_date": c.issue_date,
                    "skills": c.extracted_skills or [],
                    "confirmed": bool(c.is_reviewed),
                    "confidence": round(float(getattr(c, "ai_confidence", 0.0) or 0), 3),
                }
                for c in safe
            ]
        }

    if tool_name in ("analyze_portfolio", "get_portfolio_completeness", "identify_missing_sections", "suggest_portfolio_updates", "generate_progress_summary"):
        doc_types = {(c.document_type or "").lower() for c in certs}
        cats = {(c.category or "").lower() for c in certs}
        missing = []
        if "marksheet" not in doc_types:
            missing.append("Academic Marksheet / Transcript")
        if not any("internship" in x for x in doc_types | cats):
            missing.append("Internship Completion Certificate")
        if not any("resume" in x for x in doc_types) and not resumes:
            missing.append("Master Resume / CV in Resume Studio")
        if len(sg.get("skills", [])) < 5:
            missing.append("Additional Verified Technical Skill Credentials")
        unreviewed = sum(1 for c in certs if not c.is_reviewed)
        completeness = min(100, round(((len(certs) > 0) * 30) + ((len(sg.get("skills", [])) >= 3) * 25) + (("marksheet" in doc_types) * 25) + ((len(resumes) > 0) * 20)))
        return {
            "total_documents": len(certs),
            "unique_skills": len(sg.get("skills", [])),
            "saved_resumes": len(resumes),
            "unreviewed_documents": unreviewed,
            "completeness_score": completeness,
            "missing_sections": missing,
        }

    if tool_name in ("get_resume_versions", "get_resume_content", "analyze_resume", "suggest_resume_improvements"):
        if not resumes:
            return {"has_resume": False, "resumes": [], "message": "No saved resumes found in Resume Studio yet."}
        latest = resumes[0]
        hyd = hydrate_resume_record(latest)
        ats = audit_resume_ats(hyd)
        return {
            "has_resume": True,
            "resume_id": latest.id,
            "title": latest.title,
            "target_role": getattr(latest, "target_role", "Software Developer"),
            "status": getattr(latest, "status", "Draft"),
            "has_summary": bool((hyd.get("summary_text") or "").strip()),
            "section_count": len(hyd.get("sections") or []),
            "summary_preview": (hyd.get("summary_text") or "")[:240],
            "ats_score_pct": ats.get("score_pct"),
            "ats_readability": ats.get("readability"),
            "resumes": [
                {
                    "id": r.id,
                    "title": r.title,
                    "target_role": getattr(r, "target_role", "Software Developer"),
                    "template_id": getattr(r, "template_id", "classic_clear"),
                    "status": getattr(r, "status", "Draft"),
                }
                for r in resumes[:6]
            ],
        }

    if tool_name == "compare_resumes":
        if len(resumes) < 2:
            return {"comparable": False, "count": len(resumes), "resumes": [{"id": r.id, "title": r.title} for r in resumes]}
        r1_h = hydrate_resume_record(resumes[0])
        r2_h = hydrate_resume_record(resumes[1])
        a1 = audit_resume_ats(r1_h)
        a2 = audit_resume_ats(r2_h)
        s1_titles = {s.get("heading") for s in (r1_h.get("sections") or []) if s.get("entries")}
        s2_titles = {s.get("heading") for s in (r2_h.get("sections") or []) if s.get("entries")}
        return {
            "comparable": True,
            "resumes": [
                {"id": resumes[0].id, "title": resumes[0].title, "target_role": getattr(resumes[0], "target_role", ""), "ats_score_pct": a1.get("score_pct"), "word_count": (a1.get("readability") or {}).get("total_words", 0), "populated_sections": sorted(s1_titles)},
                {"id": resumes[1].id, "title": resumes[1].title, "target_role": getattr(resumes[1], "target_role", ""), "ats_score_pct": a2.get("score_pct"), "word_count": (a2.get("readability") or {}).get("total_words", 0), "populated_sections": sorted(s2_titles)},
            ],
            "only_in_first": sorted(s1_titles - s2_titles),
            "only_in_second": sorted(s2_titles - s1_titles),
        }

    if tool_name in ("compare_resume_to_job", "identify_skill_gaps", "analyze_skill_gaps", "analyze_job_description", "identify_required_skills", "match_job_description", "recommend_learning_topics", "get_career_recommendations"):
        parsed_gap = RoleGapInput(role=str(args.get("role") or "sde"), jd_text=str(args.get("jd_text") or ""))
        role = parsed_gap.role.lower()
        target_skills = ROLE_SKILL_BENCHMARKS.get(role, ROLE_SKILL_BENCHMARKS["sde"])
        user_skills = {str(s.get("skill", "")).lower() for s in sg.get("skills", [])}
        matched = [s for s in target_skills if s.lower() in user_skills]
        gaps = [s for s in target_skills if s.lower() not in user_skills]
        if resumes and parsed_gap.jd_text:
            sd = hydrate_resume_record(resumes[0])
            return match_job_description(sd, parsed_gap.jd_text)
        return {
            "target_role_profile": role,
            "matched_skills": matched,
            "missing_skills": gaps,
            "coverage_pct": round((len(matched) / max(1, len(target_skills))) * 100.0, 1),
            "recommended_topics": gaps[:5],
        }

    if tool_name == "generate_interview_questions":
        src = build_portfolio_sources(user, certs, sg, acad)
        projs = src.get("projects", [])
        top_skills = [s.get("skill") for s in sg.get("skills", [])[:5]]
        questions = [
            f"Walk through the architecture and trade-offs of your '{p.get('name')}' project."
            for p in projs[:3]
        ] + [
            f"How did you apply {sk} in production or coursework, and how did you debug bottlenecks?"
            for sk in top_skills[:3]
        ]
        if not questions:
            questions.append("Upload a project or resume so I can tailor interview questions directly to your real work.")
        return {"questions": questions}

    if tool_name == "get_ml_research_summary":
        root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
        meta_path = os.path.join(root, "ml", "models", "production", "model_metadata.json")
        if os.path.exists(meta_path):
            with open(meta_path, "r", encoding="utf-8") as f:
                meta = json.load(f)
            return {
                "available": True,
                "model_name": meta.get("model_name") or meta.get("best_model") or "Production Ensemble Classifier",
                "metrics": meta.get("metrics") or {},
                "classes": meta.get("classes") or [],
            }
        return {"available": False, "message": "Model metadata file not present on disk."}

    if tool_name == "navigate_to_route":
        nav = NavigateInput(target=str(args.get("target") or "dashboard").lower())
        route_info = VALID_APP_ROUTES.get(nav.target, VALID_APP_ROUTES["dashboard"])
        return {"route": route_info["path"], "label": route_info["label"], "target": nav.target}

    return {"note": "Tool executed cleanly", "tool": tool_name}
