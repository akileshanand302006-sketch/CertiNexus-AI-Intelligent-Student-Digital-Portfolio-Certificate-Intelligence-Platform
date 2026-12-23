/**
 * CertiNexus AI — FlowCV-Inspired Resume Studio
 * Complete modular career document platform:
 * Dashboard | Creation Modals | Split Live Editor | 12-Template Gallery |
 * Design Customization | Vector PDF/DOCX Export | AI & ATS | Versions & Settings | Cover Letters
 *
 * Strictly integrated with Supabase PostgreSQL + Supabase Storage below the existing navbar.
 */

import { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import {
  Undo2, Redo2, Download, FileText, LayoutTemplate, Sparkles,
  History, CheckCircle2, Loader2, AlertTriangle, Maximize2, X,
  ZoomIn, ZoomOut, ChevronLeft, ChevronRight, BookmarkCheck, Mail, Eye,
  LayoutGrid, Wrench, MoreVertical, Plus, Minus
} from 'lucide-react'
import toast from 'react-hot-toast'
import { api } from '../lib/api.js'
import { useAuth } from '../lib/auth.jsx'
import { useWorkspaceReadable } from '../components/chat/workspaceContext.jsx'
import { validateResumeLayout } from '../components/resume/resumeConstants.js'
import ResumeDashboard from '../components/resume/ResumeDashboard.jsx'
import {
  StartFromScratchModal,
  ImportResumeModal,
  PortfolioBuilderModal,
} from '../components/resume/CreationModals.jsx'
import TemplateGallery from '../components/resume/TemplateGallery.jsx'
import SectionEditor from '../components/resume/SectionEditor.jsx'
import DesignPanel from '../components/resume/DesignPanel.jsx'
import AIAssistantAndATSPanel from '../components/resume/AIAssistantAndATSPanel.jsx'
import VersionAndSettingsPanel from '../components/resume/VersionAndSettingsPanel.jsx'
import CoverLetterStudio from '../components/resume/CoverLetterStudio.jsx'
import ResumeDocumentPreview from '../components/resume/ResumeDocumentPreview.jsx'

const BASE_DRAFT_PREFIX = 'certinexus_resume_draft_'

function cloneState(obj) {
  return JSON.parse(JSON.stringify(obj))
}

export default function ResumeBuilder() {
  const { user } = useAuth()
  const DRAFT_PREFIX = `${BASE_DRAFT_PREFIX}${user?.id || 'anon'}_`
  const [view, setView] = useState('dashboard') // 'dashboard' | 'editor' | 'templates' | 'cover_letters'
  const [resumes, setResumes] = useState([])
  const [templates, setTemplates] = useState([])
  const [coverLetters, setCoverLetters] = useState([])
  const [loading, setLoading] = useState(true)

  const [modal, setModal] = useState(null) // null | { type: 'scratch' | 'import' | 'portfolio', templateId?: string }
  const [activeResume, setActiveResume] = useState(null)
  const [editorTab, setEditorTab] = useState('content') // 'content' | 'design' | 'ai' | 'versions'
  const [mobilePane, setMobilePane] = useState('editor') // 'editor' | 'preview'

  const resumeReadable = useMemo(
    () => ({
      module: 'resume',
      label: activeResume?.title ? `Resume: ${activeResume.title}` : 'Resume Studio',
      selected_resume_id: activeResume?.id || '',
      filters: { view, editorTab },
    }),
    [activeResume?.id, activeResume?.title, view, editorTab],
  )
  useWorkspaceReadable('activeModule', resumeReadable)

  // Undo / Redo stacks
  const [past, setPast] = useState([])
  const [future, setFuture] = useState([])

  // Autosave status
  const [saveState, setSaveState] = useState('saved') // 'saved' | 'saving' | 'unsaved' | 'error'
  const saveTimerRef = useRef(null)
  const lastSavedJsonRef = useRef('')

  // Preview controls
  const [zoomMode, setZoomMode] = useState('fit') // number or 'fit'
  const [fitScale, setFitScale] = useState(0.76)
  const [activePage, setActivePage] = useState(1)
  const [computedPages, setComputedPages] = useState(1)
  const [fullscreenPreview, setFullscreenPreview] = useState(false)
  const [savingPortfolio, setSavingPortfolio] = useState(false)
  const [exportBusy, setExportBusy] = useState(false)
  const previewWrapRef = useRef(null)
  const [moreMenuOpen, setMoreMenuOpen] = useState(false)
  const [undoTplName, setUndoTplName] = useState(null)

  // Local recovery banner
  const [recoverableDraft, setRecoverableDraft] = useState(null)

  const loadStudioData = useCallback(async () => {
    try {
      const [tplRes, resList, clList] = await Promise.all([
        api.getResumeTemplates(),
        api.listResumes(),
        api.listCoverLetters().catch(() => ({ cover_letters: [] })),
      ])
      setTemplates(tplRes?.templates || [])
      setResumes(resList?.resumes || [])
      setCoverLetters(clList?.cover_letters || [])
    } catch (err) {
      toast.error(err.message || 'Could not load Resume Studio data')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let mounted = true
    ;(async () => {
      try {
        const [tplRes, resList, clList] = await Promise.all([
          api.getResumeTemplates(),
          api.listResumes(),
          api.listCoverLetters().catch(() => ({ cover_letters: [] })),
        ])
        if (!mounted) return
        setTemplates(tplRes?.templates || [])
        setResumes(resList?.resumes || [])
        setCoverLetters(clList?.cover_letters || [])
      } catch (err) {
        if (mounted) toast.error(err.message || 'Could not load Resume Studio data')
      } finally {
        if (mounted) setLoading(false)
      }
    })()
    return () => { mounted = false }
  }, [])

  // Compute responsive Fit zoom from right preview container width
  useEffect(() => {
    if (!previewWrapRef.current) return
    const updateFit = () => {
      if (!previewWrapRef.current) return
      const avail = previewWrapRef.current.clientWidth - 54
      const paperW = (activeResume?.page_size === 'Letter' || activeResume?.page_size === 'Legal') ? 816 : 794
      const ratio = Math.max(0.42, Math.min(1.05, avail / paperW))
      setFitScale(Number(ratio.toFixed(2)))
    }
    updateFit()
    const obs = new ResizeObserver(updateFit)
    obs.observe(previewWrapRef.current)
    return () => obs.disconnect()
  }, [activeResume?.page_size, view, mobilePane])

  const effectiveZoom = zoomMode === 'fit' ? fitScale : Number(zoomMode)

  const flushSaveToBackend = useCallback(async (doc) => {
    if (!doc?.id) return
    setSaveState('saving')
    try {
      const payload = {
        title: doc.title,
        target_role: doc.target_role,
        template_id: doc.template_id,
        language: doc.language,
        region: doc.region,
        page_size: doc.page_size,
        is_master: doc.is_master,
        personal: doc.personal,
        summary_text: doc.summary_text,
        sections: doc.sections,
        design: doc.design,
        settings: doc.settings,
      }
      const saved = await api.updateResume(doc.id, payload)
      lastSavedJsonRef.current = JSON.stringify(payload)
      try {
        localStorage.removeItem(`${DRAFT_PREFIX}${doc.id}`)
      } catch {
        // ignore storage quota
      }
      setSaveState('saved')
      setResumes((prev) => prev.map((r) => (r.id === saved.id ? saved : r)))
      setActiveResume((cur) => (cur && cur.id === saved.id ? { ...cur, status: saved.status, page_count: saved.page_count, updated_at: saved.updated_at } : cur))
    } catch {
      setSaveState('error')
    }
  }, [])

  const applyResumeChange = useCallback((updater, { recordHistory = true } = {}) => {
    setActiveResume((prev) => {
      if (!prev) return prev
      const next = typeof updater === 'function' ? updater(prev) : updater
      if (recordHistory) {
        setPast((h) => [...h.slice(-39), cloneState(prev)])
        setFuture([])
      }
      setSaveState('unsaved')
      try {
        localStorage.setItem(
          `${DRAFT_PREFIX}${next.id}`,
          JSON.stringify({ savedAt: Date.now(), data: next })
        )
      } catch {
        // ignore quota errors
      }
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
      saveTimerRef.current = setTimeout(() => {
        flushSaveToBackend(next)
      }, 1100)
      return next
    })
  }, [flushSaveToBackend])

  // Clear pending debounce timer on unmount
  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    }
  }, [])

  const handleUndo = useCallback(() => {
    setPast((h) => {
      if (h.length === 0 || !activeResume) return h
      const previous = h[h.length - 1]
      setFuture((f) => [cloneState(activeResume), ...f.slice(0, 39)])
      setActiveResume(previous)
      setSaveState('unsaved')
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
      saveTimerRef.current = setTimeout(() => flushSaveToBackend(previous), 1100)
      return h.slice(0, -1)
    })
  }, [activeResume, flushSaveToBackend])

  const handleRedo = useCallback(() => {
    setFuture((f) => {
      if (f.length === 0 || !activeResume) return f
      const nextState = f[0]
      setPast((h) => [...h.slice(-39), cloneState(activeResume)])
      setActiveResume(nextState)
      setSaveState('unsaved')
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
      saveTimerRef.current = setTimeout(() => flushSaveToBackend(nextState), 1100)
      return f.slice(1)
    })
  }, [activeResume, flushSaveToBackend])

  // Open existing resume in Editor (also check localStorage draft recovery)
  const handleOpenEditor = async (resumeId) => {
    try {
      const full = await api.getResume(resumeId)
      setPast([])
      setFuture([])
      setActiveResume(full)
      setSaveState('saved')
      setActivePage(1)
      setEditorTab('content')
      setView('editor')

      try {
        const rawDraft = localStorage.getItem(`${DRAFT_PREFIX}${resumeId}`)
        if (rawDraft) {
          const parsed = JSON.parse(rawDraft)
          const serverTime = full.updated_at ? new Date(full.updated_at).getTime() : 0
          if (parsed?.data && parsed.savedAt > serverTime) {
            setRecoverableDraft(parsed.data)
          }
        } else {
          setRecoverableDraft(null)
        }
      } catch {
        setRecoverableDraft(null)
      }
    } catch (err) {
      toast.error(err.message || 'Could not open resume')
    }
  }

  // Create Resume (Scratch / Import / Portfolio)
  const handleCreateResume = async (payload) => {
    const created = await api.createResume(payload)
    setResumes((prev) => [created, ...prev])
    setPast([])
    setFuture([])
    setActiveResume(created)
    setSaveState('saved')
    setActivePage(1)
    setEditorTab('content')
    setView('editor')
    toast.success(`"${created.title}" created and saved to Supabase`)
    return created
  }

  const handleRenameResume = async (id, title, targetRole) => {
    try {
      const updated = await api.updateResume(id, { title, target_role: targetRole })
      setResumes((prev) => prev.map((r) => (r.id === id ? updated : r)))
      if (activeResume?.id === id) {
        setActiveResume((prev) => ({ ...prev, title: updated.title, target_role: updated.target_role }))
      }
      toast.success('Resume updated')
    } catch (err) {
      toast.error(err.message || 'Could not rename resume')
    }
  }

  const handleDuplicateResume = async (id, custom = {}) => {
    try {
      const dup = await api.duplicateResume(id, custom)
      setResumes((prev) => [dup, ...prev])
      toast.success(`Created independent copy: "${dup.title}"`)
      return dup
    } catch (err) {
      toast.error(err.message || 'Duplicate failed')
      return null
    }
  }

  const handleDeleteResume = async (id) => {
    try {
      await api.deleteResume(id)
      setResumes((prev) => prev.filter((r) => r.id !== id))
      if (activeResume?.id === id) {
        setActiveResume(null)
        setView('dashboard')
      }
      try {
        localStorage.removeItem(`${DRAFT_PREFIX}${id}`)
      } catch {
        // ignore
      }
      toast.success('Resume permanently deleted')
    } catch (err) {
      toast.error(err.message || 'Delete failed')
    }
  }

  const handleArchiveResume = async (id, archive) => {
    try {
      const updated = await api.updateResume(id, { status: archive ? 'Archived' : 'Draft' })
      setResumes((prev) => prev.map((r) => (r.id === id ? updated : r)))
      if (activeResume?.id === id) {
        setActiveResume((cur) => ({ ...cur, status: updated.status }))
      }
      toast.success(archive ? 'Resume archived' : 'Resume restored from archive')
    } catch (err) {
      toast.error(err.message || 'Could not update archive status')
    }
  }

  const handleSetDefaultResume = async (id, isDefault) => {
    try {
      const updated = await api.updateResume(id, { is_master: isDefault })
      setResumes((prev) =>
        prev.map((r) =>
          r.id === id
            ? updated
            : (isDefault ? { ...r, is_master: false } : r)
        )
      )
      if (activeResume?.id === id) {
        setActiveResume((cur) => ({ ...cur, is_master: updated.is_master }))
      }
      toast.success(isDefault ? 'Marked as Default Resume' : 'Unset default resume')
    } catch (err) {
      toast.error(err.message || 'Could not set default resume')
    }
  }

  const handleExportResume = async (resumeOrId, format = 'pdf', explicitTitle) => {
    const id = typeof resumeOrId === 'string' ? resumeOrId : resumeOrId?.id
    const targetObj = id === activeResume?.id ? activeResume : resumes.find((r) => r.id === id)
    if (!id) return
    setExportBusy(true)
    try {
      if (id === activeResume?.id) {
        await flushSaveToBackend(activeResume)
      }
      await api.exportStudioResume(
        id,
        explicitTitle || targetObj?.title || 'Resume',
        format,
        targetObj?.page_size || 'A4'
      )
      toast.success(`${format.toUpperCase()} downloaded & archived to Supabase Storage`)
      const refreshed = await api.getResume(id)
      setResumes((prev) => prev.map((r) => (r.id === id ? refreshed : r)))
      if (activeResume?.id === id) {
        setActiveResume((cur) => ({ ...cur, status: refreshed.status, exports: refreshed.exports, last_exported_at: refreshed.last_exported_at }))
      }
    } catch (err) {
      toast.error(err.message || `Could not export ${format.toUpperCase()}`)
    } finally {
      setExportBusy(false)
    }
  }

  // Non-destructive template switch preserving all user content
  const handleSelectTemplate = async (tpl) => {
    if (activeResume) {
      const nextDesign = {
        ...(tpl.template_definition || {}),
        colors: { ...(tpl.template_definition?.colors || {}) },
        fonts: { ...(tpl.template_definition?.fonts || {}) },
        typography: { ...(tpl.template_definition?.typography || {}) },
        spacing: { ...(tpl.template_definition?.spacing || {}) },
      }
      applyResumeChange((prev) => ({
        ...prev,
        template_id: tpl.id,
        design: nextDesign,
      }))
      setUndoTplName(tpl.name)
      setView('editor')
      toast.success(`Switched to "${tpl.name}" — all content preserved`)
    } else {
      setModal({ type: 'scratch', templateId: tpl.id })
    }
  }

  const handleSwitchTemplateFromDashboard = async (resumeId, templateId) => {
    const tpl = templates.find((t) => t.id === templateId)
    if (!tpl) return
    try {
      const updated = await api.updateResume(resumeId, {
        template_id: tpl.id,
        design: tpl.template_definition,
      })
      setResumes((prev) => prev.map((r) => (r.id === resumeId ? updated : r)))
      toast.success(`Applied "${tpl.name}"`)
    } catch (err) {
      toast.error(err.message || 'Could not switch template')
    }
  }

  const handleCreateSnapshot = async (label) => {
    if (!activeResume?.id) return
    try {
      await flushSaveToBackend(activeResume)
      const res = await api.createResumeVersion(activeResume.id, {
        label,
        changed_sections: (activeResume.sections || []).filter((s) => s.is_visible).map((s) => s.heading),
      })
      const refreshed = await api.getResume(activeResume.id)
      setActiveResume(refreshed)
      setResumes((prev) => prev.map((r) => (r.id === refreshed.id ? refreshed : r)))
      toast.success(`Saved Snapshot v${res.version_number}`)
    } catch (err) {
      toast.error(err.message || 'Snapshot failed')
    }
  }

  const handleRestoreVersion = async (versionId) => {
    if (!activeResume?.id) return
    try {
      const restored = await api.restoreResumeVersion(activeResume.id, versionId)
      setPast((h) => [...h.slice(-39), cloneState(activeResume)])
      setActiveResume(restored)
      setResumes((prev) => prev.map((r) => (r.id === restored.id ? restored : r)))
      setSaveState('saved')
      toast.success('Version restored')
    } catch (err) {
      toast.error(err.message || 'Restore failed')
    }
  }

  const handleSaveToPortfolio = async () => {
    if (!activeResume) return
    setSavingPortfolio(true)
    try {
      await flushSaveToBackend(activeResume)
      const eduSec = (activeResume.sections || []).find((s) => s.section_type === 'education')?.entries || []
      const expSec = (activeResume.sections || []).find((s) => s.section_type === 'experience' || s.section_type === 'internships')?.entries || []
      const projSec = (activeResume.sections || []).find((s) => s.section_type === 'projects')?.entries || []
      const skillSec = (activeResume.sections || []).find((s) => s.section_type === 'skills')?.entries || []
      const certSec = (activeResume.sections || []).find((s) => s.section_type === 'certifications')?.entries || []

      await api.saveResumeToPortfolio({
        title: activeResume.title,
        target_role: activeResume.target_role,
        template: activeResume.template_id,
        structured_data: {
          personal: activeResume.personal,
          summary_text: activeResume.summary_text,
          skills_grouped: {
            core: skillSec.flatMap((e) => e.content?.items || []),
          },
          education: eduSec.map((e) => e.content),
          experience: expSec.map((e) => e.content),
          projects: projSec.map((e) => e.content),
          certifications: certSec.map((e) => e.content),
        },
        resume_markdown: activeResume.summary_text || '',
        ats_score: 0,
      })
      toast.success('Synced resume to CertiNexus Portfolio!')
    } catch (err) {
      toast.error(err.message || 'Portfolio sync failed')
    } finally {
      setSavingPortfolio(false)
    }
  }

  const validationWarnings = useMemo(() => validateResumeLayout(activeResume), [activeResume])
  const totalPages = Math.max(1, computedPages || 1)

  return (
    <div className="resume-studio-root" style={{ width: '100%', paddingBottom: '48px' }}>
      {/* VIEW 1: DASHBOARD */}
      {view === 'dashboard' && (
        <ResumeDashboard
          resumes={resumes}
          templates={templates}
          coverLettersCount={coverLetters.length}
          loading={loading}
          onOpenEditor={handleOpenEditor}
          onCreateScratch={(tplId) => setModal({ type: 'scratch', templateId: tplId })}
          onOpenImport={() => setModal({ type: 'import' })}
          onOpenPortfolioBuilder={() => setModal({ type: 'portfolio' })}
          onOpenTemplates={() => {
            setActiveResume(null)
            setView('templates')
          }}
          onOpenCoverLetters={() => setView('cover_letters')}
          onRenameResume={handleRenameResume}
          onDuplicateResume={handleDuplicateResume}
          onDeleteResume={handleDeleteResume}
          onArchiveResume={handleArchiveResume}
          onSetDefaultResume={handleSetDefaultResume}
          onExportResume={handleExportResume}
          onSwitchTemplateForResume={handleSwitchTemplateFromDashboard}
        />
      )}

      {/* VIEW 2: TEMPLATE GALLERY */}
      {view === 'templates' && (
        <TemplateGallery
          templates={templates}
          activeResume={activeResume}
          onSelectTemplate={handleSelectTemplate}
          onBack={() => setView(activeResume ? 'editor' : 'dashboard')}
        />
      )}

      {/* VIEW 3: COVER LETTER STUDIO */}
      {view === 'cover_letters' && (
        <CoverLetterStudio
          resumes={resumes}
          coverLetters={coverLetters}
          initialResumeId={activeResume?.id || ''}
          onRefresh={loadStudioData}
          onBack={() => setView(activeResume ? 'editor' : 'dashboard')}
        />
      )}

      {/* VIEW 4: SPLIT LIVE RESUME EDITOR */}
      {view === 'editor' && activeResume && (
        <div className="rs-editor-shell">
          {/* Unsaved local draft recovery bar */}
          {recoverableDraft && (
            <div
              style={{
                background: 'rgba(245, 185, 66, 0.14)',
                border: '1px solid rgba(245, 185, 66, 0.45)',
                borderRadius: '14px',
                padding: '10px 16px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '12px',
                flexWrap: 'wrap',
              }}
            >
              <span style={{ fontSize: '0.84rem', color: '#FDE68A', fontWeight: 600 }}>
                Unsaved local edits were found from your previous browser session. Restore them?
              </span>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => {
                    applyResumeChange(recoverableDraft)
                    setRecoverableDraft(null)
                    toast.success('Recovered local edits')
                  }}
                  style={{ padding: '6px 12px', borderRadius: '8px', border: 'none', background: '#2E7D5B', color: '#fff', fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer' }}
                >
                  Restore Unsaved Edits
                </button>
                <button
                  type="button"
                  onClick={() => {
                    localStorage.removeItem(`${DRAFT_PREFIX}${activeResume.id}`)
                    setRecoverableDraft(null)
                  }}
                  style={{ padding: '6px 12px', borderRadius: '8px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-2)', fontSize: '0.8rem', cursor: 'pointer' }}
                >
                  Discard
                </button>
              </div>
            </div>
          )}

          {/* Top FlowCV Workspace Toolbar (Docked cleanly above split panes — zero overlap) */}
          <div
            style={{
              flexShrink: 0,
              position: 'relative',
              zIndex: 30,
              background: 'var(--surface-glass)',
              backdropFilter: 'blur(20px)',
              border: '1px solid var(--border)',
              borderRadius: '16px',
              padding: '8px 14px',
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '10px',
            }}
          >
            {/* Primary Workspace Mode Switcher: Overview | Content | Customize | AI Tools */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={async () => {
                  if (saveState === 'unsaved') await flushSaveToBackend(activeResume)
                  setView('dashboard')
                }}
                style={toolbarBtnStyle}
              >
                <LayoutGrid size={14} /> Overview
              </button>

              {[
                { id: 'content', label: 'Content', icon: FileText },
                { id: 'design', label: 'Customize', icon: Wrench },
                { id: 'ai', label: 'AI Tools', icon: Sparkles },
                { id: 'versions', label: 'Versions', icon: History },
              ].map((t) => {
                const Icon = t.icon
                const active = editorTab === t.id
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setEditorTab(t.id)}
                    style={{
                      ...toolbarBtnStyle,
                      background: active ? 'rgba(94, 190, 151, 0.18)' : 'transparent',
                      borderColor: active ? 'var(--primary)' : 'transparent',
                      color: active ? 'var(--primary-hi)' : 'var(--text-2)',
                      fontWeight: active ? 700 : 600,
                    }}
                  >
                    <Icon size={14} /> {t.label}
                  </button>
                )
              })}
            </div>

            {/* Right Studio Controls: Resume Dropdown + Save Badge + Download + More */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', position: 'relative' }}>
              <select
                value={activeResume.id}
                onChange={async (e) => {
                  const nextId = e.target.value
                  if (nextId === activeResume.id) return
                  if (saveState === 'unsaved') await flushSaveToBackend(activeResume)
                  handleOpenEditor(nextId)
                }}
                title="Switch active resume"
                style={{
                  padding: '6px 10px',
                  borderRadius: '10px',
                  border: '1px solid var(--border)',
                  background: 'var(--bg)',
                  color: 'var(--text-1)',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  maxWidth: '210px',
                }}
              >
                {resumes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title || 'Untitled Resume'}
                  </option>
                ))}
              </select>

              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.73rem', color: saveState === 'error' ? 'var(--danger)' : saveState === 'saving' ? 'var(--warn)' : 'var(--success)', fontWeight: 700 }}>
                {saveState === 'saving' && <><Loader2 size={11} className="animate-spin" /> Saving...</>}
                {saveState === 'saved' && <><CheckCircle2 size={11} /> Saved</>}
                {saveState === 'unsaved' && 'Unsaved...'}
                {saveState === 'error' && (
                  <button type="button" onClick={() => flushSaveToBackend(activeResume)} style={{ background: 'none', border: 'none', color: 'var(--danger)', textDecoration: 'underline', cursor: 'pointer', padding: 0 }}>
                    Retry Save
                  </button>
                )}
              </span>

              <button
                type="button"
                onClick={() => handleExportResume(activeResume, activeResume.settings?.default_export || 'pdf')}
                disabled={exportBusy}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: '6px',
                  padding: '8px 15px', borderRadius: '10px', border: '1px solid var(--primary-hi)',
                  background: 'linear-gradient(135deg, #2E7D5B, #174D38)',
                  color: '#fff', fontSize: '0.82rem', fontWeight: 700, cursor: 'pointer',
                }}
              >
                {exportBusy ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                Download
              </button>

              <button
                type="button"
                onClick={() => setMoreMenuOpen((v) => !v)}
                style={miniIconBtn}
                title="More exports & tools"
              >
                <MoreVertical size={15} />
              </button>

              {moreMenuOpen && (
                <div
                  onMouseLeave={() => setMoreMenuOpen(false)}
                  style={{
                    position: 'absolute',
                    right: 0,
                    top: '44px',
                    zIndex: 60,
                    minWidth: '210px',
                    background: 'var(--surface-glass)',
                    backdropFilter: 'blur(24px)',
                    border: '1px solid var(--border)',
                    borderRadius: '12px',
                    padding: '6px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '3px',
                    boxShadow: '0 18px 40px -12px rgba(0,0,0,0.45)',
                  }}
                >
                  <input
                    value={activeResume.title || ''}
                    onChange={(e) => applyResumeChange((p) => ({ ...p, title: e.target.value }), { recordHistory: false })}
                    placeholder="Rename resume..."
                    style={{ margin: '2px 4px 4px', padding: '6px 8px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text-1)', fontSize: '0.78rem', fontWeight: 700 }}
                  />
                  {[
                    { label: 'Export PDF (A4/Letter)', action: () => handleExportResume(activeResume, 'pdf') },
                    { label: 'Export DOCX (Word)', action: () => handleExportResume(activeResume, 'docx') },
                    { label: 'Export Plain Text (.txt)', action: () => handleExportResume(activeResume, 'txt') },
                    { label: 'Export JSON Backup', action: () => handleExportResume(activeResume, 'json') },
                    { label: 'Browse 25 Templates', action: () => setView('templates'), icon: LayoutTemplate },
                    { label: 'Cover Letter Studio', action: () => setView('cover_letters'), icon: Mail },
                    { label: 'Add to Portfolio', action: handleSaveToPortfolio, icon: BookmarkCheck },
                  ].map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => { setMoreMenuOpen(false); item.action() }}
                      style={{ textAlign: 'left', padding: '7px 10px', borderRadius: '8px', border: 'none', background: 'transparent', color: 'var(--text-1)', fontSize: '0.79rem', fontWeight: 600, cursor: 'pointer' }}
                    >
                      {item.label}
                    </button>
                  ))}
                  <div style={{ display: 'flex', gap: '4px', paddingTop: '4px', borderTop: '1px solid var(--border)' }}>
                    <button type="button" onClick={handleUndo} disabled={past.length === 0} style={{ flex: 1, padding: '6px', borderRadius: '7px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-2)', opacity: past.length ? 1 : 0.4, cursor: 'pointer', fontSize: '0.75rem' }}>
                      <Undo2 size={12} /> Undo
                    </button>
                    <button type="button" onClick={handleRedo} disabled={future.length === 0} style={{ flex: 1, padding: '6px', borderRadius: '7px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-2)', opacity: future.length ? 1 : 0.4, cursor: 'pointer', fontSize: '0.75rem' }}>
                      <Redo2 size={12} /> Redo
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {undoTplName && past.length > 0 && (
            <div style={{ padding: '7px 14px', borderRadius: '11px', border: '1px solid var(--border-strong)', background: 'rgba(94,190,151,0.1)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.78rem' }}>
              <span style={{ color: 'var(--text-1)' }}>Applied template <strong>{undoTplName}</strong> (content untouched).</span>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button type="button" onClick={() => { handleUndo(); setUndoTplName(null) }} style={{ padding: '4px 10px', borderRadius: '7px', border: '1px solid var(--primary)', background: 'transparent', color: 'var(--primary-hi)', fontWeight: 700, cursor: 'pointer', fontSize: '0.75rem' }}>
                  Undo Switch
                </button>
                <button type="button" onClick={() => setUndoTplName(null)} style={{ background: 'none', border: 'none', color: 'var(--text-3)', cursor: 'pointer', fontSize: '0.75rem' }}>Dismiss</button>
              </div>
            </div>
          )}

          {/* Mobile Viewport Switcher (< 1080px) */}
          <div className="rs-mobile-switcher">
            <button
              type="button"
              onClick={() => setMobilePane('editor')}
              style={{
                ...toolbarBtnStyle,
                flex: 1,
                justifyContent: 'center',
                background: mobilePane === 'editor' ? 'rgba(94, 190, 151, 0.2)' : 'transparent',
                borderColor: mobilePane === 'editor' ? 'var(--primary-hi)' : 'var(--border)',
              }}
            >
              <FileText size={14} /> Editor & Settings
            </button>
            <button
              type="button"
              onClick={() => setMobilePane('preview')}
              style={{
                ...toolbarBtnStyle,
                flex: 1,
                justifyContent: 'center',
                background: mobilePane === 'preview' ? 'rgba(94, 190, 151, 0.2)' : 'transparent',
                borderColor: mobilePane === 'preview' ? 'var(--primary-hi)' : 'var(--border)',
              }}
            >
              <Eye size={14} /> Live Paper Preview
            </button>
          </div>

          {/* Split-Screen Workspace */}
          <div className="rs-split-workspace">
            {/* LEFT & CENTER WORKBENCH */}
            <div className={`rs-left-pane ${mobilePane === 'preview' ? 'rs-hidden-mobile' : ''}`}>
              {/* Active Workbench Panel (switched via Top FlowCV Workspace Tabs) */}
              <div
                style={{
                  background: 'var(--surface-glass)',
                  backdropFilter: 'blur(20px)',
                  border: '1px solid var(--border)',
                  borderRadius: '18px',
                  padding: '14px',
                }}
              >
                {editorTab === 'content' && (
                  <SectionEditor
                    resume={activeResume}
                    onUpdatePersonal={(personal) => applyResumeChange((p) => ({ ...p, personal }))}
                    onUpdateSummary={(summary_text) => applyResumeChange((p) => ({ ...p, summary_text }))}
                    onUpdateSections={(sections) => applyResumeChange((p) => ({ ...p, sections }))}
                  />
                )}

                {editorTab === 'design' && (
                  <DesignPanel
                    resume={activeResume}
                    templates={templates}
                    onUpdateDesign={(design) => applyResumeChange((p) => ({ ...p, design }))}
                    onUpdatePageSize={(page_size) => applyResumeChange((p) => ({ ...p, page_size }))}
                    onUpdateMeta={(patch) => applyResumeChange((p) => ({ ...p, ...patch }))}
                    onUpdatePersonal={(personal) => applyResumeChange((p) => ({ ...p, personal }))}
                    onUpdateSections={(sections) => applyResumeChange((p) => ({ ...p, sections }))}
                    onSelectTemplate={handleSelectTemplate}
                    onOpenTemplates={() => setView('templates')}
                    onUndo={handleUndo}
                    onRedo={handleRedo}
                    canUndo={past.length > 0}
                    canRedo={future.length > 0}
                    onResetDesign={() => {
                      const tpl = templates.find((t) => t.id === activeResume.template_id) || templates[0]
                      if (tpl?.template_definition) {
                        applyResumeChange((p) => ({ ...p, design: cloneState(tpl.template_definition) }))
                        toast.success(`Reset styles to "${tpl.name}" defaults`)
                      }
                    }}
                  />
                )}

                {editorTab === 'ai' && (
                  <AIAssistantAndATSPanel
                    resume={activeResume}
                    resumes={resumes}
                    onUpdateSummary={(summary_text) => applyResumeChange((p) => ({ ...p, summary_text }))}
                    onUpdateSections={(sections) => applyResumeChange((p) => ({ ...p, sections }))}
                  />
                )}

                {editorTab === 'versions' && (
                  <VersionAndSettingsPanel
                    resume={activeResume}
                    onUpdateMeta={(patch) => applyResumeChange((p) => ({ ...p, ...patch }))}
                    onCreateSnapshot={handleCreateSnapshot}
                    onRestoreVersion={handleRestoreVersion}
                    onDuplicateTailored={async (title, role) => {
                      const dup = await handleDuplicateResume(activeResume.id, { title, target_role: role })
                      if (dup) handleOpenEditor(dup.id)
                    }}
                    onExportResume={(fmt) => handleExportResume(activeResume, fmt)}
                    onSaveToPortfolio={handleSaveToPortfolio}
                    savingPortfolio={savingPortfolio}
                  />
                )}
              </div>
            </div>

            {/* RIGHT LIVE PAPER PREVIEW */}
            <div ref={previewWrapRef} className={`rs-right-pane ${mobilePane === 'editor' ? 'rs-hidden-mobile' : ''}`}>
              {/* Preview Zoom & Pagination Controls */}
              <div
                style={{
                  background: 'var(--surface-glass)',
                  backdropFilter: 'blur(20px)',
                  border: '1px solid var(--border)',
                  borderRadius: '14px',
                  padding: '8px 12px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '8px',
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                  <button
                    type="button"
                    onClick={() => setZoomMode(Math.max(0.45, Number((effectiveZoom - 0.1).toFixed(2))))}
                    style={miniIconBtn}
                    title="Zoom out"
                  >
                    <ZoomOut size={13} />
                  </button>
                  <select
                    value={zoomMode}
                    onChange={(e) => setZoomMode(e.target.value === 'fit' ? 'fit' : Number(e.target.value))}
                    style={{
                      background: 'var(--surface-2)', border: '1px solid var(--border)',
                      color: 'var(--text-1)', borderRadius: '8px', padding: '4px 8px', fontSize: '0.76rem',
                    }}
                  >
                    <option value="fit">Fit ({Math.round(fitScale * 100)}%)</option>
                    <option value="0.7">70%</option>
                    <option value="0.85">85%</option>
                    <option value="1">100%</option>
                    <option value="1.15">115%</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setZoomMode(Math.min(1.25, Number((effectiveZoom + 0.1).toFixed(2))))}
                    style={miniIconBtn}
                    title="Zoom in"
                  >
                    <ZoomIn size={13} />
                  </button>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    disabled={activePage <= 1}
                    onClick={() => setActivePage((p) => Math.max(1, p - 1))}
                    style={{ ...miniIconBtn, opacity: activePage <= 1 ? 0.4 : 1 }}
                  >
                    <ChevronLeft size={13} />
                  </button>
                  <span style={{ fontSize: '0.76rem', fontWeight: 600, color: 'var(--text-2)' }}>
                    Page {activePage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={activePage >= totalPages}
                    onClick={() => setActivePage((p) => Math.min(totalPages, p + 1))}
                    style={{ ...miniIconBtn, opacity: activePage >= totalPages ? 0.4 : 1 }}
                  >
                    <ChevronRight size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const nextExtra = Math.max(0, Number(activeResume?.settings?.extra_pages || 0)) + 1
                      applyResumeChange((p) => ({
                        ...p,
                        settings: { ...(p.settings || {}), extra_pages: nextExtra },
                      }))
                      setActivePage(totalPages + 1)
                      toast.success('Added new A4 page')
                    }}
                    title="Add a new page"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: '4px 9px',
                      borderRadius: '8px',
                      border: '1px solid var(--primary)',
                      background: 'rgba(94, 190, 151, 0.14)',
                      color: 'var(--primary-hi)',
                      fontSize: '0.74rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    <Plus size={12} /> Add Page
                  </button>
                  {Number(activeResume?.settings?.extra_pages || 0) > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const nextExtra = Math.max(0, Number(activeResume?.settings?.extra_pages || 0) - 1)
                        applyResumeChange((p) => ({
                          ...p,
                          settings: { ...(p.settings || {}), extra_pages: nextExtra },
                        }))
                        setActivePage((pg) => Math.max(1, Math.min(pg, totalPages - 1)))
                        toast.success('Removed extra page')
                      }}
                      title="Remove added blank page"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '3px',
                        padding: '4px 8px',
                        borderRadius: '8px',
                        border: '1px solid var(--border)',
                        background: 'transparent',
                        color: 'var(--text-2)',
                        fontSize: '0.72rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      <Minus size={12} /> Remove Page
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setFullscreenPreview(true)}
                    style={miniIconBtn}
                    title="Full screen preview"
                  >
                    <Maximize2 size={13} />
                  </button>
                </div>
              </div>

              {/* Validation & Layout Safety Alerts */}
              {validationWarnings.length > 0 && (
                <div
                  style={{
                    flexShrink: 0,
                    background: 'rgba(245, 185, 66, 0.1)',
                    border: '1px solid rgba(245, 185, 66, 0.35)',
                    borderRadius: '12px',
                    padding: '8px 12px',
                    fontSize: '0.76rem',
                    color: '#FDE68A',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '3px',
                  }}
                >
                  {validationWarnings.map((w, i) => (
                    <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <AlertTriangle size={12} /> {w.msg || w.text}
                    </div>
                  ))}
                </div>
              )}

              {/* Live Paper Stage */}
              <div
                className="rs-paper-stage"
                style={{
                  background: 'rgba(6, 17, 13, 0.55)',
                  border: '1px solid var(--border)',
                  borderRadius: '18px',
                  padding: '18px',
                  overflow: 'auto',
                  display: 'flex',
                  justifyContent: 'center',
                  alignItems: 'flex-start',
                }}
              >
                <ResumeDocumentPreview
                  resume={activeResume}
                  zoom={effectiveZoom}
                  activePage={activePage}
                  onPageComputed={setComputedPages}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Paper Preview Modal */}
      {fullscreenPreview && activeResume && (
        <div
          style={{
            position: 'fixed', inset: 0, zIndex: 1100,
            background: 'rgba(14, 59, 46, 0.72)', backdropFilter: 'blur(12px)',
            overflowY: 'auto', padding: '24px',
          }}
        >
          <div style={{ maxWidth: '900px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '16px', alignItems: 'center' }}>
            <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ color: '#FFFFFF', fontWeight: 700, fontSize: '1.05rem' }}>
                {activeResume.title} — Full Print Preview ({activeResume.page_size || 'A4'})
              </div>
              <div style={{ display: 'flex', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => handleExportResume(activeResume, 'pdf')}
                  style={{ padding: '8px 14px', borderRadius: '10px', border: 'none', background: '#2E7D5B', color: '#fff', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  <Download size={14} /> Download PDF
                </button>
                <button
                  type="button"
                  onClick={() => setFullscreenPreview(false)}
                  style={{ padding: '8px 12px', borderRadius: '10px', border: '1px solid var(--border)', background: 'rgba(255,255,255,0.08)', color: '#fff', cursor: 'pointer' }}
                >
                  <X size={16} />
                </button>
              </div>
            </div>
            <ResumeDocumentPreview resume={activeResume} zoom={1} activePage={activePage} />
          </div>
        </div>
      )}

      {/* Creation Modals */}
      {modal?.type === 'scratch' && (
        <StartFromScratchModal
          templates={templates}
          initialTemplateId={modal.templateId || 'emerald_sidebar'}
          onClose={() => setModal(null)}
          onCreate={handleCreateResume}
        />
      )}

      {modal?.type === 'import' && (
        <ImportResumeModal
          templates={templates}
          onClose={() => setModal(null)}
          onCreate={handleCreateResume}
        />
      )}

      {modal?.type === 'portfolio' && (
        <PortfolioBuilderModal
          templates={templates}
          onClose={() => setModal(null)}
          onCreate={handleCreateResume}
        />
      )}

      <style>{`
        .rs-editor-shell {
          display: flex;
          flex-direction: column;
          gap: 14px;
          height: calc(100vh - 122px);
          min-height: 580px;
        }
        .rs-split-workspace {
          flex: 1;
          min-height: 0;
          display: grid;
          grid-template-columns: minmax(430px, 1.04fr) minmax(380px, 0.96fr);
          gap: 18px;
          align-items: stretch;
        }
        .rs-left-pane {
          height: 100%;
          min-height: 0;
          overflow-y: auto;
          padding-right: 4px;
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .rs-right-pane {
          height: 100%;
          min-height: 0;
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .rs-paper-stage {
          flex: 1;
          min-height: 0;
        }
        .rs-mobile-switcher {
          display: none;
        }
        @media (max-width: 1080px) {
          .rs-editor-shell {
            height: auto;
            min-height: 0;
          }
          .rs-mobile-switcher {
            display: flex;
            gap: 8px;
          }
          .rs-split-workspace {
            grid-template-columns: 1fr;
          }
          .rs-left-pane,
          .rs-right-pane {
            height: auto;
            overflow-y: visible;
          }
          .rs-hidden-mobile {
            display: none !important;
          }
        }
      `}</style>
    </div>
  )
}

const toolbarBtnStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '6px',
  padding: '8px 11px',
  borderRadius: '10px',
  border: '1px solid var(--border)',
  background: 'rgba(255,255,255,0.04)',
  color: 'var(--text-1)',
  fontSize: '0.82rem',
  fontWeight: 600,
  cursor: 'pointer',
}

const miniIconBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: '28px',
  height: '28px',
  borderRadius: '8px',
  border: '1px solid var(--border)',
  background: 'rgba(255,255,255,0.04)',
  color: 'var(--text-1)',
  cursor: 'pointer',
}
