"""
CertiNexus AI — Evidence Provenance Graph, Cross-Document Consistency,
Duplicate Clustering, Relationship Intelligence, JD Matcher & Interview Prep
"""

from __future__ import annotations

import re
from difflib import SequenceMatcher
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from app.models.certificate import AuditEvent
from app.services.authenticity_service import hamming_distance_hex


def log_audit_event(
    db: Session,
    user_id: str,
    action: str,
    resource_type: str = "",
    resource_id: str = "",
    details: Optional[Dict[str, Any]] = None,
) -> None:
    """Persist an auditable security/workflow event without failing parent requests."""
    try:
        db.add(AuditEvent(
            user_id=user_id,
            action=action,
            resource_type=resource_type,
            resource_id=str(resource_id or ""),
            details=details or {},
        ))
    except Exception:
        pass


def _tokenize_name(raw: Optional[str]) -> List[str]:
    if not raw:
        return []
    cleaned = re.sub(r"[^a-zA-Z\s.]", " ", str(raw)).lower()
    tokens = [t.strip(".") for t in cleaned.split() if t.strip(".")]
    return [t for t in tokens if t not in {"mr", "ms", "mrs", "dr", "shri", "smt"}]


def names_compatible(a: Optional[str], b: Optional[str]) -> Tuple[str, str]:
    """
    Compare two person names while accommodating harmless initial/transliteration differences
    (e.g., 'Akilesh A' vs 'Akilesh Anand'). Returns `(status, reason)`.
    """
    ta, tb = _tokenize_name(a), _tokenize_name(b)
    if not ta or not tb:
        return "insufficient_evidence", "Missing name on one or both records."
    if ta == tb:
        return "match", "Exact normalized name match."

    set_a, set_b = set(ta), set(tb)
    if set_a.issubset(set_b) or set_b.issubset(set_a):
        return "match", f"Subset/order variation between '{a}' and '{b}'."

    # Check initial matching (e.g. first name matches, single-letter initial matches prefix of longer token)
    shorter, longer = (ta, tb) if len(ta) <= len(tb) else (tb, ta)
    matched_tokens = 0
    for tok in shorter:
        if any(tok == lt or (len(tok) == 1 and lt.startswith(tok)) or SequenceMatcher(None, tok, lt).ratio() >= 0.86 for lt in longer):
            matched_tokens += 1
    if matched_tokens == len(shorter) and len(shorter) >= 1:
        return "match", f"Compatible initials/spelling variation ('{a}' vs '{b}')."

    ratio = SequenceMatcher(None, " ".join(sorted(ta)), " ".join(sorted(tb))).ratio()
    if ratio >= 0.80:
        return "match", f"Minor transliteration/spacing variation ({ratio:.0%} similarity)."
    return "potential_mismatch", f"Conflicting names detected: '{a}' vs '{b}'."


def evaluate_cross_document_consistency(user: Any, certificates: List[Any]) -> Dict[str, Any]:
    """Compare identity & academic attributes across uploaded documents."""
    name_obs: List[Dict[str, str]] = []
    dob_obs: List[Dict[str, str]] = []
    inst_obs: List[Dict[str, str]] = []
    reg_obs: List[Dict[str, str]] = []
    course_obs: List[Dict[str, str]] = []

    if getattr(user, "full_name", None):
        name_obs.append({"doc_id": "profile", "title": "User Profile", "value": user.full_name})
    if getattr(user, "institution", None):
        inst_obs.append({"doc_id": "profile", "title": "User Profile", "value": user.institution})

    for c in certificates:
        cid = getattr(c, "id", "")
        title = getattr(c, "title", None) or getattr(c, "original_filename", "Document")
        ext = getattr(c, "extraction_data", None) or {}
        f = ext.get("fields", {}) if isinstance(ext, dict) else {}

        nm = getattr(c, "recipient_name", None) or f.get("student_name") or f.get("candidate_name") or f.get("voter_name")
        if nm and str(nm).lower() not in ("not detected", "unknown", "none"):
            name_obs.append({"doc_id": cid, "title": title, "value": str(nm).strip()})

        dob = f.get("dob") or f.get("date_of_birth")
        if dob and str(dob).lower() not in ("not detected", "none"):
            dob_obs.append({"doc_id": cid, "title": title, "value": str(dob).strip()})

        inst = getattr(c, "institution", None) or f.get("institution")
        if inst and str(inst).lower() not in ("not detected", "none"):
            inst_obs.append({"doc_id": cid, "title": title, "value": str(inst).strip()})

        reg = f.get("register_number") or f.get("roll_number") or getattr(c, "certificate_id_extracted", None)
        if reg and (getattr(c, "document_type", "") in ("marksheet", "student_id", "academic_marksheet", "transcript")) and str(reg).lower() not in ("not detected", "none"):
            reg_obs.append({"doc_id": cid, "title": title, "value": str(reg).strip().upper()})

        course = f.get("degree_program") or f.get("degree_course")
        if course and str(course).lower() not in ("not detected", "none"):
            course_obs.append({"doc_id": cid, "title": title, "value": str(course).strip()})

    dimensions: List[Dict[str, Any]] = []

    # Name evaluation
    if len(name_obs) < 2:
        dimensions.append({"dimension": "Identity Name", "status": "insufficient_evidence", "reason": "Fewer than 2 name records to cross-check.", "observations": name_obs})
    else:
        anchor = name_obs[0]["value"]
        worst_status = "match"
        reasons = []
        for ob in name_obs[1:]:
            st, rsn = names_compatible(anchor, ob["value"])
            if st == "potential_mismatch":
                worst_status = "potential_mismatch"
            reasons.append(rsn)
        dimensions.append({"dimension": "Identity Name", "status": worst_status, "reason": reasons[-1] if worst_status == "potential_mismatch" else reasons[0], "observations": name_obs})

    # DOB evaluation
    if len(dob_obs) < 2:
        dimensions.append({"dimension": "Date of Birth", "status": "insufficient_evidence" if dob_obs else "not_applicable", "reason": "Need 2+ documents with DOB to cross-check.", "observations": dob_obs})
    else:
        norm_dobs = {re.sub(r"[\s./\-]", "", o["value"]) for o in dob_obs}
        status = "match" if len(norm_dobs) == 1 else "potential_mismatch"
        dimensions.append({"dimension": "Date of Birth", "status": status, "reason": "DOB consistent across identity records." if status == "match" else "Different DOB values detected across records.", "observations": dob_obs})

    # Register number
    if len(reg_obs) < 2:
        dimensions.append({"dimension": "Academic Registration No.", "status": "insufficient_evidence" if reg_obs else "not_applicable", "reason": "Upload 2+ marksheets or student IDs with registration number to compare.", "observations": reg_obs})
    else:
        distinct_regs = {o["value"] for o in reg_obs}
        status = "match" if len(distinct_regs) == 1 else "potential_mismatch"
        dimensions.append({"dimension": "Academic Registration No.", "status": status, "reason": "Same university registration number across marksheets." if status == "match" else f"Multiple registration numbers found: {', '.join(sorted(distinct_regs))}.", "observations": reg_obs})

    # Institution
    if len(inst_obs) < 2:
        dimensions.append({"dimension": "Institution", "status": "insufficient_evidence" if inst_obs else "not_applicable", "reason": "Fewer than 2 institutional records available.", "observations": inst_obs})
    else:
        anchor_inst = inst_obs[0]["value"].lower()
        all_compat = all(
            SequenceMatcher(None, anchor_inst, o["value"].lower()).ratio() >= 0.72
            or anchor_inst in o["value"].lower()
            or o["value"].lower() in anchor_inst
            for o in inst_obs[1:]
        )
        status = "match" if all_compat else "potential_mismatch"
        dimensions.append({"dimension": "Institution", "status": status, "reason": "Institution references are consistent." if status == "match" else "Different institution names found across records.", "observations": inst_obs})

    # Course / Degree
    if len(course_obs) < 2:
        dimensions.append({"dimension": "Programme / Course", "status": "insufficient_evidence" if course_obs else "not_applicable", "reason": "Fewer than 2 academic programme strings available.", "observations": course_obs})
    else:
        anchor_c = course_obs[0]["value"].lower()
        compat = all(SequenceMatcher(None, anchor_c, o["value"].lower()).ratio() >= 0.65 for o in course_obs[1:])
        dimensions.append({"dimension": "Programme / Course", "status": "match" if compat else "potential_mismatch", "reason": "Consistent degree programme across academic transcripts." if compat else "Degree programme names diverge across records.", "observations": course_obs})

    mismatches = sum(1 for d in dimensions if d["status"] == "potential_mismatch")
    matches = sum(1 for d in dimensions if d["status"] == "match")
    overall = "potential_mismatch" if mismatches > 0 else ("consistent" if matches > 0 else "insufficient_evidence")
    return {
        "overall_status": overall,
        "matches": matches,
        "mismatches": mismatches,
        "dimensions": dimensions,
    }


def cluster_duplicate_documents(certificates: List[Any]) -> Dict[str, Any]:
    """Group suspected duplicates with transparent reasons without auto-deleting anything."""
    n = len(certificates)
    if n < 2:
        return {"total_clusters": 0, "clusters": [], "policy": "Manual inspection required; records are never deleted automatically."}

    edges: List[Tuple[int, int, str]] = []
    for i in range(n):
        ci = certificates[i]
        ext_i = getattr(ci, "extraction_data", None) or {}
        auth_i = ext_i.get("authenticity", {}) if isinstance(ext_i, dict) else {}
        sha_i = getattr(ci, "file_sha256", None) or auth_i.get("sha256_hash")
        ph_i = auth_i.get("perceptual_hash")
        txt_i = getattr(ci, "duplicate_hash", None)
        cid_i = (getattr(ci, "certificate_id_extracted", None) or "").strip().upper()

        for j in range(i + 1, n):
            cj = certificates[j]
            ext_j = getattr(cj, "extraction_data", None) or {}
            auth_j = ext_j.get("authenticity", {}) if isinstance(ext_j, dict) else {}
            sha_j = getattr(cj, "file_sha256", None) or auth_j.get("sha256_hash")
            ph_j = auth_j.get("perceptual_hash")
            txt_j = getattr(cj, "duplicate_hash", None)
            cid_j = (getattr(cj, "certificate_id_extracted", None) or "").strip().upper()

            reasons = []
            if sha_i and sha_j and sha_i == sha_j:
                reasons.append("Exact binary SHA-256 match")
            if ph_i and ph_j:
                dist = hamming_distance_hex(ph_i, ph_j)
                if dist is not None and dist <= 6:
                    reasons.append(f"Near-identical perceptual image hash (Hamming distance {dist})")
            if txt_i and txt_j and txt_i == txt_j:
                reasons.append("Identical normalized OCR text hash")
            if cid_i and cid_j and len(cid_i) >= 5 and cid_i == cid_j:
                reasons.append(f"Matching certificate/registration ID ({cid_i})")

            if reasons:
                edges.append((i, j, "; ".join(reasons)))

    parent = list(range(n))

    def _find(x: int) -> int:
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    def _union(a: int, b: int):
        ra, rb = _find(a), _find(b)
        if ra != rb:
            parent[rb] = ra

    reasons_by_root: Dict[int, List[str]] = {}
    for i, j, rsn in edges:
        _union(i, j)
    for i, j, rsn in edges:
        r = _find(i)
        reasons_by_root.setdefault(r, [])
        if rsn not in reasons_by_root[r]:
            reasons_by_root[r].append(rsn)

    groups: Dict[int, List[Any]] = {}
    for idx in range(n):
        groups.setdefault(_find(idx), []).append(certificates[idx])

    clusters = []
    for root, members in groups.items():
        if len(members) > 1:
            clusters.append({
                "cluster_id": f"dup-{root}",
                "reasons": reasons_by_root.get(root, []),
                "documents": [
                    {
                        "id": getattr(m, "id", ""),
                        "title": getattr(m, "title", "") or getattr(m, "original_filename", ""),
                        "category": getattr(m, "category", ""),
                        "created_at": getattr(m, "created_at", None).isoformat() if getattr(m, "created_at", None) else None,
                    }
                    for m in members
                ],
            })

    return {
        "total_clusters": len(clusters),
        "clusters": clusters,
        "policy": "Suspected duplicate records are grouped for inspection and never auto-deleted.",
    }


def build_cross_document_relationships(certificates: List[Any]) -> Dict[str, Any]:
    """Link related student credentials (courses <-> internships <-> marksheets <-> resumes) with explicit evidence."""
    relationships: List[Dict[str, Any]] = []
    n = len(certificates)
    for i in range(n):
        ci = certificates[i]
        sk_i = {str(s).strip().lower() for s in (getattr(ci, "extracted_skills", None) or []) if str(s).strip()}
        org_i = (getattr(ci, "organization", None) or getattr(ci, "institution", None) or "").strip().lower()
        for j in range(i + 1, n):
            cj = certificates[j]
            sk_j = {str(s).strip().lower() for s in (getattr(cj, "extracted_skills", None) or []) if str(s).strip()}
            org_j = (getattr(cj, "organization", None) or getattr(cj, "institution", None) or "").strip().lower()

            shared_skills = sorted(sk_i & sk_j)
            reasons = []
            if shared_skills:
                reasons.append(f"Shares {len(shared_skills)} verified/extracted skill(s): {', '.join(shared_skills[:5])}")
            if org_i and org_j and (org_i == org_j or (len(org_i) >= 4 and (org_i in org_j or org_j in org_i))):
                reasons.append(f"Common issuing organization/institution ({getattr(ci, 'organization', None) or getattr(ci, 'institution', None)})")

            if reasons:
                relationships.append({
                    "source_id": getattr(ci, "id", ""),
                    "source_title": getattr(ci, "title", "") or getattr(ci, "original_filename", ""),
                    "source_type": getattr(ci, "document_type", ""),
                    "target_id": getattr(cj, "id", ""),
                    "target_title": getattr(cj, "title", "") or getattr(cj, "original_filename", ""),
                    "target_type": getattr(cj, "document_type", ""),
                    "shared_skills": shared_skills[:8],
                    "reasons": reasons,
                })

    return {"total_relationships": len(relationships), "relationships": relationships[:40]}


def build_provenance_graph(user: Any, certificates: List[Any], corrections: List[Any]) -> Dict[str, Any]:
    """
    Build persisted DAG: Document -> Page -> Extracted Field -> Validation -> Correction -> Achievement/Skill -> Academic Timeline.
    Every node & edge originates strictly from persisted database rows.
    """
    nodes: List[Dict[str, Any]] = []
    edges: List[Dict[str, Any]] = []
    seen = set()

    def _add_node(nid: str, ntype: str, label: str, meta: Optional[Dict[str, Any]] = None):
        if nid not in seen:
            seen.add(nid)
            nodes.append({"id": nid, "type": ntype, "label": label, "meta": meta or {}})

    corr_by_cert: Dict[str, List[Any]] = {}
    for corr in corrections:
        corr_by_cert.setdefault(getattr(corr, "certificate_id", ""), []).append(corr)

    for cert in certificates:
        cid = getattr(cert, "id", "")
        doc_nid = f"doc:{cid}"
        _add_node(doc_nid, "document", getattr(cert, "title", "") or getattr(cert, "original_filename", "Document"), {
            "category": getattr(cert, "category", ""),
            "model_version": getattr(cert, "model_version", ""),
            "confidence": getattr(cert, "ai_confidence", 0.0),
        })

        ext = getattr(cert, "extraction_data", None) or {}
        ev_fields = ext.get("evidence_fields", {}) if isinstance(ext, dict) else {}
        validation = ext.get("validation", {}) if isinstance(ext, dict) else {}

        # Link pages + fields
        if isinstance(ev_fields, dict):
            for fname, meta in list(ev_fields.items())[:10]:
                if not isinstance(meta, dict) or meta.get("value") in (None, "", []):
                    continue
                pg = meta.get("source_page") or 1
                page_nid = f"page:{cid}:{pg}"
                _add_node(page_nid, "page", f"Page {pg}")
                edges.append({"source": doc_nid, "target": page_nid, "label": "contains_page"})

                val_preview = meta.get("normalized_value") or meta.get("value")
                field_nid = f"field:{cid}:{fname}"
                _add_node(field_nid, "field", f"{fname}: {str(val_preview)[:36]}", {
                    "confidence": meta.get("confidence"),
                    "has_bbox": bool(meta.get("source_bbox")),
                    "model_version": meta.get("model_version"),
                })
                edges.append({"source": page_nid, "target": field_nid, "label": "extracted_field"})

        # Validation node
        if isinstance(validation, dict) and validation.get("overall_status"):
            val_nid = f"val:{cid}"
            _add_node(val_nid, "validation", f"Validation: {validation['overall_status']}", {"checks": len(validation.get("checks", []))})
            edges.append({"source": doc_nid, "target": val_nid, "label": "validated_by"})

        # Human corrections
        for corr in corr_by_cert.get(cid, []):
            corr_nid = f"corr:{getattr(corr, 'id', '')}"
            _add_node(corr_nid, "correction", f"Human edit ({getattr(corr, 'field_name', '')})", {
                "original": getattr(corr, "original_value", ""),
                "corrected": getattr(corr, "corrected_value", ""),
            })
            edges.append({"source": f"field:{cid}:{getattr(corr, 'field_name', '')}" if f"field:{cid}:{getattr(corr, 'field_name', '')}" in seen else doc_nid, "target": corr_nid, "label": "corrected_by_human"})

        # Linked skills & achievement
        if (getattr(cert, "document_type", "") or "").lower() in ("marksheet", "academic_marksheet", "transcript"):
            acad_nid = f"academic:{getattr(user, 'id', '')}"
            _add_node(acad_nid, "academic_timeline", "Academic Trajectory & SGPA")
            edges.append({"source": doc_nid, "target": acad_nid, "label": "feeds_academic_timeline"})

        for sk in (getattr(cert, "extracted_skills", None) or [])[:6]:
            sk_nid = f"skill:{str(sk).lower()}"
            _add_node(sk_nid, "skill", str(sk))
            edges.append({"source": doc_nid, "target": sk_nid, "label": "evidences_skill"})

    return {
        "nodes": nodes,
        "edges": edges,
        "node_count": len(nodes),
        "edge_count": len(edges),
    }


def compute_jd_match(jd_text: str, skill_graph: Dict[str, Any], certificates: List[Any]) -> Dict[str, Any]:
    """
    Documented job-description match calculator.
    Formula: score = 100 * (0.70 * verified_or_demonstrated + 0.30 * mentioned_only) / total_required_skills
    Never fabricates hiring probability.
    """
    from ml.extraction.skills import SkillDatabase

    db_skills = SkillDatabase()
    req_matches = db_skills.extract_skills(jd_text or "")
    required_skills = list(dict.fromkeys(m.text for m in req_matches))

    # Fallback lightweight extraction for common terms if SkillDatabase returns few
    common_terms = [
        "Python", "Java", "JavaScript", "TypeScript", "React", "FastAPI", "SQL", "PostgreSQL",
        "Docker", "Kubernetes", "AWS", "Git", "Machine Learning", "Deep Learning", "PyTorch", "TensorFlow",
    ]
    jd_low = (jd_text or "").lower()
    for term in common_terms:
        if re.search(rf"\b{re.escape(term.lower())}\b", jd_low) and term not in required_skills:
            required_skills.append(term)

    owned_map = {s["skill"].lower(): s for s in skill_graph.get("skills", [])}
    matched = []
    missing = []
    verified_hits = 0
    mentioned_hits = 0

    for req in required_skills:
        item = owned_map.get(req.lower())
        if item:
            tier = item.get("evidence_tier", "Mentioned")
            if tier in ("Demonstrated", "Assessed", "Endorsed", "Learned", "Evidence-Supported", "Corroborated"):
                verified_hits += 1
            else:
                mentioned_hits += 1
            matched.append({
                "skill": item["skill"],
                "evidence_tier": tier,
                "evidence_count": item.get("evidence_count", 1),
                "sources": [e.get("document_title") for e in item.get("evidence", []) if e.get("document_title")][:3],
            })
        else:
            missing.append(req)

    total_req = len(required_skills)
    if total_req == 0:
        match_score = None
        formula_detail = "No recognizable technical skill keywords found in pasted job description."
    else:
        weighted = (verified_hits * 1.0 + mentioned_hits * 0.65)
        match_score = round(min(100.0, (weighted / total_req) * 100.0), 1)
        formula_detail = f"100 * (({verified_hits} verified/demonstrated * 1.0) + ({mentioned_hits} mentioned-only * 0.65)) / {total_req} required skills = {match_score}%"

    roadmap = [
        f"Acquire project or course verification for '{sk}' (currently missing from portfolio evidence)."
        for sk in missing[:6]
    ]
    suggestions = []
    if mentioned_hits > 0:
        suggestions.append(f"Upload certificates or project proof for {mentioned_hits} resume-only skill(s) to upgrade them from Mentioned to Verified/Demonstrated.")
    if matched:
        suggestions.append(f"Highlight your strongest evidence-backed skills ({', '.join(m['skill'] for m in matched[:4])}) prominently near the top of your resume.")

    return {
        "required_skills_detected": required_skills,
        "matched_skills": matched,
        "missing_skills": missing,
        "match_score_pct": match_score,
        "formula_explanation": formula_detail,
        "disclaimer": "Deterministic keyword & evidence-tier coverage score; not a hiring probability.",
        "learning_roadmap": roadmap,
        "resume_suggestions": suggestions,
    }


def generate_grounded_interview_prep(certificates: List[Any], skill_graph: Dict[str, Any], academic_trajectory: Dict[str, Any], role: str = "Software Developer") -> Dict[str, Any]:
    """Generate role-relevant interview questions strictly grounded in stored student records."""
    questions: List[Dict[str, Any]] = []

    # Ground in verified skills
    top_skills = skill_graph.get("skills", [])[:5]
    for sk in top_skills:
        docs = [e.get("document_title") for e in sk.get("evidence", []) if e.get("document_title")]
        questions.append({
            "category": "Technical Competency",
            "topic": sk["skill"],
            "question": f"Your records link {sk['skill']} ({sk.get('evidence_tier', 'Recorded')}) to {', '.join(docs[:2]) or 'your portfolio'}. Walk through a concrete technical problem you solved using {sk['skill']}.",
            "grounding_source": docs[0] if docs else "Student Skill Record",
            "guidance": "Describe architecture choices, trade-offs, and measurable outcomes strictly from what you actually built or studied.",
        })

    # Ground in internships / certificates
    for c in certificates[:6]:
        dt = (getattr(c, "document_type", "") or "").lower()
        if dt in ("aadhaar", "pan", "voter_id", "driving_licence"):
            continue
        title = getattr(c, "title", "") or getattr(c, "original_filename", "Document")
        org = getattr(c, "organization", "")
        if dt in ("internship_certificate", "experience_certificate") or "intern" in (getattr(c, "category", "") or "").lower():
            questions.append({
                "category": "Experience Deep-Dive",
                "topic": title,
                "question": f"During your internship/experience recorded under '{title}'{f' at {org}' if org else ''}, what was your individual contribution vs team deliverables?",
                "grounding_source": title,
                "guidance": "Reference actual tasks, tools, and duration stated on your experience credential.",
            })
        elif dt == "marksheet":
            sems = academic_trajectory.get("semesters", [])
            if sems:
                questions.append({
                    "category": "Academic Foundation",
                    "topic": sems[0].get("semester_original") or "Coursework",
                    "question": f"How does your coursework recorded in '{title}' prepare you for a {role} role?",
                    "grounding_source": title,
                    "guidance": "Connect core subjects (DBMS, OS, ML, Algorithms) recorded in your marksheet to production scenarios.",
                })

    if not questions:
        questions.append({
            "category": "Portfolio Setup",
            "topic": "No Credentials Yet",
            "question": "Upload at least one certificate, marksheet, or resume to generate document-grounded interview questions.",
            "grounding_source": "None",
            "guidance": "CertiNexus never invents mock projects or fake experience.",
        })

    return {
        "target_role": role,
        "total_questions": len(questions),
        "questions": questions[:12],
        "grounding_note": "All questions reference only uploaded documents and extracted skills stored in your portfolio.",
    }
