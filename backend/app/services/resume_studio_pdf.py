"""
CertiNexus AI — Resume Studio Vector PDF & DOCX Rendering Engine

Produces selectable-text, clickable-hyperlink, template-faithful A4 / US Letter
PDFs and structured DOCX files from the exact same `design` customization object
and `sections` / `entries` tree rendered in the React live preview.
"""

from __future__ import annotations

import html
import io
from typing import Any, Dict, List, Optional, Tuple

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
from reportlab.lib.pagesizes import A4, LETTER
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import (
    HRFlowable,
    KeepTogether,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from app.services.resume_templates_catalog import DEFAULT_COLORS, get_template_definition


def _hex(val: Any, fallback: str) -> colors.Color:
    s = str(val or fallback).strip()
    if not s.startswith("#") or len(s) not in (4, 7):
        s = fallback
    try:
        return colors.HexColor(s)
    except Exception:
        return colors.HexColor(fallback)


def _map_pdf_font_family(font_name: str) -> Tuple[str, str, str]:
    fn = (font_name or "Inter").lower()
    if any(k in fn for k in ("merriweather", "georgia", "times", "serif", "garamond")):
        return ("Times-Roman", "Times-Bold", "Times-Italic")
    if any(k in fn for k in ("mono", "jetbrains", "courier")):
        return ("Courier", "Courier-Bold", "Courier-Oblique")
    return ("Helvetica", "Helvetica-Bold", "Helvetica-Oblique")


def _esc(val: Any) -> str:
    return html.escape(str(val or ""), quote=False)


def _link(url: str, label: str, link_hex: str) -> str:
    clean_u = str(url or "").strip()
    if not clean_u:
        return _esc(label)
    href = clean_u if clean_u.startswith(("http://", "https://", "mailto:")) else f"https://{clean_u}"
    return f'<a href="{html.escape(href, quote=True)}" color="{html.escape(link_hex, quote=True)}"><u>{_esc(label)}</u></a>'


def _format_heading_text(text: str, caps: str) -> str:
    c = (caps or "uppercase").lower()
    if c == "uppercase":
        return text.upper()
    if c == "capitalize":
        return text.title()
    return text


def _build_section_flowables(
    sec: Dict[str, Any],
    summary_text: str,
    design: Dict[str, Any],
    is_sidebar: bool,
    col_width: float,
    allow_keep: bool = True,
) -> List[Any]:
    if not sec.get("is_visible", True):
        return []

    c_map = {**DEFAULT_COLORS, **(design.get("colors") or {})}
    typo = design.get("typography") or {}
    spacing = design.get("spacing") or {}
    fonts = design.get("fonts") or {}

    h_reg, h_bold, _ = _map_pdf_font_family(fonts.get("heading", "Inter"))
    b_reg, b_bold, b_ital = _map_pdf_font_family(fonts.get("body", "Inter"))

    body_sz = max(7.5, min(13.0, float(typo.get("body_size", 9.5))))
    head_sz = max(8.5, min(15.0, float(typo.get("heading_size", 10.5))))
    small_sz = max(7.0, min(11.0, float(typo.get("small_size", 8.5))))
    lh = max(1.1, min(1.8, float(typo.get("line_height", 1.38))))

    ink_color = _hex(c_map["sidebar_text"] if is_sidebar else c_map["body"], "#1F2937")
    head_color = _hex(c_map["heading"], "#0E3B2E")
    muted_color = _hex(c_map["muted"], "#6B7280")
    primary_color = _hex(c_map["primary"], "#174D38")
    sec_bg_color = _hex(c_map["secondary"], "#D6F7E8")
    div_color = _hex(c_map["divider"], "#D1D5DB")
    link_hex = c_map.get("link") or c_map["primary"]

    entry_gap = max(2.0, float(spacing.get("entry_gap", 7)))
    bullet_gap = max(1.0, float(spacing.get("bullet_gap", 2.5)))
    sec_gap = max(4.0, float(spacing.get("section_gap", 11)))

    st_type = sec.get("section_type", "custom")
    entries = [e for e in (sec.get("entries") or []) if e.get("is_visible", True)]
    if st_type == "summary":
        if not summary_text.strip():
            return []
    elif not entries:
        return []

    st_heading = ParagraphStyle(
        f"SecHead_{sec.get('id', 's')}_{'sb' if is_sidebar else 'mn'}",
        fontName=h_bold,
        fontSize=head_sz,
        leading=head_sz * 1.25,
        textColor=head_color,
        spaceBefore=0,
        spaceAfter=3,
    )
    st_body = ParagraphStyle(
        "ResBody",
        fontName=b_reg,
        fontSize=body_sz,
        leading=body_sz * lh,
        textColor=ink_color,
        spaceAfter=bullet_gap,
    )
    st_bold = ParagraphStyle(
        "ResBold",
        fontName=b_bold,
        fontSize=body_sz,
        leading=body_sz * 1.25,
        textColor=ink_color,
        spaceAfter=1,
    )
    st_muted = ParagraphStyle(
        "ResMuted",
        fontName=b_ital,
        fontSize=small_sz,
        leading=small_sz * 1.25,
        textColor=muted_color,
        spaceAfter=2,
    )
    st_date_right = ParagraphStyle(
        "ResDateR",
        fontName=b_reg,
        fontSize=small_sz,
        leading=small_sz * 1.25,
        textColor=muted_color,
        alignment=TA_RIGHT,
    )

    h_text = _esc(_format_heading_text(sec.get("heading") or st_type, design.get("heading_caps", "uppercase")))
    h_style_mode = (design.get("heading_style") or "underlined").lower()

    head_flows: List[Any] = []
    if h_style_mode == "boxed":
        box = Table([[Paragraph(h_text, st_heading)]], colWidths=[col_width])
        box.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), sec_bg_color),
            ("LEFTPADDING", (0, 0), (-1, -1), 5),
            ("RIGHTPADDING", (0, 0), (-1, -1), 5),
            ("TOPPADDING", (0, 0), (-1, -1), 3),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
        ]))
        head_flows.extend([box, Spacer(1, 4)])
    elif h_style_mode == "accent":
        bar = Table([["", Paragraph(h_text, st_heading)]], colWidths=[3.5, max(20, col_width - 3.5)])
        bar.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (0, 0), primary_color),
            ("LEFTPADDING", (0, 0), (0, 0), 0),
            ("RIGHTPADDING", (0, 0), (0, 0), 0),
            ("LEFTPADDING", (1, 0), (1, 0), 6),
            ("TOPPADDING", (0, 0), (-1, -1), 1),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 1),
        ]))
        head_flows.extend([bar, Spacer(1, 4)])
    else:
        head_flows.append(Paragraph(h_text, st_heading))
        if h_style_mode in ("underlined", "divider") or design.get("show_dividers", True):
            head_flows.append(HRFlowable(width="100%", thickness=0.9 if h_style_mode == "underlined" else 0.5, color=primary_color if h_style_mode == "underlined" else div_color, spaceBefore=1, spaceAfter=4))

    entry_blocks: List[Any] = []
    if st_type == "summary":
        entry_blocks.append(Paragraph(_esc(summary_text.strip()), st_body))
    elif st_type == "skills":
        display_mode = design.get("skills_display", "grouped")
        if display_mode == "comma":
            all_sk = []
            for e in entries:
                c = e.get("content") or {}
                all_sk.extend(str(x) for x in (c.get("items") or ([c.get("name")] if c.get("name") else [])))
            if all_sk:
                entry_blocks.append(Paragraph(_esc(", ".join(all_sk)), st_body))
        else:
            for e in entries:
                c = e.get("content") or {}
                cat = c.get("category") or ""
                items = [str(x) for x in (c.get("items") or ([c.get("name")] if c.get("name") else []))]
                if not items:
                    continue
                if cat:
                    entry_blocks.append(Paragraph(f"<b>{_esc(cat)}:</b> {_esc(', '.join(items))}", st_body))
                else:
                    entry_blocks.append(Paragraph(f"• {_esc(', '.join(items))}", st_body))
    elif st_type == "languages":
        parts = []
        for e in entries:
            c = e.get("content") or {}
            lang = c.get("language") or c.get("name") or ""
            prof = c.get("proficiency") or ""
            if lang:
                parts.append(f"{lang} ({prof})" if prof else lang)
        if parts:
            sep = "<br/>" if design.get("languages_display") == "with_level" and is_sidebar else "  •  "
            entry_blocks.append(Paragraph(sep.join(_esc(p) for p in parts), st_body))
    else:
        entry_layout = design.get("entry_layout", "dates_right")
        show_dates = sec.get("settings", {}).get("show_dates", True)
        show_loc = sec.get("settings", {}).get("show_location", True)

        for e in entries:
            c = e.get("content") or {}
            title = c.get("job_title") or c.get("degree") or c.get("name") or c.get("title") or ""
            org = c.get("company") or c.get("institution") or c.get("issuer") or c.get("role") or ""
            loc = c.get("location") or ""
            date_str = " – ".join(
                x for x in [
                    c.get("start_date") or "",
                    "Present" if c.get("currently_working") else (c.get("end_date") or c.get("issue_date") or c.get("date") or ""),
                ]
                if x
            )
            if not show_dates:
                date_str = ""

            sub_parts = [x for x in [org, loc if show_loc else "", f"GPA/Score: {c['cgpa']}" if c.get("cgpa") else ""] if x]
            header_line = f"<b>{_esc(title)}</b>" if title else ""
            if org and title:
                header_line = f"<b>{_esc(title)}</b> — {_esc(org)}"
            elif org and not title:
                header_line = f"<b>{_esc(org)}</b>"

            ef: List[Any] = []
            if entry_layout == "dates_right" and date_str and col_width > 200:
                t_row = Table(
                    [[Paragraph(header_line or _esc(org), st_bold), Paragraph(_esc(date_str), st_date_right)]],
                    colWidths=[col_width * 0.72, col_width * 0.28],
                )
                t_row.setStyle(TableStyle([
                    ("LEFTPADDING", (0, 0), (-1, -1), 0),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                    ("TOPPADDING", (0, 0), (-1, -1), 0),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 1),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ]))
                ef.append(t_row)
            else:
                if header_line:
                    ef.append(Paragraph(header_line, st_bold))
                if date_str:
                    ef.append(Paragraph(_esc(date_str), st_muted))

            if sub_parts and (org not in header_line or loc or c.get("cgpa")):
                meta_txt = " | ".join(x for x in [loc if show_loc else "", f"Score: {c['cgpa']}" if c.get("cgpa") else ""] if x)
                if meta_txt:
                    ef.append(Paragraph(_esc(meta_txt), st_muted))

            if c.get("technologies"):
                tech_str = ", ".join(str(x) for x in c["technologies"]) if isinstance(c["technologies"], list) else str(c["technologies"])
                ef.append(Paragraph(f"<i>Stack:</i> {_esc(tech_str)}", st_muted))
            if c.get("description") and not c.get("bullets"):
                ef.append(Paragraph(_esc(c["description"]), st_body))
            for b in c.get("bullets") or []:
                if str(b).strip():
                    ef.append(Paragraph(f"• {_esc(b)}", st_body))
            if c.get("coursework"):
                ef.append(Paragraph(f"<i>Coursework:</i> {_esc(c['coursework'])}", st_body))
            if c.get("credential_id"):
                ef.append(Paragraph(f"Credential ID: {_esc(c['credential_id'])}", st_muted))
            url_val = c.get("github_url") or c.get("url") or c.get("credential_url")
            if url_val:
                ef.append(Paragraph(_link(url_val, url_val, link_hex), st_muted))

            ef.append(Spacer(1, entry_gap))
            if allow_keep:
                entry_blocks.append(KeepTogether(ef))
            else:
                entry_blocks.extend(ef)

    if not entry_blocks:
        return []

    if allow_keep:
        # Bind heading tightly with the first entry so headings never orphan at page bottom
        first_bundle = KeepTogether(head_flows + [entry_blocks[0]])
        return [first_bundle] + entry_blocks[1:] + [Spacer(1, sec_gap)]
    return head_flows + entry_blocks + [Spacer(1, sec_gap)]


def render_resume_studio_pdf(resume_payload: Dict[str, Any]) -> bytes:
    """Render a template-customized multi-page selectable PDF via ReportLab."""
    tpl_id = resume_payload.get("template_id") or "modern_professional"
    tpl_def = get_template_definition(tpl_id)["template_definition"]
    design = {**tpl_def, **(resume_payload.get("design") or {})}
    design["colors"] = {**DEFAULT_COLORS, **tpl_def.get("colors", {}), **(design.get("colors") or {})}
    design["typography"] = {**tpl_def.get("typography", {}), **(design.get("typography") or {})}
    design["spacing"] = {**tpl_def.get("spacing", {}), **(design.get("spacing") or {})}
    design["fonts"] = {**tpl_def.get("fonts", {}), **(design.get("fonts") or {})}

    page_size = LETTER if str(resume_payload.get("page_size", "A4")).upper() == "LETTER" else A4
    sp = design["spacing"]
    lm = max(6.0, float(sp.get("left_margin", 14))) * mm
    rm = max(6.0, float(sp.get("right_margin", 14))) * mm
    tm = max(6.0, float(sp.get("top_margin", 13))) * mm
    bm = max(6.0, float(sp.get("bottom_margin", 13))) * mm

    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=page_size,
        leftMargin=lm,
        rightMargin=rm,
        topMargin=tm,
        bottomMargin=bm,
        title=resume_payload.get("title") or "CertiNexus Resume",
    )
    avail_w = max(200.0, float(getattr(doc, "width", page_size[0] - lm - rm - 12)) - 2.0)

    c_map = design["colors"]
    typo = design["typography"]
    fonts = design["fonts"]
    n_reg, n_bold, _ = _map_pdf_font_family(fonts.get("name", "Inter"))
    b_reg, _, _ = _map_pdf_font_family(fonts.get("body", "Inter"))

    name_sz = max(14.0, min(30.0, float(typo.get("name_size", 21))))
    small_sz = max(7.5, min(11.0, float(typo.get("small_size", 8.6))))
    primary_c = _hex(c_map["primary"], "#174D38")
    head_c = _hex(c_map["heading"], "#0E3B2E")
    muted_c = _hex(c_map["muted"], "#6B7280")
    link_hex = c_map.get("link") or c_map["primary"]

    personal = resume_payload.get("personal") or {}
    full_name = str(personal.get("full_name") or "Candidate").strip()
    prof_title = str(personal.get("professional_title") or resume_payload.get("target_role") or "").strip()

    hdr_mode = (design.get("header_layout") or "split").lower()
    is_centered = hdr_mode == "centered"
    is_banner = hdr_mode == "banner"

    st_name = ParagraphStyle(
        "DocName",
        fontName=n_bold,
        fontSize=name_sz,
        leading=name_sz * 1.18,
        textColor=colors.white if is_banner else head_c,
        alignment=TA_CENTER if is_centered else TA_LEFT,
    )
    st_role = ParagraphStyle(
        "DocRole",
        fontName=b_reg,
        fontSize=small_sz + 1.4,
        leading=(small_sz + 1.4) * 1.25,
        textColor=colors.HexColor("#D6F7E8") if is_banner else primary_c,
        alignment=TA_CENTER if is_centered else TA_LEFT,
        spaceAfter=4,
    )
    st_contact = ParagraphStyle(
        "DocContact",
        fontName=b_reg,
        fontSize=small_sz,
        leading=small_sz * 1.35,
        textColor=colors.white if is_banner else muted_c,
        alignment=TA_CENTER if is_centered else TA_LEFT,
    )

    contact_parts: List[str] = []
    if personal.get("show_contact", True):
        if personal.get("email"):
            contact_parts.append(_link(f"mailto:{personal['email']}", personal["email"], "#FFFFFF" if is_banner else link_hex))
        if personal.get("phone"):
            contact_parts.append(_esc(personal["phone"]))
    if personal.get("show_address", True):
        loc = ", ".join(x for x in [personal.get("city"), personal.get("state"), personal.get("country")] if x)
        if loc:
            contact_parts.append(_esc(loc))
    for k in ("linkedin", "github", "website", "portfolio_url"):
        val = (personal.get(k) or "").strip()
        if val:
            if val.startswith("/"):
                contact_parts.append(_esc(val))
            else:
                contact_parts.append(_link(val, val.replace("https://", "").replace("http://", ""), "#FFFFFF" if is_banner else link_hex))
    for ex in personal.get("extra_links") or []:
        if ex.get("url"):
            contact_parts.append(_link(ex["url"], ex.get("label") or ex["url"], "#FFFFFF" if is_banner else link_hex))

    hdr_flows: List[Any] = [Paragraph(_esc(full_name), st_name)]
    if prof_title:
        hdr_flows.append(Paragraph(_esc(prof_title), st_role))
    if contact_parts:
        hdr_flows.append(Paragraph("  •  ".join(contact_parts), st_contact))

    story: List[Any] = []
    if is_banner:
        banner_tbl = Table([[hdr_flows]], colWidths=[avail_w])
        banner_tbl.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), primary_c),
            ("LEFTPADDING", (0, 0), (-1, -1), 14),
            ("RIGHTPADDING", (0, 0), (-1, -1), 14),
            ("TOPPADDING", (0, 0), (-1, -1), 12),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 12),
        ]))
        story.extend([banner_tbl, Spacer(1, 10)])
    else:
        story.extend(hdr_flows)
        story.append(HRFlowable(width="100%", thickness=1.0, color=primary_c, spaceBefore=6, spaceAfter=10))

    summary_text = resume_payload.get("summary_text") or ""
    sections = sorted(resume_payload.get("sections") or [], key=lambda x: x.get("display_order", 0))
    layout_mode = (design.get("layout_mode") or "one_column").lower()

    if layout_mode == "two_column":
        sb_pct = max(22.0, min(45.0, float(design.get("sidebar_width", 33)))) / 100.0
        sb_w = avail_w * sb_pct
        mn_w = avail_w * (1.0 - sb_pct)
        sb_side = (design.get("sidebar_side") or "left").lower()

        sb_flows: List[Any] = []
        mn_flows: List[Any] = []
        for sec in sections:
            slot = (sec.get("column_slot") or "main").lower()
            if slot == "sidebar":
                sb_flows.extend(_build_section_flowables(sec, summary_text, design, True, sb_w - 16, allow_keep=False))
            else:
                mn_flows.extend(_build_section_flowables(sec, summary_text, design, False, mn_w - 16, allow_keep=False))

        if not sb_flows:
            sb_flows = [Spacer(1, 1)]
        if not mn_flows:
            mn_flows = [Spacer(1, 1)]

        sb_bg = _hex(c_map.get("sidebar_bg", "#F3F7F5"), "#F3F7F5")
        if sb_side == "right":
            cols = [[mn_flows, sb_flows]]
            widths = [mn_w, sb_w]
            sb_col_idx = 1
        else:
            cols = [[sb_flows, mn_flows]]
            widths = [sb_w, mn_w]
            sb_col_idx = 0

        two_tbl = Table(cols, colWidths=widths)
        two_tbl.setStyle(TableStyle([
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("BACKGROUND", (sb_col_idx, 0), (sb_col_idx, 0), sb_bg),
            ("LEFTPADDING", (0, 0), (-1, -1), 7),
            ("RIGHTPADDING", (0, 0), (-1, -1), 7),
            ("TOPPADDING", (0, 0), (-1, -1), 6),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
        ]))
        story.append(two_tbl)
    else:
        for sec in sections:
            story.extend(_build_section_flowables(sec, summary_text, design, False, avail_w))

    show_page_num = bool((resume_payload.get("settings") or {}).get("show_page_numbers", True))
    footer_note = str((resume_payload.get("settings") or {}).get("footer_text") or "").strip()

    def _draw_footer(canvas_obj: Any, doc_obj: Any) -> None:
        if not show_page_num and not footer_note:
            return
        canvas_obj.saveState()
        canvas_obj.setFont(b_reg, 8)
        canvas_obj.setFillColor(muted_c)
        y = 8 * mm
        if footer_note:
            canvas_obj.drawString(lm, y, footer_note[:80])
        if show_page_num:
            canvas_obj.drawRightString(page_size[0] - rm, y, f"Page {doc_obj.page}")
        canvas_obj.restoreState()

    doc.build(story, onFirstPage=_draw_footer, onLaterPages=_draw_footer)
    return buf.getvalue()


def render_resume_studio_docx(resume_payload: Dict[str, Any]) -> bytes:
    """Render clean, structured DOCX document from Resume Studio payload."""
    import docx
    from docx.shared import Inches, Pt

    doc = docx.Document()
    sp = (resume_payload.get("design") or {}).get("spacing") or {}
    for sec in doc.sections:
        sec.top_margin = Inches(max(0.35, float(sp.get("top_margin", 14)) / 25.4))
        sec.bottom_margin = Inches(max(0.35, float(sp.get("bottom_margin", 14)) / 25.4))
        sec.left_margin = Inches(max(0.35, float(sp.get("left_margin", 15)) / 25.4))
        sec.right_margin = Inches(max(0.35, float(sp.get("right_margin", 15)) / 25.4))

    personal = resume_payload.get("personal") or {}
    p_name = doc.add_paragraph()
    r_name = p_name.add_run(str(personal.get("full_name") or "Candidate"))
    r_name.bold = True
    r_name.font.size = Pt(18)

    if personal.get("professional_title") or resume_payload.get("target_role"):
        p_t = doc.add_paragraph(str(personal.get("professional_title") or resume_payload.get("target_role")))
        if p_t.runs:
            p_t.runs[0].font.size = Pt(11)

    contacts = [x for x in [personal.get("email"), personal.get("phone"), personal.get("city"), personal.get("linkedin"), personal.get("github")] if x]
    if contacts:
        p_c = doc.add_paragraph(" | ".join(str(x) for x in contacts))
        if p_c.runs:
            p_c.runs[0].font.size = Pt(9.5)

    summary_text = (resume_payload.get("summary_text") or "").strip()
    for sec in sorted(resume_payload.get("sections") or [], key=lambda x: x.get("display_order", 0)):
        if not sec.get("is_visible", True):
            continue
        st = sec.get("section_type")
        entries = [e for e in (sec.get("entries") or []) if e.get("is_visible", True)]
        if st == "summary":
            if not summary_text:
                continue
        elif not entries:
            continue

        p_h = doc.add_paragraph()
        r_h = p_h.add_run(str(sec.get("heading") or st).upper())
        r_h.bold = True
        r_h.font.size = Pt(11)

        if st == "summary":
            doc.add_paragraph(summary_text)
        elif st == "skills":
            for e in entries:
                c = e.get("content") or {}
                items = [str(x) for x in (c.get("items") or ([c.get("name")] if c.get("name") else []))]
                if items:
                    cat = c.get("category")
                    doc.add_paragraph(f"{cat}: {', '.join(items)}" if cat else ", ".join(items))
        else:
            for e in entries:
                c = e.get("content") or {}
                title = c.get("job_title") or c.get("degree") or c.get("name") or c.get("title") or c.get("language") or ""
                org = c.get("company") or c.get("institution") or c.get("issuer") or c.get("proficiency") or ""
                dates = " - ".join(x for x in [c.get("start_date") or "", c.get("end_date") or c.get("issue_date") or ""] if x)
                line = " | ".join(x for x in [title, org, dates] if x)
                if line:
                    p_e = doc.add_paragraph()
                    r_e = p_e.add_run(line)
                    r_e.bold = True
                if c.get("description") and not c.get("bullets"):
                    doc.add_paragraph(str(c["description"]))
                for b in c.get("bullets") or []:
                    if str(b).strip():
                        doc.add_paragraph(f"• {b}")

    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def render_cover_letter_pdf(cover_letter: Dict[str, Any], personal: Optional[Dict[str, Any]] = None) -> bytes:
    """Render a matching typography/accent PDF cover letter."""
    design = cover_letter.get("design_settings") or {}
    c_map = {**DEFAULT_COLORS, **(design.get("colors") or {})}
    fonts = design.get("fonts") or {}
    b_reg, b_bold, _ = _map_pdf_font_family(fonts.get("body", "Inter"))

    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=20 * mm, rightMargin=20 * mm, topMargin=18 * mm, bottomMargin=18 * mm)
    p_info = personal or {}
    head_c = _hex(c_map["heading"], "#0E3B2E")
    primary_c = _hex(c_map["primary"], "#174D38")
    body_c = _hex(c_map["body"], "#1F2937")
    muted_c = _hex(c_map["muted"], "#6B7280")

    st_name = ParagraphStyle("CLName", fontName=b_bold, fontSize=18, leading=22, textColor=head_c)
    st_sub = ParagraphStyle("CLSub", fontName=b_reg, fontSize=9.5, leading=13, textColor=muted_c, spaceAfter=10)
    st_body = ParagraphStyle("CLBody", fontName=b_reg, fontSize=10.2, leading=15, textColor=body_c, spaceAfter=10)

    story: List[Any] = []
    story.append(Paragraph(_esc(p_info.get("full_name") or cover_letter.get("sender_name") or "Candidate"), st_name))
    contacts = [x for x in [p_info.get("email"), p_info.get("phone"), p_info.get("city"), p_info.get("linkedin")] if x]
    if contacts:
        story.append(Paragraph(_esc("  •  ".join(str(x) for x in contacts)), st_sub))
    story.append(HRFlowable(width="100%", thickness=1.0, color=primary_c, spaceBefore=2, spaceAfter=14))

    c_data = cover_letter.get("content") or {}
    if c_data.get("date"):
        story.append(Paragraph(_esc(c_data["date"]), st_sub))
    recip_line = "<br/>".join(
        _esc(x) for x in [cover_letter.get("recipient_name"), cover_letter.get("job_title"), cover_letter.get("company")] if x
    )
    if recip_line:
        story.append(Paragraph(recip_line, st_body))
    if c_data.get("greeting"):
        story.append(Paragraph(_esc(c_data["greeting"]), st_body))
    if c_data.get("introduction"):
        story.append(Paragraph(_esc(c_data["introduction"]), st_body))
    for para in c_data.get("body_paragraphs") or []:
        if str(para).strip():
            story.append(Paragraph(_esc(para), st_body))
    if c_data.get("closing"):
        story.append(Paragraph(_esc(c_data["closing"]), st_body))
    if c_data.get("sign_off"):
        story.append(Spacer(1, 8))
        story.append(Paragraph(_esc(c_data["sign_off"]).replace("\n", "<br/>"), st_body))

    doc.build(story)
    return buf.getvalue()
