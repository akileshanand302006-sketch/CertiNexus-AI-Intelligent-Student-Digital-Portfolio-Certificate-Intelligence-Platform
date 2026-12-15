/**
 * CertiNexus AI — Print-Ready Resume Document Renderer & Pagination Preview
 * Clean editorial paper surface (warm white paper, dark ink, zero app glass/borders).
 * Supports 12 template designs, 1/2 columns, custom margins, typography, headings,
 * clickable hyperlinks, and accurate multi-page pagination boundaries.
 */

import { useMemo } from 'react'
import { Mail, Phone, MapPin, Globe, Briefcase, Code2, ExternalLink } from 'lucide-react'
import { getFontCss } from './resumeConstants.js'

const PAGE_DIMS = {
  A4: { widthPx: 794, heightPx: 1123, label: 'A4 (210 × 297 mm)' },
  Letter: { widthPx: 816, heightPx: 1056, label: 'US Letter (8.5 × 11 in)' },
}

function formatHeadingText(heading, caps) {
  if (!heading) return ''
  if (caps === 'uppercase') return heading.toUpperCase()
  if (caps === 'capitalize') {
    return heading.replace(/\b\w/g, (ch) => ch.toUpperCase())
  }
  return heading
}

function normalizeUrl(u) {
  if (!u) return ''
  const s = u.trim()
  if (s.startsWith('http://') || s.startsWith('https://') || s.startsWith('mailto:') || s.startsWith('/')) return s
  return `https://${s}`
}

function SectionHeading({ title, design, colors }) {
  const styleMode = design.heading_style || 'underlined'
  const headFont = getFontCss(design.fonts?.heading || 'Inter')
  const headSize = `${design.typography?.heading_size || 10.5}pt`
  const text = formatHeadingText(title, design.heading_caps || 'uppercase')

  const baseStyle = {
    fontFamily: headFont,
    fontSize: headSize,
    fontWeight: 700,
    color: colors.heading,
    letterSpacing: `${(design.typography?.letter_spacing || 0.25) * 0.6}px`,
    marginBottom: '6px',
    lineHeight: 1.25,
  }

  if (styleMode === 'boxed') {
    return (
      <div
        style={{
          ...baseStyle,
          backgroundColor: colors.secondary,
          padding: '4px 8px',
          borderRadius: '3px',
          marginBottom: '7px',
        }}
      >
        {text}
      </div>
    )
  }

  if (styleMode === 'accent') {
    return (
      <div
        style={{
          ...baseStyle,
          borderLeft: `3.5px solid ${colors.primary}`,
          paddingLeft: '7px',
          marginBottom: '7px',
        }}
      >
        {text}
      </div>
    )
  }

  if (styleMode === 'minimal' || styleMode === 'simple') {
    return <div style={{ ...baseStyle, marginBottom: '5px' }}>{text}</div>
  }

  // underlined or divider
  return (
    <div
      style={{
        ...baseStyle,
        borderBottom: `${styleMode === 'underlined' ? '1.4px' : '0.8px'} solid ${styleMode === 'underlined' ? colors.primary : colors.divider}`,
        paddingBottom: '3px',
        marginBottom: '7px',
      }}
    >
      {text}
    </div>
  )
}

function renderSectionBody(sec, summaryText, design, colors, isSidebar) {
  const st = sec.section_type
  const entries = (sec.entries || []).filter((e) => e.is_visible !== false)
  const typo = design.typography || {}
  const sp = design.spacing || {}
  const bodyFont = getFontCss(design.fonts?.body || 'Inter')
  const bodySize = `${typo.body_size || 9.5}pt`
  const smallSize = `${typo.small_size || 8.5}pt`
  const lineH = typo.line_height || 1.38
  const ink = isSidebar ? (colors.sidebar_text || colors.body) : colors.body

  if (st === 'summary') {
    if (!summaryText?.trim()) return null
    return (
      <p style={{ fontFamily: bodyFont, fontSize: bodySize, lineHeight: lineH, color: ink, margin: 0, whiteSpace: 'pre-line' }}>
        {summaryText.trim()}
      </p>
    )
  }

  if (!entries.length) return null

  if (st === 'skills') {
    const mode = design.skills_display || 'grouped'
    const allItems = entries.flatMap((e) => {
      const c = e.content || {}
      return Array.isArray(c.items) && c.items.length ? c.items : (c.name ? [c.name] : [])
    })
    if (mode === 'comma' || mode === 'inline') {
      return (
        <p style={{ fontFamily: bodyFont, fontSize: bodySize, lineHeight: lineH, color: ink, margin: 0 }}>
          {allItems.join(', ')}
        </p>
      )
    }
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: `${Math.max(2, (sp.bullet_gap || 3))}px` }}>
        {entries.map((e) => {
          const c = e.content || {}
          const items = Array.isArray(c.items) ? c.items : (c.name ? [c.name] : [])
          if (!items.length) return null
          return (
            <div key={e.id} style={{ fontFamily: bodyFont, fontSize: bodySize, lineHeight: lineH, color: ink }}>
              {c.category ? (
                <>
                  <span style={{ fontWeight: 700, color: colors.heading }}>{c.category}: </span>
                  <span>{items.join(', ')}</span>
                </>
              ) : (
                <span>• {items.join(', ')}</span>
              )}
              {mode === 'levels' && c.level && (
                <span style={{ fontSize: smallSize, color: colors.muted }}> ({c.level})</span>
              )}
            </div>
          )
        })}
      </div>
    )
  }

  if (st === 'languages') {
    const mode = design.languages_display || 'with_level'
    const valid = entries.filter((e) => (e.content?.language || e.content?.name || '').trim())
    if (!valid.length) return null
    if (mode === 'inline') {
      return (
        <p style={{ fontFamily: bodyFont, fontSize: bodySize, lineHeight: lineH, color: ink, margin: 0 }}>
          {valid.map((e) => {
            const c = e.content || {}
            const nm = c.language || c.name
            return c.proficiency ? `${nm} (${c.proficiency})` : nm
          }).join(' • ')}
        </p>
      )
    }
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
        {valid.map((e) => {
          const c = e.content || {}
          return (
            <div key={e.id} style={{ display: 'flex', justifyContent: 'space-between', fontFamily: bodyFont, fontSize: bodySize, color: ink }}>
              <span style={{ fontWeight: 600 }}>{c.language || c.name}</span>
              {c.proficiency && <span style={{ color: colors.muted, fontSize: smallSize }}>{c.proficiency}</span>}
            </div>
          )
        })}
      </div>
    )
  }

  const entryLayout = design.entry_layout || 'dates_right'
  const showDates = sec.settings?.show_dates !== false
  const showLoc = sec.settings?.show_location !== false
  const showLinks = design.show_links !== false

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: `${sp.entry_gap || 8}px` }}>
      {entries.map((e) => {
        const c = e.content || {}
        const primaryTitle = c.job_title || c.degree || c.name || c.title || ''
        const org = c.company || c.institution || c.issuer || c.role || ''
        const dateStr = showDates
          ? [c.start_date, c.currently_working ? 'Present' : (c.end_date || c.issue_date || c.date)].filter(Boolean).join(' – ')
          : ''
        const locStr = showLoc ? (c.location || '') : ''
        const scoreStr = c.cgpa ? `${c.grade_type || 'GPA'}: ${c.cgpa}` : ''
        const bullets = Array.isArray(c.bullets) ? c.bullets.filter((b) => String(b).trim()) : []
        const techList = Array.isArray(c.technologies) ? c.technologies.filter(Boolean) : []
        const linkUrl = c.github_url || c.url || c.credential_url || ''

        if (!primaryTitle && !org && !c.description && !bullets.length) return null

        return (
          <div key={e.id} style={{ breakInside: 'avoid', pageBreakInside: 'avoid' }}>
            {entryLayout === 'dates_above' && dateStr && (
              <div style={{ fontFamily: bodyFont, fontSize: smallSize, color: colors.muted, marginBottom: '1px' }}>{dateStr}</div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '8px', flexWrap: 'wrap' }}>
              <div style={{ fontFamily: bodyFont, fontSize: bodySize, color: ink, lineHeight: 1.3 }}>
                {entryLayout === 'dates_left' && dateStr && (
                  <span style={{ color: colors.muted, fontSize: smallSize, marginRight: '8px', fontWeight: 500 }}>{dateStr}</span>
                )}
                <span style={{ fontWeight: 700 }}>{primaryTitle || org}</span>
                {primaryTitle && org && <span style={{ fontWeight: 500, color: colors.heading }}> — {org}</span>}
              </div>
              {entryLayout === 'dates_right' && dateStr && (
                <div style={{ fontFamily: bodyFont, fontSize: smallSize, color: colors.muted, whiteSpace: 'nowrap', flexShrink: 0 }}>
                  {dateStr}
                </div>
              )}
            </div>

            {entryLayout === 'dates_below' && dateStr && (
              <div style={{ fontFamily: bodyFont, fontSize: smallSize, color: colors.muted, marginTop: '1px' }}>{dateStr}</div>
            )}

            {(locStr || scoreStr || c.employment_type) && (
              <div style={{ fontFamily: bodyFont, fontSize: smallSize, color: colors.muted, marginTop: '1px' }}>
                {[c.employment_type, locStr, scoreStr].filter(Boolean).join(' • ')}
              </div>
            )}

            {techList.length > 0 && (
              <div style={{ fontFamily: bodyFont, fontSize: smallSize, color: colors.primary, fontStyle: 'italic', marginTop: '2px' }}>
                Stack: {techList.join(', ')}
              </div>
            )}

            {c.description && bullets.length === 0 && (
              <p style={{ fontFamily: bodyFont, fontSize: bodySize, lineHeight: lineH, color: ink, margin: '3px 0 0' }}>
                {c.description}
              </p>
            )}

            {bullets.length > 0 && (
              <ul style={{ margin: '3px 0 0', paddingLeft: '14px', display: 'flex', flexDirection: 'column', gap: `${sp.bullet_gap || 2.5}px` }}>
                {bullets.map((b, bi) => (
                  <li key={bi} style={{ fontFamily: bodyFont, fontSize: bodySize, lineHeight: lineH, color: ink }}>
                    {b}
                  </li>
                ))}
              </ul>
            )}

            {c.coursework && (
              <div style={{ fontFamily: bodyFont, fontSize: smallSize, color: ink, marginTop: '2px' }}>
                <strong>Coursework:</strong> {c.coursework}
              </div>
            )}

            {(c.credential_id || (showLinks && linkUrl)) && (
              <div style={{ fontFamily: bodyFont, fontSize: smallSize, color: colors.muted, marginTop: '2px', display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                {c.credential_id && <span>Credential ID: {c.credential_id}</span>}
                {showLinks && linkUrl && (
                  <a href={normalizeUrl(linkUrl)} target="_blank" rel="noreferrer" style={{ color: colors.link, textDecoration: 'underline', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                    {linkUrl.replace(/^https?:\/\//, '')}
                    {design.show_icons && <ExternalLink size={9} />}
                  </a>
                )}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

export default function ResumeDocumentPreview({
  resume,
  zoom = 1,
  activePage = 1,
  onPageComputed,
  compactThumbnail = false,
}) {
  const pageSizeKey = resume?.page_size === 'Letter' ? 'Letter' : 'A4'
  const dims = PAGE_DIMS[pageSizeKey]
  const design = resume?.design || {}
  const colors = {
    primary: '#174D38', secondary: '#D6F7E8', heading: '#0E3B2E', body: '#1F2937',
    muted: '#6B7280', divider: '#D1D5DB', sidebar_bg: '#EEF6F2', sidebar_text: '#0E3B2E', link: '#174D38',
    ...(design.colors || {}),
  }
  const typo = design.typography || {}
  const sp = design.spacing || {}
  const fonts = design.fonts || {}
  const personal = resume?.personal || {}
  const summaryText = resume?.summary_text || ''

  const sections = useMemo(() => {
    return [...(resume?.sections || [])]
      .filter((s) => s.is_visible !== false)
      .sort((a, b) => (a.display_order || 0) - (b.display_order || 0))
  }, [resume?.sections])

  const layoutMode = design.layout_mode || 'one_column'
  const isTwoCol = layoutMode === 'two_column'
  const sidebarSide = design.sidebar_side || 'left'
  const sidebarWidth = design.sidebar_width || 33
  const headerLayout = design.header_layout || 'split'
  const showIcons = Boolean(design.show_icons)

  const sidebarSections = sections.filter((s) => s.column_slot === 'sidebar')
  const mainSections = sections.filter((s) => s.column_slot !== 'sidebar')

  const totalPages = Math.max(1, resume?.page_count || 1)
  if (onPageComputed && totalPages !== resume?.page_count) {
    onPageComputed(totalPages)
  }

  const mmToPx = 3.78
  const padT = Math.round((sp.top_margin ?? 14) * mmToPx)
  const padB = Math.round((sp.bottom_margin ?? 14) * mmToPx)
  const padL = Math.round((sp.left_margin ?? 15) * mmToPx)
  const padR = Math.round((sp.right_margin ?? 15) * mmToPx)

  const contactItems = []
  if (personal.show_contact !== false) {
    if (personal.email) contactItems.push({ key: 'email', icon: Mail, text: personal.email, href: `mailto:${personal.email}` })
    if (personal.phone) contactItems.push({ key: 'phone', icon: Phone, text: personal.phone })
  }
  if (personal.show_address !== false) {
    const loc = [personal.city, personal.state, personal.country].filter(Boolean).join(', ')
    if (loc) contactItems.push({ key: 'loc', icon: MapPin, text: loc })
  }
  if (personal.linkedin) contactItems.push({ key: 'li', icon: Briefcase, text: personal.linkedin.replace(/^https?:\/\//, ''), href: normalizeUrl(personal.linkedin) })
  if (personal.github) contactItems.push({ key: 'gh', icon: Code2, text: personal.github.replace(/^https?:\/\//, ''), href: normalizeUrl(personal.github) })
  if (personal.website) contactItems.push({ key: 'web', icon: Globe, text: personal.website.replace(/^https?:\/\//, ''), href: normalizeUrl(personal.website) })
  for (const ex of personal.extra_links || []) {
    if (ex.url) contactItems.push({ key: ex.url, icon: ExternalLink, text: ex.label || ex.url, href: normalizeUrl(ex.url) })
  }

  const isBanner = headerLayout === 'banner'
  const isCentered = headerLayout === 'centered'
  const nameFont = getFontCss(fonts.name || fonts.heading || 'Inter')
  const bodyFont = getFontCss(fonts.body || 'Inter')
  const nameColor = isBanner ? '#FFFFFF' : colors.heading
  const roleColor = isBanner ? '#D6F7E8' : colors.primary
  const contactColor = isBanner ? '#E5F3EC' : colors.muted

  const HeaderElement = (
    <div
      style={{
        backgroundColor: isBanner ? colors.primary : 'transparent',
        color: isBanner ? '#FFFFFF' : colors.body,
        padding: isBanner ? '18px 22px' : '0 0 12px 0',
        borderBottom: isBanner ? 'none' : `1.5px solid ${colors.primary}`,
        marginBottom: `${sp.section_gap || 12}px`,
        textAlign: isCentered ? 'center' : 'left',
        display: 'flex',
        flexDirection: isCentered ? 'column' : 'row',
        justifyContent: 'space-between',
        alignItems: isCentered ? 'center' : 'center',
        gap: '14px',
        borderRadius: isBanner ? '4px' : 0,
      }}
    >
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontFamily: nameFont, fontSize: `${typo.name_size || 21}pt`, fontWeight: 700, color: nameColor, lineHeight: 1.15 }}>
          {personal.full_name || 'Your Name'}
        </div>
        {(personal.professional_title || resume?.target_role) && (
          <div style={{ fontFamily: bodyFont, fontSize: `${(typo.body_size || 9.5) + 1.4}pt`, fontWeight: 600, color: roleColor, marginTop: '3px' }}>
            {personal.professional_title || resume?.target_role}
          </div>
        )}
        {contactItems.length > 0 && (
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: isCentered ? 'center' : 'flex-start',
              gap: '6px 12px',
              marginTop: '7px',
              fontFamily: bodyFont,
              fontSize: `${typo.small_size || 8.5}pt`,
              color: contactColor,
            }}
          >
            {contactItems.map((c) => {
              const IconComp = c.icon
              return c.href ? (
                <a
                  key={c.key}
                  href={c.href}
                  target="_blank"
                  rel="noreferrer"
                  style={{ color: isBanner ? '#FFFFFF' : colors.link, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                >
                  {showIcons && <IconComp size={10} />}
                  <span>{c.text}</span>
                </a>
              ) : (
                <span key={c.key} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                  {showIcons && <IconComp size={10} />}
                  <span>{c.text}</span>
                </span>
              )
            })}
          </div>
        )}
      </div>

      {personal.show_photo && personal.photo_url && (
        <img
          src={personal.photo_url}
          alt={personal.full_name || 'Portrait'}
          style={{
            width: '68px',
            height: '68px',
            objectFit: 'cover',
            borderRadius: design.photo_shape === 'circle' ? '50%' : '12px',
            border: `2px solid ${colors.secondary}`,
            flexShrink: 0,
          }}
        />
      )}
    </div>
  )

  const renderColumnSections = (list, isSidebar) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: `${sp.section_gap || 12}px` }}>
      {list.map((sec) => {
        const body = renderSectionBody(sec, summaryText, design, colors, isSidebar)
        if (!body) return null
        return (
          <div key={sec.id}>
            <SectionHeading title={sec.heading} design={design} colors={colors} />
            {body}
          </div>
        )
      })}
    </div>
  )

  const scaledWidth = dims.widthPx * zoom
  const showPageNum = resume?.settings?.show_page_numbers !== false
  const footerText = resume?.settings?.footer_text || ''

  return (
    <div
      style={{
        width: `${scaledWidth}px`,
        margin: compactThumbnail ? 0 : '0 auto',
        position: 'relative',
      }}
    >
      <div
        id={compactThumbnail ? undefined : 'resume-sheet-preview'}
        style={{
          width: `${dims.widthPx}px`,
          minHeight: `${dims.heightPx}px`,
          transform: `scale(${zoom})`,
          transformOrigin: 'top left',
          backgroundColor: '#FFFFFF',
          color: colors.body,
          boxShadow: compactThumbnail ? 'none' : '0 22px 54px -18px rgba(0,0,0,0.45)',
          borderRadius: compactThumbnail ? '4px' : '6px',
          padding: `${padT}px ${padR}px ${padB + 22}px ${padL}px`,
          boxSizing: 'border-box',
          position: 'relative',
          overflow: 'hidden',
          textAlign: 'left',
        }}
      >
        {HeaderElement}

        {isTwoCol ? (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns:
                sidebarSide === 'right'
                  ? `${100 - sidebarWidth}% ${sidebarWidth}%`
                  : `${sidebarWidth}% ${100 - sidebarWidth}%`,
              gap: '18px',
              alignItems: 'start',
            }}
          >
            {sidebarSide === 'right' ? (
              <>
                <div>{renderColumnSections(mainSections, false)}</div>
                <div
                  style={{
                    backgroundColor: colors.sidebar_bg || '#F3F7F5',
                    padding: '12px',
                    borderRadius: '6px',
                    color: colors.sidebar_text || colors.body,
                  }}
                >
                  {renderColumnSections(sidebarSections, true)}
                </div>
              </>
            ) : (
              <>
                <div
                  style={{
                    backgroundColor: colors.sidebar_bg || '#F3F7F5',
                    padding: '12px',
                    borderRadius: '6px',
                    color: colors.sidebar_text || colors.body,
                  }}
                >
                  {renderColumnSections(sidebarSections, true)}
                </div>
                <div>{renderColumnSections(mainSections, false)}</div>
              </>
            )}
          </div>
        ) : (
          <div>{renderColumnSections(sections, false)}</div>
        )}

        {/* Visual page boundary guide when content spans > 1 page */}
        {!compactThumbnail && totalPages > 1 && (
          <div
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              top: `${dims.heightPx * activePage}px`,
              borderTop: '2px dashed #5EBE97',
              pointerEvents: 'none',
            }}
          >
            <span
              style={{
                position: 'absolute',
                right: '12px',
                top: '-11px',
                backgroundColor: '#174D38',
                color: '#FFFFFF',
                fontSize: '10px',
                padding: '2px 8px',
                borderRadius: '999px',
                fontFamily: 'Inter, sans-serif',
              }}
            >
              Page {activePage} Break
            </span>
          </div>
        )}

        {(showPageNum || footerText) && (
          <div
            style={{
              position: 'absolute',
              left: `${padL}px`,
              right: `${padR}px`,
              bottom: '10px',
              display: 'flex',
              justifyContent: 'space-between',
              fontFamily: bodyFont,
              fontSize: '8pt',
              color: colors.muted,
            }}
          >
            <span>{footerText}</span>
            {showPageNum && <span>Page {activePage} / {totalPages}</span>}
          </div>
        )}
      </div>
    </div>
  )
}
