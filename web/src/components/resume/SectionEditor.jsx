/**
 * CertiNexus AI — FlowCV-Inspired Expandable Content Editor
 * Mirrors the exact FlowCV Content workflow:
 *  - Compact expandable Personal Information card with photo avatar & field visibility toggles
 *  - Draggable, expandable vertical Section Accordion Cards (all 14+ standard + Custom sections)
 *  - Drag/duplicate/reorder/hide/rename controls + per-section Writing Tips & Action Verbs drawer
 *  - AI Summary & Bullet improvement with mandatory Before/After user approval
 *  - Prominent "+ Add Content" modal + "Import from CertiNexus Portfolio" cherry-picker
 */

import { useState } from 'react'
import {
  User, FileText, Briefcase, GraduationCap, Code2, Wrench, Award, Plus,
  Eye, EyeOff, ArrowUp, ArrowDown, Copy, Trash2, ChevronDown, ChevronRight,
  Sparkles, Columns, GripVertical, Check, X, Globe, Mail, Phone,
  MapPin, BookOpen, Database, Camera
} from 'lucide-react'
import { ADDITIONAL_SECTION_TYPES, createEmptyEntry, makeClientUuid } from './resumeConstants.js'
import { ActionWordsModal, ContextualWritingTipsBar, PortfolioEvidenceImportModal } from './WritingAssistanceDrawer.jsx'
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
  achievements: Sparkles,
  awards: Award,
  publications: BookOpen,
  volunteer: User,
  research: BookOpen,
}

const inputCls = {
  width: '100%',
  padding: '8px 10px',
  borderRadius: '9px',
  background: 'var(--bg)',
  border: '1px solid var(--border)',
  color: 'var(--text-1)',
  fontSize: '0.82rem',
  outline: 'none',
}

export default function SectionEditor({
  resume,
  onUpdatePersonal,
  onUpdateSummary,
  onUpdateSections,
}) {
  const [expandedSectionId, setExpandedSectionId] = useState(null) // 'personal' | section.id | null
  const [expandedEntryId, setExpandedEntryId] = useState(null)
  const [showAddContentModal, setShowAddContentModal] = useState(false)
  const [showPortfolioImport, setShowPortfolioImport] = useState(false)
  const [actionModalTarget, setActionModalTarget] = useState(null) // null | { kind: 'summary' | 'bullet', secId?, entId?, bulletIdx? }
  const [dragSecIdx, setDragSecIdx] = useState(null)
  const [dragEntryInfo, setDragEntryInfo] = useState(null)

  const [aiTone, setAiTone] = useState('professional')
  const [aiBusy, setAiBusy] = useState(false)
  const [aiDiff, setAiDiff] = useState(null)

  const personal = resume?.personal || {}
  const summaryText = resume?.summary_text || ''
  const sections = [...(resume?.sections || [])].sort((a, b) => (a.display_order || 0) - (b.display_order || 0))
  const isMultiCol = (resume?.design?.layout_mode || 'one_column') !== 'one_column'

  const handleReorderSection = (fromIdx, toIdx) => {
    if (toIdx < 0 || toIdx >= sections.length || fromIdx === toIdx) return
    const next = [...sections]
    const [moved] = next.splice(fromIdx, 1)
    next.splice(toIdx, 0, moved)
    onUpdateSections(next.map((s, i) => ({ ...s, display_order: i })))
  }

  const handleAddSection = (tplType) => {
    const newSec = {
      id: makeClientUuid(),
      section_type: tplType.type,
      heading: tplType.defaultHeading,
      column_slot: isMultiCol ? (tplType.slot || 'main') : 'main',
      display_order: sections.length,
      is_visible: true,
      settings: { show_dates: true, show_location: true },
      entries: tplType.type === 'summary' ? [] : [createEmptyEntry(tplType.type)],
    }
    onUpdateSections([...sections, newSec])
    setExpandedSectionId(newSec.id)
    if (newSec.entries[0]) setExpandedEntryId(newSec.entries[0].id)
    setShowAddContentModal(false)
    toast.success(`Added "${tplType.label}" section`)
  }

  const patchSection = (secId, patch) => {
    onUpdateSections(sections.map((s) => (s.id === secId ? { ...s, ...patch } : s)))
  }

  const handleAddEntry = (sec) => {
    const newEnt = createEmptyEntry(sec.section_type)
    newEnt.display_order = (sec.entries || []).length
    patchSection(sec.id, { entries: [...(sec.entries || []), newEnt], is_visible: true })
    setExpandedEntryId(newEnt.id)
  }

  const handlePatchEntry = (sec, entryId, contentPatch) => {
    const nextEntries = (sec.entries || []).map((e) => (e.id === entryId ? { ...e, content: { ...(e.content || {}), ...contentPatch } } : e))
    patchSection(sec.id, { entries: nextEntries })
  }

  const handleToggleEntryVisible = (sec, entryId) => {
    const nextEntries = (sec.entries || []).map((e) => (e.id === entryId ? { ...e, is_visible: !e.is_visible } : e))
    patchSection(sec.id, { entries: nextEntries })
  }

  const handleDeleteEntry = (sec, entryId) => {
    patchSection(sec.id, { entries: (sec.entries || []).filter((e) => e.id !== entryId) })
  }

  const handleDuplicateEntry = (sec, entry) => {
    const copyEnt = { ...JSON.parse(JSON.stringify(entry)), id: makeClientUuid(), display_order: (sec.entries || []).length }
    patchSection(sec.id, { entries: [...(sec.entries || []), copyEnt] })
    setExpandedEntryId(copyEnt.id)
  }

  const handleMoveEntry = (sec, fromIdx, toIdx) => {
    const arr = [...(sec.entries || [])]
    if (toIdx < 0 || toIdx >= arr.length || fromIdx === toIdx) return
    const [mv] = arr.splice(fromIdx, 1)
    arr.splice(toIdx, 0, mv)
    patchSection(sec.id, { entries: arr.map((e, i) => ({ ...e, display_order: i })) })
  }

  const handlePhotoUpload = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 2 * 1024 * 1024) {
      toast.error('Please upload an image under 2 MB')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      onUpdatePersonal({ ...personal, photo_url: reader.result, show_photo: true })
      toast.success('Profile photo updated')
    }
    reader.readAsDataURL(file)
  }

  const handleRequestAIAssist = async (target, text, mode) => {
    if (!text?.trim()) {
      toast.error('Add some draft text first before requesting AI polishing.')
      return
    }
    setAiBusy(true)
    try {
      const res = await api.aiAssistResumeText({ text, mode, target_role: resume?.target_role || 'Software Developer', tone: aiTone })
      setAiDiff({ target, original: text, suggested: res?.suggested || res?.suggested_text || text, notes: res?.notes || [] })
    } catch (err) {
      toast.error(err?.message || 'AI writing assist unavailable')
    } finally {
      setAiBusy(false)
    }
  }

  const handleAcceptAIDiff = () => {
    if (!aiDiff) return
    if (aiDiff.target === 'summary') {
      onUpdateSummary(aiDiff.suggested)
    } else if (aiDiff.target?.secId) {
      const sec = sections.find((s) => s.id === aiDiff.target.secId)
      const ent = sec?.entries?.find((e) => e.id === aiDiff.target.entId)
      if (sec && ent) {
        const nextBullets = [...(ent.content?.bullets || [])]
        nextBullets[aiDiff.target.bulletIdx] = aiDiff.suggested
        handlePatchEntry(sec, ent.id, { bullets: nextBullets })
      }
    }
    setAiDiff(null)
    toast.success('Applied approved edit')
  }

  const handleInsertActionVerb = (verb) => {
    if (!actionModalTarget) return
    if (actionModalTarget.kind === 'summary') {
      onUpdateSummary(summaryText ? `${summaryText.trimEnd()} ${verb} ` : `${verb} `)
    } else {
      const sec = sections.find((s) => s.id === actionModalTarget.secId)
      const ent = sec?.entries?.find((e) => e.id === actionModalTarget.entId)
      if (sec && ent) {
        const nextBullets = [...(ent.content?.bullets || [])]
        const cur = nextBullets[actionModalTarget.bulletIdx] || ''
        nextBullets[actionModalTarget.bulletIdx] = cur ? `${verb} ${cur}` : `${verb} `
        handlePatchEntry(sec, ent.id, { bullets: nextBullets })
      }
    }
  }

  const wordCount = summaryText.trim() ? summaryText.trim().split(/\s+/).length : 0

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      {/* TOP CARD: Personal Information Summary + Photo Button (FlowCV style) */}
      <div style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: '14px', overflow: 'hidden' }}>
        <div
          onClick={() => setExpandedSectionId(expandedSectionId === 'personal' ? null : 'personal')}
          style={{ padding: '14px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', cursor: 'pointer' }}
        >
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontSize: '0.96rem', fontWeight: 800, color: 'var(--text-1)', display: 'flex', alignItems: 'center', gap: '7px' }}>
              <User size={15} style={{ color: 'var(--primary-hi)' }} />
              <span>{personal.full_name || 'Personal Details'}</span>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 14px', marginTop: '6px', fontSize: '0.76rem', color: 'var(--text-2)' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}><Mail size={12} /> {personal.email || 'Email'}</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}><Phone size={12} /> {personal.phone || 'Phone'}</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}><MapPin size={12} /> {personal.city || 'Location'}</span>
            </div>
          </div>

          <label
            title="Upload Profile Photo"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '48px',
              height: '48px',
              borderRadius: '50%',
              background: 'var(--surface-glass)',
              border: '1.5px dashed var(--border-strong)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              overflow: 'hidden',
              cursor: 'pointer',
              flexShrink: 0,
              color: 'var(--text-3)',
            }}
          >
            {personal.photo_url ? (
              <img src={personal.photo_url} alt="Avatar" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : (
              <Camera size={18} />
            )}
            <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handlePhotoUpload} style={{ display: 'none' }} />
          </label>
        </div>

        {expandedSectionId === 'personal' && (
          <div style={{ padding: '0 16px 16px', borderTop: '1px solid var(--border)', paddingTop: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <ContextualWritingTipsBar sectionType="personal" />
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: '8px' }}>
              {[
                ['full_name', 'Full Name'],
                ['professional_title', 'Job / Professional Title'],
                ['email', 'Email Address'],
                ['phone', 'Phone Number'],
                ['address', 'Street Address (optional)'],
                ['city', 'City'],
                ['state', 'State'],
                ['country', 'Country'],
                ['linkedin', 'LinkedIn URL'],
                ['github', 'GitHub URL'],
                ['portfolio_url', 'CertiNexus Portfolio'],
                ['website', 'Personal Website'],
              ].map(([key, label]) => (
                <div key={key}>
                  <label style={{ display: 'block', fontSize: '0.7rem', color: 'var(--text-3)', marginBottom: '3px', fontWeight: 600 }}>{label}</label>
                  <input value={personal[key] || ''} onChange={(e) => onUpdatePersonal({ ...personal, [key]: e.target.value })} style={inputCls} />
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', fontSize: '0.75rem', color: 'var(--text-2)', paddingTop: '4px' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}><input type="checkbox" checked={personal.show_contact !== false} onChange={(e) => onUpdatePersonal({ ...personal, show_contact: e.target.checked })} /> Contact Info</label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}><input type="checkbox" checked={personal.show_address !== false} onChange={(e) => onUpdatePersonal({ ...personal, show_address: e.target.checked })} /> Address</label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}><input type="checkbox" checked={Boolean(personal.show_photo)} onChange={(e) => onUpdatePersonal({ ...personal, show_photo: e.target.checked })} /> Show Photo</label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}><input type="checkbox" checked={Boolean(personal.hide_phone)} onChange={(e) => onUpdatePersonal({ ...personal, hide_phone: e.target.checked })} /> Hide Phone</label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}><input type="checkbox" checked={Boolean(personal.hide_email)} onChange={(e) => onUpdatePersonal({ ...personal, hide_email: e.target.checked })} /> Hide Email</label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}><input type="checkbox" checked={Boolean(personal.hide_location)} onChange={(e) => onUpdatePersonal({ ...personal, hide_location: e.target.checked })} /> Hide Location</label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}><input type="checkbox" checked={Boolean(personal.hide_linkedin)} onChange={(e) => onUpdatePersonal({ ...personal, hide_linkedin: e.target.checked })} /> Hide LinkedIn</label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}><input type="checkbox" checked={Boolean(personal.hide_github)} onChange={(e) => onUpdatePersonal({ ...personal, hide_github: e.target.checked })} /> Hide GitHub</label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}><input type="checkbox" checked={Boolean(personal.hide_website)} onChange={(e) => onUpdatePersonal({ ...personal, hide_website: e.target.checked })} /> Hide Website</label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}><input type="checkbox" checked={Boolean(personal.hide_portfolio)} onChange={(e) => onUpdatePersonal({ ...personal, hide_portfolio: e.target.checked })} /> Hide Portfolio</label>
            </div>

            {/* Additional Custom Links */}
            <div style={{ paddingTop: '6px', borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.73rem', fontWeight: 700, color: 'var(--text-2)' }}>Additional Links (Scholar, Kaggle, Dribbble, etc.)</span>
                <button
                  type="button"
                  onClick={() => onUpdatePersonal({ ...personal, extra_links: [...(personal.extra_links || []), { label: '', url: '' }] })}
                  style={{ background: 'none', border: 'none', color: 'var(--primary-hi)', fontSize: '0.74rem', fontWeight: 700, cursor: 'pointer' }}
                >
                  + Add Link
                </button>
              </div>
              {(personal.extra_links || []).map((ex, lIdx) => (
                <div key={lIdx} style={{ display: 'grid', gridTemplateColumns: '1fr 1.6fr auto', gap: '6px', alignItems: 'center' }}>
                  <input
                    value={ex.label || ''}
                    onChange={(e) => {
                      const next = [...(personal.extra_links || [])]
                      next[lIdx] = { ...next[lIdx], label: e.target.value }
                      onUpdatePersonal({ ...personal, extra_links: next })
                    }}
                    placeholder="Label (e.g., Kaggle)"
                    style={inputCls}
                  />
                  <input
                    value={ex.url || ''}
                    onChange={(e) => {
                      const next = [...(personal.extra_links || [])]
                      next[lIdx] = { ...next[lIdx], url: e.target.value }
                      onUpdatePersonal({ ...personal, extra_links: next })
                    }}
                    placeholder="https://..."
                    style={inputCls}
                  />
                  <button
                    type="button"
                    onClick={() => onUpdatePersonal({ ...personal, extra_links: (personal.extra_links || []).filter((_, i) => i !== lIdx) })}
                    style={{ padding: '6px', borderRadius: '8px', border: '1px solid var(--border)', background: 'none', color: '#F87171', cursor: 'pointer' }}
                  >
                    <X size={13} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* EXPANDABLE SECTION ACCORDION CARDS (Drag-and-drop reorderable) */}
      {sections.map((sec, idx) => {
        const Icon = SECTION_ICONS[sec.section_type] || FileText
        const isOpen = expandedSectionId === sec.id
        const isSummary = sec.section_type === 'summary'
        const entries = [...(sec.entries || [])].sort((a, b) => (a.display_order || 0) - (b.display_order || 0))
        const badgeCount = isSummary ? (summaryText.trim() ? '1' : '0') : String(entries.length)

        return (
          <div
            key={sec.id}
            draggable
            onDragStart={() => setDragSecIdx(idx)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => { if (dragSecIdx !== null) handleReorderSection(dragSecIdx, idx); setDragSecIdx(null) }}
            style={{
              background: 'var(--bg)',
              border: isOpen ? '1.5px solid var(--primary)' : '1px solid var(--border)',
              borderRadius: '14px',
              opacity: sec.is_visible === false ? 0.6 : 1,
              overflow: 'hidden',
            }}
          >
            {/* Card Header Row */}
            <div
              onClick={() => setExpandedSectionId(isOpen ? null : sec.id)}
              style={{ padding: '12px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', cursor: 'pointer' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '9px', minWidth: 0 }}>
                <GripVertical size={14} style={{ color: 'var(--text-3)', cursor: 'grab', flexShrink: 0 }} />
                <Icon size={15} style={{ color: 'var(--primary-hi)', flexShrink: 0 }} />
                <span style={{ fontWeight: 800, fontSize: '0.92rem', color: 'var(--text-1)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {sec.heading}
                </span>
                <span style={{ fontSize: '0.68rem', padding: '1px 7px', borderRadius: '999px', background: 'rgba(94, 190, 151, 0.14)', color: 'var(--primary-hi)', fontWeight: 700 }}>
                  {badgeCount}
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }} onClick={(e) => e.stopPropagation()}>
                <button type="button" onClick={() => patchSection(sec.id, { is_visible: !sec.is_visible })} title={sec.is_visible ? 'Hide section' : 'Show section'} style={{ padding: '4px', background: 'none', border: 'none', color: sec.is_visible ? 'var(--primary-hi)' : 'var(--text-3)', cursor: 'pointer' }}>
                  {sec.is_visible ? <Eye size={14} /> : <EyeOff size={14} />}
                </button>
                <button type="button" onClick={() => handleReorderSection(idx, idx - 1)} disabled={idx === 0} style={{ padding: '3px', background: 'none', border: 'none', color: 'var(--text-3)', opacity: idx === 0 ? 0.3 : 1, cursor: 'pointer' }}><ArrowUp size={13} /></button>
                <button type="button" onClick={() => handleReorderSection(idx, idx + 1)} disabled={idx === sections.length - 1} style={{ padding: '3px', background: 'none', border: 'none', color: 'var(--text-3)', opacity: idx === sections.length - 1 ? 0.3 : 1, cursor: 'pointer' }}><ArrowDown size={13} /></button>
                <button type="button" onClick={() => setExpandedSectionId(isOpen ? null : sec.id)} style={{ padding: '3px', background: 'none', border: 'none', color: 'var(--text-2)', cursor: 'pointer' }}>
                  {isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                </button>
              </div>
            </div>

            {/* Expanded Card Content */}
            {isOpen && (
              <div style={{ padding: '12px 14px 14px', borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '10px', background: 'var(--surface-glass)' }}>
                {/* Section Heading Rename, Column Slot & Manual Page Break */}
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                  <input
                    value={sec.heading || ''}
                    onChange={(e) => patchSection(sec.id, { heading: e.target.value })}
                    placeholder="Section heading"
                    style={{ ...inputCls, flex: '1 1 180px', fontWeight: 700 }}
                  />
                  {isMultiCol && (
                    <button
                      type="button"
                      onClick={() => patchSection(sec.id, { column_slot: sec.column_slot === 'sidebar' ? 'main' : 'sidebar' })}
                      style={{ padding: '7px 10px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--primary-hi)', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                    >
                      <Columns size={12} /> {sec.column_slot === 'sidebar' ? 'Sidebar' : 'Main'}
                    </button>
                  )}
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '0.73rem', color: 'var(--text-2)', cursor: 'pointer' }} title="Force this section onto a new page in Single-Column layout & PDF">
                    <input
                      type="checkbox"
                      checked={Boolean(sec.settings?.page_break_before)}
                      onChange={(e) => patchSection(sec.id, { settings: { ...(sec.settings || {}), page_break_before: e.target.checked } })}
                    />
                    Page Break Before
                  </label>
                </div>

                <ContextualWritingTipsBar sectionType={sec.section_type} />

                {isSummary ? (
                  <>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.74rem', color: 'var(--text-3)', flexWrap: 'wrap', gap: '6px' }}>
                      <span>{wordCount} words · {summaryText.length} chars</span>
                      <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap', alignItems: 'center' }}>
                        <button type="button" onClick={() => onUpdateSummary(`${summaryText}${summaryText ? ' ' : ''}**bold**`)} title="Insert bold formatting (**text**)" style={{ padding: '3px 7px', borderRadius: '6px', border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text-1)', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer' }}>B</button>
                        <button type="button" onClick={() => onUpdateSummary(`${summaryText}${summaryText ? ' ' : ''}*italic*`)} title="Insert italic formatting (*text*)" style={{ padding: '3px 7px', borderRadius: '6px', border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text-1)', fontSize: '0.72rem', fontStyle: 'italic', cursor: 'pointer' }}>I</button>
                        <button type="button" onClick={() => onUpdateSummary(`${summaryText}${summaryText ? ' ' : ''}[Portfolio](https://)`)} title="Insert link ([label](url))" style={{ padding: '3px 7px', borderRadius: '6px', border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text-1)', fontSize: '0.72rem', cursor: 'pointer' }}>Link</button>
                        <select value={aiTone} onChange={(e) => setAiTone(e.target.value)} style={{ padding: '4px 7px', borderRadius: '7px', border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text-1)', fontSize: '0.73rem' }}>
                          <option value="professional">Formal</option>
                          <option value="technical">Technical</option>
                          <option value="concise">Executive Concise</option>
                        </select>
                        <button type="button" onClick={() => setActionModalTarget({ kind: 'summary' })} style={{ padding: '4px 8px', borderRadius: '7px', border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text-1)', fontSize: '0.73rem', cursor: 'pointer' }}>
                          Action Verbs
                        </button>
                        {['grammar', 'shorten', 'expand', 'ats_optimize'].map((m) => (
                          <button key={m} type="button" disabled={aiBusy} onClick={() => handleRequestAIAssist('summary', summaryText, m)} style={{ padding: '4px 8px', borderRadius: '7px', border: '1px solid var(--border)', background: 'rgba(94,190,151,0.12)', color: 'var(--primary-hi)', fontSize: '0.72rem', fontWeight: 600, cursor: 'pointer' }}>
                            {m === 'ats_optimize' ? 'ATS Rewrite' : m.charAt(0).toUpperCase() + m.slice(1)}
                          </button>
                        ))}
                      </div>
                    </div>
                    <textarea
                      rows={4}
                      value={summaryText}
                      onChange={(e) => onUpdateSummary(e.target.value)}
                      placeholder="Concise career summary grounded in verified projects, internships, and academic focus (supports **bold**, *italic*, [links](url))..."
                      style={{ ...inputCls, lineHeight: 1.5 }}
                    />
                  </>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {entries.map((entry, eIdx) => {
                      const c = entry.content || {}
                      const isEntryOpen = expandedEntryId === entry.id
                      const label = c.job_title || c.degree || c.name || c.title || c.language || c.category || `Entry ${eIdx + 1}`

                      return (
                        <div
                          key={entry.id}
                          draggable
                          onDragStart={(ev) => { ev.stopPropagation(); setDragEntryInfo({ secId: sec.id, idx: eIdx }) }}
                          onDragOver={(ev) => ev.preventDefault()}
                          onDrop={(ev) => {
                            ev.stopPropagation()
                            if (dragEntryInfo && dragEntryInfo.secId === sec.id) {
                              handleMoveEntry(sec, dragEntryInfo.idx, eIdx)
                            }
                            setDragEntryInfo(null)
                          }}
                          style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: '11px', padding: '9px 11px', opacity: entry.is_visible === false ? 0.55 : 1 }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                            <button type="button" onClick={() => setExpandedEntryId(isEntryOpen ? null : entry.id)} style={{ flex: 1, minWidth: 0, textAlign: 'left', background: 'none', border: 'none', color: 'var(--text-1)', fontWeight: 700, fontSize: '0.82rem', display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', padding: 0 }}>
                              {isEntryOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                              <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</span>
                              {c.evidence_document_id && (
                                <span title="Imported from CertiNexus verified portfolio record" style={{ flexShrink: 0, fontSize: '0.65rem', padding: '1px 6px', borderRadius: '999px', background: 'rgba(94,190,151,0.16)', color: 'var(--primary-hi)', fontWeight: 700 }}>
                                  Evidence Linked
                                </span>
                              )}
                            </button>
                            <div style={{ display: 'flex', gap: '4px' }}>
                              <button type="button" onClick={() => handleMoveEntry(sec, eIdx, eIdx - 1)} disabled={eIdx === 0} style={{ background: 'none', border: 'none', color: 'var(--text-3)', opacity: eIdx === 0 ? 0.3 : 1, cursor: 'pointer' }}><ArrowUp size={12} /></button>
                              <button type="button" onClick={() => handleMoveEntry(sec, eIdx, eIdx + 1)} disabled={eIdx === entries.length - 1} style={{ background: 'none', border: 'none', color: 'var(--text-3)', opacity: eIdx === entries.length - 1 ? 0.3 : 1, cursor: 'pointer' }}><ArrowDown size={12} /></button>
                              <button type="button" onClick={() => handleToggleEntryVisible(sec, entry.id)} style={{ background: 'none', border: 'none', color: 'var(--text-3)', cursor: 'pointer' }}>
                                {entry.is_visible === false ? <EyeOff size={13} /> : <Eye size={13} />}
                              </button>
                              <button type="button" onClick={() => handleDuplicateEntry(sec, entry)} title="Duplicate" style={{ background: 'none', border: 'none', color: 'var(--text-3)', cursor: 'pointer' }}><Copy size={13} /></button>
                              <button type="button" onClick={() => handleDeleteEntry(sec, entry.id)} title="Delete" style={{ background: 'none', border: 'none', color: '#F87171', cursor: 'pointer' }}><Trash2 size={13} /></button>
                            </div>
                          </div>

                          {isEntryOpen && (
                            <div style={{ marginTop: '9px', paddingTop: '9px', borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '7px' }}>
                              {sec.section_type === 'skills' ? (
                                <>
                                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '7px' }}>
                                    <input value={c.category || ''} onChange={(e) => handlePatchEntry(sec, entry.id, { category: e.target.value })} placeholder="Category (e.g. AI / Machine Learning)" style={inputCls} />
                                    <input value={c.level || ''} onChange={(e) => handlePatchEntry(sec, entry.id, { level: e.target.value })} placeholder="Level (optional)" style={inputCls} />
                                  </div>
                                  <input
                                    value={(c.items || []).join(', ')}
                                    onChange={(e) => handlePatchEntry(sec, entry.id, { items: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })}
                                    placeholder="Python, TypeScript, FastAPI, Docker"
                                    style={inputCls}
                                  />
                                </>
                              ) : sec.section_type === 'languages' ? (
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '7px' }}>
                                  <input value={c.language || ''} onChange={(e) => handlePatchEntry(sec, entry.id, { language: e.target.value })} placeholder="Language" style={inputCls} />
                                  <input value={c.proficiency || ''} onChange={(e) => handlePatchEntry(sec, entry.id, { proficiency: e.target.value })} placeholder="Proficiency (e.g. Native / Fluent)" style={inputCls} />
                                </div>
                              ) : sec.section_type === 'education' ? (
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '7px' }}>
                                  <input value={c.degree || ''} onChange={(e) => handlePatchEntry(sec, entry.id, { degree: e.target.value })} placeholder="Degree" style={inputCls} />
                                  <input value={c.field_of_study || ''} onChange={(e) => handlePatchEntry(sec, entry.id, { field_of_study: e.target.value })} placeholder="Field of Study" style={inputCls} />
                                  <input value={c.institution || ''} onChange={(e) => handlePatchEntry(sec, entry.id, { institution: e.target.value })} placeholder="University / Institution" style={inputCls} />
                                  <input value={c.cgpa || ''} onChange={(e) => handlePatchEntry(sec, entry.id, { cgpa: e.target.value })} placeholder="CGPA / Grade" style={inputCls} />
                                  <input value={c.start_date || ''} onChange={(e) => handlePatchEntry(sec, entry.id, { start_date: e.target.value })} placeholder="Start Date" style={inputCls} />
                                  <input value={c.end_date || ''} onChange={(e) => handlePatchEntry(sec, entry.id, { end_date: e.target.value })} placeholder="End Date" style={inputCls} />
                                  <input value={c.coursework || ''} onChange={(e) => handlePatchEntry(sec, entry.id, { coursework: e.target.value })} placeholder="Relevant Coursework" style={{ ...inputCls, gridColumn: '1 / -1' }} />
                                  <input value={c.achievements || ''} onChange={(e) => handlePatchEntry(sec, entry.id, { achievements: e.target.value })} placeholder="Academic Honors (optional)" style={{ ...inputCls, gridColumn: '1 / -1' }} />
                                </div>
                              ) : sec.section_type === 'certifications' ? (
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '7px' }}>
                                  <input value={c.name || c.title || ''} onChange={(e) => handlePatchEntry(sec, entry.id, { name: e.target.value, title: e.target.value })} placeholder="Certificate Title" style={inputCls} />
                                  <input value={c.issuer || ''} onChange={(e) => handlePatchEntry(sec, entry.id, { issuer: e.target.value })} placeholder="Issuer" style={inputCls} />
                                  <input value={c.issue_date || ''} onChange={(e) => handlePatchEntry(sec, entry.id, { issue_date: e.target.value })} placeholder="Issue Date" style={inputCls} />
                                  <input value={c.credential_id || ''} onChange={(e) => handlePatchEntry(sec, entry.id, { credential_id: e.target.value })} placeholder="Credential ID" style={inputCls} />
                                  <input value={c.credential_url || ''} onChange={(e) => handlePatchEntry(sec, entry.id, { credential_url: e.target.value })} placeholder="Verification URL" style={{ ...inputCls, gridColumn: '1 / -1' }} />
                                </div>
                              ) : sec.section_type === 'projects' ? (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
                                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '7px' }}>
                                    <input value={c.name || ''} onChange={(e) => handlePatchEntry(sec, entry.id, { name: e.target.value })} placeholder="Project Name" style={inputCls} />
                                    <input value={c.subtitle || c.role || ''} onChange={(e) => handlePatchEntry(sec, entry.id, { subtitle: e.target.value, role: e.target.value })} placeholder="Subtitle / Role" style={inputCls} />
                                    <input value={c.start_date || ''} onChange={(e) => handlePatchEntry(sec, entry.id, { start_date: e.target.value })} placeholder="Start Date" style={inputCls} />
                                    <input value={c.end_date || ''} onChange={(e) => handlePatchEntry(sec, entry.id, { end_date: e.target.value })} placeholder="End Date" style={inputCls} />
                                    <input value={c.github_url || ''} onChange={(e) => handlePatchEntry(sec, entry.id, { github_url: e.target.value })} placeholder="GitHub / Live URL" style={inputCls} />
                                    <input value={(c.technologies || []).join(', ')} onChange={(e) => handlePatchEntry(sec, entry.id, { technologies: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })} placeholder="Tech Stack (comma-separated)" style={inputCls} />
                                  </div>
                                  <textarea rows={2} value={c.description || ''} onChange={(e) => handlePatchEntry(sec, entry.id, { description: e.target.value })} placeholder="Concise description" style={inputCls} />
                                </div>
                              ) : (
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '7px' }}>
                                  <input value={c.job_title ?? c.title ?? ''} onChange={(e) => handlePatchEntry(sec, entry.id, 'job_title' in c ? { job_title: e.target.value } : { title: e.target.value })} placeholder="Role / Title" style={inputCls} />
                                  <input value={c.company ?? c.organization ?? c.issuer ?? ''} onChange={(e) => handlePatchEntry(sec, entry.id, { company: e.target.value, organization: e.target.value })} placeholder="Organization" style={inputCls} />
                                  <input value={c.start_date || ''} onChange={(e) => handlePatchEntry(sec, entry.id, { start_date: e.target.value })} placeholder="Start Date" style={inputCls} />
                                  <input value={c.end_date ?? c.date ?? ''} onChange={(e) => handlePatchEntry(sec, entry.id, { end_date: e.target.value })} placeholder="End Date" style={inputCls} />
                                  <input value={c.location || ''} onChange={(e) => handlePatchEntry(sec, entry.id, { location: e.target.value })} placeholder="Location" style={inputCls} />
                                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.76rem', color: 'var(--text-2)' }}>
                                    <input type="checkbox" checked={Boolean(c.currently_working)} onChange={(e) => handlePatchEntry(sec, entry.id, { currently_working: e.target.checked })} />
                                    Currently active
                                  </label>
                                </div>
                              )}

                              {!['skills', 'languages'].includes(sec.section_type) && (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', marginTop: '3px' }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <span style={{ fontSize: '0.73rem', color: 'var(--text-3)', fontWeight: 600 }}>Bullet Points</span>
                                    <button type="button" onClick={() => handlePatchEntry(sec, entry.id, { bullets: [...(c.bullets || []), ''] })} style={{ background: 'none', border: 'none', color: 'var(--primary-hi)', fontSize: '0.74rem', fontWeight: 700, cursor: 'pointer' }}>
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
                                          handlePatchEntry(sec, entry.id, { bullets: next })
                                        }}
                                        placeholder="Action verb + what you engineered + verifiable result..."
                                        style={inputCls}
                                      />
                                      <button
                                        type="button"
                                        title="Insert Action Verb"
                                        onClick={() => setActionModalTarget({ kind: 'bullet', secId: sec.id, entId: entry.id, bulletIdx: bIdx })}
                                        style={{ padding: '6px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--surface-glass)', color: 'var(--text-2)', cursor: 'pointer' }}
                                      >
                                        <BookOpen size={13} />
                                      </button>
                                      <button
                                        type="button"
                                        title="Polish Bullet with AI"
                                        onClick={() => handleRequestAIAssist({ secId: sec.id, entId: entry.id, bulletIdx: bIdx }, bul, 'bullet')}
                                        style={{ padding: '6px', borderRadius: '8px', background: 'rgba(94,190,151,0.14)', border: '1px solid var(--border-strong)', color: 'var(--primary-hi)', cursor: 'pointer' }}
                                      >
                                        <Sparkles size={13} />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handlePatchEntry(sec, entry.id, { bullets: (c.bullets || []).filter((_, j) => j !== bIdx) })}
                                        style={{ padding: '6px', borderRadius: '8px', background: 'none', border: '1px solid var(--border)', color: '#F87171', cursor: 'pointer' }}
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
                      onClick={() => handleAddEntry(sec)}
                      style={{
                        padding: '8px 12px', borderRadius: '9px', cursor: 'pointer',
                        background: 'var(--bg)', border: '1px dashed var(--border-strong)',
                        color: 'var(--primary-hi)', fontWeight: 700, fontSize: '0.8rem',
                        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '5px',
                      }}
                    >
                      <Plus size={14} /> Add {sec.heading} Entry
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )
      })}

      {/* BOTTOM PRIMARY "+ Add Content" & "Import from CertiNexus" CTA (FlowCV Screenshot 1) */}
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', paddingTop: '6px' }}>
        <button
          type="button"
          onClick={() => setShowAddContentModal(true)}
          style={{
            flex: '1 1 200px',
            padding: '12px 18px',
            borderRadius: '999px',
            border: 'none',
            background: 'linear-gradient(135deg, #2E7D5B, #174D38)',
            color: '#FFFFFF',
            fontWeight: 800,
            fontSize: '0.9rem',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px',
            boxShadow: '0 10px 24px -10px rgba(23, 77, 56, 0.7)',
          }}
        >
          <Plus size={17} /> Add Content
        </button>

        <button
          type="button"
          onClick={() => setShowPortfolioImport(true)}
          style={{
            padding: '11px 16px',
            borderRadius: '999px',
            border: '1px solid var(--border-strong)',
            background: 'var(--bg)',
            color: 'var(--primary-hi)',
            fontWeight: 700,
            fontSize: '0.82rem',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
          }}
        >
          <Database size={14} /> Import from Portfolio
        </button>
      </div>

      {/* Explicit Before / After AI Diff Approval Card */}
      {aiDiff && (
        <div style={{ background: 'var(--ai-soft)', border: '1px solid color-mix(in srgb, var(--lavender) 65%, var(--border-strong))', borderRadius: '14px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div style={{ fontWeight: 700, fontSize: '0.84rem', color: 'var(--ai)', display: 'flex', justifyContent: 'space-between' }}>
            <span>AI Suggested Rewrite (Approval Required)</span>
            <button type="button" onClick={() => setAiDiff(null)} style={{ background: 'none', border: 'none', color: 'var(--text-2)', cursor: 'pointer' }}><X size={14} /></button>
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
            <button type="button" onClick={handleAcceptAIDiff} style={{ padding: '6px 14px', borderRadius: '8px', background: 'var(--primary)', border: 'none', color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              <Check size={13} /> Accept Suggestion
            </button>
          </div>
        </div>
      )}

      {/* "+ Add Content" Modal */}
      {showAddContentModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 150, background: 'rgba(6, 18, 14, 0.78)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }} onClick={() => setShowAddContentModal(false)}>
          <div onClick={(e) => e.stopPropagation()} style={{ background: 'var(--surface-glass)', backdropFilter: 'blur(24px)', border: '1px solid var(--border)', borderRadius: '18px', maxWidth: '640px', width: '100%', padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, color: 'var(--text-1)' }}>Add Section to Resume</h3>
              <button type="button" onClick={() => setShowAddContentModal(false)} style={{ background: 'none', border: 'none', color: 'var(--text-2)', cursor: 'pointer' }}><X size={18} /></button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(175px, 1fr))', gap: '9px' }}>
              {ADDITIONAL_SECTION_TYPES.map((st) => (
                <button
                  key={st.type}
                  type="button"
                  onClick={() => handleAddSection(st)}
                  style={{
                    padding: '11px 12px', borderRadius: '11px', border: '1px solid var(--border)', background: 'var(--bg)',
                    color: 'var(--text-1)', fontWeight: 700, fontSize: '0.82rem', cursor: 'pointer', textAlign: 'left',
                  }}
                >
                  + {st.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <ActionWordsModal
        open={Boolean(actionModalTarget)}
        onClose={() => setActionModalTarget(null)}
        onInsertWord={handleInsertActionVerb}
      />

      <PortfolioEvidenceImportModal
        open={showPortfolioImport}
        onClose={() => setShowPortfolioImport(false)}
        resume={resume}
        onUpdatePersonal={onUpdatePersonal}
        onUpdateSections={onUpdateSections}
      />
    </div>
  )
}
