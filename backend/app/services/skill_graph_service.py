"""
CertiNexus AI — Evidence-Backed Skill Graph Service

Transforms extracted skills into a proof-linked competency graph connecting
Student -> Skill -> {Coursework/Subject, Certificate, Project, Experience, Institution}.
Distinguishes explicitly between unconfirmed mentions and corroborated/verified evidence.
"""

from __future__ import annotations

from typing import Any, Dict, List


def build_skill_graph(user_id: str, user_name: str, certificates: List[Any]) -> Dict[str, Any]:
    """
    Build a proof-linked skill graph from the user's stored documents.
    Each skill node summarizes all evidence edges and assigns an explicit,
    transparent evidence tier (never claiming unverified proficiency).
    """
    nodes: List[Dict[str, Any]] = [
        {"id": f"student:{user_id}", "type": "student", "label": user_name or "Student"}
    ]
    edges: List[Dict[str, Any]] = []
    skill_map: Dict[str, Dict[str, Any]] = {}
    seen_node_ids = {f"student:{user_id}"}

    def _add_node(nid: str, ntype: str, label: str, meta: Dict[str, Any]):
        if nid not in seen_node_ids:
            seen_node_ids.add(nid)
            nodes.append({"id": nid, "type": ntype, "label": label, "meta": meta})

    for cert in certificates:
        doc_id = getattr(cert, "id", None) or cert.get("id")
        doc_type = (getattr(cert, "document_type", None) or cert.get("document_type") or "certificate").lower()
        title = getattr(cert, "title", None) or cert.get("title") or "Document"
        org = getattr(cert, "organization", None) or getattr(cert, "institution", None) or ""
        issue_date = getattr(cert, "issue_date", None)
        is_reviewed = bool(getattr(cert, "is_reviewed", False))
        ext_data = getattr(cert, "extraction_data", None) or {}
        auth_data = ext_data.get("authenticity", {})
        indep_verified = bool(auth_data.get("independently_verified", False))
        fields = ext_data.get("fields", {})

        # Skip PII-only government identity docs from skill graph
        if doc_type in ("aadhaar", "pan", "voter_id", "driving_licence", "vehicle_rc", "passbook", "patta", "income_certificate", "fee_receipt", "timetable"):
            continue

        doc_node_id = f"doc:{doc_id}"
        _add_node(doc_node_id, doc_type, title, {"organization": org, "date": issue_date, "reviewed": is_reviewed})
        if org:
            inst_id = f"inst:{org.lower().strip()}"
            _add_node(inst_id, "institution", org, {})
            edges.append({
                "source": doc_node_id,
                "target": inst_id,
                "relationship_type": "issued_by",
                "source_document_id": doc_id,
            })

        # Determine evidence relationship type from document type
        if doc_type in ("marksheet", "academic_marksheet", "semester_result", "transcript"):
            rel_type = "coursework"
        elif doc_type in ("internship_certificate", "experience_certificate") or "intern" in (getattr(cert, "category", "") or "").lower():
            rel_type = "experience"
        elif doc_type == "resume":
            rel_type = "mentioned_in_resume"
        else:
            rel_type = "certification"

        skills = list(getattr(cert, "extracted_skills", None) or [])
        subjects = fields.get("subjects", []) if isinstance(fields, dict) else []
        projects = fields.get("projects", []) if isinstance(fields, dict) else []

        # Link skills directly from document
        for sk in skills:
            sk_name = str(sk).strip()
            if not sk_name:
                continue
            sk_key = sk_name.lower()
            sk_node_id = f"skill:{sk_key}"
            _add_node(sk_node_id, "skill", sk_name, {})

            if sk_key not in skill_map:
                skill_map[sk_key] = {
                    "skill": sk_name,
                    "evidence": [],
                    "has_coursework": False,
                    "has_certification": False,
                    "has_project": False,
                    "has_experience": False,
                    "has_mention": False,
                    "independently_verified": False,
                }

            ev_entry = {
                "relationship_type": rel_type,
                "source_document_id": doc_id,
                "document_title": title,
                "organization": org or None,
                "source_page": 1,
                "source_bbox": None,
                "extraction_status": "confirmed" if is_reviewed else "extracted",
                "verification_status": "independently_verified" if indep_verified else ("user_confirmed" if is_reviewed else "unverified"),
                "date": issue_date,
                "evidence_reference": f"{title}" + (f" ({org})" if org else ""),
            }
            skill_map[sk_key]["evidence"].append(ev_entry)
            if rel_type == "coursework":
                skill_map[sk_key]["has_coursework"] = True
            elif rel_type == "certification":
                skill_map[sk_key]["has_certification"] = True
            elif rel_type == "experience":
                skill_map[sk_key]["has_experience"] = True
            elif rel_type == "mentioned_in_resume":
                skill_map[sk_key]["has_mention"] = True
            if indep_verified:
                skill_map[sk_key]["independently_verified"] = True

            edges.append({
                "source": f"student:{user_id}",
                "target": sk_node_id,
                "relationship_type": rel_type,
                "source_document_id": doc_id,
                "source_page": 1,
                "extraction_status": ev_entry["extraction_status"],
                "verification_status": ev_entry["verification_status"],
                "date": issue_date,
            })

        # Add project-backed evidence nodes from resumes
        for p_idx, proj in enumerate(projects):
            if not isinstance(proj, dict) or not proj.get("title"):
                continue
            p_id = f"project:{doc_id}:{p_idx}"
            _add_node(p_id, "project", proj["title"], {"description": proj.get("description")})
            for tech in proj.get("technologies", []):
                t_key = str(tech).strip().lower()
                if t_key in skill_map:
                    skill_map[t_key]["has_project"] = True
                    skill_map[t_key]["evidence"].append({
                        "relationship_type": "project_evidence",
                        "source_document_id": doc_id,
                        "document_title": title,
                        "evidence_reference": f"Project: {proj['title']}",
                        "source_page": proj.get("source_page") or 1,
                        "source_bbox": proj.get("source_bbox"),
                        "extraction_status": "confirmed" if is_reviewed else "extracted",
                        "verification_status": "user_confirmed" if is_reviewed else "unverified",
                        "date": issue_date,
                    })
                    edges.append({
                        "source": p_id,
                        "target": f"skill:{t_key}",
                        "relationship_type": "project_evidence",
                        "source_document_id": doc_id,
                    })

        # Add subject/grade nodes from marksheets
        for s_idx, subj in enumerate(subjects):
            if not isinstance(subj, dict) or not subj.get("subject_name"):
                continue
            sub_id = f"subject:{doc_id}:{s_idx}"
            _add_node(sub_id, "subject", subj["subject_name"], {
                "subject_code": subj.get("subject_code"),
                "grade": subj.get("grade"),
                "total_marks": subj.get("total_marks"),
                "result": subj.get("result"),
            })

    # Compute transparent, explainable evidence tier and rubric score (0-100) per skill
    skill_summaries: List[Dict[str, Any]] = []
    for sk_key, info in skill_map.items():
        if info["independently_verified"]:
            tier = "independently_verified"
        elif (int(info["has_coursework"]) + int(info["has_certification"]) + int(info["has_project"]) + int(info["has_experience"])) >= 2:
            tier = "multi_source_corroborated"
        elif info["has_experience"]:
            tier = "experience_backed"
        elif info["has_certification"]:
            tier = "certification_backed"
        elif info["has_coursework"]:
            tier = "coursework_backed"
        elif info["has_project"]:
            tier = "project_evidenced"
        else:
            tier = "mentioned_only"

        # Transparent additive evidence score (not a claim of absolute ability)
        rubric_breakdown = {
            "coursework_points": 25 if info["has_coursework"] else 0,
            "certification_points": 25 if info["has_certification"] else 0,
            "project_points": 20 if info["has_project"] else 0,
            "experience_points": 20 if info["has_experience"] else 0,
            "independent_verification_points": 10 if info["independently_verified"] else 0,
            "resume_mention_only_points": 5 if (info["has_mention"] and not (info["has_coursework"] or info["has_certification"] or info["has_project"] or info["has_experience"])) else 0,
        }
        evidence_score = sum(rubric_breakdown.values())

        # Canonical Part-11 Competency Evidence Tier:
        # 1. Mentioned -> resume/text mention only
        # 2. Learned -> coursework or course certificate
        # 3. Demonstrated -> project or internship/experience evidence
        # 4. Assessed -> academic marksheet assessment / graded coursework
        # 5. Endorsed -> independently verified or corroborated across >= 2 independent sources
        source_kinds = int(info["has_coursework"]) + int(info["has_certification"]) + int(info["has_project"]) + int(info["has_experience"])
        if info["independently_verified"] or source_kinds >= 2:
            competency_level = "Endorsed"
        elif info["has_coursework"] and any("grade" in str(ev).lower() or ev.get("relationship_type") == "coursework" for ev in info["evidence"]):
            competency_level = "Assessed"
        elif info["has_project"] or info["has_experience"]:
            competency_level = "Demonstrated"
        elif info["has_certification"]:
            competency_level = "Learned"
        else:
            competency_level = "Mentioned"

        skill_summaries.append({
            **info,
            "evidence_tier": tier,
            "competency_level": competency_level,
            "evidence_count": len(info["evidence"]),
            "evidence_score": evidence_score,
            "rubric_breakdown": rubric_breakdown,
        })

    skill_summaries.sort(key=lambda x: (x["evidence_score"], x["evidence_count"]), reverse=True)

    competency_tiers = {
        "Mentioned": 0,
        "Learned": 0,
        "Demonstrated": 0,
        "Assessed": 0,
        "Endorsed": 0,
    }
    for s in skill_summaries:
        lvl = s.get("competency_level", "Mentioned")
        competency_tiers[lvl] = competency_tiers.get(lvl, 0) + 1

    return {
        "user_id": user_id,
        "total_skills": len(skill_summaries),
        "skills": skill_summaries,
        "nodes": nodes,
        "edges": edges,
        "summary": {
            "competency_tiers": competency_tiers,
            "total_nodes": len(nodes),
            "total_edges": len(edges),
        },
        "methodology_note": (
            "Evidence scores reflect the diversity and verification status of supporting records "
            "(coursework, certifications, projects, work experience, and independent verification) "
            "and do not measure objective proficiency."
        ),
    }
