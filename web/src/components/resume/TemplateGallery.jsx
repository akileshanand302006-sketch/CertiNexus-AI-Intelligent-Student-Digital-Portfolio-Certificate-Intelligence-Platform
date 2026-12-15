/**
 * CertiNexus AI — Premium Template Gallery
 * Live scaled visual previews of 12 genuinely distinct templates, category & layout
 * filters, Favorite stars, side-by-side Compare modal, and non-destructive switching.
 */

import { useState, useMemo } from 'react'
import { Star, ArrowLeft, Check, Columns, ShieldCheck, X } from 'lucide-react'
import ResumeDocumentPreview from './ResumeDocumentPreview.jsx'

const FILTERS = ['All', 'ATS-friendly', 'Minimal', 'Modern', 'Creative', 'Academic', 'Student', 'Technical', 'Two-column', 'One-column']

export default function TemplateGallery({
  templates = [],
  activeResume = null,
  onSelectTemplate,
  onBack,
}) {
  const [filter, setFilter] = useState('All')
  const [favorites, setFavorites] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('certinexus_fav_templates') || '[]')
    } catch {
      return []
    }
  })
  const [compareIds, setCompareIds] = useState([])
  const [showCompareModal, setShowCompareModal] = useState(false)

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
    return templates.filter((t) => {
      if (filter === 'All') return true
      if (filter === 'ATS-friendly') return Boolean(t.ats_friendly)
      if (filter === 'Two-column') return t.columns === 2
      if (filter === 'One-column') return t.columns === 1
      return (t.category || '').toLowerCase().includes(filter.toLowerCase())
    })
  }, [templates, filter])

  // Build preview object for a template using active user resume content OR clean structural labels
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
    return {
      title: tpl.name,
      target_role: tpl.recommended_roles?.[0] || 'Target Role',
      template_id: tpl.id,
      page_size: 'A4',
      personal: { full_name: '[Candidate Full Name]', professional_title: tpl.recommended_roles?.[0] || '[Professional Title]', email: 'email@domain.com', city: 'City, Country', linkedin: 'linkedin.com/in/profile' },
      summary_text: 'Concise professional summary highlighting domain background, core technical strengths, and verified portfolio achievements.',
      design: def,
      sections: [
        {
          id: 'p-sum', section_type: 'summary', heading: 'Summary', column_slot: def.section_slots?.summary || 'main', display_order: 0, is_visible: true, entries: [],
        },
        {
          id: 'p-exp', section_type: 'experience', heading: 'Experience', column_slot: def.section_slots?.experience || 'main', display_order: 1, is_visible: true,
          entries: [{ id: 'pe1', is_visible: true, content: { job_title: '[Role Title]', company: '[Organization]', start_date: '2025', end_date: 'Present', bullets: ['Delivered structured project outcomes aligned to template layout.'] } }],
        },
        {
          id: 'p-edu', section_type: 'education', heading: 'Education', column_slot: def.section_slots?.education || 'main', display_order: 2, is_visible: true,
          entries: [{ id: 'ped1', is_visible: true, content: { degree: '[Degree Programme]', institution: '[University / Institute]', end_date: '2026' } }],
        },
        {
          id: 'p-sk', section_type: 'skills', heading: 'Skills', column_slot: def.section_slots?.skills || 'sidebar', display_order: 3, is_visible: true,
          entries: [{ id: 'psk1', is_visible: true, content: { category: 'Core Stack', items: ['Python', 'React', 'SQL', 'Machine Learning'] } }],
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
              border: '1px solid var(--border)', color: 'var(--text-1)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px',
            }}
          >
            <ArrowLeft size={15} /> Back
          </button>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.35rem', color: 'var(--text-1)' }}>Template Library</h2>
            <div style={{ fontSize: '0.82rem', color: 'var(--text-2)' }}>
              {activeResume ? `Switching template for "${activeResume.title}" preserves all content & section states.` : '12 distinct single-column & two-column layouts ready for A4 / US Letter export.'}
            </div>
          </div>
        </div>

        {compareIds.length === 2 && (
          <button
            type="button"
            onClick={() => setShowCompareModal(true)}
            style={{
              padding: '9px 16px', borderRadius: '11px', background: 'var(--primary)', border: '1px solid var(--primary-hi)',
              color: '#fff', fontWeight: 600, fontSize: '0.85rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '7px',
            }}
          >
            <Columns size={15} /> Compare Selected (2)
          </button>
        )}
      </div>

      {/* Filter Pills */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        {FILTERS.map((f) => {
          const active = filter === f
          return (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              style={{
                padding: '7px 13px', borderRadius: '999px', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer',
                background: active ? 'var(--primary)' : 'var(--glass-pill)',
                color: active ? '#F0F5F3' : 'var(--text-2)',
                border: `1px solid ${active ? 'var(--primary-hi)' : 'var(--border)'}`,
              }}
            >
              {f}
            </button>
          )
        })}
      </div>

      {/* Gallery Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: '18px' }}>
        {filteredTemplates.map((tpl) => {
          const isCurrent = activeResume?.template_id === tpl.id
          const isFav = favorites.includes(tpl.id)
          const isCompared = compareIds.includes(tpl.id)
          const previewObj = buildTemplatePreviewObj(tpl)

          return (
            <div
              key={tpl.id}
              style={{
                background: 'var(--surface-glass)',
                border: `1px solid ${isCurrent ? 'var(--primary-hi)' : 'var(--border)'}`,
                borderRadius: '18px',
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              <div
                style={{
                  height: '250px',
                  background: 'var(--surface-soft)',
                  padding: '12px',
                  display: 'flex',
                  justifyContent: 'center',
                  overflow: 'hidden',
                  position: 'relative',
                }}
              >
                <div style={{ width: '215px', height: '295px', overflow: 'hidden', borderRadius: '4px', boxShadow: '0 10px 26px rgba(0,0,0,0.45)', pointerEvents: 'none' }}>
                  <ResumeDocumentPreview resume={previewObj} zoom={0.27} compactThumbnail />
                </div>

                <button
                  type="button"
                  onClick={() => toggleFavorite(tpl.id)}
                  title="Favorite template"
                  style={{
                    position: 'absolute', top: '10px', right: '10px', width: '30px', height: '30px', borderRadius: '50%',
                    background: 'var(--surface-2)', border: '1px solid var(--border)',
                    color: isFav ? 'var(--warn)' : 'var(--text-2)', display: 'grid', placeItems: 'center', cursor: 'pointer', boxShadow: '0 2px 8px rgba(23,77,56,0.1)',
                  }}
                >
                  <Star size={14} fill={isFav ? 'var(--warn)' : 'none'} />
                </button>

                {tpl.ats_friendly && (
                  <span style={{ position: 'absolute', top: '10px', left: '10px', padding: '3px 8px', borderRadius: '999px', fontSize: '0.68rem', fontWeight: 700, background: 'var(--mint-pale)', color: 'var(--text-on-mint)', border: '1px solid var(--border-strong)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    <ShieldCheck size={11} /> ATS Friendly
                  </span>
                )}
              </div>

              <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: '8px', flex: 1 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: 'var(--text-1)' }}>{tpl.name}</h3>
                  <span style={{ fontSize: '0.72rem', color: 'var(--primary-hi)', fontWeight: 600 }}>{tpl.columns === 2 ? '2-Col' : '1-Col'}</span>
                </div>
                <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-2)', lineHeight: 1.4 }}>{tpl.description}</p>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-3)' }}>
                  ATS Guidance: {tpl.ats_suitability} • {tpl.recommended_roles?.slice(0, 2).join(', ')}
                </div>

                <div style={{ display: 'flex', gap: '8px', marginTop: 'auto', paddingTop: '6px' }}>
                  <button
                    type="button"
                    onClick={() => onSelectTemplate(tpl)}
                    style={{
                      flex: 1, padding: '8px 12px', borderRadius: '10px', cursor: 'pointer',
                      background: isCurrent ? 'var(--mint-pale)' : 'var(--primary)',
                      border: '1px solid var(--primary)', color: isCurrent ? 'var(--text-on-mint)' : '#FFFFFF', fontWeight: 600, fontSize: '0.82rem',
                      display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '5px',
                    }}
                  >
                    {isCurrent ? <><Check size={14} /> Active Template</> : 'Use Template'}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleCompare(tpl.id)}
                    style={{
                      padding: '8px 10px', borderRadius: '10px', cursor: 'pointer',
                      background: isCompared ? 'var(--primary)' : 'var(--glass-pill)',
                      border: `1px solid ${isCompared ? 'var(--primary-hi)' : 'var(--border)'}`,
                      color: isCompared ? '#fff' : 'var(--text-2)', fontSize: '0.76rem', fontWeight: 600,
                    }}
                  >
                    {isCompared ? 'Comparing' : 'Compare'}
                  </button>
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {/* Side-by-Side Compare Modal */}
      {showCompareModal && compareIds.length === 2 && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(14, 59, 46, 0.72)', backdropFilter: 'blur(10px)', padding: '20px', overflowY: 'auto' }}>
          <div style={{ maxWidth: '1200px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, color: '#FFFFFF' }}>Side-by-Side Template Comparison</h3>
              <button type="button" onClick={() => setShowCompareModal(false)} style={{ padding: '7px 14px', borderRadius: '10px', background: 'rgba(255,255,255,0.14)', border: '1px solid rgba(255,255,255,0.28)', color: '#fff', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <X size={16} /> Close
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
              {compareIds.map((id) => {
                const tpl = templates.find((x) => x.id === id)
                if (!tpl) return null
                return (
                  <div key={id} style={{ background: 'var(--surface-1)', border: '1px solid var(--border-strong)', borderRadius: '16px', padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px', alignItems: 'center' }}>
                    <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <div style={{ fontWeight: 700, color: 'var(--text-1)' }}>{tpl.name}</div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-2)' }}>{tpl.ats_suitability} • {tpl.columns} Column</div>
                      </div>
                      <button type="button" onClick={() => { onSelectTemplate(tpl); setShowCompareModal(false) }} style={{ padding: '7px 14px', borderRadius: '9px', background: 'var(--primary)', border: '1px solid var(--primary-hi)', color: '#fff', fontWeight: 600, cursor: 'pointer' }}>Select</button>
                    </div>
                    <ResumeDocumentPreview resume={buildTemplatePreviewObj(tpl)} zoom={0.62} />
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
