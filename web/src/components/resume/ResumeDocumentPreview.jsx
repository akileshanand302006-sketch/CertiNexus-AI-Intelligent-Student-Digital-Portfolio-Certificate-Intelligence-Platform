/**
 * CertiNexus AI — Print-Ready Resume Document Renderer & Pagination Preview
 * Clean editorial paper surface (warm white paper, dark ink, zero app glass/borders).
 * Supports 12 template designs, 1/2 columns, custom margins, typography, headings,
 * clickable hyperlinks, and accurate multi-page pagination boundaries.
 */

import { useEffect, useMemo } from 'react'
import { Mail, Phone, MapPin, Globe, Briefcase, Code2, ExternalLink } from 'lucide-react'
import { getFontCss } from './resumeConstants.js'

const PAGE_DIMS = {
  A4: { widthPx: 794, heightPx: 1123, label: 'A4 (210 × 297 mm)' },
  Letter: { widthPx: 816, heightPx: 1056, label: 'US Letter (8.5 × 11 in)' },
  Legal: { widthPx: 816, heightPx: 1344, label: 'US Legal (8.5 × 14 in)' },
}

const GOOGLE_FONTS_URL =
  'https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;600;700&family=Lato:wght@400;700&family=Libre+Baskerville:ital,wght@0,400;0,700;1,400&family=Lora:ital,wght@0,400;0,700;1,400&family=Merriweather:ital,wght@0,400;0,700;1,400&family=Open+Sans:wght@400;600;700&family=Roboto:wght@400;500;700&family=Source+Sans+3:wght@400;600;700&family=Source+Serif+4:ital,wght@0,400;0,700;1,400&display=swap'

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
    fontWeight: design.heading_weight || 700,
    color: colors.heading,
    letterSpacing: `${(design.typography?.letter_spacing || 0.25) * 0.6}px`,
    marginBottom: `${design.spacing?.heading_gap ?? 6}px`,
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

  if (styleMode === 'pill') {
    return (
      <div style={{ marginBottom: '7px' }}>
        <span
          style={{
            ...baseStyle,
            display: 'inline-block',
            backgroundColor: colors.secondary,
            color: colors.primary,
            padding: '2px 10px',
            borderRadius: '999px',
            marginBottom: 0,
          }}
        >
          {text}
        </span>
      </div>
    )
  }

  if (styleMode === 'double_rule') {
    return (
      <div
        style={{
          ...baseStyle,
          borderTop: `1px solid ${colors.primary}`,
          borderBottom: `1.5px solid ${colors.primary}`,
          padding: '3px 0',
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

function renderSectionBody(sec, summaryText, design, colors, isSidebar, settings = {}) {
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
    if (mode === 'chips') {
      return (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
          {allItems.map((sk, i) => (
            <span
              key={`${sk}-${i}`}
              style={{
                fontFamily: bodyFont,
                fontSize: smallSize,
                padding: '2px 7px',
                borderRadius: '999px',
                backgroundColor: colors.secondary,
                color: colors.primary,
                fontWeight: 600,
              }}
            >
              {sk}
            </span>
          ))}
        </div>
      )
    }
    if (mode === 'columns' && !isSidebar) {
      return (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '5px 14px' }}>
          {entries.map((e) => {
            const c = e.content || {}
            const items = Array.isArray(c.items) ? c.items : (c.name ? [c.name] : [])
            if (!items.length) return null
            return (
              <div key={e.id} style={{ fontFamily: bodyFont, fontSize: bodySize, lineHeight: lineH, color: ink }}>
                {c.category && <div style={{ fontWeight: 700, color: colors.heading }}>{c.category}</div>}
                <div>{items.join(', ')}</div>
              </div>
            )
          })}
        </div>
      )
    }
    if (mode === 'bullets') {
      return (
        <div style={{ display: 'grid', gridTemplateColumns: isSidebar ? '1fr' : 'repeat(2, minmax(0, 1fr))', gap: '2px 10px' }}>
          {allItems.map((sk, i) => (
            <div key={`${sk}-${i}`} style={{ fontFamily: bodyFont, fontSize: bodySize, lineHeight: lineH, color: ink }}>
              • {sk}
            </div>
          ))}
        </div>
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
  const subStyle = design.entry_subtitle_style || 'normal'
  const bMarker = { disc: '•', square: '▪', dash: '–', chevron: '›' }[design.bullet_style || 'disc'] || '•'
  const showDates = sec.settings?.show_dates !== false
  const showLoc = sec.settings?.show_location !== false
  const showLinks = design.show_links !== false
  const underlineLinks = settings.underline_links !== false

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: `${sp.entry_gap || 8}px` }}>
      {entries.map((e, eIdx) => {
        const c = e.content || {}
        const primaryTitle = c.job_title || c.degree || c.name || c.title || ''
        const org = c.company || c.organization || c.institution || c.issuer || c.subtitle || c.role || ''
        const dateStr = showDates
          ? [c.start_date, c.currently_working ? 'Present' : (c.end_date || c.issue_date || c.date)].filter(Boolean).join(' – ')
          : ''
        const locStr = showLoc ? (c.location || '') : ''
        const scoreVal = c.cgpa || c.gpa || c.grade || ''
        const scoreStr = scoreVal ? `${c.grade_type || 'GPA'}: ${scoreVal}` : ''
        const bullets = Array.isArray(c.bullets) ? c.bullets.filter((b) => String(b).trim()) : []
        const techList = Array.isArray(c.technologies) ? c.technologies.filter(Boolean) : []
        const linkUrl = c.github_url || c.live_url || c.url || c.credential_url || c.link || ''

        if (!primaryTitle && !org && !c.description && !bullets.length) return null

        return (
          <div
            key={e.id}
            style={{
              breakInside: 'avoid',
              pageBreakInside: 'avoid',
              paddingTop: design.entry_divider && eIdx > 0 ? '6px' : 0,
              borderTop: design.entry_divider && eIdx > 0 ? `0.5px dashed ${colors.divider}` : 'none',
            }}
          >
            {entryLayout === 'dates_above' && dateStr && (
              <div style={{ fontFamily: bodyFont, fontSize: smallSize, color: colors.muted, marginBottom: '1px' }}>{dateStr}</div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '8px', flexWrap: 'wrap' }}>
              <div style={{ fontFamily: bodyFont, fontSize: `${typo.subheading_size || typo.body_size || 9.8}pt`, color: ink, lineHeight: 1.3 }}>
                {entryLayout === 'dates_left' && dateStr && (
                  <span style={{ color: colors.muted, fontSize: smallSize, marginRight: '8px', fontWeight: 500 }}>{dateStr}</span>
                )}
                <span style={{ fontWeight: 700 }}>{primaryTitle || org}</span>
                {primaryTitle && org && (
                  <span
                    style={{
                      fontWeight: subStyle === 'bold' ? 700 : 500,
                      fontStyle: subStyle === 'italic' ? 'italic' : 'normal',
                      color: colors.heading,
                    }}
                  >
                    {' — '}{org}
                  </span>
                )}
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
              <p style={{ fontFamily: bodyFont, fontSize: bodySize, lineHeight: lineH, color: ink, margin: `${sp.paragraph_gap || 3}px 0 0` }}>
                {c.description}
              </p>
            )}

            {bullets.length > 0 && (
              <div style={{ margin: '3px 0 0', display: 'flex', flexDirection: 'column', gap: `${sp.bullet_gap || 2.5}px` }}>
                {bullets.map((b, bi) => (
                  <div key={bi} style={{ display: 'flex', gap: '6px', alignItems: 'flex-start', fontFamily: bodyFont, fontSize: bodySize, lineHeight: lineH, color: ink }}>
                    <span style={{ color: colors.primary, flexShrink: 0 }}>{bMarker}</span>
                    <span>{b}</span>
                  </div>
                ))}
              </div>
            )}

            {(c.coursework || c.achievements) && (
              <div style={{ fontFamily: bodyFont, fontSize: smallSize, color: ink, marginTop: '2px' }}>
                {c.coursework && <><strong>Coursework:</strong> {c.coursework} </>}
                {c.achievements && <><strong>Honors:</strong> {c.achievements}</>}
              </div>
            )}

            {(c.credential_id || (showLinks && linkUrl)) && (
              <div style={{ fontFamily: bodyFont, fontSize: smallSize, color: colors.muted, marginTop: '2px', display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                {c.credential_id && <span>Credential ID: {c.credential_id}</span>}
                {showLinks && linkUrl && (
                  <a href={normalizeUrl(linkUrl)} target="_blank" rel="noreferrer" style={{ color: colors.link, textDecoration: underlineLinks ? 'underline' : 'none', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                    {settings.show_full_urls ? linkUrl : linkUrl.replace(/^https?:\/\//, '')}
                    {(design.show_icons && settings.show_link_icons !== false) && <ExternalLink size={9} />}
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
  useEffect(() => {
    if (typeof document === 'undefined' || document.getElementById('certinexus-resume-fonts')) return
    const link = document.createElement('link')
    link.id = 'certinexus-resume-fonts'
    link.rel = 'stylesheet'
    link.href = GOOGLE_FONTS_URL
    document.head.appendChild(link)
  }, [])

  const pageSizeKey = resume?.page_size === 'Letter' ? 'Letter' : (resume?.page_size === 'Legal' ? 'Legal' : 'A4')
  const dims = PAGE_DIMS[pageSizeKey]
  const design = resume?.design || {}
  const settings = resume?.settings || {}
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
  const isMixCol = layoutMode === 'mix'
  const sidebarSide = design.sidebar_side || 'left'
  const sidebarWidth = design.sidebar_width || 33
  const colGap = design.column_gap ?? 18
  const headerLayout = design.header_layout || 'split'
  const showIcons = design.show_icons !== false && settings.show_link_icons !== false

  const summaryTopSec = isMixCol ? sections.filter((s) => s.section_type === 'summary') : []
  const columnCandidateSecs = isMixCol ? sections.filter((s) => s.section_type !== 'summary') : sections
  const sidebarSections = columnCandidateSecs.filter((s) => s.column_slot === 'sidebar')
  const mainSections = columnCandidateSecs.filter((s) => s.column_slot !== 'sidebar')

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
    if (personal.email && !personal.hide_email) contactItems.push({ key: 'email', icon: Mail, text: personal.email, href: `mailto:${personal.email}` })
    if (personal.phone && !personal.hide_phone) contactItems.push({ key: 'phone', icon: Phone, text: personal.phone })
  }
  if (personal.show_address !== false && !personal.hide_location) {
    const loc = [personal.address, personal.city, personal.state, personal.country].filter(Boolean).join(', ')
    if (loc) contactItems.push({ key: 'loc', icon: MapPin, text: loc })
  }
  if (personal.linkedin && !personal.hide_linkedin) contactItems.push({ key: 'li', icon: Briefcase, text: settings.show_full_urls ? personal.linkedin : personal.linkedin.replace(/^https?:\/\//, ''), href: normalizeUrl(personal.linkedin) })
  if (personal.github && !personal.hide_github) contactItems.push({ key: 'gh', icon: Code2, text: settings.show_full_urls ? personal.github : personal.github.replace(/^https?:\/\//, ''), href: normalizeUrl(personal.github) })
  if (personal.website && !personal.hide_website) contactItems.push({ key: 'web', icon: Globe, text: settings.show_full_urls ? personal.website : personal.website.replace(/^https?:\/\//, ''), href: normalizeUrl(personal.website) })
  if (personal.portfolio_url && !personal.hide_portfolio) contactItems.push({ key: 'port', icon: ExternalLink, text: settings.show_full_urls ? personal.portfolio_url : personal.portfolio_url.replace(/^https?:\/\//, ''), href: normalizeUrl(personal.portfolio_url) })
  for (const ex of personal.extra_links || []) {
    if (ex.url) contactItems.push({ key: ex.url, icon: ExternalLink, text: ex.label || ex.url, href: normalizeUrl(ex.url) })
  }

  const isDarkBanner = headerLayout === 'banner' || headerLayout === 'banner_dark'
  const isTintedBanner = headerLayout === 'banner_tinted'
  const isBanner = isDarkBanner || isTintedBanner
  const isCentered = headerLayout === 'centered'
  const isMinimalBar = headerLayout === 'minimal_bar'
  const nameFont = getFontCss(fonts.name || fonts.heading || 'Inter')
  const bodyFont = getFontCss(fonts.body || 'Inter')
  const nameColor = isDarkBanner ? '#FFFFFF' : colors.heading
  const roleColor = isDarkBanner ? '#D6F7E8' : colors.primary
  const contactColor = isDarkBanner ? '#E5F3EC' : colors.muted
  const photoSz = design.photo_size || 68
  const photoRad = design.photo_shape === 'circle' ? '50%' : (design.photo_shape === 'square' ? '2px' : '12px')
  const photoOnLeft = design.photo_position === 'left'

  const PhotoNode = personal.show_photo && personal.photo_url ? (
    <img
      src={personal.photo_url}
      alt={personal.full_name || 'Portrait'}
      style={{
        width: `${photoSz}px`,
        height: `${photoSz}px`,
        objectFit: 'cover',
        borderRadius: photoRad,
        border: design.photo_border !== false ? `2px solid ${isDarkBanner ? '#FFFFFF' : colors.secondary}` : 'none',
        flexShrink: 0,
      }}
    />
  ) : null

  const HeaderElement = (
    <div
      style={{
        backgroundColor: isDarkBanner ? colors.primary : (isTintedBanner ? colors.secondary : 'transparent'),
        color: isDarkBanner ? '#FFFFFF' : colors.body,
        padding: isBanner ? '18px 22px' : '0 0 12px 0',
        borderTop: isMinimalBar ? `4px solid ${colors.primary}` : 'none',
        paddingTop: isMinimalBar ? '10px' : (isBanner ? '18px' : 0),
        borderBottom: isBanner ? 'none' : (design.show_dividers !== false ? `1.5px solid ${colors.primary}` : 'none'),
        marginBottom: `${sp.header_gap ?? sp.section_gap ?? 12}px`,
        textAlign: isCentered ? 'center' : 'left',
        display: 'flex',
        flexDirection: isCentered ? 'column' : (photoOnLeft ? 'row-reverse' : 'row'),
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: '14px',
        borderRadius: isBanner ? '4px' : 0,
      }}
    >
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontFamily: nameFont, fontSize: `${typo.name_size || 21}pt`, fontWeight: 700, color: nameColor, lineHeight: 1.15 }}>
          {personal.full_name || 'Your Name'}
        </div>
        {(personal.professional_title || resume?.target_role) && (
          <div style={{ fontFamily: bodyFont, fontSize: `${typo.title_size || ((typo.body_size || 9.5) + 1.4)}pt`, fontWeight: 600, color: roleColor, marginTop: '3px' }}>
            {personal.professional_title || resume?.target_role}
          </div>
        )}
        {contactItems.length > 0 && (
          <div
            style={{
              display: personal.contact_layout === 'two_col' ? 'grid' : 'flex',
              gridTemplateColumns: personal.contact_layout === 'two_col' ? 'repeat(2, minmax(0, 1fr))' : undefined,
              flexDirection: personal.contact_layout === 'stacked' ? 'column' : 'row',
              flexWrap: personal.contact_layout === 'two_col' ? undefined : 'wrap',
              justifyContent: isCentered ? 'center' : 'flex-start',
              gap: '5px 12px',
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
                  style={{ color: isDarkBanner ? '#FFFFFF' : colors.link, textDecoration: settings.underline_links ? 'underline' : 'none', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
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
      {PhotoNode}
    </div>
  )

  const renderColumnSections = (list, isSidebar) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: `${sp.section_gap || 12}px` }}>
      {list.map((sec) => {
        const body = renderSectionBody(sec, summaryText, design, colors, isSidebar, settings)
        if (!body) return null
        return (
          <div key={sec.id} style={{ marginBottom: sec.settings?.extra_spacing ? `${sec.settings.extra_spacing}px` : 0 }}>
            <SectionHeading title={sec.heading} design={design} colors={colors} />
            {body}
          </div>
        )
      })}
    </div>
  )

  const scaledWidth = dims.widthPx * zoom
  const showFooter = settings.show_footer !== false
  const showPageNum = settings.show_page_numbers !== false
  const footerLeft = [settings.show_name_in_footer ? (personal.full_name || '') : '', settings.footer_text || ''].filter(Boolean).join(' · ')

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

        {isMixCol && summaryTopSec.length > 0 && (
          <div style={{ marginBottom: `${sp.section_gap || 12}px` }}>
            {renderColumnSections(summaryTopSec, false)}
          </div>
        )}

        {(isTwoCol || isMixCol) ? (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns:
                sidebarSide === 'right'
                  ? `${100 - sidebarWidth}% ${sidebarWidth}%`
                  : `${sidebarWidth}% ${100 - sidebarWidth}%`,
              gap: `${colGap}px`,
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

        {showFooter && (showPageNum || footerLeft) && (
          <div
            style={{
              position: 'absolute',
              left: `${padL}px`,
              right: `${padR}px`,
              bottom: '10px',
              borderTop: settings.footer_divider ? `0.5px solid ${colors.divider}` : 'none',
              paddingTop: settings.footer_divider ? '4px' : 0,
              display: 'flex',
              justifyContent: 'space-between',
              fontFamily: bodyFont,
              fontSize: '8pt',
              color: colors.muted,
            }}
          >
            <span>{footerLeft}</span>
            {showPageNum && <span>Page {activePage} / {totalPages}</span>}
          </div>
        )}
      </div>
    </div>
  )
}
