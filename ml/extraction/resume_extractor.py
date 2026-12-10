"""
CertiNexus AI — Layout-Aware Resume & CV Extractor

Segments reading-order blocks into Resume sections (Summary, Education, Skills,
Projects, Experience, Internships, Certifications, Publications, Awards, Languages)
and extracts typed multi-entry structures without fabricating unsupported data.
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional


class LayoutResumeExtractor:
    """Section-aware, zero-fabrication resume extractor."""

    SECTION_HEADERS = {
        "summary": r"^(?:professional\s*summary|summary|career\s*objective|objective|profile|about\s*me)$",
        "education": r"^(?:education|academic\s*background|academic\s*qualifications|qualifications)$",
        "skills": r"^(?:technical\s*skills|skills|core\s*competencies|tech\s*stack|key\s*skills)$",
        "projects": r"^(?:projects|academic\s*projects|personal\s*projects|key\s*projects)$",
        "experience": r"^(?:work\s*experience|professional\s*experience|experience|employment\s*history)$",
        "internships": r"^(?:internships|internship\s*experience|industrial\s*training)$",
        "certifications": r"^(?:certifications|certificates|licenses\s*&\s*certifications|courses)$",
        "achievements": r"^(?:achievements|honors|accomplishments)$",
        "awards": r"^(?:awards|honors\s*&\s*awards|scholarships)$",
        "publications": r"^(?:publications|research\s*papers|papers)$",
        "languages": r"^(?:languages|languages\s*known)$",
    }

    PROGRAMMING_LANGS = {
        "Python", "Java", "JavaScript", "TypeScript", "C", "C++", "C#", "Go", "Rust",
        "Kotlin", "Swift", "SQL", "R", "MATLAB", "Scala", "PHP", "Ruby", "Dart",
    }
    FRAMEWORKS = {
        "React", "Next.js", "Angular", "Vue", "FastAPI", "Django", "Flask", "Express",
        "Node.js", "Spring Boot", "PyTorch", "TensorFlow", "Scikit-Learn", "Keras",
        "Flutter", "Tailwind CSS", "Pandas", "NumPy", "LangChain",
    }
    DATABASES = {
        "MongoDB", "PostgreSQL", "MySQL", "SQLite", "Redis", "Oracle", "DynamoDB",
        "Firebase", "Cassandra", "Elasticsearch",
    }
    DEV_TOOLS = {
        "Git", "GitHub", "Docker", "Kubernetes", "AWS", "Azure", "GCP", "Linux",
        "Jenkins", "Terraform", "CI/CD", "VS Code", "Postman", "Jira", "Vite",
    }

    @classmethod
    def _segment_sections(cls, lines: List[str]) -> Dict[str, List[str]]:
        sections: Dict[str, List[str]] = {"header": []}
        current = "header"
        for line in lines:
            clean_h = re.sub(r"[:\-|•]+$", "", line.strip()).strip().lower()
            matched_sec = None
            if len(clean_h) <= 45:
                for sec_name, pat in cls.SECTION_HEADERS.items():
                    if re.match(pat, clean_h, re.IGNORECASE):
                        matched_sec = sec_name
                        break
            if matched_sec:
                current = matched_sec
                sections.setdefault(current, [])
            else:
                sections.setdefault(current, []).append(line.strip())
        return sections

    def extract(self, text: str, document_layout: Any = None, filename: str = "") -> Dict[str, Any]:
        fields: Dict[str, Any] = {}
        confidences: Dict[str, float] = {}
        provenance: Dict[str, str] = {}
        warnings: List[str] = []

        t = (getattr(document_layout, "reading_order_text", None) or text or "").strip()
        lines = [l.strip() for l in t.splitlines() if l.strip()]
        sections = self._segment_sections(lines)

        # 1. Full Name
        full_name = None
        m_name = re.search(
            r"^(?:Name|Candidate(?:\s*Name)?|Full\s*Name)\s*[:\-]\s*([A-Za-z\s.]{2,60})(?:\s*\||\n|$)",
            t,
            re.IGNORECASE | re.MULTILINE,
        )
        if m_name:
            full_name = re.sub(r"\s+", " ", m_name.group(1)).strip().title()
        else:
            noise = {"curriculum", "vitae", "resume", "cv", "profile", "email", "phone", "github", "linkedin", "summary"}
            for line in lines[:6]:
                if "@" in line or "http" in line.lower() or any(c.isdigit() for c in line):
                    continue
                cand = re.sub(r"^(?:RESUME|CURRICULUM\s*VITAE|CV)\s*[-:|/]*\s*", "", line, flags=re.IGNORECASE)
                cand_alpha = re.sub(r"[^A-Za-z\s.]", " ", cand).strip()
                words = cand_alpha.split()
                if 1 <= len(words) <= 4 and not any(w.lower() in noise for w in words):
                    full_name = cand_alpha.title()
                    provenance["full_name"] = line
                    break

        fields["full_name"] = full_name
        fields["candidate_name"] = full_name
        fields["recipient_name"] = full_name
        confidences["full_name"] = 0.91 if full_name else 0.0
        confidences["candidate_name"] = confidences["full_name"]

        # 2. Contact & Links
        m_email = re.search(r"\b([A-Za-z0-9_.+-]+@[A-Za-z0-9-]+\.[A-Za-z0-9-.]+)\b", t)
        fields["email"] = m_email.group(1).lower() if m_email else None
        confidences["email"] = 0.98 if fields["email"] else 0.0
        if m_email:
            provenance["email"] = m_email.group(0)

        m_phone = re.search(r"(?:\+?91[\s-]?)?([6-9]\d{4}[\s-]?\d{5})\b", t)
        if m_phone:
            from ml.extraction.schemas import mask_phone_number
            raw_ph = re.sub(r"[\s-]", "", m_phone.group(0))
            fields["phone"] = mask_phone_number(raw_ph)
            confidences["phone"] = 0.92
            provenance["phone"] = m_phone.group(0)
        else:
            fields["phone"] = None
            confidences["phone"] = 0.0

        m_loc = re.search(r"(?:Address|Location)\s*[:\-]\s*([A-Za-z0-9,\s\-]{4,80})", t, re.IGNORECASE)
        fields["address_location"] = m_loc.group(1).strip() if m_loc else None
        confidences["address_location"] = 0.85 if fields["address_location"] else 0.0

        m_gh = re.search(r"(?:https?://)?(?:www\.)?(github\.com/[A-Za-z0-9_.-]+)", t, re.IGNORECASE)
        m_li = re.search(r"(?:https?://)?(?:www\.)?(linkedin\.com/in/[A-Za-z0-9_.-]+)", t, re.IGNORECASE)
        m_port = re.search(r"(?:Portfolio|Website)\s*[:\-]\s*(https?://\S+)", t, re.IGNORECASE)
        fields["github"] = m_gh.group(1) if m_gh else None
        fields["github_url"] = fields["github"]
        fields["linkedin"] = m_li.group(1) if m_li else None
        fields["linkedin_url"] = fields["linkedin"]
        fields["portfolio_url"] = m_port.group(1) if m_port else None
        other_links = [
            lk for lk in re.findall(r"(?:https?://)?(?:www\.)?(?:leetcode\.com/\S+|kaggle\.com/\S+|hackerrank\.com/\S+)", t, re.IGNORECASE)
        ]
        all_links = [x for x in [fields["github"], fields["linkedin"], fields["portfolio_url"], *other_links] if x]
        fields["other_links"] = other_links
        fields["links"] = all_links
        confidences["github"] = 0.95 if fields["github"] else 0.0
        confidences["linkedin"] = 0.95 if fields["linkedin"] else 0.0

        # 3. Summary
        sum_lines = sections.get("summary", [])
        fields["professional_summary"] = " ".join(sum_lines[:4]).strip() if sum_lines else None
        fields["summary"] = fields["professional_summary"]
        confidences["professional_summary"] = 0.88 if fields["professional_summary"] else 0.0

        # 4. Education entries
        edu_entries: List[Dict[str, Any]] = []
        edu_lines = sections.get("education", [])
        deg_re = re.compile(
            r"\b(Ph\.?D|M\.?Tech|M\.?E\.?|M\.?Sc\.?|MCA|MBA|B\.?Tech|B\.?E\.?|B\.?Sc\.?|BCA|Bachelor\s+of\s+[A-Za-z\s]+|Master\s+of\s+[A-Za-z\s]+)\b",
            re.IGNORECASE,
        )
        for line in edu_lines:
            deg_m = deg_re.search(line)
            cgpa_m = re.search(r"(?:CGPA|GPA|Percentage)\s*[:=\-]?\s*(\d{1,2}(?:\.\d{1,2})?(?:\s*(?:/\s*(?:10|4)|%))?)", line, re.IGNORECASE)
            date_m = re.search(r"(20\d{2}\s*[-–]\s*(?:20\d{2}|Present|Current)|20\d{2})", line, re.IGNORECASE)
            inst_m = re.search(r"([A-Za-z\s.&]+?(?:University|Institute\s+of\s+Technology|College(?:\s+of\s+[A-Za-z\s]+)?|IIT\s*\w*|NIT\s*\w*|IIIT\s*\w*))", line, re.IGNORECASE)
            if deg_m or inst_m:
                edu_entries.append({
                    "institution": inst_m.group(1).strip(" ,.-") if inst_m else None,
                    "degree": deg_m.group(0).strip() if deg_m else None,
                    "department": None,
                    "dates": date_m.group(0) if date_m else None,
                    "cgpa_percentage": cgpa_m.group(1) if cgpa_m else None,
                })
        fields["education"] = edu_entries
        fields["education_degrees"] = list(dict.fromkeys([e["degree"] for e in edu_entries if e.get("degree")]))
        fields["institution"] = edu_entries[0]["institution"] if edu_entries and edu_entries[0].get("institution") else None
        fields["cgpa"] = edu_entries[0]["cgpa_percentage"] if edu_entries and edu_entries[0].get("cgpa_percentage") else None
        confidences["education"] = 0.89 if edu_entries else 0.0
        confidences["institution"] = 0.88 if fields["institution"] else 0.0

        # 5. Categorized Technical Skills (from full text + skills section, never fabricated)
        from ml.extraction.skills import SkillDatabase
        skill_db = SkillDatabase()
        detected = [s.text for s in skill_db.extract_skills(t)]
        catalog_all = self.PROGRAMMING_LANGS | self.FRAMEWORKS | self.DATABASES | self.DEV_TOOLS | {
            "Machine Learning", "Deep Learning", "NLP", "Computer Vision", "REST API", "GraphQL",
            "Microservices", "Data Science", "System Design", "HTML", "CSS",
        }
        for term in sorted(catalog_all):
            if re.search(rf"(?<![A-Za-z0-9]){re.escape(term)}(?![A-Za-z0-9])", t, re.IGNORECASE):
                if term not in detected:
                    detected.append(term)

        prog_langs = [s for s in detected if s in self.PROGRAMMING_LANGS]
        frameworks = [s for s in detected if s in self.FRAMEWORKS]
        databases = [s for s in detected if s in self.DATABASES]
        dev_tools = [s for s in detected if s in self.DEV_TOOLS]

        fields["technical_skills"] = list(dict.fromkeys(detected))
        fields["skills"] = fields["technical_skills"]
        fields["programming_languages"] = prog_langs
        fields["frameworks"] = frameworks
        fields["databases"] = databases
        fields["developer_tools"] = dev_tools
        confidences["technical_skills"] = 0.90 if detected else 0.0
        confidences["skills"] = confidences["technical_skills"]

        # 6. Projects
        proj_entries: List[Dict[str, Any]] = []
        for line in sections.get("projects", []):
            clean_l = re.sub(r"^[•\-\*]\s*", "", line).strip()
            if not clean_l:
                continue
            if ":" in clean_l and len(clean_l.split(":", 1)[0]) <= 70:
                title, desc = [p.strip() for p in clean_l.split(":", 1)]
                proj_entries.append({"title": title, "description": desc, "technologies": [s for s in detected if s.lower() in clean_l.lower()]})
            elif "—" in clean_l or " - " in clean_l:
                parts = re.split(r"\s+[—\-]\s+", clean_l, maxsplit=1)
                proj_entries.append({
                    "title": parts[0].strip(),
                    "description": parts[1].strip() if len(parts) > 1 else None,
                    "technologies": [s for s in detected if s.lower() in clean_l.lower()],
                })
            elif proj_entries and (clean_l[0].islower() or len(clean_l) > 65):
                prev_desc = proj_entries[-1].get("description") or ""
                proj_entries[-1]["description"] = f"{prev_desc} {clean_l}".strip()
            else:
                proj_entries.append({"title": clean_l[:80], "description": None, "technologies": []})
        fields["projects"] = proj_entries
        confidences["projects"] = 0.85 if proj_entries else 0.0

        # 7. Experience & Internships
        def _parse_exp_list(sec_lines: List[str], default_type: str) -> List[Dict[str, Any]]:
            out: List[Dict[str, Any]] = []
            for ln in sec_lines:
                c_ln = re.sub(r"^[•\-\*]\s*", "", ln).strip()
                if not c_ln:
                    continue
                is_bullet = ln.lstrip().startswith(("•", "-", "*"))
                if is_bullet and out:
                    out[-1]["responsibilities"].append(c_ln)
                    continue
                date_m = re.search(r"((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+20\d{2}\s*[-–]\s*(?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+20\d{2}|Present)|20\d{2}\s*[-–]\s*(?:20\d{2}|Present))", c_ln, re.IGNORECASE)
                parts = re.split(r"\s*(?:\||@|at|,|—)\s*", c_ln)
                role = parts[0].strip() if parts else c_ln
                org = parts[1].strip() if len(parts) > 1 else None
                out.append({
                    "job_title": role,
                    "organization": org,
                    "employment_type": "internship" if ("intern" in c_ln.lower() or default_type == "internship") else "employment",
                    "dates": date_m.group(0) if date_m else None,
                    "responsibilities": [],
                })
            return out

        exp_entries = _parse_exp_list(sections.get("experience", []), "employment")
        intern_entries = _parse_exp_list(sections.get("internships", []), "internship")
        fields["experience"] = exp_entries
        fields["internships"] = intern_entries
        confidences["experience"] = 0.84 if (exp_entries or intern_entries) else 0.0

        # 8. Achievements, Certifications, Publications, Awards, Languages
        fields["certifications"] = [re.sub(r"^[•\-\*]\s*", "", l).strip() for l in sections.get("certifications", []) if l.strip()]
        fields["achievements"] = [re.sub(r"^[•\-\*]\s*", "", l).strip() for l in sections.get("achievements", []) if l.strip()]
        fields["publications"] = [re.sub(r"^[•\-\*]\s*", "", l).strip() for l in sections.get("publications", []) if l.strip()]
        fields["awards"] = [re.sub(r"^[•\-\*]\s*", "", l).strip() for l in sections.get("awards", []) if l.strip()]
        lang_text = " ".join(sections.get("languages", []))
        fields["languages"] = [x.strip() for x in re.split(r"[,|/;]", lang_text) if x.strip()] if lang_text else []

        return {
            "fields": fields,
            "confidences": confidences,
            "provenance": provenance,
            "warnings": warnings,
        }
