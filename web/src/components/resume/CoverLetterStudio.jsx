/**
 * CertiNexus AI — Cover Letter Studio
 * Linked to Resume Studio designs & verified resume entries, with factual AI drafting,
 * approval workflow, live matching paper preview, CRUD persistence, and PDF export.
 */

import { useState, useMemo } from 'react'
import {
  ArrowLeft, Plus, Sparkles, Download, Trash2, Copy,
  Save, Check, X, Loader2, Building2
} from 'lucide-react'
import { api } from '../../lib/api.js'
import { getFontCss } from './resumeConstants.js'

const EMPTY_CONTENT = () => ({
  date: new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }),
  greeting: 'Dear Hiring Manager,',
  introduction: '',
  body_paragraphs: [''],
  closing: '',
  sign_off: 'Sincerely,\nCandidate',
})

export default function CoverLetterStudio({
  resumes = [],
  coverLetters = [],
  initialResumeId = '',
  onRefresh,
  onBack,
}) {
  const [selectedId, setSelectedId] = useState(coverLetters[0]?.id || null)
  const [draft, setDraft] = useState(() => {
    if (coverLetters[0]) return coverLetters[0]
    const linked = resumes.find((r) => r.id === initialResumeId) || resumes[0]
    const fullName = linked?.personal?.full_name || 'Candidate'
    return {
      id: null,
      resume_id: linked?.id || '',
      title: 'Cover Letter',
      company: '',
      job_title: linked?.target_role || '',
      recipient_name: 'Hiring Manager',
      content: { ...EMPTY_CONTENT(), sign_off: `Sincerely,\n${fullName}` },
      design_settings: linked?.design || {},
    }
  })

  const [jdText, setJdText] = useState('')
  const [saving, setSaving] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [aiBusy, setAiBusy] = useState(false)
  const [pendingAiDraft, setPendingAiDraft] = useState(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)
  const [statusMsg, setStatusMsg] = useState('')

  const linkedResume = useMemo(
    () => resumes.find((r) => r.id === draft.resume_id) || resumes[0] || null,
    [resumes, draft.resume_id]
  )

  const design = useMemo(
    () => (linkedResume?.design ? linkedResume.design : draft.design_settings || {}),
    [linkedResume, draft.design_settings]
  )
  const colors = useMemo(
    () => ({
      primary: '#174D38',
      heading: '#0E3B2E',
      body: '#1F2937',
      muted: '#6B7280',
      ...(design.colors || {}),
    }),
    [design.colors]
  )
  const personal = linkedResume?.personal || {}
  const bodyFont = getFontCss(design.fonts?.body || 'Inter')
  const headFont = getFontCss(design.fonts?.name || design.fonts?.heading || 'Plus Jakarta Sans')

  const selectLetter = (cl) => {
    setSelectedId(cl.id)
    setDraft({
      ...cl,
      content: { ...EMPTY_CONTENT(), ...(cl.content || {}) },
    })
    setPendingAiDraft(null)
    setStatusMsg('')
  }

  const startNewLetter = () => {
    const linked = linkedResume || resumes[0]
    const fullName = linked?.personal?.full_name || 'Candidate'
    setSelectedId(null)
    setDraft({
      id: null,
      resume_id: linked?.id || '',
      title: 'New Cover Letter',
      company: '',
      job_title: linked?.target_role || '',
      recipient_name: 'Hiring Manager',
      content: { ...EMPTY_CONTENT(), sign_off: `Sincerely,\n${fullName}` },
      design_settings: linked?.design || {},
    })
    setPendingAiDraft(null)
    setStatusMsg('')
  }

  const updateField = (key, val) => {
    setDraft((prev) => ({ ...prev, [key]: val }))
  }

  const updateContent = (key, val) => {
    setDraft((prev) => ({
      ...prev,
      content: { ...(prev.content || {}), [key]: val },
    }))
  }

  const handleLinkResume = (resumeId) => {
    const res = resumes.find((r) => r.id === resumeId)
    setDraft((prev) => ({
      ...prev,
      resume_id: resumeId,
      design_settings: res?.design || prev.design_settings,
      job_title: prev.job_title || res?.target_role || '',
    }))
  }

  const handleSave = async () => {
    setSaving(true)
    setStatusMsg('')
    try {
      const payload = {
        resume_id: draft.resume_id || null,
        title: draft.title || `Cover Letter — ${draft.company || 'Application'}`,
        company: draft.company || '',
        job_title: draft.job_title || '',
        recipient_name: draft.recipient_name || 'Hiring Manager',
        content: draft.content || {},
        design_settings: design || {},
      }
      let saved
      if (draft.id) {
        saved = await api.updateCoverLetter(draft.id, payload)
      } else {
        saved = await api.createCoverLetter(payload)
      }
      setSelectedId(saved.id)
      setDraft({ ...saved, content: { ...EMPTY_CONTENT(), ...(saved.content || {}) } })
      setStatusMsg('Cover letter saved to Supabase')
      await onRefresh?.()
      return saved
    } catch (err) {
      setStatusMsg(err.message || 'Save failed')
      return null
    } finally {
      setSaving(false)
    }
  }

  const handleDuplicate = async (cl) => {
    try {
      const created = await api.createCoverLetter({
        resume_id: cl.resume_id,
        title: `${cl.title} (Copy)`,
        company: cl.company,
        job_title: cl.job_title,
        recipient_name: cl.recipient_name,
        content: cl.content || {},
        design_settings: cl.design_settings || {},
      })
      await onRefresh?.()
      selectLetter(created)
    } catch (err) {
      setStatusMsg(err.message || 'Could not duplicate')
    }
  }

  const handleDelete = async (id) => {
    try {
      await api.deleteCoverLetter(id)
      setConfirmDeleteId(null)
      if (draft.id === id) startNewLetter()
      await onRefresh?.()
    } catch (err) {
      setStatusMsg(err.message || 'Delete failed')
    }
  }

  const handleAiDraft = async () => {
    setAiBusy(true)
    setStatusMsg('')
    try {
      const res = await api.aiDraftCoverLetter({
        resume_id: draft.resume_id || null,
        resume: linkedResume || undefined,
        company: draft.company || '',
        job_title: draft.job_title || '',
        recipient_name: draft.recipient_name || 'Hiring Manager',
        job_description: jdText,
      })
      setPendingAiDraft(res)
    } catch (err) {
      setStatusMsg(err.message || 'AI draft failed')
    } finally {
      setAiBusy(false)
    }
  }

  const acceptAiDraft = () => {
    if (!pendingAiDraft) return
    setDraft((prev) => ({
      ...prev,
      content: {
        ...(prev.content || {}),
        greeting: pendingAiDraft.greeting || prev.content?.greeting || 'Dear Hiring Manager,',
        introduction: pendingAiDraft.introduction || '',
        body_paragraphs: pendingAiDraft.body_paragraphs?.length
          ? pendingAiDraft.body_paragraphs
          : [''],
        closing: pendingAiDraft.closing || '',
        sign_off: pendingAiDraft.sign_off || prev.content?.sign_off || 'Sincerely,',
      },
    }))
    setPendingAiDraft(null)
    setStatusMsg('AI draft applied — review and edit freely before exporting.')
  }

  const handleExportPdf = async () => {
    setExporting(true)
    setStatusMsg('')
    try {
      let clId = draft.id
      if (!clId) {
        const saved = await handleSave()
        clId = saved?.id
      } else {
        await handleSave()
      }
      if (clId) {
        await api.exportCoverLetterPdf(clId, draft.title || 'Cover_Letter')
        setStatusMsg('PDF downloaded')
      }
    } catch (err) {
      setStatusMsg(err.message || 'PDF export failed')
    } finally {
      setExporting(false)
    }
  }

  const bodyParas = draft.content?.body_paragraphs || ['']

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      {/* Top Bar */}
      <div
        style={{
          background: 'var(--surface-glass)',
          backdropFilter: 'blur(20px)',
          border: '1px solid var(--border)',
          borderRadius: '18px',
          padding: '14px 18px',
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '12px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <button
            type="button"
            onClick={onBack}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: '6px',
              padding: '8px 12px', borderRadius: '10px', border: '1px solid var(--border)',
              background: 'rgba(255,255,255,0.04)', color: 'var(--text-1)',
              cursor: 'pointer', fontSize: '13px', fontWeight: 600,
            }}
          >
            <ArrowLeft size={15} /> Studio Home
          </button>
          <div>
            <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: 'var(--text-1)' }}>
              Cover Letter Studio
            </h2>
            <div style={{ fontSize: '12px', color: 'var(--text-3)' }}>
              Automatically matches typography & colors from your selected resume
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          {statusMsg && (
            <span style={{ fontSize: '12px', color: 'var(--primary-hi)', fontWeight: 600 }}>
              {statusMsg}
            </span>
          )}
          <button
            type="button"
            onClick={startNewLetter}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: '6px',
              padding: '8px 12px', borderRadius: '10px', border: '1px solid var(--border)',
              background: 'rgba(255,255,255,0.04)', color: 'var(--text-1)',
              cursor: 'pointer', fontSize: '13px', fontWeight: 600,
            }}
          >
            <Plus size={14} /> New Letter
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: '6px',
              padding: '8px 14px', borderRadius: '10px', border: '1px solid var(--border)',
              background: 'rgba(94, 190, 151, 0.14)', color: 'var(--text-1)',
              cursor: 'pointer', fontSize: '13px', fontWeight: 600,
            }}
          >
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            Save
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            disabled={exporting}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: '6px',
              padding: '9px 16px', borderRadius: '10px', border: 'none',
              background: 'linear-gradient(135deg, #2E7D5B, #174D38)', color: '#fff',
              cursor: 'pointer', fontSize: '13px', fontWeight: 700,
            }}
          >
            {exporting ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
            Download PDF
          </button>
        </div>
      </div>

      {/* Main Grid: Saved list + Editor + Live Paper Preview */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(220px, 260px) minmax(320px, 1fr) minmax(360px, 1.05fr)',
          gap: '16px',
          alignItems: 'start',
        }}
        className="cl-studio-grid"
      >
        {/* Left: Saved Cover Letters List */}
        <div
          style={{
            background: 'var(--surface-glass)',
            backdropFilter: 'blur(20px)',
            border: '1px solid var(--border)',
            borderRadius: '16px',
            padding: '14px',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
          }}
        >
          <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-2)', letterSpacing: '0.05em', textTransform: 'uppercase', marginBottom: '4px' }}>
            Saved Letters ({coverLetters.length})
          </div>
          {coverLetters.length === 0 ? (
            <div style={{ fontSize: '12.5px', color: 'var(--text-3)', padding: '14px 8px', textAlign: 'center' }}>
              No saved cover letters yet. Draft one from a resume on the right and click Save.
            </div>
          ) : (
            coverLetters.map((cl) => {
              const active = cl.id === selectedId
              return (
                <div
                  key={cl.id}
                  style={{
                    padding: '10px',
                    borderRadius: '12px',
                    border: active ? '1px solid var(--primary-hi)' : '1px solid var(--border)',
                    background: active ? 'rgba(94, 190, 151, 0.14)' : 'rgba(255,255,255,0.02)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '6px',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => selectLetter(cl)}
                    style={{
                      textAlign: 'left', background: 'none', border: 'none', padding: 0,
                      cursor: 'pointer', color: 'var(--text-1)', width: '100%',
                    }}
                  >
                    <div style={{ fontSize: '13.5px', fontWeight: 700 }}>{cl.title}</div>
                    <div style={{ fontSize: '11.5px', color: 'var(--text-3)', display: 'flex', alignItems: 'center', gap: '4px', marginTop: '2px' }}>
                      <Building2 size={11} /> {cl.company || 'No company'} {cl.job_title ? `• ${cl.job_title}` : ''}
                    </div>
                  </button>
                  <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      onClick={() => handleDuplicate(cl)}
                      title="Duplicate"
                      style={{ background: 'none', border: 'none', color: 'var(--text-3)', cursor: 'pointer', padding: '3px' }}
                    >
                      <Copy size={13} />
                    </button>
                    {confirmDeleteId === cl.id ? (
                      <button
                        type="button"
                        onClick={() => handleDelete(cl.id)}
                        style={{ background: '#b91c1c', color: '#fff', border: 'none', borderRadius: '6px', fontSize: '11px', padding: '2px 7px', cursor: 'pointer' }}
                      >
                        Confirm
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(cl.id)}
                        title="Delete"
                        style={{ background: 'none', border: 'none', color: 'var(--text-3)', cursor: 'pointer', padding: '3px' }}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>
              )
            })
          )}
        </div>

        {/* Center: Structured Editor + Factual AI Drafter */}
        <div
          style={{
            background: 'var(--surface-glass)',
            backdropFilter: 'blur(20px)',
            border: '1px solid var(--border)',
            borderRadius: '16px',
            padding: '18px',
            display: 'flex',
            flexDirection: 'column',
            gap: '14px',
          }}
        >
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <label style={labelStyle}>
              Document Title
              <input
                value={draft.title || ''}
                onChange={(e) => updateField('title', e.target.value)}
                placeholder="e.g. Google SWE Cover Letter"
                style={inputStyle}
              />
            </label>
            <label style={labelStyle}>
              Linked Resume (Style & Facts)
              <select
                value={draft.resume_id || ''}
                onChange={(e) => handleLinkResume(e.target.value)}
                style={inputStyle}
              >
                <option value="">None (Use profile defaults)</option>
                {resumes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title} ({r.target_role || 'General'})
                  </option>
                ))}
              </select>
            </label>
            <label style={labelStyle}>
              Target Company
              <input
                value={draft.company || ''}
                onChange={(e) => updateField('company', e.target.value)}
                placeholder="e.g. Zoho / Infosys / Google"
                style={inputStyle}
              />
            </label>
            <label style={labelStyle}>
              Role Title
              <input
                value={draft.job_title || ''}
                onChange={(e) => updateField('job_title', e.target.value)}
                placeholder="e.g. Software Developer Intern"
                style={inputStyle}
              />
            </label>
            <label style={labelStyle}>
              Recipient / Hiring Manager
              <input
                value={draft.recipient_name || ''}
                onChange={(e) => updateField('recipient_name', e.target.value)}
                placeholder="Hiring Manager"
                style={inputStyle}
              />
            </label>
            <label style={labelStyle}>
              Letter Date
              <input
                value={draft.content?.date || ''}
                onChange={(e) => updateContent('date', e.target.value)}
                style={inputStyle}
              />
            </label>
          </div>

          {/* Factual AI Drafting Box */}
          <div
            style={{
              borderRadius: '12px',
              border: '1px solid color-mix(in srgb, var(--lavender) 60%, var(--border))',
              background: 'var(--ai-soft)',
              padding: '12px',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '12.5px', fontWeight: 700, color: 'var(--ai)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <Sparkles size={14} /> AI Cover Letter Assistant (Grounded in Verified Resume Facts)
              </span>
              <button
                type="button"
                onClick={handleAiDraft}
                disabled={aiBusy}
                style={{
                  padding: '6px 12px', borderRadius: '8px', border: 'none',
                  background: '#2E7D5B', color: '#fff', fontSize: '12px', fontWeight: 600,
                  cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px',
                }}
              >
                {aiBusy ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                Draft from Linked Resume
              </button>
            </div>
            <textarea
              rows={2}
              value={jdText}
              onChange={(e) => setJdText(e.target.value)}
              placeholder="Optional: paste the job description here to tailor emphasis without inventing experience..."
              style={{ ...inputStyle, minHeight: '52px', resize: 'vertical' }}
            />

            {pendingAiDraft && (
              <div
                style={{
                  marginTop: '6px', padding: '12px', borderRadius: '10px',
                  background: 'var(--surface-2)', border: '1px solid var(--border-strong)',
                  display: 'flex', flexDirection: 'column', gap: '8px',
                }}
              >
                <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--primary)' }}>
                  Proposed AI Draft — Review Before Accepting
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-3)' }}>
                  Grounded sources:{' '}
                  {[
                    pendingAiDraft.grounded_sources?.education && `Education: ${pendingAiDraft.grounded_sources.education}`,
                    pendingAiDraft.grounded_sources?.experience && `Experience: ${pendingAiDraft.grounded_sources.experience}`,
                    pendingAiDraft.grounded_sources?.project && `Project: ${pendingAiDraft.grounded_sources.project}`,
                    pendingAiDraft.grounded_sources?.skills_used?.length && `Skills: ${pendingAiDraft.grounded_sources.skills_used.join(', ')}`,
                  ].filter(Boolean).join(' • ') || 'Profile summary'}
                </div>
                <div style={{ fontSize: '12.5px', color: 'var(--text-1)', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>
                  {pendingAiDraft.introduction}
                  {'\n\n'}
                  {(pendingAiDraft.body_paragraphs || []).join('\n\n')}
                  {'\n\n'}
                  {pendingAiDraft.closing}
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={acceptAiDraft}
                    style={{
                      display: 'inline-flex', alignItems: 'center', gap: '5px',
                      padding: '6px 12px', borderRadius: '8px', border: 'none',
                      background: '#2E7D5B', color: '#fff', fontSize: '12px', fontWeight: 700, cursor: 'pointer',
                    }}
                  >
                    <Check size={13} /> Accept Draft
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingAiDraft(null)}
                    style={{
                      display: 'inline-flex', alignItems: 'center', gap: '5px',
                      padding: '6px 12px', borderRadius: '8px', border: '1px solid var(--border)',
                      background: 'transparent', color: 'var(--text-2)', fontSize: '12px', cursor: 'pointer',
                    }}
                  >
                    <X size={13} /> Discard
                  </button>
                </div>
              </div>
            )}
          </div>

          <label style={labelStyle}>
            Greeting
            <input
              value={draft.content?.greeting || ''}
              onChange={(e) => updateContent('greeting', e.target.value)}
              style={inputStyle}
            />
          </label>

          <label style={labelStyle}>
            Opening Paragraph
            <textarea
              rows={3}
              value={draft.content?.introduction || ''}
              onChange={(e) => updateContent('introduction', e.target.value)}
              placeholder="Explain why you are applying for this role and your relevant academic foundation..."
              style={{ ...inputStyle, resize: 'vertical' }}
            />
          </label>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-2)' }}>Body Paragraphs</span>
              <button
                type="button"
                onClick={() => updateContent('body_paragraphs', [...bodyParas, ''])}
                style={{
                  background: 'none', border: '1px solid var(--border)', borderRadius: '7px',
                  color: 'var(--primary-hi)', fontSize: '11.5px', padding: '3px 8px', cursor: 'pointer',
                }}
              >
                + Add Paragraph
              </button>
            </div>
            {bodyParas.map((para, idx) => (
              <div key={idx} style={{ display: 'flex', gap: '6px', alignItems: 'flex-start' }}>
                <textarea
                  rows={3}
                  value={para}
                  onChange={(e) => {
                    const next = [...bodyParas]
                    next[idx] = e.target.value
                    updateContent('body_paragraphs', next)
                  }}
                  placeholder={`Body paragraph ${idx + 1} highlighting projects, skills, or internships...`}
                  style={{ ...inputStyle, flex: 1, resize: 'vertical' }}
                />
                {bodyParas.length > 1 && (
                  <button
                    type="button"
                    onClick={() => updateContent('body_paragraphs', bodyParas.filter((_, i) => i !== idx))}
                    style={{ background: 'none', border: 'none', color: 'var(--text-3)', cursor: 'pointer', padding: '6px' }}
                    title="Remove paragraph"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            ))}
          </div>

          <label style={labelStyle}>
            Closing Paragraph
            <textarea
              rows={2}
              value={draft.content?.closing || ''}
              onChange={(e) => updateContent('closing', e.target.value)}
              placeholder="Thank the reader and express interest in discussing next steps..."
              style={{ ...inputStyle, resize: 'vertical' }}
            />
          </label>

          <label style={labelStyle}>
            Sign-Off
            <textarea
              rows={2}
              value={draft.content?.sign_off || ''}
              onChange={(e) => updateContent('sign_off', e.target.value)}
              style={{ ...inputStyle, resize: 'vertical' }}
            />
          </label>
        </div>

        {/* Right: Matching Print-Ready Cover Letter Paper Sheet */}
        <div
          style={{
            background: 'rgba(10, 22, 17, 0.45)',
            border: '1px solid var(--border)',
            borderRadius: '16px',
            padding: '18px',
            display: 'flex',
            justifyContent: 'center',
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: '580px',
              minHeight: '760px',
              background: '#FFFFFF',
              color: colors.body,
              borderRadius: '6px',
              padding: '44px 42px',
              boxShadow: '0 22px 54px -18px rgba(0,0,0,0.5)',
              fontFamily: bodyFont,
              fontSize: '10pt',
              lineHeight: 1.55,
              textAlign: 'left',
            }}
          >
            {/* Matching Sender Header */}
            <div style={{ borderBottom: `2px solid ${colors.primary}`, paddingBottom: '12px', marginBottom: '20px' }}>
              <div style={{ fontFamily: headFont, fontSize: '20pt', fontWeight: 800, color: colors.heading }}>
                {personal.full_name || 'Your Name'}
              </div>
              {personal.professional_title && (
                <div style={{ fontSize: '10.5pt', fontWeight: 600, color: colors.primary, marginTop: '2px' }}>
                  {personal.professional_title}
                </div>
              )}
              <div style={{ fontSize: '8.5pt', color: colors.muted, marginTop: '6px', display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                {[personal.email, personal.phone, personal.city, personal.linkedin].filter(Boolean).map((item, i) => (
                  <span key={i}>{item}</span>
                ))}
              </div>
            </div>

            {draft.content?.date && (
              <div style={{ fontSize: '9.5pt', color: colors.muted, marginBottom: '14px' }}>
                {draft.content.date}
              </div>
            )}

            <div style={{ marginBottom: '16px', fontSize: '9.5pt', color: colors.body }}>
              {draft.recipient_name && <div style={{ fontWeight: 600 }}>{draft.recipient_name}</div>}
              {draft.job_title && <div>Re: {draft.job_title}</div>}
              {draft.company && <div>{draft.company}</div>}
            </div>

            {draft.content?.greeting && (
              <p style={{ margin: '0 0 12px 0', fontWeight: 600 }}>{draft.content.greeting}</p>
            )}

            {draft.content?.introduction ? (
              <p style={{ margin: '0 0 12px 0' }}>{draft.content.introduction}</p>
            ) : (
              <p style={{ margin: '0 0 12px 0', color: '#9CA3AF', fontStyle: 'italic' }}>
                Opening paragraph will appear here...
              </p>
            )}

            {bodyParas.filter((p) => p.trim()).map((para, i) => (
              <p key={i} style={{ margin: '0 0 12px 0' }}>{para}</p>
            ))}

            {draft.content?.closing && (
              <p style={{ margin: '0 0 18px 0' }}>{draft.content.closing}</p>
            )}

            {draft.content?.sign_off && (
              <div style={{ marginTop: '18px', whiteSpace: 'pre-line', fontWeight: 600, color: colors.heading }}>
                {draft.content.sign_off}
              </div>
            )}
          </div>
        </div>
      </div>

      <style>{`
        @media (max-width: 1180px) {
          .cl-studio-grid {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </div>
  )
}

const labelStyle = {
  display: 'flex',
  flexDirection: 'column',
  gap: '4px',
  fontSize: '12px',
  fontWeight: 600,
  color: 'var(--text-2)',
}

const inputStyle = {
  width: '100%',
  padding: '8px 10px',
  borderRadius: '9px',
  border: '1px solid var(--border)',
  background: 'var(--surface-2)',
  color: 'var(--text-1)',
  fontSize: '13px',
  outline: 'none',
  boxSizing: 'border-box',
}
