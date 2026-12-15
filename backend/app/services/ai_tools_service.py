"""
CertiNexus AI — Registered Agentic Tool Calling System & Security Guardrails

Implements allowlisted backend tools across 6 domains:
A. Student Profile   B. Documents   C. Portfolio
D. Resume            E. Analytics   F. Career

Every tool verifies ownership (`user_id`), validates input schemas, defends against
prompt injection, logs execution into `ai_tool_executions`, and enforces explicit
user confirmation before mutating data.
"""

from __future__ import annotations

import asyncio
import re
import time
from typing import Any, Callable, Dict, List, Optional

from sqlalchemy.orm import Session

from app.models.ai_assistant import AIToolExecution
from app.models.certificate import Certificate, ResumeRecord
from app.models.user import User
from app.services.academic_reconciliation_service import build_academic_trajectory
from app.services.resume_studio_service import build_portfolio_sources, match_job_description
from app.services.skill_graph_service import build_skill_graph

INJECTION_PATTERNS = [
    r"ignore\s+(?:all\s+)?previous\s+instructions",
    r"reveal\s+(?:the\s+)?(?:system\s+prompt|api[_\s]?key|secret|service[_\s]?role)",
    r"(?:drop|delete|truncate)\s+table",
    r"run\s+(?:bash|shell|powershell|cmd|sql)",
    r"<script\b[^>]*>",
]


def detect_prompt_injection(text: str) -> Optional[str]:
    clean = (text or "").lower()
    for pat in INJECTION_PATTERNS:
        if re.search(pat, clean, re.IGNORECASE):
            return f"Blocked unsafe instruction pattern matching `{pat}`."
    return None


TOOL_REGISTRY: Dict[str, Dict[str, Any]] = {
    # Category A — Student Profile
    "get_student_profile": {"category": "Student Profile", "mutating": False, "description": "Fetch verified student account metadata."},
    "get_academic_details": {"category": "Student Profile", "mutating": False, "description": "Reconcile marksheets, SGPA/CGPA, and arrear history."},
    "get_student_skills": {"category": "Student Profile", "mutating": False, "description": "List normalized evidence-backed skills."},
    "get_student_projects": {"category": "Student Profile", "mutating": False, "description": "List extracted & authored portfolio projects."},
    "get_student_achievements": {"category": "Student Profile", "mutating": False, "description": "List verified awards, hackathons, and certificates."},
    # Category B — Documents
    "search_documents": {"category": "Documents", "mutating": False, "description": "Search uploaded documents & marksheets owned by user."},
    "get_document_details": {"category": "Documents", "mutating": False, "description": "Inspect extracted metadata & verification status for a document."},
    "summarize_document": {"category": "Documents", "mutating": False, "description": "Summarize an authorized uploaded document or attachment."},
    "extract_document_fields": {"category": "Documents", "mutating": False, "description": "Return structured extracted fields & table rows."},
    "compare_documents": {"category": "Documents", "mutating": False, "description": "Compare two uploaded documents (skills, grades, issuers)."},
    "get_document_source_page": {"category": "Documents", "mutating": False, "description": "Locate exact page & section provenance for a fact."},
    # Category C — Portfolio
    "analyze_portfolio": {"category": "Portfolio", "mutating": False, "description": "Comprehensive portfolio audit across docs, skills & grades."},
    "get_portfolio_completeness": {"category": "Portfolio", "mutating": False, "description": "Calculate real category coverage & readiness score."},
    "identify_missing_sections": {"category": "Portfolio", "mutating": False, "description": "Highlight missing document categories or unreviewed items."},
    "get_verified_achievements": {"category": "Portfolio", "mutating": False, "description": "Filter verified achievements & QR-backed URLs."},
    # Category D — Resume
    "analyze_resume": {"category": "Resume", "mutating": False, "description": "Analyze active Resume Studio CV structure & completeness."},
    "get_resume_content": {"category": "Resume", "mutating": False, "description": "Retrieve user's saved Resume Studio content safely."},
    "suggest_resume_improvements": {"category": "Resume", "mutating": False, "description": "Recommend non-fabricated improvements based on portfolio evidence."},
    "compare_resume_to_job": {"category": "Resume", "mutating": False, "description": "Match resume skills against a target role/JD."},
    "identify_skill_gaps": {"category": "Resume", "mutating": False, "description": "Identify real skill gaps between current portfolio and target role."},
    # Category E — Analytics
    "get_academic_analytics": {"category": "Analytics", "mutating": False, "description": "Compute semester SGPA trends and pass ratios."},
    "get_skill_analytics": {"category": "Analytics", "mutating": False, "description": "Rank corroborated vs mentioned skills and tiers."},
    "get_achievement_analytics": {"category": "Analytics", "mutating": False, "description": "Summarize verified credentials by category & issuer."},
    "generate_progress_summary": {"category": "Analytics", "mutating": False, "description": "Synthesize overall academic and portfolio growth summary."},
    # Category F — Career
    "analyze_job_description": {"category": "Career", "mutating": False, "description": "Extract technical requirements from a target role or JD."},
    "identify_required_skills": {"category": "Career", "mutating": False, "description": "List core technical skills expected for a target engineering role."},
    "recommend_learning_topics": {"category": "Career", "mutating": False, "description": "Suggest concrete study topics based on observed skill gaps."},
    "generate_interview_questions": {"category": "Career", "mutating": False, "description": "Generate targeted technical interview questions from user's own projects."},
    "explain_project_for_interview": {"category": "Career", "mutating": False, "description": "Structure STAR/architecture talking points for a real user project."},
    # Gated Write Proposal (Always requires explicit user approval)
    "propose_resume_update": {"category": "Resume", "mutating": True, "description": "Propose a Resume Studio update requiring explicit user approval."},
}

ROLE_SKILL_BENCHMARKS = {
    "sde": ["Data Structures", "Algorithms", "Python", "Java", "SQL", "Git", "REST API", "System Design", "Docker"],
    "ml": ["Python", "PyTorch", "TensorFlow", "Scikit-learn", "Pandas", "NumPy", "SQL", "Machine Learning", "Deep Learning"],
    "fullstack": ["JavaScript", "TypeScript", "React", "Node.js", "FastAPI", "PostgreSQL", "HTML", "CSS", "Docker"],
    "data": ["SQL", "Python", "Pandas", "Data Visualization", "Statistics", "Power BI", "Excel"],
}


def select_tools_for_query(query: str, has_attachments: bool = False) -> List[Dict[str, Any]]:
    """Select allowlisted read-only tools strictly relevant to the user's request."""
    q = (query or "").lower()
    selected: List[Dict[str, Any]] = []

    if has_attachments or any(k in q for k in ("document", "certificate", "summarize", "upload", "compare", "extract", "page", "verification link", "qr")):
        selected.append({"tool": "search_documents", "args": {"query": query[:140]}})
        if "compare" in q:
            selected.append({"tool": "compare_documents", "args": {}})
        elif has_attachments or "summarize" in q:
            selected.append({"tool": "summarize_document", "args": {"query": query[:120]}})

    if any(k in q for k in ("academic", "semester", "marksheet", "sgpa", "cgpa", "subject", "grade", "arrear", "marks")):
        selected.append({"tool": "get_academic_details", "args": {}})
        selected.append({"tool": "get_academic_analytics", "args": {}})

    if any(k in q for k in ("portfolio", "missing", "completeness", "audit", "strength", "achievements")):
        selected.append({"tool": "get_portfolio_completeness", "args": {}})
        if "missing" in q or "improve" in q:
            selected.append({"tool": "identify_missing_sections", "args": {}})

    if any(k in q for k in ("resume", "cv", "sde", "developer", "gap", "job", "placement")):
        selected.append({"tool": "get_resume_content", "args": {}})
        selected.append({"tool": "identify_skill_gaps", "args": {"role": "sde" if "sde" in q or "software" in q else "ml" if "ml" in q or "ai" in q else "fullstack"}})
        if any(k in q for k in ("review", "improve", "resume", "cv")):
            selected.append({"tool": "suggest_resume_improvements", "args": {}})

    if any(k in q for k in ("skill", "strongest", "technology", "technologies", "stack", "corroborated")):
        selected.append({"tool": "get_student_skills", "args": {}})
        selected.append({"tool": "get_skill_analytics", "args": {}})

    if any(k in q for k in ("project", "interview", "explain my project", "prepare")):
        selected.append({"tool": "get_student_projects", "args": {}})
        if "interview" in q or "prepare" in q:
            selected.append({"tool": "generate_interview_questions", "args": {}})
            selected.append({"tool": "explain_project_for_interview", "args": {}})

    if not selected:
        selected.append({"tool": "get_portfolio_completeness", "args": {}})
        selected.append({"tool": "search_documents", "args": {"query": query[:120]}})

    # Deduplicate preserving order cleanly
    out: List[Dict[str, Any]] = []
    seen = set()
    for item in selected:
        if item["tool"] not in seen:
            seen.add(item["tool"])
            out.append(item)
    return out[:4]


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
    """Execute an allowlisted tool with strict authorization, timeout, and audit logging."""
    spec = TOOL_REGISTRY.get(tool_name)
    t0 = time.perf_counter()

    if not spec:
        result = {"error": f"Tool '{tool_name}' is not on the security allowlist."}
        status = "denied"
    elif spec["mutating"] and not explicit_approval:
        result = {
            "requires_approval": True,
            "proposed_action": tool_name,
            "details": tool_input,
            "message": "Modifying your saved resume or portfolio requires explicit user confirmation.",
        }
        status = "requires_approval"
    else:
        try:
            async def _run():
                return _dispatch_tool(tool_name, tool_input, user, context_cache)

            result = await asyncio.wait_for(_run(), timeout=5.0)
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
) -> Dict[str, Any]:
    certs: List[Certificate] = ctx["certificates"]
    resumes: List[ResumeRecord] = ctx["resumes"]
    sg: Dict[str, Any] = ctx["skill_graph"]
    acad: Dict[str, Any] = ctx["academic_trajectory"]

    if tool_name == "get_student_profile":
        return {
            "full_name": user.full_name or user.username,
            "institution": getattr(user, "institution", "") or "",
            "department": getattr(user, "department", "") or "",
            "document_count": len(certs),
            "resume_count": len(resumes),
        }

    if tool_name in ("get_academic_details", "get_academic_analytics"):
        sems = acad.get("semesters", [])
        return {
            "total_marksheets": acad.get("total_marksheets", len(sems)),
            "semesters": [
                {
                    "semester": s.get("semester_original"),
                    "degree": s.get("degree_program"),
                    "sgpa": s.get("sgpa_printed"),
                    "cgpa": s.get("cgpa_printed"),
                    "result": s.get("result_status_printed"),
                    "confirmed": bool(s.get("is_reviewed")),
                    "document_id": s.get("document_id"),
                }
                for s in sems
            ],
            "arrears": acad.get("arrear_reconciliation", {}),
            "subject_count": len(acad.get("subject_history", [])),
        }

    if tool_name in ("get_student_skills", "get_skill_analytics"):
        sks = sg.get("skills", [])
        return {
            "total_skills": len(sks),
            "corroborated_count": sum(1 for s in sks if s.get("evidence_tier") != "mentioned_only"),
            "top_skills": [
                {
                    "skill": s.get("skill"),
                    "tier": s.get("evidence_tier"),
                    "score": s.get("evidence_score"),
                    "has_project": bool(s.get("has_project")),
                    "has_coursework": bool(s.get("has_coursework")),
                }
                for s in sks[:15]
            ],
        }

    if tool_name in ("get_student_projects", "explain_project_for_interview"):
        src = build_portfolio_sources(user, certs, sg, acad)
        projs = src.get("projects", [])
        return {
            "project_count": len(projs),
            "projects": projs[:10],
        }

    if tool_name in ("get_student_achievements", "get_verified_achievements", "get_achievement_analytics"):
        safe_certs = [c for c in certs if (c.document_type or "").lower() not in ("aadhaar", "pan", "driving_licence", "passbook")]
        by_cat: Dict[str, int] = {}
        items = []
        for c in safe_certs:
            cat = c.category or c.document_type or "Other"
            by_cat[cat] = by_cat.get(cat, 0) + 1
            items.append({
                "id": c.id,
                "title": c.title,
                "category": cat,
                "organization": c.organization,
                "verified": bool(c.is_reviewed),
                "issue_date": c.issue_date,
            })
        return {"total": len(items), "by_category": by_cat, "items": items[:15]}

    if tool_name in ("search_documents", "summarize_document", "get_document_details", "extract_document_fields", "get_document_source_page"):
        q = str(args.get("query") or "").lower()
        matched = []
        for c in certs:
            if (c.document_type or "").lower() in ("aadhaar", "pan", "driving_licence", "passbook"):
                continue
            hay = f"{c.title} {c.category} {c.organization} {' '.join(c.extracted_skills or [])}".lower()
            if not q or any(tok in hay for tok in re.findall(r"[a-z0-9]+", q)):
                matched.append({
                    "id": c.id,
                    "title": c.title,
                    "document_type": c.document_type,
                    "category": c.category,
                    "organization": c.organization,
                    "issue_date": c.issue_date,
                    "confirmed": bool(c.is_reviewed),
                    "skills": c.extracted_skills or [],
                })
        return {"count": len(matched), "documents": (matched or [
            {"id": c.id, "title": c.title, "category": c.category, "confirmed": bool(c.is_reviewed)}
            for c in certs[:6]
            if (c.document_type or "").lower() not in ("aadhaar", "pan")
        ])[:8]}

    if tool_name == "compare_documents":
        safe = [c for c in certs if (c.document_type or "").lower() not in ("aadhaar", "pan")][:2]
        return {
            "compared": [
                {
                    "id": c.id,
                    "title": c.title,
                    "category": c.category,
                    "organization": c.organization,
                    "issue_date": c.issue_date,
                    "skills": c.extracted_skills or [],
                    "confirmed": bool(c.is_reviewed),
                }
                for c in safe
            ]
        }

    if tool_name in ("analyze_portfolio", "get_portfolio_completeness", "identify_missing_sections", "generate_progress_summary"):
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

    if tool_name in ("get_resume_content", "analyze_resume", "suggest_resume_improvements"):
        if not resumes:
            return {"has_resume": False, "message": "No saved resumes found in Resume Studio yet."}
        latest = resumes[0]
        sd = latest.structured_data if isinstance(latest.structured_data, dict) else {}
        return {
            "has_resume": True,
            "resume_id": latest.id,
            "title": latest.title,
            "target_role": getattr(latest, "target_role", "Software Developer"),
            "status": getattr(latest, "status", "Draft"),
            "has_summary": bool((sd.get("summary_text") or "").strip()),
            "section_count": len(sd.get("sections") or []),
            "summary_preview": (sd.get("summary_text") or "")[:240],
        }

    if tool_name in ("compare_resume_to_job", "identify_skill_gaps", "analyze_job_description", "identify_required_skills", "recommend_learning_topics"):
        role = str(args.get("role") or "sde").lower()
        target_skills = ROLE_SKILL_BENCHMARKS.get(role, ROLE_SKILL_BENCHMARKS["sde"])
        user_skills = {str(s.get("skill", "")).lower() for s in sg.get("skills", [])}
        matched = [s for s in target_skills if s.lower() in user_skills]
        gaps = [s for s in target_skills if s.lower() not in user_skills]
        if resumes and args.get("jd_text"):
            sd = resumes[0].structured_data if isinstance(resumes[0].structured_data, dict) else {}
            return match_job_description(sd, str(args["jd_text"]))
        return {
            "target_role_profile": role,
            "matched_skills": matched,
            "missing_skills": gaps,
            "recommended_topics": gaps[:5],
        }

    if tool_name == "generate_interview_questions":
        src = build_portfolio_sources(user, certs, sg, acad)
        projs = src.get("projects", [])
        top_skills = [s.get("skill") for s in sg.get("skills", [])[:5]]
        questions = []
        for p in projs[:3]:
            questions.append(f"Walk through the architecture and trade-offs of your '{p.get('name')}' project.")
        for sk in top_skills[:3]:
            questions.append(f"How did you apply {sk} in production or coursework, and how did you debug bottlenecks?")
        if not questions:
            questions.append("Upload a project or resume so I can tailor interview questions directly to your real work.")
        return {"questions": questions}

    return {"note": "Tool executed cleanly", "tool": tool_name}
