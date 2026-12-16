/**
 * CertiNexus AI — Resume Versions, Export History & Settings/Privacy Panel
 * Supports manual snapshots, version restore, tailored copy creation,
 * General/Export settings, 1-Click Save to Portfolio, and private uploaded file deletion.
 */

import { useState, useEffect } from 'react'
import {
  History, RotateCcw, Plus, Settings, Shield, FileDown,
  Trash2, CheckCircle2, Copy, BookmarkCheck, Loader2, FolderArchive
} from 'lucide-react'
import { api } from '../../lib/api.js'
import { ROLE_SUGGESTIONS } from './resumeConstants.js'

export default function VersionAndSettingsPanel({
  resume,
  onUpdateMeta,
  onCreateSnapshot,
  onRestoreVersion,
  onDuplicateTailored,
  onExportResume,
  onSaveToPortfolio,
  savingPortfolio = false,
}) {
  const [subtab, setSubtab] = useState('versions') // 'versions' | 'settings' | 'privacy'
  const [snapLabel, setSnapLabel] = useState('')
  const [snapBusy, setSnapBusy] = useState(false)
  const [restoreConfirmId, setRestoreConfirmId] = useState(null)
  const [renamingId, setRenamingId] = useState(null)
  const [renameText, setRenameText] = useState('')
  const [compareResult, setCompareResult] = useState(null)

  const [tailorTitle, setTailorTitle] = useState(`${resume?.title || 'Resume'} (Tailored)`)
  const [tailorRole, setTailorRole] = useState(resume?.target_role || 'Software Developer')

  const [imports, setImports] = useState([])
  const [loadingImports, setLoadingImports] = useState(false)
  const [importMsg, setImportMsg] = useState('')

  useEffect(() => {
    if (subtab !== 'privacy') return
    let active = true
    ;(async () => {
      setLoadingImports(true)
      try {
        const data = await api.listResumeImports()
        if (active) setImports(data?.imports || [])
      } catch {
        if (active) setImports([])
      } finally {
        if (active) setLoadingImports(false)
      }
    })()
    return () => { active = false }
  }, [subtab])

  const handleSaveSnap = async () => {
    setSnapBusy(true)
    try {
      await onCreateSnapshot?.(snapLabel.trim() || `Manual Snapshot ${new Date().toLocaleTimeString()}`)
      setSnapLabel('')
    } finally {
      setSnapBusy(false)
    }
  }

  const handleDeleteImport = async (impId) => {
    setImportMsg('')
    try {
      await api.deleteResumeImport(impId)
      setImports((prev) => prev.filter((x) => x.id !== impId))
      setImportMsg('Uploaded import file permanently deleted from Supabase Storage.')
    } catch (err) {
      setImportMsg(err.message || 'Could not delete import')
    }
  }

  const settings = resume?.settings || {}

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      {/* Sub-navigation pills */}
      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
        {[
          { id: 'versions', label: 'Versions & Tailoring', icon: History },
          { id: 'settings', label: 'Settings & Exports', icon: Settings },
          { id: 'privacy', label: 'Privacy & Uploads', icon: Shield },
        ].map((t) => {
          const Icon = t.icon
          const active = subtab === t.id
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubtab(t.id)}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: '6px',
                padding: '7px 12px', borderRadius: '10px', cursor: 'pointer',
                border: active ? '1px solid var(--primary)' : '1px solid var(--border)',
                background: active ? 'var(--primary)' : 'var(--surface-2)',
                color: active ? '#FFFFFF' : 'var(--text-2)',
                fontSize: '12.5px', fontWeight: 600,
              }}
            >
              <Icon size={13} /> {t.label}
            </button>
          )
        })}
      </div>

      {/* VERSIONS & TAILORING */}
      {subtab === 'versions' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {/* Create Snapshot */}
          <div style={cardStyle}>
            <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-1)', marginBottom: '6px' }}>
              Create Version Snapshot (Current: v{resume?.current_version || 1})
            </div>
            <div style={{ display: 'flex', gap: '8px' }}>
              <input
                value={snapLabel}
                onChange={(e) => setSnapLabel(e.target.value)}
                placeholder="Snapshot label (e.g. Before Google SWE Tailoring)"
                style={{ ...inputStyle, flex: 1 }}
              />
              <button
                type="button"
                onClick={handleSaveSnap}
                disabled={snapBusy}
                style={btnPrimary}
              >
                {snapBusy ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
                Snapshot
              </button>
            </div>
          </div>

          {/* Create Independent Tailored Copy */}
          <div style={cardStyle}>
            <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-1)', marginBottom: '6px' }}>
              Create Independent Tailored Version
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text-3)', marginBottom: '10px' }}>
              Clones this resume for another career track without modifying your Master Resume.
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '8px' }}>
              <input
                value={tailorTitle}
                onChange={(e) => setTailorTitle(e.target.value)}
                placeholder="New resume title"
                style={inputStyle}
              />
              <input
                list="tailor-role-list"
                value={tailorRole}
                onChange={(e) => setTailorRole(e.target.value)}
                placeholder="Target role"
                style={inputStyle}
              />
              <datalist id="tailor-role-list">
                {ROLE_SUGGESTIONS.map((r) => <option key={r} value={r} />)}
              </datalist>
            </div>
            <button
              type="button"
              onClick={() => onDuplicateTailored?.(tailorTitle, tailorRole)}
              style={btnSecondary}
            >
              <Copy size={13} /> Duplicate as Tailored Resume
            </button>
          </div>

          {/* Saved Version History */}
          <div style={cardStyle}>
            <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-1)', marginBottom: '10px' }}>
              Saved Snapshots ({(resume?.versions || []).length})
            </div>
            {(resume?.versions || []).length === 0 ? (
              <div style={{ fontSize: '12.5px', color: 'var(--text-3)' }}>No snapshots recorded yet.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {(resume?.versions || []).map((v) => (
                  <div
                    key={v.id}
                    style={{
                      padding: '10px 12px', borderRadius: '10px',
                      border: '1px solid var(--border)', background: 'rgba(255,255,255,0.02)',
                      display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap',
                    }}
                  >
                      <div>
                        {renamingId === v.id ? (
                          <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                            <input
                              value={renameText}
                              onChange={(e) => setRenameText(e.target.value)}
                              style={{ padding: '4px 8px', borderRadius: '7px', border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text-1)', fontSize: '12px' }}
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                if (!renameText.trim()) return
                                try {
                                  await api.renameResumeVersion(resume.id, v.id, renameText.trim())
                                  setRenamingId(null)
                                  v.label = renameText.trim()
                                } catch {
                                  // handled upstream
                                }
                              }}
                              style={{ ...btnPrimary, padding: '4px 9px', fontSize: '11px' }}
                            >
                              Save
                            </button>
                          </div>
                        ) : (
                          <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-1)' }}>
                            v{v.version_number} — {v.label || 'Snapshot'}
                          </div>
                        )}
                        <div style={{ fontSize: '11px', color: 'var(--text-3)', marginTop: '2px' }}>
                          {v.created_at ? new Date(v.created_at).toLocaleString() : 'Just now'}
                          {v.changed_sections?.length ? ` • Modified: ${v.changed_sections.join(', ')}` : ''}
                        </div>
                      </div>
                      {restoreConfirmId === v.id ? (
                        <div style={{ display: 'flex', gap: '6px' }}>
                          <button
                            type="button"
                            onClick={() => {
                              setRestoreConfirmId(null)
                              onRestoreVersion?.(v.id)
                            }}
                            style={{ ...btnPrimary, padding: '5px 10px', fontSize: '11.5px' }}
                          >
                            Confirm Restore
                          </button>
                          <button
                            type="button"
                            onClick={() => setRestoreConfirmId(null)}
                            style={{ ...btnSecondary, padding: '5px 9px', fontSize: '11.5px' }}
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const diff = await api.compareResumeVersions(resume.id, v.id)
                                setCompareResult(diff)
                              } catch {
                                setCompareResult(null)
                              }
                            }}
                            style={{ ...btnSecondary, padding: '5px 9px', fontSize: '11.5px' }}
                          >
                            Compare
                          </button>
                          <button
                            type="button"
                            onClick={() => { setRenamingId(v.id); setRenameText(v.label || '') }}
                            style={{ ...btnSecondary, padding: '5px 9px', fontSize: '11.5px' }}
                          >
                            Rename
                          </button>
                          <button
                            type="button"
                            onClick={() => setRestoreConfirmId(v.id)}
                            style={{ ...btnSecondary, padding: '5px 10px', fontSize: '11.5px' }}
                          >
                            <RotateCcw size={12} /> Restore
                          </button>
                        </div>
                      )}
                  </div>
                ))}
              </div>
            )}
            {compareResult && (
              <div style={{ marginTop: '10px', padding: '10px 12px', borderRadius: '10px', border: '1px solid var(--primary)', background: 'rgba(94,190,151,0.08)', fontSize: '12px' }}>
                <div style={{ fontWeight: 700, color: 'var(--primary-hi)', marginBottom: '4px' }}>
                  Comparison: {compareResult.v1?.label} vs {compareResult.v2?.label}
                </div>
                <div style={{ color: 'var(--text-2)' }}>
                  Title changed: {compareResult.title_changed ? 'Yes' : 'No'} · Template changed: {compareResult.template_changed ? 'Yes' : 'No'} · Summary changed: {compareResult.summary_changed ? 'Yes' : 'No'}
                </div>
                {(compareResult.section_diffs || []).map((d, di) => (
                  <div key={di} style={{ color: 'var(--text-1)', marginTop: '3px' }}>
                    • {d.section_type}: {d.v1_entries} → {d.v2_entries} entries ({d.delta >= 0 ? `+${d.delta}` : d.delta})
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SETTINGS & EXPORTS */}
      {subtab === 'settings' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div style={cardStyle}>
            <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-1)', marginBottom: '10px' }}>
              General Resume Settings
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <label style={labelStyle}>
                Resume Title
                <input
                  value={resume?.title || ''}
                  onChange={(e) => onUpdateMeta?.({ title: e.target.value })}
                  style={inputStyle}
                />
              </label>
              <label style={labelStyle}>
                Target Role
                <input
                  value={resume?.target_role || ''}
                  onChange={(e) => onUpdateMeta?.({ target_role: e.target.value })}
                  style={inputStyle}
                />
              </label>
              <label style={labelStyle}>
                Language
                <select
                  value={resume?.language || 'en'}
                  onChange={(e) => onUpdateMeta?.({ language: e.target.value })}
                  style={inputStyle}
                >
                  <option value="en">English (US/Global)</option>
                  <option value="en-GB">English (UK/India)</option>
                  <option value="hi">Hindi (Regional Support)</option>
                  <option value="de">German</option>
                  <option value="fr">French</option>
                </select>
              </label>
              <label style={labelStyle}>
                Region / Page Standard
                <select
                  value={resume?.page_size || 'A4'}
                  onChange={(e) => onUpdateMeta?.({ page_size: e.target.value })}
                  style={inputStyle}
                >
                  <option value="A4">A4 (India / Europe / Global)</option>
                  <option value="Letter">US Letter (North America)</option>
                </select>
              </label>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '12px', fontSize: '12.5px', color: 'var(--text-1)', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={Boolean(resume?.is_master)}
                onChange={(e) => onUpdateMeta?.({ is_master: e.target.checked })}
              />
              Mark as Master Resume (Primary source-of-truth CV)
            </label>
          </div>

          <div style={cardStyle}>
            <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-1)', marginBottom: '10px' }}>
              Export, Print & Portfolio Sync
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '10px', marginBottom: '12px' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', color: 'var(--text-1)', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={settings.show_page_numbers !== false}
                  onChange={(e) =>
                    onUpdateMeta?.({ settings: { ...settings, show_page_numbers: e.target.checked } })
                  }
                />
                Include page numbering in footer
              </label>
              <label style={labelStyle}>
                Custom Subtle Footer Note (Optional)
                <input
                  value={settings.footer_text || ''}
                  onChange={(e) =>
                    onUpdateMeta?.({ settings: { ...settings, footer_text: e.target.value } })
                  }
                  placeholder="e.g. Portfolio verified via CertiNexus AI"
                  style={inputStyle}
                />
              </label>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              <button
                type="button"
                onClick={() => onExportResume?.('pdf')}
                style={btnPrimary}
              >
                <FileDown size={14} /> Export Vector PDF ({resume?.page_size || 'A4'})
              </button>
              <button
                type="button"
                onClick={() => onExportResume?.('docx')}
                style={btnSecondary}
              >
                <FileDown size={14} /> Export Editable DOCX
              </button>
              <button
                type="button"
                onClick={onSaveToPortfolio}
                disabled={savingPortfolio}
                style={btnSecondary}
              >
                {savingPortfolio ? <Loader2 size={14} className="animate-spin" /> : <BookmarkCheck size={14} />}
                1-Click Save to Portfolio
              </button>
            </div>

            {(resume?.exports || []).length > 0 && (
              <div style={{ marginTop: '14px', borderTop: '1px solid var(--border)', paddingTop: '10px' }}>
                <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-2)', marginBottom: '6px' }}>
                  Recent Supabase Storage Exports
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                  {(resume?.exports || []).map((ex) => (
                    <div key={ex.id} style={{ fontSize: '11.5px', color: 'var(--text-3)', display: 'flex', justifyContent: 'space-between' }}>
                      <span>
                        <CheckCircle2 size={11} style={{ display: 'inline', marginRight: '4px', color: '#5EBE97' }} />
                        {String(ex.format || 'pdf').toUpperCase()} ({ex.page_size}) • {Math.max(1, Math.round((ex.file_size || 0) / 1024))} KB
                      </span>
                      <span>{ex.created_at ? new Date(ex.created_at).toLocaleDateString() : ''}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* PRIVACY & UPLOADED IMPORTS */}
      {subtab === 'privacy' && (
        <div style={cardStyle}>
          <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-1)', marginBottom: '6px' }}>
            Privacy & Imported Resume Source Files
          </div>
          <div style={{ fontSize: '12px', color: 'var(--text-3)', marginBottom: '12px', lineHeight: 1.5 }}>
            Uploaded resumes used for import parsing are archived privately in your Supabase Storage account.
            Identity documents (Aadhaar/PAN) from your vault are automatically excluded from resume builders.
            You may permanently delete any imported source file below.
          </div>

          {importMsg && (
            <div style={{ fontSize: '12px', color: '#5EBE97', marginBottom: '10px', fontWeight: 600 }}>
              {importMsg}
            </div>
          )}

          {loadingImports ? (
            <div style={{ fontSize: '12.5px', color: 'var(--text-3)' }}>Loading import records...</div>
          ) : imports.length === 0 ? (
            <div style={{ fontSize: '12.5px', color: 'var(--text-3)', padding: '12px', border: '1px dashed var(--border)', borderRadius: '10px', textAlign: 'center' }}>
              <FolderArchive size={18} style={{ display: 'inline', marginBottom: '4px' }} />
              <div>No uploaded resume import files stored.</div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {imports.map((imp) => (
                <div
                  key={imp.id}
                  style={{
                    padding: '10px 12px', borderRadius: '10px',
                    border: '1px solid var(--border)', background: 'rgba(255,255,255,0.02)',
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-1)' }}>
                      {imp.original_filename}
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--text-3)' }}>
                      Status: {imp.extraction_status} • {imp.created_at ? new Date(imp.created_at).toLocaleString() : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteImport(imp.id)}
                    style={{
                      display: 'inline-flex', alignItems: 'center', gap: '5px',
                      padding: '6px 10px', borderRadius: '8px', border: '1px solid rgba(239,68,68,0.4)',
                      background: 'rgba(239,68,68,0.12)', color: '#fca5a5', cursor: 'pointer', fontSize: '12px',
                    }}
                  >
                    <Trash2 size={12} /> Delete File
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

const cardStyle = {
  background: 'var(--surface-glass)',
  border: '1px solid var(--border)',
  borderRadius: '14px',
  padding: '14px',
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

const btnPrimary = {
  display: 'inline-flex', alignItems: 'center', gap: '6px',
  padding: '8px 14px', borderRadius: '9px', border: 'none',
  background: 'linear-gradient(135deg, #2E7D5B, #174D38)',
  color: '#fff', fontSize: '12.5px', fontWeight: 700, cursor: 'pointer',
}

const btnSecondary = {
  display: 'inline-flex', alignItems: 'center', gap: '6px',
  padding: '8px 12px', borderRadius: '9px', border: '1px solid var(--border)',
  background: 'rgba(255,255,255,0.04)',
  color: 'var(--text-1)', fontSize: '12.5px', fontWeight: 600, cursor: 'pointer',
}
