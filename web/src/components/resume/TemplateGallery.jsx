/**
 * CertiNexus AI — FlowCV-Inspired 25-Template Library
 * Features: Category & attribute filters (Columns, Photo, Serif/Sans, Favorites, ATS),
 * live search, actual miniature A4 resume previews rendered with real user content,
 * large inspection modal before applying, and side-by-side comparison.
 */

import { useState, useMemo } from 'react'
import { Star, ArrowLeft, Check, Columns, ShieldCheck, X, Search, Eye, Sparkles } from 'lucide-react'
import ResumeDocumentPreview from './ResumeDocumentPreview.jsx'

const CATEGORY_PILLS = [
  'All Templates',
  'Popular',
  'Simple',
  'Modern',
  'Two-column',
  'Creative',
  'Executive',
  'Technical',
  'Academic',
  'Minimal',
  'ATS-friendly',
  'Favorites',
]

export default function TemplateGallery({
  templates = [],
  activeResume = null,
  onSelectTemplate,
  onBack,
}) {
  const [category, setCategory] = useState('All Templates')
  const [colFilter, setColFilter] = useState('all') // 'all' | 'one_column' | 'two_column' | 'mix'
  const [photoFilter, setPhotoFilter] = useState('all') // 'all' | 'photo' | 'no_photo'
  const [fontFilter, setFontFilter] = useState('all') // 'all' | 'serif' | 'sans'
  const [searchQuery, setSearchQuery] = useState('')
  const [favorites, setFavorites] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('certinexus_fav_templates') || '[]')
    } catch {
      return []
    }
  })
  const [compareIds, setCompareIds] = useState([])
  const [showCompareModal, setShowCompareModal] = useState(false)
  const [previewTpl, setPreviewTpl] = useState(null)

  const toggleFavorite = (id) => {
    setFavorites((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
      localStorage.setItem('certinexus_fav_templates', JSON.stringify(next))
      return next
    })
  }

  const toggleCompare = (id) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id)
      if (prev.length >= 2) return [prev[1], id]
      return [...prev, id]
    })
  }

  const filteredTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return templates.filter((t) => {
      if (category === 'Popular' && !t.popular) return false
      else if (category === 'ATS-friendly' && !t.ats_friendly) return false
      else if (category === 'Favorites' && !favorites.includes(t.id)) return false
      else if (!['All Templates', 'Popular', 'ATS-friendly', 'Favorites'].includes(category)) {
        const cLow = (t.category || '').toLowerCase()
        const fLow = category.toLowerCase()
        if (!cLow.includes(fLow) && (t.layout_type || '').toLowerCase() !== fLow) return false
      }

      if (colFilter !== 'all' && (t.template_definition?.layout_mode || t.layout_type) !== colFilter) return false
      if (photoFilter === 'photo' && !t.supports_photo) return false
      if (photoFilter === 'no_photo' && t.supports_photo) return false
      if (fontFilter === 'serif' && !t.is_serif) return false
      if (fontFilter === 'sans' && t.is_serif) return false

      if (q) {
        const hay = `${t.name} ${t.category} ${t.description} ${(t.recommended_roles || []).join(' ')}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [templates, category, colFilter, photoFilter, fontFilter, searchQuery, favorites])

  const buildTemplatePreviewObj = (tpl) => {
    const def = tpl.template_definition || {}
    if (activeResume) {
      return {
        ...activeResume,
        template_id: tpl.id,
        design: def,
        sections: (activeResume.sections || []).map((s) => ({
          ...s,
          column_slot: def.section_slots?.[s.section_type] || s.column_slot || 'main',
        })),
      }
    }
    const roleTitle = tpl.recommended_roles?.[0] || 'Software Engineer'
    return {
      title: tpl.name,
      target_role: roleTitle,
      template_id: tpl.id,
      page_size: 'A4',
      personal: {
        full_name: `${tpl.name} Candidate`,
        professional_title: roleTitle,
        email: 'candidate@university.edu',
        phone: '+91 98765 43210',
        city: 'Chennai, India',
        linkedin: 'linkedin.com/in/candidate',
        show_photo: false,
      },
      summary_text: `${roleTitle} with verified project execution, structured coursework, and analytical experience in modern software workflows.`,
      design: def,
      sections: [
        { id: 'p-sum', section_type: 'summary', heading: 'Summary', column_slot: def.section_slots?.summary || 'main', display_order: 0, is_visible: true, entries: [] },
        {
          id: 'p-exp', section_type: 'experience', heading: 'Experience', column_slot: def.section_slots?.experience || 'main', display_order: 1, is_visible: true,
          entries: [{ id: 'pe1', is_visible: true, content: { job_title: roleTitle, organization: 'Tech Innovation Lab', start_date: '05/2025', end_date: 'Present', bullets: ['Architected modular full-stack APIs and automated validation workflows.'] } }],
        },
        {
          id: 'p-edu', section_type: 'education', heading: 'Education', column_slot: def.section_slots?.education || 'main', display_order: 2, is_visible: true,
          entries: [{ id: 'ped1', is_visible: true, content: { degree: 'M.Sc. Software Systems', institution: 'State Technical University', end_date: '2027', cgpa: '8.9' } }],
        },
        {
          id: 'p-sk', section_type: 'skills', heading: 'Technical Skills', column_slot: def.section_slots?.skills || 'sidebar', display_order: 3, is_visible: true,
          entries: [{ id: 'psk1', is_visible: true, content: { category: 'Core', items: ['Python', 'React', 'PostgreSQL', 'Machine Learning'] } }],
        },
      ],
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      {/* Header */}
      <div
        style={{
          background: 'var(--surface-glass)', border: '1px solid var(--border)', borderRadius: '18px',
          padding: '18px 22px', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '12px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <button
            type="button"
            onClick={onBack}
            style={{
              padding: '8px 12px', borderRadius: '10px', background: 'var(--glass-pill)',
              border: '1px solid var(--border)', color: 'var(--text-1)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 600,
            }}
          >
            <ArrowLeft size={15} /> Back to Editor
          </button>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 800, color: 'var(--text-1)' }}>
              Apply a Design Template ({templates.length})
            </h2>
            <div style={{ fontSize: '0.82rem', color: 'var(--text-2)' }}>
              {activeResume ? `Switching template for "${activeResume.title}" preserves all content & section data.` : '25 original single-column, two-column, and mixed layouts for A4, Letter & Legal export.'}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative' }}>
            <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-3)' }} />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, role, style..."
              style={{
                padding: '8px 12px 8px 30px', borderRadius: '10px', border: '1px solid var(--border)',
                background: 'var(--bg)', color: 'var(--text-1)', fontSize: '0.82rem', minWidth: '210px',
              }}
            />
          </div>
          {compareIds.length === 2 && (
            <button
              type="button"
              onClick={() => setShowCompareModal(true)}
              style={{
                padding: '8px 14px', borderRadius: '10px', background: 'var(--primary)', border: '1px solid var(--primary-hi)',
                color: '#fff', fontWeight: 700, fontSize: '0.82rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px',
              }}
            >
              <Columns size={14} /> Compare (2)
            </button>
          )}
        </div>
      </div>

      {/* Category Pills */}
      <div style={{ display: 'flex', gap: '7px', flexWrap: 'wrap', alignItems: 'center' }}>
        {CATEGORY_PILLS.map((f) => {
          const active = category === f
          return (
            <button
              key={f}
              type="button"
              onClick={() => setCategory(f)}
              style={{
                padding: '7px 13px', borderRadius: '999px', fontSize: '0.79rem', fontWeight: 600, cursor: 'pointer',
                background: active ? 'var(--primary)' : 'var(--surface-glass)',
                color: active ? '#FFFFFF' : 'var(--text-2)',
                border: `1px solid ${active ? 'var(--primary-hi)' : 'var(--border)'}`,
                display: 'inline-flex', alignItems: 'center', gap: '5px',
              }}
            >
              {f === 'Popular' && <Sparkles size={12} />}
              {f}
            </button>
          )
        })}
      </div>

      {/* Attribute Filters Row */}
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center', fontSize: '0.78rem' }}>
        <select value={colFilter} onChange={(e) => setColFilter(e.target.value)} style={{ padding: '6px 10px', borderRadius: '9px', border: '1px solid var(--border)', background: 'var(--surface-glass)', color: 'var(--text-1)' }}>
          <option value="all">Layout: All Columns</option>
          <option value="one_column">1 Column</option>
          <option value="two_column">2 Columns</option>
          <option value="mix">Mix (Banner + 2 Col)</option>
        </select>
        <select value={photoFilter} onChange={(e) => setPhotoFilter(e.target.value)} style={{ padding: '6px 10px', borderRadius: '9px', border: '1px solid var(--border)', background: 'var(--surface-glass)', color: 'var(--text-1)' }}>
          <option value="all">Photo: Any</option>
          <option value="photo">Supports Photo</option>
          <option value="no_photo">No Photo / Text-Only</option>
        </select>
        <select value={fontFilter} onChange={(e) => setFontFilter(e.target.value)} style={{ padding: '6px 10px', borderRadius: '9px', border: '1px solid var(--border)', background: 'var(--surface-glass)', color: 'var(--text-1)' }}>
          <option value="all">Typography: All Fonts</option>
          <option value="sans">Sans-Serif</option>
          <option value="serif">Serif</option>
        </select>
        <span style={{ color: 'var(--text-3)', marginLeft: 'auto' }}>Showing {filteredTemplates.length} of {templates.length} templates</span>
      </div>

      {/* Responsive Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(268px, 1fr))', gap: '18px' }}>
        {filteredTemplates.map((tpl) => {
          const isCurrent = activeResume?.template_id === tpl.id
          const isFav = favorites.includes(tpl.id)
          const isCompared = compareIds.includes(tpl.id)
          const previewData = buildTemplatePreviewObj(tpl)
          const layoutTag = tpl.template_definition?.layout_mode === 'mix' ? 'Mix Layout' : (tpl.columns === 2 ? '2-Column' : '1-Column')

          return (
            <div
              key={tpl.id}
              style={{
                background: 'var(--surface-glass)',
                border: isCurrent ? '2px solid var(--primary-hi)' : '1px solid var(--border)',
                borderRadius: '18px',
                padding: '14px',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
              }}
            >
              {/* Scaled Miniature Live Paper Preview */}
              <div
                onClick={() => setPreviewTpl(tpl)}
                style={{
                  position: 'relative',
                  height: '296px',
                  overflow: 'hidden',
                  borderRadius: '10px',
                  background: '#F4F4F0',
                  border: '1px solid rgba(0,0,0,0.08)',
                  cursor: 'pointer',
                  display: 'flex',
                  justifyContent: 'center',
                  paddingTop: '8px',
                }}
              >
                <div style={{ pointerEvents: 'none', width: `${794 * 0.315}px` }}>
                  <ResumeDocumentPreview resume={previewData} zoom={0.315} compactThumbnail />
                </div>

                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); toggleFavorite(tpl.id) }}
                  title="Favorite template"
                  style={{
                    position: 'absolute', top: '8px', right: '8px',
                    width: '28px', height: '28px', borderRadius: '50%',
                    border: '1px solid rgba(0,0,0,0.12)', background: 'rgba(255,255,255,0.94)',
                    color: isFav ? '#D97706' : '#64748B', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
                  }}
                >
                  <Star size={14} fill={isFav ? '#D97706' : 'none'} />
                </button>
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                  <div style={{ fontWeight: 800, fontSize: '0.96rem', color: 'var(--text-1)', letterSpacing: '0.02em' }}>{tpl.name}</div>
                  <span style={{ fontSize: '0.71rem', padding: '2px 8px', borderRadius: '999px', background: 'rgba(94, 190, 151, 0.16)', color: 'var(--primary-hi)', fontWeight: 700 }}>
                    {tpl.ats_suitability}
                  </span>
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-3)', marginTop: '3px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <ShieldCheck size={12} style={{ color: '#2E7D5B' }} />
                  {tpl.category} · {layoutTag} · {tpl.supports_photo ? 'Photo' : 'Text-Only'}
                </div>
                <p style={{ margin: '6px 0 0', fontSize: '0.77rem', color: 'var(--text-2)', lineHeight: 1.4 }}>
                  {tpl.description}
                </p>
              </div>

              <div style={{ display: 'flex', gap: '7px', marginTop: 'auto' }}>
                <button
                  type="button"
                  onClick={() => onSelectTemplate(tpl)}
                  style={{
                    flex: 1, padding: '8px 12px', borderRadius: '10px',
                    border: '1px solid var(--primary)',
                    background: isCurrent ? 'rgba(94, 190, 151, 0.18)' : 'linear-gradient(135deg, #2E7D5B, #174D38)',
                    color: isCurrent ? 'var(--primary-hi)' : '#FFFFFF',
                    fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer',
                    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
                  }}
                >
                  {isCurrent && <Check size={14} />}
                  {isCurrent ? 'Active' : 'Apply'}
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewTpl(tpl)}
                  title="Preview full template"
                  style={{
                    padding: '8px 10px', borderRadius: '10px', border: '1px solid var(--border)',
                    background: 'var(--bg)', color: 'var(--text-2)', fontSize: '0.78rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px',
                  }}
                >
                  <Eye size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => toggleCompare(tpl.id)}
                  style={{
                    padding: '8px 10px', borderRadius: '10px',
                    border: `1px solid ${isCompared ? 'var(--primary-hi)' : 'var(--border)'}`,
                    background: isCompared ? 'rgba(94, 190, 151, 0.16)' : 'transparent',
                    color: isCompared ? 'var(--primary-hi)' : 'var(--text-2)',
                    fontSize: '0.76rem', fontWeight: 600, cursor: 'pointer',
                  }}
                >
                  {isCompared ? 'Selected' : 'Compare'}
                </button>
              </div>
            </div>
          )
        })}
      </div>

      {/* Full Preview Modal */}
      {previewTpl && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 140, background: 'rgba(6, 18, 14, 0.84)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px' }}
          onClick={() => setPreviewTpl(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ background: 'var(--surface-glass)', border: '1px solid var(--border)', borderRadius: '18px', maxWidth: '820px', width: '100%', maxHeight: '92vh', overflowY: 'auto', padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, color: 'var(--text-1)' }}>{previewTpl.name}</h3>
                <span style={{ fontSize: '0.78rem', color: 'var(--text-2)' }}>{previewTpl.description}</span>
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button type="button" onClick={() => { onSelectTemplate(previewTpl); setPreviewTpl(null) }} style={{ padding: '7px 14px', borderRadius: '9px', border: 'none', background: 'var(--primary)', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                  Apply Template
                </button>
                <button type="button" onClick={() => setPreviewTpl(null)} style={{ background: 'transparent', border: 'none', color: 'var(--text-1)', cursor: 'pointer' }}>
                  <X size={20} />
                </button>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'center', background: 'rgba(0,0,0,0.16)', padding: '16px', borderRadius: '12px' }}>
              <ResumeDocumentPreview resume={buildTemplatePreviewObj(previewTpl)} zoom={0.72} />
            </div>
          </div>
        </div>
      )}

      {/* Side-by-Side Comparison Modal */}
      {showCompareModal && compareIds.length === 2 && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 140, background: 'rgba(6, 18, 14, 0.84)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}
          onClick={() => setShowCompareModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ background: 'var(--surface-glass)', border: '1px solid var(--border)', borderRadius: '20px', maxWidth: '1100px', width: '100%', maxHeight: '90vh', overflowY: 'auto', padding: '20px' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <h3 style={{ margin: 0, color: 'var(--text-1)' }}>Side-by-Side Template Comparison</h3>
              <button type="button" onClick={() => setShowCompareModal(false)} style={{ background: 'none', border: 'none', color: 'var(--text-1)', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '20px' }}>
              {compareIds.map((cid) => {
                const tpl = templates.find((t) => t.id === cid)
                if (!tpl) return null
                return (
                  <div key={cid} style={{ display: 'flex', flexDirection: 'column', gap: '10px', alignItems: 'center' }}>
                    <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong style={{ color: 'var(--text-1)' }}>{tpl.name}</strong>
                      <button
                        type="button"
                        onClick={() => { setShowCompareModal(false); onSelectTemplate(tpl) }}
                        style={{ padding: '6px 12px', borderRadius: '8px', border: 'none', background: '#2E7D5B', color: '#fff', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer' }}
                      >
                        Use This Template
                      </button>
                    </div>
                    <ResumeDocumentPreview resume={buildTemplatePreviewObj(tpl)} zoom={0.48} compactThumbnail />
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
