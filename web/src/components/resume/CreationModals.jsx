/**
 * CertiNexus AI — Resume Creation Modals
 * Option A: Start from Scratch
 * Option B: Import Existing Resume (PDF/DOCX/PNG/JPG/Pasted Text + review uncertain fields)
 * Option C: Build from CertiNexus Portfolio (selective section import with evidence attribution)
 */

import { useState, useEffect } from 'react'
import { X, Upload, Sparkles, Check, AlertTriangle, Loader2, ShieldCheck, Plus } from 'lucide-react'
import { ROLE_SUGGESTIONS } from './resumeConstants.js'
import api from '../../lib/api.js'
import toast from 'react-hot-toast'

const modalBackdropStyle = {
  position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(14, 59, 46, 0.56)',
  backdropFilter: 'blur(8px)', display: 'grid', placeItems: 'center', padding: '16px', overflowY: 'auto',
}

const modalCardStyle = {
  width: '100%', maxWidth: '680px', maxHeight: '88vh', overflowY: 'auto',
  background: 'var(--surface-1)', border: '1px solid var(--border-strong)',
  borderRadius: '20px', padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px',
  boxShadow: 'var(--shadow-elevated)',
}

const inputStyle = {
  width: '100%', padding: '9px 12px', borderRadius: '10px',
  background: 'var(--surface-2)', border: '1px solid var(--border)',
  color: 'var(--text-1)', fontSize: '0.88rem', outline: 'none',
}

export function StartFromScratchModal({ templates = [], initialTemplateId = 'modern_professional', onClose, onCreate }) {
  const [title, setTitle] = useState('')
  const [targetRole, setTargetRole] = useState('Software Developer')
  const [language, setLanguage] = useState('en')
  const [region, setRegion] = useState('IN')
  const [pageSize, setPageSize] = useState('A4')
  const [templateId, setTemplateId] = useState(initialTemplateId)
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setSubmitting(true)
    try {
      await onCreate({
        title: title.trim() || `${targetRole} Resume`,
        target_role: targetRole,
        template_id: templateId,
        language,
        region,
        page_size: pageSize,
      })
      onClose()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div style={modalBackdropStyle}>
      <form onSubmit={handleSubmit} style={modalCardStyle}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.25rem', color: 'var(--text-1)' }}>Create New Resume</h2>
            <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: 'var(--text-2)' }}>Start with clean sections and customize every style property.</p>
          </div>
          <button type="button" onClick={onClose} style={{ background: 'transparent', border: 'none', color: 'var(--text-2)', cursor: 'pointer' }}><X size={20} /></button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-2)', marginBottom: '4px' }}>Resume Title</label>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Full Stack SDE 2026" style={inputStyle} />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-2)', marginBottom: '4px' }}>Target Career Role</label>
            <input list="role-sug-list" value={targetRole} onChange={(e) => setTargetRole(e.target.value)} style={inputStyle} />
            <datalist id="role-sug-list">
              {ROLE_SUGGESTIONS.map((r) => <option key={r} value={r} />)}
            </datalist>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-2)', marginBottom: '4px' }}>Language</label>
            <select value={language} onChange={(e) => setLanguage(e.target.value)} style={inputStyle}>
              <option value="en">English</option>
              <option value="es">Spanish</option>
              <option value="fr">French</option>
              <option value="de">German</option>
            </select>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-2)', marginBottom: '4px' }}>Region Format</label>
            <select value={region} onChange={(e) => setRegion(e.target.value)} style={inputStyle}>
              <option value="IN">India</option>
              <option value="US">United States</option>
              <option value="EU">Europe / UK</option>
              <option value="GLOBAL">International</option>
            </select>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-2)', marginBottom: '4px' }}>Page Size</label>
            <select value={pageSize} onChange={(e) => setPageSize(e.target.value)} style={inputStyle}>
              <option value="A4">A4 (Standard)</option>
              <option value="Letter">US Letter</option>
            </select>
          </div>
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-2)', marginBottom: '6px' }}>Starting Template</label>
          <select value={templateId} onChange={(e) => setTemplateId(e.target.value)} style={inputStyle}>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>{t.name} — {t.category} ({t.columns === 2 ? 'Two-Column' : 'Single-Column'})</option>
            ))}
          </select>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '6px' }}>
          <button type="button" onClick={onClose} style={{ padding: '9px 16px', borderRadius: '10px', background: 'transparent', border: '1px solid var(--border)', color: 'var(--text-2)', cursor: 'pointer' }}>Cancel</button>
          <button type="submit" disabled={submitting} style={{ padding: '9px 18px', borderRadius: '10px', background: 'var(--primary)', border: '1px solid var(--primary-hi)', color: '#F0F5F3', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            {submitting ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
            Start Editing
          </button>
        </div>
      </form>
    </div>
  )
}

export function ImportResumeModal({ templates = [], onClose, onCreate }) {
  const [file, setFile] = useState(null)
  const [pastedText, setPastedText] = useState('')
  const [stage, setStage] = useState('input') // 'input' | 'parsing' | 'review'
  const [parsed, setParsed] = useState(null)
  const [title, setTitle] = useState('Imported Resume')
  const [templateId, setTemplateId] = useState('modern_professional')
  const [saving, setSaving] = useState(false)

  const handleExtract = async () => {
    if (!file && !pastedText.trim()) {
      toast.error('Please upload a PDF, DOCX, PNG, JPG file or paste resume text.')
      return
    }
    setStage('parsing')
    try {
      const res = await api.importResumeFile({ file, pastedText })
      setParsed(res)
      const nm = res.personal?.full_name
      setTitle(nm ? `${nm} — Imported Resume` : (file?.name?.replace(/\.[^.]+$/, '') || 'Imported Resume'))
      setStage('review')
    } catch (err) {
      toast.error(err.message || 'Resume import extraction failed')
      setStage('input')
    }
  }

  const handleConfirmImport = async () => {
    setSaving(true)
    try {
      await onCreate({
        title,
        target_role: parsed.personal?.professional_title || 'Software Developer',
        template_id: templateId,
        personal: parsed.personal,
        summary_text: parsed.summary_text,
        sections: parsed.sections,
      })
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <div style={modalBackdropStyle}>
      <div style={modalCardStyle}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.25rem', color: 'var(--text-1)' }}>Import Existing Resume</h2>
            <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: 'var(--text-2)' }}>Supports PDF, DOCX, PNG, JPG, or pasted resume text. Original files are archived privately in Supabase Storage.</p>
          </div>
          <button type="button" onClick={onClose} style={{ background: 'transparent', border: 'none', color: 'var(--text-2)', cursor: 'pointer' }}><X size={20} /></button>
        </div>

        {stage === 'input' && (
          <>
            <label
              style={{
                border: '1.5px dashed var(--border-strong)', borderRadius: '14px', padding: '24px',
                textAlign: 'center', cursor: 'pointer', background: 'rgba(94, 190, 151, 0.05)',
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px',
              }}
            >
              <Upload size={24} style={{ color: 'var(--primary-hi)' }} />
              <div style={{ fontWeight: 600, color: 'var(--text-1)' }}>
                {file ? `Selected: ${file.name}` : 'Click to choose PDF, DOCX, PNG, JPG or TXT'}
              </div>
              <input
                type="file"
                accept=".pdf,.docx,.png,.jpg,.jpeg,.webp,.txt"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                style={{ display: 'none' }}
              />
            </label>

            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-2)', marginBottom: '6px' }}>Or Paste Resume Text Directly</label>
              <textarea
                rows={5}
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                placeholder="Paste your existing resume text here..."
                style={{ ...inputStyle, resize: 'vertical' }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button type="button" onClick={onClose} style={{ padding: '9px 16px', borderRadius: '10px', background: 'transparent', border: '1px solid var(--border)', color: 'var(--text-2)', cursor: 'pointer' }}>Cancel</button>
              <button type="button" onClick={handleExtract} style={{ padding: '9px 18px', borderRadius: '10px', background: 'var(--primary)', border: '1px solid var(--primary-hi)', color: '#fff', fontWeight: 600, cursor: 'pointer' }}>
                Parse & Review Fields
              </button>
            </div>
          </>
        )}

        {stage === 'parsing' && (
          <div style={{ padding: '36px 20px', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px' }}>
            <Loader2 size={30} className="animate-spin" style={{ color: 'var(--primary-hi)' }} />
            <div style={{ fontWeight: 600, color: 'var(--text-1)' }}>Running File Validation, Layout OCR & Section Extraction...</div>
            <div style={{ fontSize: '0.82rem', color: 'var(--text-2)' }}>Mapping Personal Details, Education, Experience, Projects, Skills, and Certifications.</div>
          </div>
        )}

        {stage === 'review' && parsed && (
          <>
            {parsed.uncertain_fields?.length > 0 && (
              <div style={{ background: 'rgba(245, 185, 66, 0.12)', border: '1px solid rgba(245, 185, 66, 0.35)', borderRadius: '12px', padding: '12px', fontSize: '0.82rem', color: '#F5B942' }}>
                <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                  <AlertTriangle size={15} /> Review Uncertain Fields Before Saving
                </div>
                <ul style={{ margin: 0, paddingLeft: '18px' }}>
                  {parsed.uncertain_fields.map((u, i) => <li key={i}>{u}</li>)}
                </ul>
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-2)', marginBottom: '4px' }}>Resume Title</label>
                <input value={title} onChange={(e) => setTitle(e.target.value)} style={inputStyle} />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-2)', marginBottom: '4px' }}>Apply Template</label>
                <select value={templateId} onChange={(e) => setTemplateId(e.target.value)} style={inputStyle}>
                  {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-2)', marginBottom: '4px' }}>Extracted Full Name</label>
                <input
                  value={parsed.personal?.full_name || ''}
                  onChange={(e) => setParsed((p) => ({ ...p, personal: { ...p.personal, full_name: e.target.value } }))}
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-2)', marginBottom: '4px' }}>Extracted Email</label>
                <input
                  value={parsed.personal?.email || ''}
                  onChange={(e) => setParsed((p) => ({ ...p, personal: { ...p.personal, email: e.target.value } }))}
                  style={inputStyle}
                />
              </div>
            </div>

            <div style={{ fontSize: '0.82rem', color: 'var(--text-2)', background: 'var(--bg)', padding: '10px 12px', borderRadius: '10px', border: '1px solid var(--border)' }}>
              Extracted Sections Ready: {(parsed.sections || []).filter((s) => (s.entries || []).length > 0).map((s) => `${s.heading} (${s.entries.length})`).join(' • ') || 'Summary & Profile'}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button type="button" onClick={() => setStage('input')} style={{ padding: '9px 14px', borderRadius: '10px', background: 'transparent', border: '1px solid var(--border)', color: 'var(--text-2)', cursor: 'pointer' }}>Back</button>
              <button type="button" disabled={saving} onClick={handleConfirmImport} style={{ padding: '9px 18px', borderRadius: '10px', background: 'var(--primary)', border: '1px solid var(--primary-hi)', color: '#fff', fontWeight: 600, cursor: 'pointer' }}>
                {saving ? 'Saving...' : 'Open in Studio Editor'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

export function PortfolioBuilderModal({ templates = [], onClose, onCreate }) {
  const [loading, setLoading] = useState(true)
  const [sources, setSources] = useState(null)
  const [title, setTitle] = useState('CertiNexus Portfolio Resume')
  const [targetRole, setTargetRole] = useState('Software Developer')
  const [templateId, setTemplateId] = useState('student_first_job')
  const [selectedSections, setSelectedSections] = useState({
    summary: true, education: true, experience: true, internships: true,
    projects: true, skills: true, certifications: true, achievements: true,
  })
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    let alive = true
    api.getResumePortfolioSources()
      .then((res) => { if (alive) setSources(res) })
      .catch(() => toast.error('Could not load portfolio records'))
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [])

  const handleBuild = async () => {
    if (!sources) return
    setCreating(true)
    try {
      const sections = [
        { id: 'sec-sum', section_type: 'summary', heading: 'Professional Summary', column_slot: 'main', display_order: 0, is_visible: selectedSections.summary, entries: [] },
        {
          id: 'sec-edu', section_type: 'education', heading: 'Education', column_slot: 'main', display_order: 1,
          is_visible: selectedSections.education,
          entries: selectedSections.education ? (sources.education || []).map((ed, i) => ({ id: ed.id, entry_type: 'education', display_order: i, is_visible: true, content: ed })) : [],
        },
        {
          id: 'sec-sk', section_type: 'skills', heading: 'Technical Skills', column_slot: 'sidebar', display_order: 2,
          is_visible: selectedSections.skills,
          entries: selectedSections.skills && (sources.skills || []).length
            ? [{ id: 'ent-sk-all', entry_type: 'skills', display_order: 0, is_visible: true, content: { category: 'Verified & Portfolio Skills', items: sources.skills.map((s) => s.name) } }]
            : [],
        },
        {
          id: 'sec-int', section_type: 'internships', heading: 'Internships', column_slot: 'main', display_order: 3,
          is_visible: selectedSections.internships && (sources.internships || []).length > 0,
          entries: selectedSections.internships ? (sources.internships || []).map((ex, i) => ({ id: ex.id, entry_type: 'internships', display_order: i, is_visible: true, content: ex })) : [],
        },
        {
          id: 'sec-exp', section_type: 'experience', heading: 'Work Experience', column_slot: 'main', display_order: 4,
          is_visible: selectedSections.experience && (sources.experience || []).length > 0,
          entries: selectedSections.experience ? (sources.experience || []).map((ex, i) => ({ id: ex.id, entry_type: 'experience', display_order: i, is_visible: true, content: ex })) : [],
        },
        {
          id: 'sec-proj', section_type: 'projects', heading: 'Projects', column_slot: 'main', display_order: 5,
          is_visible: selectedSections.projects && (sources.projects || []).length > 0,
          entries: selectedSections.projects ? (sources.projects || []).map((pr, i) => ({ id: pr.id, entry_type: 'projects', display_order: i, is_visible: true, content: pr })) : [],
        },
        {
          id: 'sec-cert', section_type: 'certifications', heading: 'Certifications', column_slot: 'sidebar', display_order: 6,
          is_visible: selectedSections.certifications && (sources.certifications || []).length > 0,
          entries: selectedSections.certifications ? (sources.certifications || []).map((ct, i) => ({ id: ct.id, entry_type: 'certifications', display_order: i, is_visible: true, content: ct })) : [],
        },
        {
          id: 'sec-ach', section_type: 'achievements', heading: 'Achievements & Hackathons', column_slot: 'main', display_order: 7,
          is_visible: selectedSections.achievements && (sources.achievements || []).length > 0,
          entries: selectedSections.achievements ? (sources.achievements || []).map((aw, i) => ({ id: aw.id, entry_type: 'achievements', display_order: i, is_visible: true, content: aw })) : [],
        },
      ]

      await onCreate({
        title: title.trim() || 'Portfolio Resume',
        target_role: targetRole,
        template_id: templateId,
        personal: sources.personal,
        summary_text: selectedSections.summary ? (sources.summary_text || '') : '',
        sections,
      })
      onClose()
    } finally {
      setCreating(false)
    }
  }

  return (
    <div style={modalBackdropStyle}>
      <div style={modalCardStyle}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.25rem', color: 'var(--text-1)', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Sparkles size={18} style={{ color: 'var(--primary-hi)' }} /> Build from Your CertiNexus Portfolio
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: 'var(--text-2)' }}>Select verified achievements and skills to assemble your resume. Private ID cards (Aadhaar/PAN/etc.) are automatically excluded.</p>
          </div>
          <button type="button" onClick={onClose} style={{ background: 'transparent', border: 'none', color: 'var(--text-2)', cursor: 'pointer' }}><X size={20} /></button>
        </div>

        {loading ? (
          <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-2)' }}>Loading your portfolio intelligence records...</div>
        ) : sources && (
          <>
            {sources.excluded_identity_docs_count > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '9px 12px', borderRadius: '10px', background: 'rgba(94, 190, 151, 0.12)', border: '1px solid var(--border-strong)', fontSize: '0.8rem', color: 'var(--text-1)' }}>
                <ShieldCheck size={16} style={{ color: 'var(--primary-hi)' }} />
                {sources.excluded_identity_docs_count} private identity/administrative document(s) excluded for privacy.
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-2)', marginBottom: '4px' }}>Resume Name</label>
                <input value={title} onChange={(e) => setTitle(e.target.value)} style={inputStyle} />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-2)', marginBottom: '4px' }}>Target Role</label>
                <input value={targetRole} onChange={(e) => setTargetRole(e.target.value)} style={inputStyle} />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-2)', marginBottom: '4px' }}>Template</label>
                <select value={templateId} onChange={(e) => setTemplateId(e.target.value)} style={inputStyle}>
                  {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {[
                { key: 'summary', label: 'Bio / Summary', count: sources.summary_text ? 1 : 0, hint: sources.summary_source || 'Profile bio' },
                { key: 'education', label: 'Education & Marksheet Trajectory', count: sources.education?.length || 0, hint: sources.education?.[0]?.source_label || 'Academic records' },
                { key: 'internships', label: 'Internships', count: sources.internships?.length || 0, hint: sources.internships?.[0]?.source_label || 'Internship certificates' },
                { key: 'experience', label: 'Work Experience', count: sources.experience?.length || 0, hint: 'Experience records' },
                { key: 'projects', label: 'Projects', count: sources.projects?.length || 0, hint: 'Extracted portfolio projects' },
                { key: 'skills', label: 'Normalized Skills', count: sources.skills?.length || 0, hint: sources.skills?.[0]?.source_label || 'Extracted skills' },
                { key: 'certifications', label: 'Certifications & Degrees', count: sources.certifications?.length || 0, hint: 'Course & degree certificates (verify before submitting)' },
                { key: 'achievements', label: 'Hackathons, Workshops & Awards', count: sources.achievements?.length || 0, hint: 'Participation & award certificates' },
              ].map((sec) => {
                const checked = selectedSections[sec.key]
                return (
                  <label
                    key={sec.key}
                    style={{
                      display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                      padding: '10px 12px', borderRadius: '11px', cursor: 'pointer',
                      background: checked ? 'rgba(94, 190, 151, 0.10)' : 'var(--bg)',
                      border: `1px solid ${checked ? 'var(--border-strong)' : 'var(--border)'}`,
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '0.88rem', color: 'var(--text-1)' }}>
                        {sec.label} <span style={{ color: 'var(--primary-hi)', fontSize: '0.8rem' }}>({sec.count})</span>
                      </div>
                      <div style={{ fontSize: '0.76rem', color: 'var(--text-3)' }}>{sec.hint}</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => setSelectedSections((p) => ({ ...p, [sec.key]: !p[sec.key] }))}
                      style={{ width: '17px', height: '17px', accentColor: '#2E7D5B' }}
                    />
                  </label>
                )
              })}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button type="button" onClick={onClose} style={{ padding: '9px 16px', borderRadius: '10px', background: 'transparent', border: '1px solid var(--border)', color: 'var(--text-2)', cursor: 'pointer' }}>Cancel</button>
              <button type="button" disabled={creating} onClick={handleBuild} style={{ padding: '9px 18px', borderRadius: '10px', background: 'linear-gradient(135deg, #2E7D5B, #174D38)', border: '1px solid var(--primary-hi)', color: '#fff', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <Check size={15} /> {creating ? 'Assembling...' : 'Assemble & Edit Resume'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
