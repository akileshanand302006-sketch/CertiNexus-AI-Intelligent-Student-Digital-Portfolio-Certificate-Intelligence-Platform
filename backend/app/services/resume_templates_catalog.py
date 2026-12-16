"""
CertiNexus AI — Resume Studio Data-Driven Template Catalog (25 Distinct Templates)

Each template defines an independent structural composition (`layout_mode`, `header_layout`,
`sidebar_side`, `sidebar_width`, `heading_style`, `entry_layout`, `entry_subtitle_style`,
`bullet_style`, `skills_display`, `photo_shape`, `fonts`, `typography`, `spacing`, `colors`,
`section_slots`) completely decoupled from user content so switching templates preserves
100% of resume content non-destructively.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional

DEFAULT_COLORS: Dict[str, str] = {
    "primary": "#174D38",
    "secondary": "#D6F7E8",
    "heading": "#0E3B2E",
    "body": "#1F2937",
    "muted": "#6B7280",
    "divider": "#D1D5DB",
    "sidebar_bg": "#F3F7F5",
    "sidebar_text": "#1F2937",
    "link": "#174D38",
}

DEFAULT_SETTINGS: Dict[str, Any] = {
    "language": "English (US)",
    "date_format": "MM/YYYY",
    "units": "mm",
    "default_export": "pdf",
    "show_footer": True,
    "show_page_numbers": True,
    "show_name_in_footer": False,
    "footer_text": "",
    "show_link_icons": True,
    "underline_links": False,
    "show_full_urls": False,
}


def _tpl(
    tid: str,
    name: str,
    category: str,
    layout_type: str,
    ats_suitability: str,
    ats_friendly: bool,
    roles: List[str],
    supports_photo: bool,
    description: str,
    *,
    popular: bool = False,
    is_serif: bool = False,
    page_formats: Optional[List[str]] = None,
    layout_mode: str = "one_column",
    header_layout: str = "centered",
    sidebar_side: str = "left",
    sidebar_width: int = 32,
    column_gap: int = 16,
    heading_style: str = "underlined",
    heading_caps: str = "uppercase",
    heading_weight: int = 700,
    entry_layout: str = "dates_right",
    entry_subtitle_style: str = "normal",
    entry_divider: bool = False,
    bullet_style: str = "disc",
    skills_display: str = "grouped",
    languages_display: str = "with_level",
    photo_shape: str = "circle",
    photo_size: int = 76,
    photo_position: str = "right",
    show_icons: bool = True,
    show_dividers: bool = True,
    fonts: Optional[Dict[str, str]] = None,
    typography: Optional[Dict[str, Any]] = None,
    spacing: Optional[Dict[str, Any]] = None,
    colors: Optional[Dict[str, str]] = None,
    section_slots: Optional[Dict[str, str]] = None,
) -> Dict[str, Any]:
    cols = 2 if layout_mode in ("two_column", "mix") else 1
    return {
        "id": tid,
        "name": name,
        "category": category,
        "layout_type": layout_type,
        "columns": cols,
        "popular": popular,
        "is_serif": is_serif,
        "ats_suitability": ats_suitability,
        "ats_friendly": ats_friendly,
        "recommended_roles": roles,
        "page_formats": page_formats or ["A4", "Letter"],
        "supports_photo": supports_photo,
        "description": description,
        "template_definition": {
            "layout_mode": layout_mode,
            "header_layout": header_layout,
            "sidebar_side": sidebar_side,
            "sidebar_width": sidebar_width,
            "column_gap": column_gap,
            "heading_style": heading_style,
            "heading_caps": heading_caps,
            "heading_weight": heading_weight,
            "entry_layout": entry_layout,
            "entry_subtitle_style": entry_subtitle_style,
            "entry_divider": entry_divider,
            "bullet_style": bullet_style,
            "skills_display": skills_display,
            "languages_display": languages_display,
            "photo_shape": photo_shape,
            "photo_size": photo_size,
            "photo_position": photo_position,
            "photo_border": True,
            "show_icons": show_icons,
            "show_dividers": show_dividers,
            "fonts": fonts or {"heading": "Inter", "body": "Inter", "name": "Inter"},
            "typography": typography or {
                "name_size": 21,
                "title_size": 11,
                "heading_size": 10.5,
                "subheading_size": 10,
                "body_size": 9.6,
                "small_size": 8.5,
                "line_height": 1.4,
                "letter_spacing": 0.25,
            },
            "spacing": spacing or {
                "top_margin": 14,
                "bottom_margin": 14,
                "left_margin": 16,
                "right_margin": 16,
                "header_gap": 10,
                "heading_gap": 6,
                "section_gap": 12,
                "entry_gap": 8,
                "paragraph_gap": 4,
                "bullet_gap": 3,
            },
            "colors": {**DEFAULT_COLORS, **(colors or {})},
            "section_slots": section_slots or {
                "summary": "main",
                "experience": "main",
                "internships": "main",
                "education": "main",
                "projects": "main",
                "skills": "sidebar" if cols == 2 else "main",
                "certifications": "sidebar" if cols == 2 else "main",
                "languages": "sidebar" if cols == 2 else "main",
                "awards": "main",
                "publications": "main",
                "volunteer": "main",
                "achievements": "main",
                "custom": "main",
            },
        },
    }


TEMPLATES_CATALOG: List[Dict[str, Any]] = [
    # --- Simple & ATS-focused (1–6) ---
    _tpl(
        "classic_clear", "Classic Clear", "Simple", "one_column", "99% ATS", True,
        ["Project Manager", "Software Developer", "Campus Graduate"], False,
        "Ultra-clean centered single-column layout with crisp rules and inline bullet grid readability.",
        popular=True, layout_mode="one_column", header_layout="centered",
        heading_style="underlined", heading_caps="uppercase", skills_display="columns", show_icons=True,
        fonts={"heading": "Source Sans 3", "body": "Source Sans 3", "name": "Source Sans 3"},
        colors={"primary": "#111827", "secondary": "#F3F4F6", "heading": "#111827", "link": "#111827", "divider": "#111827"},
    ),
    _tpl(
        "classic_serif", "Classic Serif", "Simple", "one_column", "98% ATS", True,
        ["Product Manager", "Finance Analyst", "Consultant"], False,
        "Traditional editorial serif composition with balanced whitespace and ruled headings.",
        popular=True, is_serif=True, layout_mode="one_column", header_layout="centered",
        heading_style="double_rule", heading_caps="uppercase", entry_subtitle_style="italic", skills_display="comma", show_icons=False,
        fonts={"heading": "Merriweather", "body": "Source Serif 4", "name": "Merriweather"},
        colors={"primary": "#1E293B", "secondary": "#E2E8F0", "heading": "#0F172A", "link": "#1E293B"},
    ),
    _tpl(
        "minimal_one", "Minimal One", "Minimal", "one_column", "99% ATS", True,
        ["Backend Engineer", "Systems Architect", "Operations"], False,
        "Maximum whitespace monochrome single-column layout without heavy chrome or boxes.",
        layout_mode="one_column", header_layout="left", heading_style="minimal", heading_caps="uppercase",
        skills_display="comma", show_icons=False, show_dividers=False,
        fonts={"heading": "Inter", "body": "Inter", "name": "Inter"},
        colors={"primary": "#18181B", "secondary": "#F4F4F5", "heading": "#18181B", "body": "#27272A", "link": "#18181B"},
    ),
    _tpl(
        "clean_professional", "Clean Professional", "Professional", "one_column", "97% ATS", True,
        ["Full Stack Developer", "Business Analyst", "Consultant"], True,
        "Refined left-aligned header with crisp accent rules and well-spaced career chronology.",
        layout_mode="one_column", header_layout="split", heading_style="underlined", heading_caps="capitalize",
        entry_subtitle_style="bold", skills_display="grouped",
        fonts={"heading": "Lato", "body": "Open Sans", "name": "Lato"},
        colors={"primary": "#0F4C81", "secondary": "#E8F1FA", "heading": "#0A3358", "link": "#0F4C81"},
    ),
    _tpl(
        "modern_ats", "Modern ATS", "ATS-friendly", "one_column", "100% ATS", True,
        ["SDE I", "Machine Learning Engineer", "Cloud Engineer"], False,
        "Linear machine-readable flow engineered for maximum parser extraction fidelity.",
        popular=True, layout_mode="one_column", header_layout="centered", heading_style="divider",
        heading_caps="uppercase", skills_display="grouped", show_icons=False,
        fonts={"heading": "Roboto", "body": "Roboto", "name": "Roboto"},
        colors={"primary": "#174D38", "secondary": "#E6F4EE", "heading": "#0E3B2E", "link": "#174D38"},
    ),
    _tpl(
        "executive_plain", "Executive Plain", "Executive", "one_column", "97% ATS", True,
        ["Engineering Lead", "Director", "Senior Manager"], False,
        "Authoritative wide-margin executive brief pairing subtle gold-slate rule accents with serif titles.",
        is_serif=True, layout_mode="one_column", header_layout="left", heading_style="divider",
        heading_caps="uppercase", entry_subtitle_style="italic", skills_display="columns", show_icons=False,
        fonts={"heading": "Libre Baskerville", "body": "Lato", "name": "Libre Baskerville"},
        colors={"primary": "#334155", "secondary": "#F1F5F9", "heading": "#0F172A", "divider": "#94A3B8", "link": "#334155"},
        spacing={"top_margin": 18, "bottom_margin": 18, "left_margin": 20, "right_margin": 20, "section_gap": 14, "entry_gap": 9, "bullet_gap": 3},
    ),

    # --- Modern (7–12) ---
    _tpl(
        "mercury_flow", "Mercury Flow", "Modern", "one_column", "95% ATS", True,
        ["Sales & Operations", "Product Analyst", "Software Engineer"], True,
        "Signature soft top banner strip paired with rounded photo portrait and centered pill dividers.",
        popular=True, layout_mode="one_column", header_layout="banner_tinted", photo_position="left",
        photo_shape="circle", heading_style="boxed", heading_caps="capitalize", skills_display="chips",
        fonts={"heading": "Plus Jakarta Sans", "body": "Inter", "name": "Plus Jakarta Sans"},
        colors={"primary": "#334155", "secondary": "#E2E8F0", "heading": "#1E293B", "sidebar_bg": "#F1F5F9", "link": "#334155"},
    ),
    _tpl(
        "silver_banner", "Silver Banner", "Modern", "one_column", "96% ATS", True,
        ["Junior Project Manager", "UI Engineer", "Product Ops"], False,
        "Minimalist light-silver section bars creating calm visual breathing room without clutter.",
        layout_mode="one_column", header_layout="centered", heading_style="boxed", heading_caps="capitalize",
        skills_display="columns", show_icons=True,
        fonts={"heading": "IBM Plex Sans", "body": "IBM Plex Sans", "name": "IBM Plex Sans"},
        colors={"primary": "#475569", "secondary": "#E5E7EB", "heading": "#1F2937", "link": "#334155"},
    ),
    _tpl(
        "refined", "Refined", "Modern", "two_column", "90% ATS", True,
        ["Finance Manager", "Strategy Consultant", "UX Designer"], True,
        "FlowCV-inspired left sidebar spotlighting photo, contact & skills beside crisp right experience.",
        layout_mode="two_column", header_layout="left", sidebar_side="left", sidebar_width=32,
        photo_position="left", photo_shape="circle", heading_style="underlined", heading_caps="uppercase",
        skills_display="bullets",
        fonts={"heading": "Lora", "body": "Source Sans 3", "name": "Lora"},
        colors={"primary": "#111827", "secondary": "#F3F4F6", "heading": "#111827", "sidebar_bg": "#F9FAFB", "link": "#111827"},
    ),
    _tpl(
        "modern_grid", "Modern Grid", "Modern", "mix", "92% ATS", True,
        ["Full Stack Engineer", "Solutions Architect"], False,
        "Full-width header & summary crown transitioning into a balanced two-column lower showcase.",
        layout_mode="mix", header_layout="split", sidebar_side="right", sidebar_width=34,
        heading_style="accent", heading_caps="uppercase", skills_display="chips",
        fonts={"heading": "Plus Jakarta Sans", "body": "Inter", "name": "Plus Jakarta Sans"},
        colors={"primary": "#2E7D5B", "secondary": "#D6F7E8", "heading": "#0E3B2E", "sidebar_bg": "#F3F8F5", "link": "#174D38"},
    ),
    _tpl(
        "horizon", "Horizon", "Modern", "one_column", "95% ATS", True,
        ["Frontend Developer", "Technical Lead"], True,
        "Crisp horizontal top rule accent bar with right-aligned square portrait and left-rail date markers.",
        layout_mode="one_column", header_layout="minimal_bar", photo_position="right", photo_shape="rounded",
        heading_style="divider", entry_layout="dates_left", skills_display="chips",
        fonts={"heading": "Inter", "body": "Inter", "name": "Plus Jakarta Sans"},
        colors={"primary": "#0EA5E9", "secondary": "#E0F2FE", "heading": "#0C4A6E", "link": "#0369A1"},
    ),
    _tpl(
        "nordic_minimal", "Nordic Minimal", "Minimal", "mix", "94% ATS", True,
        ["Research Analyst", "Product Designer"], False,
        "Calm Scandinavian balance with whisper-light gray sidebar column and clean humanist body font.",
        layout_mode="mix", header_layout="left", sidebar_side="left", sidebar_width=30,
        heading_style="minimal", heading_caps="capitalize", skills_display="bullets", show_dividers=False,
        fonts={"heading": "Source Sans 3", "body": "Source Sans 3", "name": "Source Sans 3"},
        colors={"primary": "#374151", "secondary": "#F3F4F6", "heading": "#111827", "sidebar_bg": "#F4F5F7", "link": "#374151"},
    ),

    # --- Two-Column (13–17) ---
    _tpl(
        "atlantic_blue", "Atlantic Blue", "Two-column", "two_column", "89% ATS", True,
        ["Business Development", "Solutions Consultant", "Enterprise Architect"], True,
        "Bold deep navy full-bleed left rail with high-contrast white sidebar text and bright main column.",
        popular=True, layout_mode="two_column", header_layout="left", sidebar_side="left", sidebar_width=34,
        photo_position="left", photo_shape="circle", heading_style="underlined", heading_caps="uppercase",
        skills_display="bullets",
        colors={"primary": "#163853", "secondary": "#E2EDF5", "heading": "#163853", "sidebar_bg": "#163853", "sidebar_text": "#F8FAFC", "link": "#163853"},
        fonts={"heading": "Lato", "body": "Open Sans", "name": "Merriweather"},
    ),
    _tpl(
        "atlantic_horizon", "Atlantic Horizon", "Two-column", "mix", "91% ATS", True,
        ["Project Coordinator", "Operations Lead", "Associate Consultant"], True,
        "Full-width deep-navy executive header crown over a clean single-or-mixed two-column body.",
        layout_mode="mix", header_layout="banner_dark", sidebar_side="right", sidebar_width=31,
        photo_position="right", photo_shape="rounded", heading_style="underlined", heading_caps="uppercase",
        entry_layout="dates_left", skills_display="bullets",
        colors={"primary": "#163853", "secondary": "#E6EEF4", "heading": "#163853", "sidebar_bg": "#F5F8FA", "link": "#163853"},
        fonts={"heading": "Lato", "body": "Lato", "name": "Lato"},
    ),
    _tpl(
        "emerald_sidebar", "Emerald Sidebar", "Two-column", "two_column", "91% ATS", True,
        ["AI Engineer", "Data Scientist", "Full Stack Developer"], True,
        "CertiNexus flagship botanical emerald sidebar rail highlighting verified portfolio skills and credentials.",
        popular=True, layout_mode="two_column", header_layout="split", sidebar_side="left", sidebar_width=33,
        photo_position="left", photo_shape="rounded", heading_style="accent", heading_caps="uppercase",
        skills_display="chips",
        colors={"primary": "#174D38", "secondary": "#D6F7E8", "heading": "#0E3B2E", "sidebar_bg": "#EEF6F2", "sidebar_text": "#0E3B2E", "link": "#174D38"},
        fonts={"heading": "Plus Jakarta Sans", "body": "Inter", "name": "Plus Jakarta Sans"},
    ),
    _tpl(
        "split_profile", "Split Profile", "Two-column", "two_column", "90% ATS", True,
        ["Software Engineer", "Product Designer"], True,
        "Reversed right-hand tinted credential rail placing experience front-and-center on the left.",
        layout_mode="two_column", header_layout="left", sidebar_side="right", sidebar_width=32,
        photo_position="right", photo_shape="circle", heading_style="pill", heading_caps="uppercase",
        skills_display="chips",
        colors={"primary": "#0E3B2E", "secondary": "#E4F1EC", "heading": "#0E3B2E", "sidebar_bg": "#F4F8F6", "link": "#174D38"},
        fonts={"heading": "Manrope", "body": "Inter", "name": "Manrope"},
    ),
    _tpl(
        "professional_columns", "Professional Columns", "Two-column", "two_column", "91% ATS", True,
        ["Systems Engineer", "Program Analyst"], False,
        "Symmetrical crisp corporate two-column layout with subtle warm neutral sidebar tint.",
        layout_mode="two_column", header_layout="banner_dark", sidebar_side="left", sidebar_width=31,
        heading_style="divider", heading_caps="uppercase", skills_display="grouped",
        colors={"primary": "#1F2937", "secondary": "#E5E7EB", "heading": "#111827", "sidebar_bg": "#F5F5F4", "link": "#1F2937"},
        fonts={"heading": "IBM Plex Sans", "body": "Inter", "name": "IBM Plex Sans"},
    ),

    # --- Creative (18–21) ---
    _tpl(
        "creative_portfolio", "Creative Portfolio", "Creative", "mix", "87% ATS", True,
        ["Product Designer", "Frontend Architect", "Creative Technologist"], True,
        "Expressive rounded card sections, bold editorial nameplate, and high-visibility project showcase.",
        layout_mode="mix", header_layout="banner_tinted", sidebar_side="left", sidebar_width=34,
        photo_position="left", photo_shape="rounded", heading_style="pill", heading_caps="capitalize",
        entry_subtitle_style="bold", skills_display="chips",
        colors={"primary": "#7C2D12", "secondary": "#FFEDD5", "heading": "#431407", "sidebar_bg": "#FFF7ED", "link": "#9A3412"},
        fonts={"heading": "Plus Jakarta Sans", "body": "Open Sans", "name": "Lora"},
    ),
    _tpl(
        "editorial", "Editorial", "Creative", "one_column", "93% ATS", True,
        ["UX Researcher", "Technical Writer", "Design Systems Lead"], False,
        "Magazine-inspired burgundy rules, classic serif headline, and refined generous vertical rhythm.",
        is_serif=True, layout_mode="one_column", header_layout="left", heading_style="accent",
        heading_caps="capitalize", entry_layout="dates_left", entry_subtitle_style="italic", skills_display="comma",
        colors={"primary": "#6B1D2F", "secondary": "#F9ECEF", "heading": "#4A121F", "link": "#6B1D2F"},
        fonts={"heading": "Libre Baskerville", "body": "Source Sans 3", "name": "Libre Baskerville"},
    ),
    _tpl(
        "contemporary", "Contemporary", "Creative", "two_column", "89% ATS", True,
        ["Developer Advocate", "Growth PM", "Frontend Lead"], True,
        "Soft sage accent rail with geometric bold headers and crisp circular photo framing.",
        layout_mode="two_column", header_layout="split", sidebar_side="right", sidebar_width=34,
        photo_position="right", photo_shape="circle", heading_style="boxed", heading_caps="uppercase",
        skills_display="chips",
        colors={"primary": "#1E5643", "secondary": "#D8EFE5", "heading": "#0E3B2E", "sidebar_bg": "#E9F3EE", "link": "#1E5643"},
        fonts={"heading": "Manrope", "body": "Inter", "name": "Manrope"},
    ),
    _tpl(
        "accent_studio", "Accent Studio", "Creative", "mix", "88% ATS", True,
        ["Creative Developer", "UI/UX Engineer"], True,
        "High-contrast teal-emerald accent bar header with square-cropped avatar and two-column footer body.",
        layout_mode="mix", header_layout="minimal_bar", sidebar_side="left", sidebar_width=33,
        photo_position="right", photo_shape="square", heading_style="accent", heading_caps="uppercase",
        skills_display="columns",
        colors={"primary": "#0F766E", "secondary": "#CCFBF1", "heading": "#134E4A", "sidebar_bg": "#F0FDFA", "link": "#0F766E"},
        fonts={"heading": "Plus Jakarta Sans", "body": "Inter", "name": "Plus Jakarta Sans"},
    ),

    # --- Academic & Technical (22–25) ---
    _tpl(
        "academic_scholar", "Academic Scholar", "Academic", "one_column", "97% ATS", True,
        ["M.Sc. / MS Applicant", "Teaching Assistant", "Graduate Researcher"], False,
        "Traditional academic CV prioritizing Education, GPA/CGPA, Publications, and Research Mentorship.",
        popular=True, is_serif=True, layout_mode="one_column", header_layout="centered",
        heading_style="double_rule", heading_caps="uppercase", entry_subtitle_style="italic",
        skills_display="grouped", show_icons=False,
        colors={"primary": "#1F2937", "secondary": "#F3F4F6", "heading": "#111827", "link": "#1F2937"},
        fonts={"heading": "Lora", "body": "Source Serif 4", "name": "Lora"},
        section_slots={"summary": "main", "education": "main", "publications": "main", "research": "main", "experience": "main", "projects": "main", "awards": "main", "skills": "main", "certifications": "main", "languages": "main"},
    ),
    _tpl(
        "research_profile", "Research Profile", "Academic", "one_column", "96% ATS", True,
        ["ML Researcher", "PhD Candidate", "Lab Fellow"], False,
        "Left-rail chronological date format ideal for long publication, conference, and grant lists.",
        is_serif=True, layout_mode="one_column", header_layout="left",
        heading_style="underlined", heading_caps="uppercase", entry_layout="dates_left",
        skills_display="comma", show_icons=False,
        colors={"primary": "#1E3A5F", "secondary": "#EBF2FA", "heading": "#0F2744", "link": "#1E3A5F"},
        fonts={"heading": "Merriweather", "body": "IBM Plex Sans", "name": "Merriweather"},
    ),
    _tpl(
        "software_engineer", "Software Engineer", "Technical", "one_column", "98% ATS", True,
        ["Software Engineer", "Backend Developer", "Platform Engineer"], False,
        "High-signal developer template foregrounding GitHub links, categorized tech stacks, and system projects.",
        popular=True, layout_mode="one_column", header_layout="split",
        heading_style="underlined", heading_caps="uppercase", entry_subtitle_style="bold",
        skills_display="grouped", show_icons=True,
        colors={"primary": "#174D38", "secondary": "#E6F4EE", "heading": "#0E3B2E", "link": "#174D38"},
        fonts={"heading": "IBM Plex Sans", "body": "Inter", "name": "IBM Plex Sans"},
        typography={"name_size": 20, "title_size": 10.5, "heading_size": 10.2, "subheading_size": 9.8, "body_size": 9.4, "small_size": 8.4, "line_height": 1.35, "letter_spacing": 0.2},
        spacing={"top_margin": 11, "bottom_margin": 11, "left_margin": 13, "right_margin": 13, "header_gap": 8, "heading_gap": 5, "section_gap": 10, "entry_gap": 7, "paragraph_gap": 3, "bullet_gap": 2.5},
    ),
    _tpl(
        "data_professional", "Data Professional", "Technical", "two_column", "92% ATS", True,
        ["Data Scientist", "ML Engineer", "Data Analyst"], True,
        "Focused two-column quantitative layout separating verified tools/ML stack & certifications on the rail.",
        layout_mode="two_column", header_layout="banner_tinted", sidebar_side="right", sidebar_width=33,
        heading_style="accent", heading_caps="uppercase", skills_display="chips",
        colors={"primary": "#1E40AF", "secondary": "#DBEAFE", "heading": "#1E3A8A", "sidebar_bg": "#EFF6FF", "link": "#1D4ED8"},
        fonts={"heading": "Plus Jakarta Sans", "body": "IBM Plex Sans", "name": "Plus Jakarta Sans"},
    ),
]

LEGACY_TEMPLATE_ALIASES: Dict[str, str] = {
    "classic_professional": "clean_professional",
    "modern_professional": "mercury_flow",
    "minimal_ats": "minimal_one",
    "modern_two_column": "emerald_sidebar",
    "executive_serif": "classic_serif",
    "creative_editorial": "editorial",
    "compact_dense": "modern_grid",
    "academic_research": "academic_scholar",
    "student_first_job": "classic_clear",
    "technical_developer": "software_engineer",
    "data_ml_pro": "data_professional",
    "international_cv": "refined",
}

TEMPLATES_BY_ID: Dict[str, Dict[str, Any]] = {t["id"]: t for t in TEMPLATES_CATALOG}


def get_template_definition(template_id: str) -> Dict[str, Any]:
    resolved = LEGACY_TEMPLATE_ALIASES.get(template_id, template_id)
    return TEMPLATES_BY_ID.get(resolved) or TEMPLATES_BY_ID["emerald_sidebar"]


def seed_resume_templates(db: Any) -> None:
    """Idempotently upsert all 25 built-in templates into `public.resume_templates`."""
    from app.models.resume import ResumeTemplate

    for tpl in TEMPLATES_CATALOG:
        existing = db.query(ResumeTemplate).filter(ResumeTemplate.id == tpl["id"]).first()
        if existing:
            existing.name = tpl["name"]
            existing.category = tpl["category"]
            existing.layout_type = tpl["layout_type"]
            existing.template_definition = tpl
            existing.is_active = True
        else:
            db.add(
                ResumeTemplate(
                    id=tpl["id"],
                    name=tpl["name"],
                    category=tpl["category"],
                    layout_type=tpl["layout_type"],
                    preview_path=f"/resume-templates/{tpl['id']}.svg",
                    template_definition=tpl,
                    is_active=True,
                )
            )
    db.commit()
