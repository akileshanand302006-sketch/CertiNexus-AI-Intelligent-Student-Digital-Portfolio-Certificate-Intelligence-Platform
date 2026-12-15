/**
 * CertiNexus AI — FlowCV-Inspired Section Navigation & Structured Content Editor
 */

import { useState } from 'react'
import {
  User, FileText, Briefcase, GraduationCap, Code2, Wrench, Award, Plus,
  Eye, EyeOff, ArrowUp, ArrowDown, Copy, Trash2, ChevronDown, ChevronRight,
  Sparkles, Columns, GripVertical, Check, X, Globe, Upload
} from 'lucide-react'
import { ADDITIONAL_SECTION_TYPES, createEmptyEntry, makeClientUuid } from './resumeConstants.js'
import api from '../../lib/api.js'
import toast from 'react-hot-toast'

const SECTION_ICONS = {
  summary: FileText,
  experience: Briefcase,
  internships: Briefcase,
  education: GraduationCap,
  projects: Code2,
  skills: Wrench,
  certifications: Award,
  languages: Globe,
}

const inputCls = {
  width: '100%', padding: '8px 11px', borderRadius: '9px',
  background: 'var(--bg)', border: '1px solid var(--border)',
  color: 'var(--text-1)', fontSize: '0.84rem', outline: 'none',
}

export default function SectionEditor({
  resume,
  onUpdatePersonal,
  onUpdateSummary,
  onUpdateSections,
}) {
  const [selectedSectionKey, setSelectedSectionKey] = useState('personal')
  const [expandedEntryId, setExpandedEntryId] = useState(null)
  const [showAddSectionMenu, setShowAddSectionMenu] = useState(false)
  const [dragIdx, setDragIdx] = useState(null)

  // Inline AI Suggestion Diff state
  const [aiTone, setAiTone] = useState('professional')
  const [aiBusy, setAiBusy] = useState(false)
  const [aiDiff, setAiDiff] = useState(null) // { target: 'summary' | { secId, entId, bulletIdx }, original, suggested, notes }

  const personal = resume?.personal || {}
  const summaryText = resume?.summary_text || ''
  const sections = [...(resume?.sections || [])].sort((a, b) => (a.display_order || 0) - (b.display_order || 0))
  const isTwoCol = (resume?.design?.layout_mode || 'one_column') === 'two_column'

  const activeSection = sections.find((s) => s.id === selectedSectionKey)

  const handleReorderSection = (fromIdx, toIdx) => {
    if (toIdx < 0 || toIdx >= sections.length || fromIdx === toIdx) return
    const next = [...sections]
    const [moved] = next.splice(fromIdx, 1)
    next.splice(toIdx, 0, moved)
    onUpdateSections(next.map((s, i) => ({ ...s, display_order: i })))
  }

  const handleToggleSectionVisible = (secId) => {
    onUpdateSections(sections.map((s) => (s.id === secId ? { ...s, is_visible: !s.is_visible } : s)))
  }

  const handleToggleColumnSlot = (secId) => {
    onUpdateSections(
      sections.map((s) => (s.id === secId ? { ...s, column_slot: s.column_slot === 'sidebar' ? 'main' : 'sidebar' } : s))
    )
  }

  const handleAddSection = (tplSpec) => {
    const newSec = {
      id: makeClientUuid(),
      section_type: tplSpec.type,
      heading: tplSpec.defaultHeading,
      column_slot: tplSpec.slot || 'main',
      display_order: sections.length,
      is_visible: true,
      settings: { show_dates: true, show_location: true },
      entries: tplSpec.type === 'summary' ? [] : [createEmptyEntry(tplSpec.type)],
    }
    onUpdateSections([...sections, newSec])
    setSelectedSectionKey(newSec.id)
    setShowAddSectionMenu(false)
    toast.success(`Added "${tplSpec.defaultHeading}" section`)
  }

  const handleDeleteSection = (secId) => {
    const remaining = sections.filter((s) => s.id !== secId).map((s, i) => ({ ...s, display_order: i }))
    onUpdateSections(remaining)
    if (selectedSectionKey === secId) setSelectedSectionKey('personal')
  }

  const handlePatchSection = (secId, patch) => {
    onUpdateSections(sections.map((s) => (s.id === secId ? { ...s, ...patch } : s)))
  }

  const handleAddEntry = (sec) => {
    const ent = createEmptyEntry(sec.section_type)
    const nextEntries = [...(sec.entries || []), { ...ent, display_order: (sec.entries || []).length }]
    handlePatchSection(sec.id, { entries: nextEntries })
    setExpandedEntryId(ent.id)
  }

  const handlePatchEntry = (sec, entId, contentPatch, rootPatch = {}) => {
    const nextEntries = (sec.entries || []).map((e) =>
      e.id === entId ? { ...e, ...rootPatch, content: { ...(e.content || {}), ...contentPatch } } : e
    )
    handlePatchSection(sec.id, { entries: nextEntries })
  }

  const handleMoveEntry = (sec, idx, dir) => {
    const list = [...(sec.entries || [])]
    const targetIdx = idx + dir
    if (targetIdx < 0 || targetIdx >= list.length) return
    const [m] = list.splice(idx, 1)
    list.splice(targetIdx, 0, m)
    handlePatchSection(sec.id, { entries: list.map((e, i) => ({ ...e, display_order: i })) })
  }

  const handleDuplicateEntry = (sec, entry) => {
    const copy = {
      ...entry,
      id: makeClientUuid(),
      content: { ...(entry.content || {}) },
    }
    const list = [...(sec.entries || []), copy].map((e, i) => ({ ...e, display_order: i }))
    handlePatchSection(sec.id, { entries: list })
    setExpandedEntryId(copy.id)
  }

  const handleDeleteEntry = (sec, entId) => {
    const list = (sec.entries || []).filter((e) => e.id !== entId).map((e, i) => ({ ...e, display_order: i }))
    handlePatchSection(sec.id, { entries: list })
  }

  const handleRequestAIAssist = async (target, rawText, mode) => {
    if (!rawText?.trim()) {
      toast.error('Enter some factual text first for AI to polish.')
      return
    }
    setAiBusy(true)
    try {
      const res = await api.aiAssistResumeText({
        text: rawText,
        mode: mode || aiTone,
        target_role: resume?.target_role || '',
      })
      setAiDiff({ target, ...res })
    } catch (err) {
      toast.error(err.message || 'AI suggestion failed')
    } finally {
      setAiBusy(false)
    }
  }

  const handleAcceptAIDiff = () => {
    if (!aiDiff) return
    if (aiDiff.target === 'summary') {
      onUpdateSummary(aiDiff.suggested)
      toast.success('Applied AI summary suggestion')
    } else if (aiDiff.target?.secId) {
      const { secId, entId, bulletIdx } = aiDiff.target
      const sec = sections.find((s) => s.id === secId)
      const ent = (sec?.entries || []).find((e) => e.id === entId)
      if (sec && ent) {
        const bullets = [...(ent.content?.bullets || [])]
        bullets[bulletIdx] = aiDiff.suggested
        handlePatchEntry(sec, entId, { bullets })
        toast.success('Applied AI bullet improvement')
      }
    }
    setAiDiff(null)
  }

  const handlePhotoUpload = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      onUpdatePersonal({ ...personal, photo_url: String(reader.result || ''), show_photo: true })
    }
    reader.readAsDataURL(file)
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '220px 1fr', gap: '14px', alignItems: 'start' }}>
      {/* Left Panel: Content Section Navigation */}
      <div
        style={{
          background: 'var(--surface-glass)', border: '1px solid var(--border)', borderRadius: '16px',
          padding: '10px', display: 'flex', flexDirection: 'column', gap: '6px',
        }}
      >
        <button
          type="button"
          onClick={() => setSelectedSectionKey('personal')}
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px',
            padding: '9px 10px', borderRadius: '10px', cursor: 'pointer', textAlign: 'left',
            background: selectedSectionKey === 'personal' ? 'var(--primary)' : 'transparent',
            border: `1px solid ${selectedSectionKey === 'personal' ? 'var(--primary-hi)' : 'transparent'}`,
            color: selectedSectionKey === 'personal' ? '#F0F5F3' : 'var(--text-1)', fontWeight: 600, fontSize: '0.82rem',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '7px' }}><User size={14} /> Personal Details</span>
          <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: personal.full_name && personal.email ? '#5EBE97' : '#F5B942' }} />
        </button>

        <div style={{ height: '1px', background: 'var(--border)', margin: '2px 0' }} />

        {sections.map((sec, idx) => {
          const IconC = SECTION_ICONS[sec.section_type] || FileText
          const active = selectedSectionKey === sec.id
          const hasData = sec.section_type === 'summary' ? Boolean(summaryText?.trim()) : (sec.entries || []).length > 0
          return (
            <div
              key={sec.id}
              draggable
              onDragStart={() => setDragIdx(idx)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => { handleReorderSection(dragIdx, idx); setDragIdx(null) }}
              style={{
                display: 'flex', alignItems: 'center', gap: '4px', padding: '6px 7px', borderRadius: '10px',
                background: active ? 'rgba(46, 125, 91, 0.35)' : 'transparent',
                border: `1px solid ${active ? 'var(--primary-hi)' : 'transparent'}`,
                opacity: sec.is_visible ? 1 : 0.55,
              }}
            >
              <span style={{ cursor: 'grab', color: 'var(--text-3)' }} title="Drag to reorder"><GripVertical size={12} /></span>
              <button
                type="button"
                onClick={() => setSelectedSectionKey(sec.id)}
                style={{
                  flex: 1, background: 'transparent', border: 'none', color: 'var(--text-1)',
                  fontSize: '0.8rem', fontWeight: active ? 700 : 500, cursor: 'pointer',
                  textAlign: 'left', display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0,
                }}
              >
                <IconC size={13} style={{ flexShrink: 0, color: 'var(--primary-hi)' }} />
                <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{sec.heading}</span>
              </button>
              <span style={{ fontSize: '0.68rem', color: 'var(--text-3)' }}>
                {sec.section_type === 'summary' ? (hasData ? '✓' : '0') : (sec.entries || []).length}
              </span>
              <button
                type="button"
                onClick={() => handleToggleSectionVisible(sec.id)}
                title={sec.is_visible ? 'Hide section' : 'Show section'}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-3)', cursor: 'pointer', padding: '2px' }}
              >
                {sec.is_visible ? <Eye size={13} /> : <EyeOff size={13} />}
              </button>
            </div>
          )
        })}

        <div style={{ position: 'relative', marginTop: '4px' }}>
          <button
            type="button"
            onClick={() => setShowAddSectionMenu((v) => !v)}
            style={{
              width: '100%', padding: '8px 10px', borderRadius: '10px', cursor: 'pointer',
              background: 'var(--glass-pill)', border: '1px dashed var(--border-strong)',
              color: 'var(--primary-hi)', fontWeight: 600, fontSize: '0.8rem',
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '5px',
            }}
          >
            <Plus size={14} /> Add Section
          </button>

          {showAddSectionMenu && (
            <div
              style={{
                position: 'absolute', left: 0, right: 0, top: '105%', zIndex: 50,
                maxHeight: '260px', overflowY: 'auto', background: 'var(--surface-1)',
                border: '1px solid var(--border-strong)', borderRadius: '12px', padding: '6px',
                boxShadow: '0 14px 36px rgba(0,0,0,0.45)',
              }}
            >
              {ADDITIONAL_SECTION_TYPES.map((item) => (
                <button
                  key={item.type}
                  type="button"
                  onClick={() => handleAddSection(item)}
                  style={{
                    width: '100%', textAlign: 'left', padding: '7px 9px', borderRadius: '8px',
                    background: 'transparent', border: 'none', color: 'var(--text-1)', fontSize: '0.79rem', cursor: 'pointer',
                  }}
                >
                  + {item.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Center Panel: Selected Section Workspace */}
      <div
        style={{
          background: 'var(--surface-glass)', border: '1px solid var(--border)', borderRadius: '16px',
          padding: '18px', display: 'flex', flexDirection: 'column', gap: '14px',
        }}
      >
        {selectedSectionKey === 'personal' ? (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <h3 style={{ margin: 0, fontSize: '1.08rem', color: 'var(--text-1)' }}>Personal Details & Links</h3>
              <div style={{ display: 'flex', gap: '10px', fontSize: '0.78rem', color: 'var(--text-2)' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', cursor: 'pointer' }}>
                  <input type="checkbox" checked={personal.show_contact !== false} onChange={(e) => onUpdatePersonal({ ...personal, show_contact: e.target.checked })} />
                  Show Email/Phone
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', cursor: 'pointer' }}>
                  <input type="checkbox" checked={personal.show_address !== false} onChange={(e) => onUpdatePersonal({ ...personal, show_address: e.target.checked })} />
                  Show Location
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', cursor: 'pointer' }}>
                  <input type="checkbox" checked={Boolean(personal.show_photo)} onChange={(e) => onUpdatePersonal({ ...personal, show_photo: e.target.checked })} />
                  Show Photo
                </label>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              {[
                ['full_name', 'Full Name *', 'e.g. Akilesh Anand'],
                ['professional_title', 'Professional Title', 'e.g. Software Systems Engineer'],
                ['email', 'Email *', 'name@domain.com'],
                ['phone', 'Phone', '+91 ...'],
                ['city', 'City', 'Coimbatore'],
                ['state', 'State / Province', 'Tamil Nadu'],
                ['country', 'Country', 'India'],
                ['linkedin', 'LinkedIn URL', 'https://linkedin.com/in/...'],
                ['github', 'GitHub URL', 'https://github.com/...'],
                ['website', 'Personal Website', 'https://...'],
                ['portfolio_url', 'CertiNexus Portfolio URL', '/portfolio/username'],
              ].map(([key, lbl, ph]) => (
                <div key={key}>
                  <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-2)', marginBottom: '3px' }}>{lbl}</label>
                  <input
                    value={personal[key] || ''}
                    onChange={(e) => onUpdatePersonal({ ...personal, [key]: e.target.value })}
                    placeholder={ph}
                    style={inputCls}
                  />
                </div>
              ))}

              <div>
                <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-2)', marginBottom: '3px' }}>Profile Photograph (Optional)</label>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <input
                    value={personal.photo_url?.startsWith('data:') ? 'Uploaded image ready' : (personal.photo_url || '')}
                    onChange={(e) => onUpdatePersonal({ ...personal, photo_url: e.target.value })}
                    placeholder="Image URL or upload"
                    style={inputCls}
                  />
                  <label style={{ padding: '8px 10px', borderRadius: '9px', background: 'var(--glass-pill)', border: '1px solid var(--border)', color: 'var(--text-1)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center' }} title="Upload Portrait">
                    <Upload size={14} />
                    <input type="file" accept="image/*" onChange={handlePhotoUpload} style={{ display: 'none' }} />
                  </label>
                </div>
              </div>
            </div>

            {/* Additional Links */}
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: '10px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-1)' }}>Additional Links</span>
                <button
                  type="button"
                  onClick={() => onUpdatePersonal({ ...personal, extra_links: [...(personal.extra_links || []), { label: 'Link', url: '' }] })}
                  style={{ padding: '5px 10px', borderRadius: '8px', background: 'var(--glass-pill)', border: '1px solid var(--border)', color: 'var(--primary-hi)', fontSize: '0.76rem', fontWeight: 600, cursor: 'pointer' }}
                >
                  + Add Link
                </button>
              </div>
              {(personal.extra_links || []).map((lnk, li) => (
                <div key={li} style={{ display: 'grid', gridTemplateColumns: '1fr 1.6fr auto', gap: '8px', marginBottom: '6px' }}>
                  <input
                    value={lnk.label}
                    onChange={(e) => {
                      const next = [...(personal.extra_links || [])]
                      next[li] = { ...next[li], label: e.target.value }
                      onUpdatePersonal({ ...personal, extra_links: next })
                    }}
                    placeholder="Label (e.g. Kaggle)"
                    style={inputCls}
                  />
                  <input
                    value={lnk.url}
                    onChange={(e) => {
                      const next = [...(personal.extra_links || [])]
                      next[li] = { ...next[li], url: e.target.value }
                      onUpdatePersonal({ ...personal, extra_links: next })
                    }}
                    placeholder="https://..."
                    style={inputCls}
                  />
                  <button
                    type="button"
                    onClick={() => onUpdatePersonal({ ...personal, extra_links: (personal.extra_links || []).filter((_, j) => j !== li) })}
                    style={{ padding: '6px 8px', borderRadius: '8px', background: 'transparent', border: '1px solid var(--border)', color: '#F87171', cursor: 'pointer' }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          </>
        ) : activeSection ? (
          <>
            {/* Section Controls Header */}
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '10px', borderBottom: '1px solid var(--border)', paddingBottom: '12px' }}>
              <div style={{ flex: '1 1 200px' }}>
                <label style={{ display: 'block', fontSize: '0.72rem', color: 'var(--text-3)', marginBottom: '2px' }}>Section Heading (Editable)</label>
                <input
                  value={activeSection.heading}
                  onChange={(e) => handlePatchSection(activeSection.id, { heading: e.target.value })}
                  style={{ ...inputCls, fontWeight: 700, fontSize: '0.96rem' }}
                />
              </div>

              <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                {isTwoCol && (
                  <button
                    type="button"
                    onClick={() => handleToggleColumnSlot(activeSection.id)}
                    style={{ padding: '7px 10px', borderRadius: '8px', background: 'var(--glass-pill)', border: '1px solid var(--border)', color: 'var(--text-1)', fontSize: '0.76rem', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                  >
                    <Columns size={13} /> {activeSection.column_slot === 'sidebar' ? 'Sidebar Col' : 'Main Col'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleReorderSection(sections.findIndex((s) => s.id === activeSection.id), sections.findIndex((s) => s.id === activeSection.id) - 1)}
                  title="Move Section Up"
                  style={{ padding: '7px', borderRadius: '8px', background: 'var(--glass-pill)', border: '1px solid var(--border)', color: 'var(--text-2)', cursor: 'pointer' }}
                >
                  <ArrowUp size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => handleReorderSection(sections.findIndex((s) => s.id === activeSection.id), sections.findIndex((s) => s.id === activeSection.id) + 1)}
                  title="Move Section Down"
                  style={{ padding: '7px', borderRadius: '8px', background: 'var(--glass-pill)', border: '1px solid var(--border)', color: 'var(--text-2)', cursor: 'pointer' }}
                >
                  <ArrowDown size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteSection(activeSection.id)}
                  title="Remove section from this resume"
                  style={{ padding: '7px', borderRadius: '8px', background: 'transparent', border: '1px solid rgba(248,113,113,0.35)', color: '#F87171', cursor: 'pointer' }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>

            {activeSection.section_type === 'summary' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <textarea
                  rows={5}
                  value={summaryText}
                  onChange={(e) => onUpdateSummary(e.target.value)}
                  placeholder="Write a crisp factual summary based on your degrees, engineering projects, and verified achievements..."
                  style={{ ...inputCls, resize: 'vertical', lineHeight: 1.5 }}
                />
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                  <span style={{ fontSize: '0.76rem', color: 'var(--text-3)' }}>
                    {summaryText.trim() ? summaryText.trim().split(/\s+/).length : 0} words • {summaryText.length} characters
                  </span>
                  <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                    <select value={aiTone} onChange={(e) => setAiTone(e.target.value)} style={{ ...inputCls, width: 'auto', padding: '6px 10px', fontSize: '0.78rem' }}>
                      <option value="professional">Tone: Professional</option>
                      <option value="concise">Tone: Concise</option>
                      <option value="technical">Tone: Technical</option>
                      <option value="achievement">Tone: Achievement</option>
                    </select>
                    <button
                      type="button"
                      disabled={aiBusy}
                      onClick={() => handleRequestAIAssist('summary', summaryText, aiTone)}
                      style={{
                        padding: '7px 12px', borderRadius: '9px', background: 'linear-gradient(135deg, #2E7D5B, #174D38)',
                        border: '1px solid var(--primary-hi)', color: '#fff', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer',
                        display: 'inline-flex', alignItems: 'center', gap: '5px',
                      }}
                    >
                      <Sparkles size={13} /> {aiBusy ? 'Polishing...' : 'AI Rewrite (Approval Required)'}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              /* Repeatable Entries List */
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {(activeSection.entries || []).map((entry, eIdx) => {
                  const c = entry.content || {}
                  const isOpen = expandedEntryId === entry.id || (activeSection.entries || []).length === 1
                  const label =
                    c.job_title || c.degree || c.name || c.title || c.category || c.language || `Entry ${eIdx + 1}`

                  return (
                    <div
                      key={entry.id}
                      style={{
                        background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: '12px',
                        padding: '10px 12px', opacity: entry.is_visible === false ? 0.55 : 1,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                        <button
                          type="button"
                          onClick={() => setExpandedEntryId(isOpen && (activeSection.entries || []).length > 1 ? null : entry.id)}
                          style={{ background: 'transparent', border: 'none', color: 'var(--text-1)', fontWeight: 600, fontSize: '0.86rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px', textAlign: 'left', flex: 1 }}
                        >
                          {isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                          <span>{label}</span>
                        </button>
                        <div style={{ display: 'flex', gap: '4px' }}>
                          <button type="button" onClick={() => handleMoveEntry(activeSection, eIdx, -1)} title="Up" style={{ background: 'transparent', border: 'none', color: 'var(--text-3)', cursor: 'pointer' }}><ArrowUp size={13} /></button>
                          <button type="button" onClick={() => handleMoveEntry(activeSection, eIdx, 1)} title="Down" style={{ background: 'transparent', border: 'none', color: 'var(--text-3)', cursor: 'pointer' }}><ArrowDown size={13} /></button>
                          <button type="button" onClick={() => handlePatchEntry(activeSection, entry.id, {}, { is_visible: entry.is_visible === false })} title="Show/Hide" style={{ background: 'transparent', border: 'none', color: 'var(--text-3)', cursor: 'pointer' }}>
                            {entry.is_visible === false ? <EyeOff size={13} /> : <Eye size={13} />}
                          </button>
                          <button type="button" onClick={() => handleDuplicateEntry(activeSection, entry)} title="Duplicate" style={{ background: 'transparent', border: 'none', color: 'var(--text-3)', cursor: 'pointer' }}><Copy size={13} /></button>
                          <button type="button" onClick={() => handleDeleteEntry(activeSection, entry.id)} title="Delete" style={{ background: 'transparent', border: 'none', color: '#F87171', cursor: 'pointer' }}><Trash2 size={13} /></button>
                        </div>
                      </div>

                      {isOpen && (
                        <div style={{ marginTop: '10px', paddingTop: '10px', borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                          {activeSection.section_type === 'skills' ? (
                            <>
                              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                                <div>
                                  <label style={{ fontSize: '0.72rem', color: 'var(--text-3)' }}>Skill Group Category</label>
                                  <input value={c.category || ''} onChange={(e) => handlePatchEntry(activeSection, entry.id, { category: e.target.value })} placeholder="e.g. Languages / ML Frameworks" style={inputCls} />
                                </div>
                                <div>
                                  <label style={{ fontSize: '0.72rem', color: 'var(--text-3)' }}>Optional Evidence Tier / Level</label>
                                  <input value={c.level || ''} onChange={(e) => handlePatchEntry(activeSection, entry.id, { level: e.target.value })} placeholder="Leave blank unless evidenced" style={inputCls} />
                                </div>
                              </div>
                              <div>
                                <label style={{ fontSize: '0.72rem', color: 'var(--text-3)' }}>Skills (comma-separated)</label>
                                <input
                                  value={(c.items || []).join(', ')}
                                  onChange={(e) => handlePatchEntry(activeSection, entry.id, { items: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })}
                                  placeholder="Python, TypeScript, FastAPI, PostgreSQL"
                                  style={inputCls}
                                />
                              </div>
                            </>
                          ) : activeSection.section_type === 'languages' ? (
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                              <input value={c.language || ''} onChange={(e) => handlePatchEntry(activeSection, entry.id, { language: e.target.value })} placeholder="Language (e.g. English)" style={inputCls} />
                              <input value={c.proficiency || ''} onChange={(e) => handlePatchEntry(activeSection, entry.id, { proficiency: e.target.value })} placeholder="Proficiency (e.g. Native / C1)" style={inputCls} />
                            </div>
                          ) : activeSection.section_type === 'education' ? (
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                              <input value={c.degree || ''} onChange={(e) => handlePatchEntry(activeSection, entry.id, { degree: e.target.value })} placeholder="Degree / Programme" style={inputCls} />
                              <input value={c.institution || ''} onChange={(e) => handlePatchEntry(activeSection, entry.id, { institution: e.target.value })} placeholder="University / Institution" style={inputCls} />
                              <input value={c.start_date || ''} onChange={(e) => handlePatchEntry(activeSection, entry.id, { start_date: e.target.value })} placeholder="Start Date" style={inputCls} />
                              <input value={c.end_date || ''} onChange={(e) => handlePatchEntry(activeSection, entry.id, { end_date: e.target.value })} placeholder="End Date / Graduation" style={inputCls} />
                              <input value={c.cgpa || ''} onChange={(e) => handlePatchEntry(activeSection, entry.id, { cgpa: e.target.value })} placeholder="CGPA / Percentage" style={inputCls} />
                              <input value={c.location || ''} onChange={(e) => handlePatchEntry(activeSection, entry.id, { location: e.target.value })} placeholder="Location" style={inputCls} />
                              <input value={c.coursework || ''} onChange={(e) => handlePatchEntry(activeSection, entry.id, { coursework: e.target.value })} placeholder="Relevant Coursework" style={{ ...inputCls, gridColumn: '1 / -1' }} />
                            </div>
                          ) : activeSection.section_type === 'certifications' ? (
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                              <input value={c.name || ''} onChange={(e) => handlePatchEntry(activeSection, entry.id, { name: e.target.value })} placeholder="Certificate Title" style={inputCls} />
                              <input value={c.issuer || ''} onChange={(e) => handlePatchEntry(activeSection, entry.id, { issuer: e.target.value })} placeholder="Issuing Organization" style={inputCls} />
                              <input value={c.issue_date || ''} onChange={(e) => handlePatchEntry(activeSection, entry.id, { issue_date: e.target.value })} placeholder="Issue Date" style={inputCls} />
                              <input value={c.credential_id || ''} onChange={(e) => handlePatchEntry(activeSection, entry.id, { credential_id: e.target.value })} placeholder="Credential ID" style={inputCls} />
                              <input value={c.credential_url || ''} onChange={(e) => handlePatchEntry(activeSection, entry.id, { credential_url: e.target.value })} placeholder="Credential URL" style={{ ...inputCls, gridColumn: '1 / -1' }} />
                            </div>
                          ) : activeSection.section_type === 'projects' ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                                <input value={c.name || ''} onChange={(e) => handlePatchEntry(activeSection, entry.id, { name: e.target.value })} placeholder="Project Name" style={inputCls} />
                                <input value={c.role || ''} onChange={(e) => handlePatchEntry(activeSection, entry.id, { role: e.target.value })} placeholder="Role (e.g. ML Engineer)" style={inputCls} />
                                <input value={c.start_date || ''} onChange={(e) => handlePatchEntry(activeSection, entry.id, { start_date: e.target.value })} placeholder="Start Date" style={inputCls} />
                                <input value={c.end_date || ''} onChange={(e) => handlePatchEntry(activeSection, entry.id, { end_date: e.target.value })} placeholder="End Date" style={inputCls} />
                                <input value={c.github_url || ''} onChange={(e) => handlePatchEntry(activeSection, entry.id, { github_url: e.target.value })} placeholder="GitHub / Live URL" style={inputCls} />
                                <input
                                  value={(c.technologies || []).join(', ')}
                                  onChange={(e) => handlePatchEntry(activeSection, entry.id, { technologies: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })}
                                  placeholder="Technologies (comma-separated)"
                                  style={inputCls}
                                />
                              </div>
                              <textarea
                                rows={2}
                                value={c.description || ''}
                                onChange={(e) => handlePatchEntry(activeSection, entry.id, { description: e.target.value })}
                                placeholder="Concise factual project summary"
                                style={inputCls}
                              />
                            </div>
                          ) : (
                            /* Work Experience, Internships, Research, Awards, Custom */
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                                <input
                                  value={c.job_title ?? c.title ?? ''}
                                  onChange={(e) => handlePatchEntry(activeSection, entry.id, 'job_title' in c ? { job_title: e.target.value } : { title: e.target.value })}
                                  placeholder="Role / Entry Title"
                                  style={inputCls}
                                />
                                <input
                                  value={c.company ?? c.issuer ?? ''}
                                  onChange={(e) => handlePatchEntry(activeSection, entry.id, 'company' in c ? { company: e.target.value } : { issuer: e.target.value })}
                                  placeholder="Company / Organization"
                                  style={inputCls}
                                />
                                <input value={c.start_date || ''} onChange={(e) => handlePatchEntry(activeSection, entry.id, { start_date: e.target.value })} placeholder="Start Date" style={inputCls} />
                                <input value={c.end_date ?? c.date ?? ''} onChange={(e) => handlePatchEntry(activeSection, entry.id, { end_date: e.target.value })} placeholder="End Date" style={inputCls} />
                                <input value={c.location || ''} onChange={(e) => handlePatchEntry(activeSection, entry.id, { location: e.target.value })} placeholder="Location" style={inputCls} />
                                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.78rem', color: 'var(--text-2)' }}>
                                  <input type="checkbox" checked={Boolean(c.currently_working)} onChange={(e) => handlePatchEntry(activeSection, entry.id, { currently_working: e.target.checked })} />
                                  Currently Working Here
                                </label>
                              </div>
                            </div>
                          )}

                          {/* Achievement Bullets Editor (shared for Exp/Projects/Custom) */}
                          {['experience', 'internships', 'projects', 'research', 'leadership', 'volunteer', 'awards', 'achievements', 'custom'].includes(activeSection.section_type) && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', marginTop: '4px' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <span style={{ fontSize: '0.74rem', color: 'var(--text-3)' }}>Achievement Bullets</span>
                                <button
                                  type="button"
                                  onClick={() => handlePatchEntry(activeSection, entry.id, { bullets: [...(c.bullets || []), ''] })}
                                  style={{ background: 'transparent', border: 'none', color: 'var(--primary-hi)', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer' }}
                                >
                                  + Add Bullet
                                </button>
                              </div>
                              {(c.bullets || []).map((bul, bIdx) => (
                                <div key={bIdx} style={{ display: 'flex', gap: '5px', alignItems: 'center' }}>
                                  <input
                                    value={bul}
                                    onChange={(e) => {
                                      const next = [...(c.bullets || [])]
                                      next[bIdx] = e.target.value
                                      handlePatchEntry(activeSection, entry.id, { bullets: next })
                                    }}
                                    placeholder="Describe measurable work accomplished..."
                                    style={inputCls}
                                  />
                                  <button
                                    type="button"
                                    title="Polish Bullet with AI"
                                    onClick={() => handleRequestAIAssist({ secId: activeSection.id, entId: entry.id, bulletIdx: bIdx }, bul, 'bullet')}
                                    style={{ padding: '7px', borderRadius: '8px', background: 'rgba(94,190,151,0.14)', border: '1px solid var(--border-strong)', color: 'var(--primary-hi)', cursor: 'pointer' }}
                                  >
                                    <Sparkles size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handlePatchEntry(activeSection, entry.id, { bullets: (c.bullets || []).filter((_, j) => j !== bIdx) })}
                                    style={{ padding: '7px', borderRadius: '8px', background: 'transparent', border: '1px solid var(--border)', color: '#F87171', cursor: 'pointer' }}
                                  >
                                    <X size={13} />
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}

                <button
                  type="button"
                  onClick={() => handleAddEntry(activeSection)}
                  style={{
                    padding: '9px 14px', borderRadius: '10px', cursor: 'pointer',
                    background: 'var(--glass-pill)', border: '1px solid var(--border-strong)',
                    color: 'var(--primary-hi)', fontWeight: 600, fontSize: '0.82rem',
                    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
                  }}
                >
                  <Plus size={15} /> Add {activeSection.heading} Entry
                </button>
              </div>
            )}
          </>
        ) : null}

        {/* Explicit AI Diff Approval Card */}
        {aiDiff && (
          <div style={{ background: 'var(--ai-soft)', border: '1px solid color-mix(in srgb, var(--lavender) 65%, var(--border-strong))', borderRadius: '14px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div style={{ fontWeight: 700, fontSize: '0.84rem', color: 'var(--ai)', display: 'flex', justifyContent: 'space-between' }}>
              <span>AI Suggested Improvement (Review Required)</span>
              <button type="button" onClick={() => setAiDiff(null)} style={{ background: 'transparent', border: 'none', color: 'var(--text-2)', cursor: 'pointer' }}><X size={14} /></button>
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-3)' }}><strong>Original:</strong> {aiDiff.original}</div>
            <textarea
              rows={3}
              value={aiDiff.suggested}
              onChange={(e) => setAiDiff((d) => ({ ...d, suggested: e.target.value }))}
              style={{ ...inputCls, borderColor: 'var(--primary-hi)' }}
            />
            {aiDiff.notes?.length > 0 && (
              <div style={{ fontSize: '0.74rem', color: 'var(--text-2)' }}>{aiDiff.notes.join(' • ')}</div>
            )}
            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
              <button type="button" onClick={() => setAiDiff(null)} style={{ padding: '6px 12px', borderRadius: '8px', background: 'transparent', border: '1px solid var(--border)', color: 'var(--text-2)', cursor: 'pointer', fontSize: '0.78rem' }}>Reject</button>
              <button type="button" onClick={handleAcceptAIDiff} style={{ padding: '6px 14px', borderRadius: '8px', background: 'var(--primary)', border: '1px solid var(--primary-hi)', color: '#fff', fontWeight: 600, cursor: 'pointer', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                <Check size={13} /> Accept Suggestion
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
