/**
 * CertiNexus AI — Writing Assistance, Searchable Action Words Library &
 * Verified Portfolio Evidence Cherry-Pick Importer
 */

import { useEffect, useMemo, useState } from 'react'
import { BookOpen, Check, Database, Lightbulb, Search, Sparkles, X } from 'lucide-react'
import { ACTION_WORDS_LIBRARY, CONTEXTUAL_WRITING_TIPS, makeClientUuid } from './resumeConstants.js'
import api from '../../lib/api.js'
import toast from 'react-hot-toast'

export function ContextualWritingTipsBar({ sectionType = 'default' }) {
  const tips = CONTEXTUAL_WRITING_TIPS[sectionType] || CONTEXTUAL_WRITING_TIPS.default
  const [open, setOpen] = useState(false)

  return (
    <div style={{ borderRadius: '10px', border: '1px solid rgba(94, 190, 151, 0.25)', background: 'rgba(94, 190, 151, 0.06)', padding: '7px 10px' }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'none', border: 'none', color: 'var(--primary-hi)', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer', padding: 0 }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
          <Lightbulb size={13} /> Writing Tips ({sectionType})
        </span>
        <span style={{ fontSize: '0.7rem', color: 'var(--text-3)' }}>{open ? 'Hide' : `${tips.length} tips`}</span>
      </button>
      {open && (
        <ul style={{ margin: '6px 0 0 16px', padding: 0, fontSize: '0.74rem', color: 'var(--text-2)', display: 'flex', flexDirection: 'column', gap: '3px' }}>
          {tips.map((t, i) => <li key={i}>{t}</li>)}
        </ul>
      )}
    </div>
  )
}

export function ActionWordsModal({ open, onClose, onInsertWord }) {
  const [category, setCategory] = useState('All')
  const [query, setQuery] = useState('')

  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    const out = []
    for (const grp of ACTION_WORDS_LIBRARY) {
      if (category !== 'All' && grp.category !== category) continue
      for (const w of grp.words) {
        if (q) {
          const hay = `${w.verb} ${w.meaning} ${w.example} ${(w.synonyms || []).join(' ')}`.toLowerCase()
          if (!hay.includes(q)) continue
        }
        out.push({ ...w, category: grp.category })
      }
    }
    return out
  }, [category, query])

  if (!open) return null

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 150, background: 'rgba(6, 18, 14, 0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: 'var(--surface-glass)', backdropFilter: 'blur(24px)', border: '1px solid var(--border)', borderRadius: '18px', maxWidth: '680px', width: '100%', maxHeight: '85vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 800, color: 'var(--text-1)' }}>
            <BookOpen size={17} style={{ color: 'var(--primary-hi)' }} /> Action Verbs Library
          </div>
          <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', color: 'var(--text-2)', cursor: 'pointer' }}><X size={18} /></button>
        </div>

        <div style={{ padding: '12px 18px', borderBottom: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ position: 'relative' }}>
            <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-3)' }} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search verbs (e.g., Architected, Automated, Validated)..."
              style={{ width: '100%', padding: '8px 10px 8px 30px', borderRadius: '9px', border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text-1)', fontSize: '0.82rem' }}
            />
          </div>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            {['All', ...ACTION_WORDS_LIBRARY.map((g) => g.category)].map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCategory(c)}
                style={{
                  padding: '4px 10px', borderRadius: '999px', fontSize: '0.73rem', fontWeight: 600, cursor: 'pointer',
                  border: '1px solid var(--border)',
                  background: category === c ? 'var(--primary)' : 'var(--bg)',
                  color: category === c ? '#fff' : 'var(--text-2)',
                }}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        <div style={{ padding: '14px 18px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {results.map((item) => (
            <div key={`${item.category}-${item.verb}`} style={{ padding: '10px 12px', borderRadius: '11px', border: '1px solid var(--border)', background: 'var(--bg)', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <strong style={{ color: 'var(--primary-hi)', fontSize: '0.9rem' }}>{item.verb}</strong>
                  <span style={{ fontSize: '0.68rem', padding: '1px 7px', borderRadius: '999px', background: 'rgba(94,190,151,0.14)', color: 'var(--text-2)' }}>{item.category}</span>
                </div>
                <div style={{ fontSize: '0.76rem', color: 'var(--text-2)', marginTop: '2px' }}>{item.meaning}</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-3)', marginTop: '4px', fontStyle: 'italic' }}>Example: "{item.example}"</div>
                {item.synonyms?.length > 0 && (
                  <div style={{ fontSize: '0.71rem', color: 'var(--text-3)', marginTop: '3px' }}>Synonyms: {item.synonyms.join(', ')}</div>
                )}
              </div>
              {onInsertWord && (
                <button
                  type="button"
                  onClick={() => {
                    onInsertWord(item.verb)
                    toast.success(`Inserted "${item.verb}"`)
                    onClose()
                  }}
                  style={{ padding: '6px 11px', borderRadius: '8px', border: 'none', background: 'var(--primary)', color: '#fff', fontSize: '0.74rem', fontWeight: 700, cursor: 'pointer', flexShrink: 0 }}
                >
                  Insert
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export function PortfolioEvidenceImportModal({ open, onClose, resume, onUpdatePersonal, onUpdateSections }) {
  const [sources, setSources] = useState(null)
  const [loading, setLoading] = useState(false)
  const [selectedCertIds, setSelectedCertIds] = useState(new Set())
  const [selectedExpIds, setSelectedExpIds] = useState(new Set())
  const [selectedEduIds, setSelectedEduIds] = useState(new Set())
  const [includeVerifiedSkills, setIncludeVerifiedSkills] = useState(true)
  const [includeProfile, setIncludeProfile] = useState(false)

  useEffect(() => {
    if (!open) return
    setLoading(true)
    api.getResumePortfolioSources()
      .then((res) => setSources(res))
      .catch((err) => toast.error(err?.message || 'Could not load CertiNexus portfolio sources'))
      .finally(() => setLoading(false))
  }, [open])

  if (!open) return null

  const certs = sources?.certifications || sources?.certificates || []
  const exps = sources?.internships || sources?.experience || []
  const edus = sources?.education || []
  const skills = sources?.verified_skills || sources?.skills || []

  const toggleId = (setter, id) => {
    setter((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const handleApplySelected = () => {
    let added = 0
    if (includeProfile && sources?.personal) {
      const sp = sources.personal
      onUpdatePersonal({
        ...(resume?.personal || {}),
        full_name: resume?.personal?.full_name || sp.full_name || '',
        email: resume?.personal?.email || sp.email || '',
        phone: resume?.personal?.phone || sp.phone || '',
        linkedin: resume?.personal?.linkedin || sp.linkedin || '',
        github: resume?.personal?.github || sp.github || '',
      })
      added += 1
    }

    const nextSections = [...(resume?.sections || [])]
    const findOrCreateSec = (stype, heading, slot = 'main') => {
      let s = nextSections.find((sec) => sec.section_type === stype)
      if (!s) {
        s = { id: makeClientUuid(), section_type: stype, heading, column_slot: slot, display_order: nextSections.length, is_visible: true, settings: { show_dates: true, show_location: true }, entries: [] }
        nextSections.push(s)
      }
      return s
    }

    if (selectedEduIds.size > 0) {
      const eduSec = findOrCreateSec('education', 'Education', 'main')
      const addList = edus.filter((e) => selectedEduIds.has(e.source_certificate_id || e.id)).map((e, i) => ({
        id: makeClientUuid(),
        entry_type: 'education',
        is_visible: true,
        display_order: (eduSec.entries?.length || 0) + i,
        content: {
          degree: e.degree || e.title || 'Academic Record',
          institution: e.institution || e.organization || '',
          end_date: e.end_date || e.issue_date || '',
          cgpa: e.cgpa || e.sgpa || '',
          evidence_document_id: e.source_certificate_id || e.id || '',
        },
      }))
      eduSec.entries = [...(eduSec.entries || []), ...addList]
      eduSec.is_visible = true
      added += addList.length
    }

    if (selectedExpIds.size > 0) {
      const expSec = findOrCreateSec('experience', 'Experience & Internships', 'main')
      const addList = exps.filter((e) => selectedExpIds.has(e.source_certificate_id || e.id)).map((e, i) => ({
        id: makeClientUuid(),
        entry_type: 'experience',
        is_visible: true,
        display_order: (expSec.entries?.length || 0) + i,
        content: {
          job_title: e.role || e.title || 'Intern',
          company: e.organization || e.company || '',
          start_date: e.start_date || '',
          end_date: e.end_date || e.issue_date || '',
          bullets: e.bullets || (e.duration ? [`Completed documented tenure (${e.duration}).`] : []),
          evidence_document_id: e.source_certificate_id || e.id || '',
        },
      }))
      expSec.entries = [...(expSec.entries || []), ...addList]
      expSec.is_visible = true
      added += addList.length
    }

    if (selectedCertIds.size > 0) {
      const certSec = findOrCreateSec('certifications', 'Certifications', 'sidebar')
      const addList = certs.filter((c) => selectedCertIds.has(c.source_certificate_id || c.id)).map((c, i) => ({
        id: makeClientUuid(),
        entry_type: 'certifications',
        is_visible: true,
        display_order: (certSec.entries?.length || 0) + i,
        content: {
          name: c.title || c.name || '',
          title: c.title || c.name || '',
          issuer: c.issuer || c.organization || '',
          issue_date: c.issue_date || '',
          credential_id: c.credential_id || '',
          evidence_document_id: c.source_certificate_id || c.id || '',
        },
      }))
      certSec.entries = [...(certSec.entries || []), ...addList]
      certSec.is_visible = true
      added += addList.length
    }

    if (includeVerifiedSkills && skills.length > 0) {
      const skSec = findOrCreateSec('skills', 'Verified Technical Skills', 'sidebar')
      const skillNames = skills.map((s) => (typeof s === 'string' ? s : (s.skill || s.name))).filter(Boolean)
      if (skillNames.length > 0) {
        skSec.entries = [...(skSec.entries || []), {
          id: makeClientUuid(),
          entry_type: 'skills',
          is_visible: true,
          display_order: skSec.entries?.length || 0,
          content: { category: 'Verified Portfolio Stack', items: skillNames.slice(0, 18), level: 'Evidence-Backed' },
        }]
        skSec.is_visible = true
        added += 1
      }
    }

    if (added === 0) {
      toast.error('Select at least one item to import')
      return
    }
    onUpdateSections(nextSections)
    toast.success(`Imported ${added} verified portfolio item(s) with provenance`)
    onClose()
  }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 150, background: 'rgba(6, 18, 14, 0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: 'var(--surface-glass)', backdropFilter: 'blur(24px)', border: '1px solid var(--border)', borderRadius: '18px', maxWidth: '640px', width: '100%', maxHeight: '86vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 800, color: 'var(--text-1)' }}>
            <Database size={17} style={{ color: 'var(--primary-hi)' }} /> Import Approved CertiNexus Records
          </div>
          <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', color: 'var(--text-2)', cursor: 'pointer' }}><X size={18} /></button>
        </div>

        <div style={{ padding: '16px 18px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '14px', fontSize: '0.82rem' }}>
          {loading && <div style={{ color: 'var(--text-2)' }}>Loading verified student records...</div>}
          {!loading && sources && (
            <>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-3)' }}>
                Only explicitly checked records are inserted into your resume; private government ID documents (Aadhaar/PAN) are automatically excluded.
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '9px 11px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--bg)', cursor: 'pointer' }}>
                <input type="checkbox" checked={includeProfile} onChange={(e) => setIncludeProfile(e.target.checked)} />
                <span>Fill blank Contact fields from Profile ({sources.personal?.full_name || 'Student'})</span>
              </label>

              {edus.length > 0 && (
                <div>
                  <div style={{ fontWeight: 700, color: 'var(--text-1)', marginBottom: '6px' }}>Academic Education Records ({edus.length})</div>
                  {edus.map((e) => {
                    const eid = e.source_certificate_id || e.id
                    return (
                      <label key={eid} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '7px 10px', borderRadius: '9px', border: '1px solid var(--border)', background: 'var(--bg)', marginBottom: '5px', cursor: 'pointer' }}>
                        <input type="checkbox" checked={selectedEduIds.has(eid)} onChange={() => toggleId(setSelectedEduIds, eid)} />
                        <span><strong>{e.degree || e.title}</strong> — {e.institution || e.organization} {e.cgpa ? `(CGPA ${e.cgpa})` : ''}</span>
                      </label>
                    )
                  })}
                </div>
              )}

              {exps.length > 0 && (
                <div>
                  <div style={{ fontWeight: 700, color: 'var(--text-1)', marginBottom: '6px' }}>Internships &amp; Work Experience ({exps.length})</div>
                  {exps.map((e) => {
                    const eid = e.source_certificate_id || e.id
                    return (
                      <label key={eid} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '7px 10px', borderRadius: '9px', border: '1px solid var(--border)', background: 'var(--bg)', marginBottom: '5px', cursor: 'pointer' }}>
                        <input type="checkbox" checked={selectedExpIds.has(eid)} onChange={() => toggleId(setSelectedExpIds, eid)} />
                        <span><strong>{e.role || e.title}</strong> — {e.organization || e.company}</span>
                      </label>
                    )
                  })}
                </div>
              )}

              {certs.length > 0 && (
                <div>
                  <div style={{ fontWeight: 700, color: 'var(--text-1)', marginBottom: '6px' }}>Certificates ({certs.length})</div>
                  {certs.map((c) => {
                    const cid = c.source_certificate_id || c.id
                    return (
                      <label key={cid} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '7px 10px', borderRadius: '9px', border: '1px solid var(--border)', background: 'var(--bg)', marginBottom: '5px', cursor: 'pointer' }}>
                        <input type="checkbox" checked={selectedCertIds.has(cid)} onChange={() => toggleId(setSelectedCertIds, cid)} />
                        <span><strong>{c.title || c.name}</strong> · {c.issuer || c.organization}</span>
                      </label>
                    )
                  })}
                </div>
              )}

              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '9px 11px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--bg)', cursor: 'pointer' }}>
                <input type="checkbox" checked={includeVerifiedSkills} onChange={(e) => setIncludeVerifiedSkills(e.target.checked)} />
                <span>Import Verified Skills group ({skills.length} detected)</span>
              </label>
            </>
          )}
        </div>

        <div style={{ padding: '12px 18px', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
          <button type="button" onClick={onClose} style={{ padding: '7px 14px', borderRadius: '9px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-2)', cursor: 'pointer' }}>
            Cancel
          </button>
          <button type="button" onClick={handleApplySelected} style={{ padding: '7px 16px', borderRadius: '9px', border: 'none', background: 'linear-gradient(135deg, #2E7D5B, #174D38)', color: '#fff', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <Check size={14} /> Insert Approved Records
          </button>
        </div>
      </div>
    </div>
  )
}
