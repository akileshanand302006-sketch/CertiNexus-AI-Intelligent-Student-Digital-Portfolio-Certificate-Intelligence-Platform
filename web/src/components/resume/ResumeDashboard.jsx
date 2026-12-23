/**
 * CertiNexus AI — Resume Studio Dashboard
 * Displays saved resumes with live miniature previews, statuses, versions,
 * role targeting, quick exports, rename/duplicate/delete confirmation, and empty state.
 */

import { useState, useMemo } from 'react'
import {
  Plus, Upload, Sparkles, LayoutTemplate, FileText, Download,
  Copy, Trash2, Edit3, Eye, GitBranch, MoreVertical, Search,
  CheckCircle2, Clock, FileCheck, Mail, Archive, Star
} from 'lucide-react'
import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import ResumeDocumentPreview from './ResumeDocumentPreview.jsx'

const STATUS_BADGE = {
  Draft: { bg: 'var(--surface-soft)', text: 'var(--text-2)', border: 'var(--border)', icon: Clock },
  'In Progress': { bg: 'var(--champagne-soft)', text: 'var(--champagne-ink)', border: 'color-mix(in srgb, var(--champagne) 48%, transparent)', icon: Edit3 },
  'Ready to Export': { bg: 'var(--mint-pale)', text: 'var(--text-on-mint)', border: 'color-mix(in srgb, var(--primary) 38%, transparent)', icon: CheckCircle2 },
  Exported: { bg: 'var(--sky-soft)', text: 'var(--sky-ink)', border: 'color-mix(in srgb, var(--info) 38%, transparent)', icon: FileCheck },
  Archived: { bg: 'var(--surface-soft)', text: 'var(--text-3)', border: 'var(--border)', icon: Archive },
}

export default function ResumeDashboard({
  resumes = [],
  templates = [],
  coverLettersCount = 0,
  loading = false,
  onOpenEditor,
  onCreateScratch,
  onOpenImport,
  onOpenPortfolioBuilder,
  onOpenTemplates,
  onOpenCoverLetters,
  onRenameResume,
  onDuplicateResume,
  onDeleteResume,
  onExportResume,
  onSwitchTemplateForResume,
  onArchiveResume,
  onSetDefaultResume,
}) {
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')
  const [confirmDelete, setConfirmDelete] = useState(null)
  const [renaming, setRenaming] = useState(null) // { id, title, target_role }
  const [previewModal, setPreviewModal] = useState(null)

  const filtered = useMemo(() => {
    return resumes.filter((r) => {
      const q = search.trim().toLowerCase()
      const matchesQ = !q || (r.title || '').toLowerCase().includes(q) || (r.target_role || '').toLowerCase().includes(q)
      const matchesS =
        statusFilter === 'All'
          ? r.status !== 'Archived'
          : r.status === statusFilter
      return matchesQ && matchesS
    })
  }, [resumes, search, statusFilter])

  const templateNameMap = useMemo(() => {
    const m = {}
    templates.forEach((t) => { m[t.id] = t.name })
    return m
  }, [templates])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Studio Header */}
      <div
        style={{
          background: 'var(--surface-glass)',
          backdropFilter: 'blur(20px)',
          border: '1px solid var(--border)',
          borderRadius: '20px',
          padding: '22px 24px',
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '16px',
        }}
      >
        <div style={{ maxWidth: '640px' }}>
          <div className="ei-eyebrow" style={{ color: 'var(--primary-hi)', marginBottom: '6px' }}>
            CERTINEXUS AI • CAREER DOCUMENT STUDIO
          </div>
          <h1 style={{ fontSize: '1.75rem', fontWeight: 700, margin: '0 0 6px 0', color: 'var(--text-1)' }}>
            Resume Studio
          </h1>
          <p style={{ margin: 0, fontSize: '0.92rem', color: 'var(--text-2)', lineHeight: 1.5 }}>
            Build, customize, and tailor professional resumes using your academic achievements, projects, certifications, and skills.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
          <button
            type="button"
            onClick={onOpenPortfolioBuilder}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: '8px',
              padding: '10px 16px', borderRadius: '12px', cursor: 'pointer',
              background: 'linear-gradient(135deg, #2E7D5B, #174D38)',
              border: '1px solid rgba(94, 190, 151, 0.5)',
              color: '#F0F5F3', fontWeight: 600, fontSize: '0.88rem',
            }}
          >
            <Sparkles size={16} />
            Build from My Portfolio
          </button>

          <button
            type="button"
            onClick={onCreateScratch}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: '8px',
              padding: '10px 15px', borderRadius: '12px', cursor: 'pointer',
              background: 'var(--surface-1)', border: '1px solid var(--border-strong)',
              color: 'var(--text-1)', fontWeight: 600, fontSize: '0.88rem',
            }}
          >
            <Plus size={16} />
            Create New Resume
          </button>

          <button
            type="button"
            onClick={onOpenImport}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: '8px',
              padding: '10px 15px', borderRadius: '12px', cursor: 'pointer',
              background: 'var(--glass-pill)', border: '1px solid var(--border)',
              color: 'var(--text-1)', fontWeight: 500, fontSize: '0.88rem',
            }}
          >
            <Upload size={16} />
            Import Existing Resume
          </button>

          <button
            type="button"
            onClick={onOpenTemplates}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: '7px',
              padding: '10px 14px', borderRadius: '12px', cursor: 'pointer',
              background: 'var(--glass-pill)', border: '1px solid var(--border)',
              color: 'var(--text-2)', fontWeight: 500, fontSize: '0.86rem',
            }}
          >
            <LayoutTemplate size={15} />
            Templates ({templates.length || 25})
          </button>

          <button
            type="button"
            onClick={onOpenCoverLetters}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: '7px',
              padding: '10px 14px', borderRadius: '12px', cursor: 'pointer',
              background: 'var(--glass-pill)', border: '1px solid var(--border)',
              color: 'var(--text-2)', fontWeight: 500, fontSize: '0.86rem',
            }}
          >
            <Mail size={15} />
            Cover Letters ({coverLettersCount})
          </button>
        </div>
      </div>

      {/* Filter & Search Bar */}
      {resumes.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: '1 1 260px', maxWidth: '380px' }}>
            <Search size={15} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-3)' }} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search resumes or target roles..."
              style={{
                width: '100%', padding: '9px 12px 9px 36px', borderRadius: '11px',
                background: 'var(--surface-glass)', border: '1px solid var(--border)',
                color: 'var(--text-1)', fontSize: '0.86rem', outline: 'none',
              }}
            />
          </div>

          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            {['All', 'Draft', 'In Progress', 'Ready to Export', 'Exported', 'Archived'].map((st) => {
              const active = statusFilter === st
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  style={{
                    padding: '6px 12px', borderRadius: '999px', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer',
                    background: active ? 'var(--primary)' : 'var(--glass-pill)',
                    color: active ? '#F0F5F3' : 'var(--text-2)',
                    border: `1px solid ${active ? 'var(--primary-hi)' : 'var(--border)'}`,
                  }}
                >
                  {st}
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* Empty State or Resume Cards Grid */}
      {loading && resumes.length === 0 ? (
        <div style={{ padding: '48px', textAlign: 'center', color: 'var(--text-2)' }}>
          Loading your Resume Studio workspace...
        </div>
      ) : resumes.length === 0 ? (
        <div
          style={{
            background: 'var(--surface-glass)',
            border: '1px solid var(--border)',
            borderRadius: '22px',
            padding: '48px 28px',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '14px',
          }}
        >
          <div style={{ width: '56px', height: '56px', borderRadius: '16px', background: 'rgba(94, 190, 151, 0.14)', border: '1px solid var(--border-strong)', display: 'grid', placeItems: 'center', color: 'var(--primary-hi)' }}>
            <FileText size={26} />
          </div>
          <h2 style={{ fontSize: '1.45rem', fontWeight: 700, margin: 0, color: 'var(--text-1)' }}>
            Your next opportunity starts with a strong resume.
          </h2>
          <p style={{ maxWidth: '540px', margin: 0, fontSize: '0.92rem', color: 'var(--text-2)' }}>
            Start with one of 25 original ATS-ready templates, import an existing PDF/DOCX/image resume, or assemble verified achievements straight from your CertiNexus portfolio.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', justifyContent: 'center', marginTop: '8px' }}>
            <button
              type="button"
              onClick={onOpenTemplates}
              style={{
                padding: '11px 18px', borderRadius: '12px', cursor: 'pointer',
                background: 'var(--surface-1)', border: '1px solid var(--border-strong)',
                color: 'var(--text-1)', fontWeight: 600, fontSize: '0.88rem', display: 'inline-flex', alignItems: 'center', gap: '8px',
              }}
            >
              <LayoutTemplate size={16} /> Choose a Template
            </button>
            <button
              type="button"
              onClick={onOpenImport}
              style={{
                padding: '11px 18px', borderRadius: '12px', cursor: 'pointer',
                background: 'var(--surface-1)', border: '1px solid var(--border)',
                color: 'var(--text-1)', fontWeight: 600, fontSize: '0.88rem', display: 'inline-flex', alignItems: 'center', gap: '8px',
              }}
            >
              <Upload size={16} /> Import an Existing Resume
            </button>
            <button
              type="button"
              onClick={onOpenPortfolioBuilder}
              style={{
                padding: '11px 18px', borderRadius: '12px', cursor: 'pointer',
                background: 'linear-gradient(135deg, #2E7D5B, #174D38)', border: '1px solid var(--primary-hi)',
                color: '#F0F5F3', fontWeight: 600, fontSize: '0.88rem', display: 'inline-flex', alignItems: 'center', gap: '8px',
              }}
            >
              <Sparkles size={16} /> Build from Your Portfolio
            </button>
          </div>
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))',
            gap: '18px',
          }}
        >
          {filtered.map((r) => {
            const st = STATUS_BADGE[r.status] || STATUS_BADGE.Draft
            const StatusIcon = st.icon
            return (
              <div
                key={r.id}
                style={{
                  background: 'var(--surface-glass)',
                  backdropFilter: 'blur(18px)',
                  border: '1px solid var(--border)',
                  borderRadius: '18px',
                  overflow: 'hidden',
                  display: 'flex',
                  flexDirection: 'column',
                  boxShadow: 'var(--shadow-card)',
                }}
              >
                {/* Live Miniature Preview Thumbnail */}
                <div
                  onClick={() => onOpenEditor(r.id)}
                  style={{
                    height: '205px',
                    background: 'var(--surface-soft)',
                    borderBottom: '1px solid var(--border)',
                    padding: '12px',
                    display: 'flex',
                    justifyContent: 'center',
                    alignItems: 'flex-start',
                    overflow: 'hidden',
                    cursor: 'pointer',
                    position: 'relative',
                  }}
                >
                  <div style={{ width: '200px', height: '270px', overflow: 'hidden', borderRadius: '4px', boxShadow: '0 8px 24px rgba(0,0,0,0.45)', pointerEvents: 'none' }}>
                    <ResumeDocumentPreview resume={r} zoom={0.252} compactThumbnail />
                  </div>
                  <span
                    style={{
                      position: 'absolute', top: '10px', left: '10px',
                      display: 'inline-flex', alignItems: 'center', gap: '5px',
                      padding: '4px 9px', borderRadius: '999px', fontSize: '0.72rem', fontWeight: 600,
                      background: st.bg, color: st.text, border: `1px solid ${st.border}`, backdropFilter: 'blur(8px)',
                    }}
                  >
                    <StatusIcon size={11} /> {r.status}
                  </span>
                  <span
                    style={{
                      position: 'absolute', top: '10px', right: '10px',
                      padding: '3px 8px', borderRadius: '999px', fontSize: '0.7rem', fontWeight: 600,
                      background: 'var(--surface-2)', color: 'var(--text-1)', border: '1px solid var(--border)', boxShadow: '0 2px 8px rgba(23,77,56,0.1)',
                    }}
                  >
                    v{r.current_version || 1} • {r.page_count || 1}p
                  </span>
                </div>

                {/* Metadata & Actions */}
                <div style={{ padding: '15px 16px', display: 'flex', flexDirection: 'column', gap: '10px', flex: 1 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                    <div style={{ minWidth: 0 }}>
                      <h3 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 700, color: 'var(--text-1)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.title}</span>
                        {r.is_master && (
                          <span title="Default Resume" style={{ flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: '3px', padding: '2px 7px', borderRadius: '999px', fontSize: '0.66rem', fontWeight: 700, background: 'rgba(213, 183, 121, 0.2)', color: '#D5B779', border: '1px solid rgba(213, 183, 121, 0.4)' }}>
                            <Star size={10} fill="#D5B779" /> Default
                          </span>
                        )}
                      </h3>
                      <div style={{ fontSize: '0.8rem', color: 'var(--primary-hi)', fontWeight: 500, marginTop: '2px' }}>
                        {r.target_role || 'General Role'} • {templateNameMap[r.template_id] || r.template_id}
                      </div>
                    </div>

                    <DropdownMenu.Root>
                      <DropdownMenu.Trigger asChild>
                        <button
                          type="button"
                          aria-label={`Actions for ${r.title}`}
                          style={{
                            padding: '6px', borderRadius: '8px', background: 'var(--glass-pill)',
                            border: '1px solid var(--border)', color: 'var(--text-2)', cursor: 'pointer',
                          }}
                        >
                          <MoreVertical size={15} />
                        </button>
                      </DropdownMenu.Trigger>
                      <DropdownMenu.Portal>
                        <DropdownMenu.Content
                          sideOffset={6}
                          style={{
                            zIndex: 999, minWidth: '190px', padding: '6px', borderRadius: '12px',
                            background: 'var(--surface-1)', border: '1px solid var(--border-strong)',
                            boxShadow: '0 16px 40px rgba(0,0,0,0.5)', display: 'flex', flexDirection: 'column', gap: '2px',
                          }}
                        >
                          {[
                            { label: 'Preview Full Document', icon: Eye, action: () => setPreviewModal(r) },
                            { label: r.is_master ? 'Unset Default Resume' : 'Set as Default Resume', icon: Star, action: () => onSetDefaultResume?.(r.id, !r.is_master) },
                            { label: 'Rename & Retarget', icon: Edit3, action: () => setRenaming({ id: r.id, title: r.title, target_role: r.target_role }) },
                            { label: 'Duplicate Resume', icon: Copy, action: () => onDuplicateResume(r.id, `${r.title} (Copy)`, r.target_role) },
                            { label: 'Create Tailored Version', icon: GitBranch, action: () => onDuplicateResume(r.id, `${r.title} — Tailored`, r.target_role) },
                            { label: 'Change Template', icon: LayoutTemplate, action: () => onSwitchTemplateForResume(r.id) },
                            { label: 'Export DOCX', icon: FileText, action: () => onExportResume(r, 'docx') },
                            { label: r.status === 'Archived' ? 'Restore from Archive' : 'Archive Resume', icon: Archive, action: () => onArchiveResume?.(r.id, r.status !== 'Archived') },
                          ].map((item) => {
                            const IconC = item.icon
                            return (
                              <DropdownMenu.Item
                                key={item.label}
                                onSelect={item.action}
                                style={{
                                  display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 10px',
                                  borderRadius: '8px', fontSize: '0.82rem', color: 'var(--text-1)', cursor: 'pointer', outline: 'none',
                                }}
                              >
                                <IconC size={14} /> {item.label}
                              </DropdownMenu.Item>
                            )
                          })}
                          <DropdownMenu.Separator style={{ height: '1px', background: 'var(--border)', margin: '4px 0' }} />
                          <DropdownMenu.Item
                            onSelect={() => setConfirmDelete(r)}
                            style={{
                              display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 10px',
                              borderRadius: '8px', fontSize: '0.82rem', color: '#F87171', cursor: 'pointer', outline: 'none',
                            }}
                          >
                            <Trash2 size={14} /> Delete Resume
                          </DropdownMenu.Item>
                        </DropdownMenu.Content>
                      </DropdownMenu.Portal>
                    </DropdownMenu.Root>
                  </div>

                  <div style={{ fontSize: '0.75rem', color: 'var(--text-3)', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span>Modified: {r.updated_at ? new Date(r.updated_at).toLocaleDateString() : 'Just now'}</span>
                      <span style={{ fontWeight: 700, color: 'var(--primary-hi)' }}>{r.completion_pct ?? 0}% complete</span>
                    </div>
                    <div style={{ height: '4px', borderRadius: '999px', background: 'var(--surface-soft)', overflow: 'hidden' }}>
                      <div style={{ width: `${Math.min(100, Math.max(0, r.completion_pct ?? 0))}%`, height: '100%', background: 'linear-gradient(90deg, #2E7D5B, #5EBE97)' }} />
                    </div>
                    {r.last_exported_at && <span>Last exported: {new Date(r.last_exported_at).toLocaleDateString()}</span>}
                  </div>

                  <div style={{ display: 'flex', gap: '8px', marginTop: 'auto', paddingTop: '6px' }}>
                    <button
                      type="button"
                      onClick={() => onOpenEditor(r.id)}
                      style={{
                        flex: 1, padding: '8px 12px', borderRadius: '10px', cursor: 'pointer',
                        background: 'var(--primary)', border: '1px solid var(--primary-hi)',
                        color: '#F0F5F3', fontWeight: 600, fontSize: '0.82rem', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
                      }}
                    >
                      <Edit3 size={14} /> Open Editor
                    </button>
                    <button
                      type="button"
                      onClick={() => onExportResume(r, 'pdf')}
                      title="Download PDF"
                      style={{
                        padding: '8px 12px', borderRadius: '10px', cursor: 'pointer',
                        background: 'var(--glass-pill)', border: '1px solid var(--border)',
                        color: 'var(--text-1)', fontWeight: 600, fontSize: '0.82rem', display: 'inline-flex', alignItems: 'center', gap: '6px',
                      }}
                    >
                      <Download size={14} /> PDF
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Rename Modal */}
      {renaming && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(6px)', display: 'grid', placeItems: 'center', padding: '16px' }}>
          <div style={{ width: '100%', maxWidth: '420px', background: 'var(--surface-1)', border: '1px solid var(--border-strong)', borderRadius: '18px', padding: '22px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <h3 style={{ margin: 0, color: 'var(--text-1)' }}>Rename & Target Role</h3>
            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-2)', marginBottom: '4px' }}>Resume Title</label>
              <input
                value={renaming.title}
                onChange={(e) => setRenaming((prev) => ({ ...prev, title: e.target.value }))}
                style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--text-1)' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-2)', marginBottom: '4px' }}>Target Career Role</label>
              <input
                value={renaming.target_role}
                onChange={(e) => setRenaming((prev) => ({ ...prev, target_role: e.target.value }))}
                style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--text-1)' }}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button type="button" onClick={() => setRenaming(null)} style={{ padding: '8px 14px', borderRadius: '10px', background: 'transparent', border: '1px solid var(--border)', color: 'var(--text-2)', cursor: 'pointer' }}>Cancel</button>
              <button
                type="button"
                onClick={() => { onRenameResume(renaming.id, renaming.title, renaming.target_role); setRenaming(null) }}
                style={{ padding: '8px 16px', borderRadius: '10px', background: 'var(--primary)', border: '1px solid var(--primary-hi)', color: '#F0F5F3', fontWeight: 600, cursor: 'pointer' }}
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDelete && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(6px)', display: 'grid', placeItems: 'center', padding: '16px' }}>
          <div style={{ width: '100%', maxWidth: '420px', background: 'var(--surface-1)', border: '1px solid rgba(248, 113, 113, 0.45)', borderRadius: '18px', padding: '22px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <h3 style={{ margin: 0, color: '#F87171' }}>Delete Resume?</h3>
            <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-2)', lineHeight: 1.5 }}>
              Are you sure you want to permanently delete <strong>{confirmDelete.title}</strong> and its version snapshots? Your original CertiNexus portfolio certificates will not be affected.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '6px' }}>
              <button type="button" onClick={() => setConfirmDelete(null)} style={{ padding: '8px 14px', borderRadius: '10px', background: 'transparent', border: '1px solid var(--border)', color: 'var(--text-2)', cursor: 'pointer' }}>Cancel</button>
              <button
                type="button"
                onClick={() => { onDeleteResume(confirmDelete.id); setConfirmDelete(null) }}
                style={{ padding: '8px 16px', borderRadius: '10px', background: '#DC2626', border: 'none', color: '#FFFFFF', fontWeight: 600, cursor: 'pointer' }}
              >
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Document Preview Modal */}
      {previewModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(14, 59, 46, 0.68)', backdropFilter: 'blur(10px)', display: 'flex', flexDirection: 'column', padding: '20px', overflowY: 'auto' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', maxWidth: '880px', width: '100%', margin: '0 auto 14px' }}>
            <div style={{ color: '#FFFFFF', fontWeight: 700 }}>{previewModal.title} ({previewModal.page_size})</div>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button type="button" onClick={() => onExportResume(previewModal, 'pdf')} style={{ padding: '7px 14px', borderRadius: '10px', background: 'var(--primary)', border: '1px solid var(--primary-hi)', color: '#fff', fontWeight: 600, cursor: 'pointer' }}>Download PDF</button>
              <button type="button" onClick={() => setPreviewModal(null)} style={{ padding: '7px 14px', borderRadius: '10px', background: 'rgba(255,255,255,0.1)', border: '1px solid var(--border)', color: '#fff', cursor: 'pointer' }}>Close</button>
            </div>
          </div>
          <ResumeDocumentPreview resume={previewModal} zoom={0.88} />
        </div>
      )}
    </div>
  )
}
