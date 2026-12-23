/**
 * CertiNexus AI — Right Contextual Information, Settings & RAG Evaluation Panel
 * Tab 1: Context & Sources (Student context, pending approvals, citations -> /certificates/:id, tools, attachments)
 * Tab 2: AI Settings & Level-3 Memory (Model/provider, default AI mode, privacy guard, pgvector sync)
 * Tab 3: Metrics & RAG Eval (Real latency/TTFT/tokens telemetry + live precision@5/recall@5 RAG evaluator)
 */

import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import {
  FileText, Cpu, Settings, Activity, Plus, Trash2, RefreshCw,
  CheckCircle2, Shield, ChevronRight, Paperclip, Wrench, Loader2, ShieldAlert, BarChart3
} from 'lucide-react'
import toast from 'react-hot-toast'
import { api } from '../../lib/api.js'

export default function RightContextAndSettingsPanel({
  user,
  activeConversation,
  activeTab,
  onTabChange,
  citations = [],
  toolEvents = [],
  approvals = [],
  onResolveApproval,
  attachments = [],
  summary = '',
  modelsCatalog = { providers: {}, models: [] },
  modes = [],
  aiSettings,
  onSaveSettings,
  memories = [],
  onRefreshMemories,
  documentCount = 0,
  uniqueSkills = 0,
  onCollapse,
}) {
  const [internalTab, setInternalTab] = useState('context')
  const tab = activeTab || internalTab
  const setTab = (next) => {
    setInternalTab(next)
    onTabChange?.(next)
  }

  const [memInput, setMemInput] = useState('')
  const [memType, setMemType] = useState('career')
  const [reindexing, setReindexing] = useState(false)
  const [obs, setObs] = useState(null)
  const [loadingObs, setLoadingObs] = useState(false)
  const [ragEval, setRagEval] = useState(null)
  const [evaluatingRag, setEvaluatingRag] = useState(false)

  useEffect(() => {
    if (tab !== 'diagnostics') return
    let active = true
    ;(async () => {
      setLoadingObs(true)
      try {
        const res = await api.getAiObservability()
        if (active) setObs(res)
      } catch {
        if (active) setObs(null)
      } finally {
        if (active) setLoadingObs(false)
      }
    })()
    return () => { active = false }
  }, [tab])

  const handleAddMemory = async (e) => {
    e.preventDefault()
    if (!memInput.trim()) return
    try {
      await api.addAiMemory(memInput.trim(), memType)
      setMemInput('')
      toast.success('Saved to approved student memory')
      onRefreshMemories?.()
    } catch (err) {
      toast.error(err.message || 'Could not save memory')
    }
  }

  const handleDeleteMemory = async (id) => {
    try {
      await api.deleteAiMemory(id)
      toast.success('Removed memory entry')
      onRefreshMemories?.()
    } catch (err) {
      toast.error(err.message || 'Delete failed')
    }
  }

  const handleReindex = async () => {
    setReindexing(true)
    try {
      const res = await api.reindexAiRag()
      toast.success(`Indexed ${res.indexed_chunks} pgvector chunks (${res.embedding_model})`)
    } catch (err) {
      toast.error(err.message || 'Re-index failed')
    } finally {
      setReindexing(false)
    }
  }

  const handleEvaluateRag = async () => {
    setEvaluatingRag(true)
    try {
      const res = await api.evaluateAiRag()
      setRagEval(res)
      toast.success(`Evaluated ${res.evaluated_cases} document benchmark queries`)
    } catch (err) {
      toast.error(err.message || 'RAG evaluation failed')
    } finally {
      setEvaluatingRag(false)
    }
  }

  const activeModelMeta = modelsCatalog.models?.find(
    (m) => m.provider === (activeConversation?.provider || aiSettings?.default_provider) &&
           m.model === (activeConversation?.model || aiSettings?.default_model)
  ) || modelsCatalog.models?.[0]

  const pendingApprovals = approvals.filter((a) => a.status === 'pending')

  return (
    <aside
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        background: 'var(--surface-1)',
        border: '1px solid var(--border)',
        borderRadius: '20px',
        padding: '12px',
        gap: '10px',
        overflow: 'hidden',
        boxShadow: 'var(--shadow-card)',
      }}
    >
      {/* Top Tabs + Collapse */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
        <div style={{ display: 'flex', gap: '4px', flex: 1 }}>
          {[
            { id: 'context', label: 'Context', icon: FileText },
            { id: 'settings', label: 'Settings', icon: Settings },
            { id: 'diagnostics', label: 'Metrics', icon: Activity },
          ].map((t) => {
            const Icon = t.icon
            const active = tab === t.id
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                style={{
                  flex: 1,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '5px',
                  padding: '6px 8px',
                  borderRadius: '9px',
                  border: active ? '1px solid var(--primary)' : '1px solid transparent',
                  background: active ? 'var(--primary)' : 'var(--surface-2)',
                  color: active ? '#FFFFFF' : 'var(--text-2)',
                  fontSize: '0.73rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <Icon size={12} /> {t.label}
              </button>
            )
          })}
        </div>
        {onCollapse && (
          <button type="button" onClick={onCollapse} style={iconBtnStyle} title="Collapse panel">
            <ChevronRight size={15} />
          </button>
        )}
      </div>

      {/* Scrollable Body */}
      <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '12px', paddingRight: '2px' }}>
        {/* TAB 1: CONTEXT & SOURCES */}
        {tab === 'context' && (
          <>
            <div style={cardStyle}>
              <div style={cardHeadStyle}>
                <Cpu size={13} style={{ color: 'var(--primary)' }} /> Authorized Student Context
              </div>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-2)', lineHeight: 1.5 }}>
                <div><strong>{user?.full_name || user?.username}</strong></div>
                <div>{documentCount} uploaded docs • {uniqueSkills} extracted skills</div>
                {activeModelMeta && (
                  <div style={{ marginTop: '4px', color: 'var(--primary)', fontWeight: 600 }}>
                    {activeModelMeta.name} ({activeModelMeta.category})
                  </div>
                )}
              </div>
            </div>

            {pendingApprovals.length > 0 && (
              <div style={{ ...cardStyle, border: '1px solid var(--warn)', background: 'var(--champagne-soft)' }}>
                <div style={{ ...cardHeadStyle, color: 'var(--champagne-ink)' }}>
                  <ShieldAlert size={13} /> Pending Approvals ({pendingApprovals.length})
                </div>
                {pendingApprovals.map((ap) => (
                  <div key={ap.approval_id} style={subCardStyle}>
                    <div style={{ fontSize: '0.73rem', fontWeight: 700, color: 'var(--text-1)' }}>{ap.action_description}</div>
                    <div style={{ display: 'flex', gap: '6px', marginTop: '6px' }}>
                      <button
                        type="button"
                        onClick={() => onResolveApproval?.(ap.approval_id, 'approve', ap.approval_token)}
                        style={{ padding: '4px 9px', borderRadius: '7px', border: 'none', background: 'var(--primary)', color: '#fff', fontSize: '0.7rem', fontWeight: 700, cursor: 'pointer' }}
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => onResolveApproval?.(ap.approval_id, 'reject', ap.approval_token)}
                        style={{ padding: '4px 9px', borderRadius: '7px', border: '1px solid var(--border)', background: 'var(--surface-2)', color: 'var(--text-2)', fontSize: '0.7rem', fontWeight: 600, cursor: 'pointer' }}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div style={cardStyle}>
              <div style={cardHeadStyle}>
                <FileText size={13} style={{ color: 'var(--primary)' }} /> Retrieved Sources ({citations.length})
              </div>
              {citations.length === 0 ? (
                <div style={{ fontSize: '0.75rem', color: 'var(--text-3)' }}>
                  Ask a question about your marksheets, certificates, resume, or projects to see grounded citations here.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
                  {citations.map((c, idx) => (
                    <div key={`${c.document_id || c.title}-${idx}`} style={subCardStyle}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                        <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-1)' }}>
                          [{c.index || idx + 1}] {c.title}
                        </span>
                        <span style={{ fontSize: '0.67rem', fontWeight: 600, color: c.is_confirmed ? 'var(--success)' : 'var(--warn)' }}>
                          {c.is_confirmed ? 'Confirmed' : 'Extracted'}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.69rem', color: 'var(--text-3)', marginTop: '2px' }}>
                        Page {c.page || 1} • {c.section_name || c.document_type}
                      </div>
                      {c.excerpt && (
                        <div style={{ fontSize: '0.71rem', color: 'var(--text-2)', marginTop: '4px', lineHeight: 1.4 }}>
                          {c.excerpt.slice(0, 140)}...
                        </div>
                      )}
                      {c.document_id && (
                        <Link
                          to={`/certificates/${c.document_id}`}
                          style={{ fontSize: '0.7rem', color: 'var(--primary)', textDecoration: 'underline', marginTop: '4px', display: 'inline-block' }}
                        >
                          Open Document Page ▸
                        </Link>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div style={cardStyle}>
              <div style={cardHeadStyle}>
                <Wrench size={13} style={{ color: 'var(--primary)' }} /> Tool Executions ({toolEvents.length})
              </div>
              {toolEvents.length === 0 ? (
                <div style={{ fontSize: '0.74rem', color: 'var(--text-3)' }}>No tools run in this thread yet.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {toolEvents.slice(0, 10).map((t, i) => (
                    <div key={`${t.tool_name}-${i}`} style={{ ...subCardStyle, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <div style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--text-1)', fontFamily: 'var(--font-code)' }}>
                          {t.tool_name}
                        </div>
                        <div style={{ fontSize: '0.67rem', color: 'var(--text-3)' }}>
                          {t.status} {t.execution_time_ms ? `• ${t.execution_time_ms}ms` : ''}
                        </div>
                      </div>
                      <CheckCircle2 size={13} style={{ color: t.status === 'completed' ? 'var(--success)' : 'var(--warn)' }} />
                    </div>
                  ))}
                </div>
              )}
            </div>

            {attachments.length > 0 && (
              <div style={cardStyle}>
                <div style={cardHeadStyle}>
                  <Paperclip size={13} style={{ color: 'var(--primary)' }} /> Attached Files ({attachments.length})
                </div>
                {attachments.map((a) => (
                  <div key={a.id} style={subCardStyle}>
                    <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-1)' }}>{a.filename}</div>
                    <div style={{ fontSize: '0.68rem', color: 'var(--text-3)' }}>
                      {Math.max(1, Math.round((a.file_size || 0) / 1024))} KB • {a.processing_status}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {summary && (
              <div style={cardStyle}>
                <div style={cardHeadStyle}>Conversation Summary (L2)</div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-2)', whiteSpace: 'pre-wrap', lineHeight: 1.45 }}>
                  {summary}
                </div>
              </div>
            )}
          </>
        )}

        {/* TAB 2: AI SETTINGS & LEVEL-3 MEMORY */}
        {tab === 'settings' && aiSettings && (
          <>
            <div style={cardStyle}>
              <div style={cardHeadStyle}>Model & Assistant Behavior</div>
              <label style={labelStyle}>
                Default Model
                <select
                  value={`${aiSettings.default_provider}:${aiSettings.default_model}`}
                  onChange={(e) => {
                    const [prov, ...rest] = e.target.value.split(':')
                    onSaveSettings?.({ default_provider: prov, default_model: rest.join(':') })
                  }}
                  style={inputStyle}
                >
                  {(modelsCatalog.models || []).map((m) => (
                    <option key={m.id} value={m.id} disabled={!m.available}>
                      {m.name} {m.available ? `(${m.category})` : '(Configure key/Ollama)'}
                    </option>
                  ))}
                </select>
              </label>

              {modes.length > 0 && (
                <label style={labelStyle}>
                  Default Assistant Mode
                  <select
                    value={aiSettings.default_mode || 'general'}
                    onChange={(e) => onSaveSettings?.({ default_mode: e.target.value })}
                    style={inputStyle}
                  >
                    {modes.map((m) => (
                      <option key={m.id} value={m.id}>{m.label}</option>
                    ))}
                  </select>
                </label>
              )}

              <label style={labelStyle}>
                Response Style
                <select
                  value={aiSettings.response_style}
                  onChange={(e) => onSaveSettings?.({ response_style: e.target.value })}
                  style={inputStyle}
                >
                  <option value="concise">Concise</option>
                  <option value="balanced">Balanced</option>
                  <option value="detailed">Detailed</option>
                  <option value="academic">Academic</option>
                  <option value="professional">Professional</option>
                  <option value="technical">Technical</option>
                </select>
              </label>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                <label style={labelStyle}>
                  Explanation Level
                  <select
                    value={aiSettings.explanation_level}
                    onChange={(e) => onSaveSettings?.({ explanation_level: e.target.value })}
                    style={inputStyle}
                  >
                    <option value="beginner">Beginner</option>
                    <option value="university">University</option>
                    <option value="expert">Senior Engineer</option>
                  </select>
                </label>
                <label style={labelStyle}>
                  Language
                  <select
                    value={aiSettings.preferred_language}
                    onChange={(e) => onSaveSettings?.({ preferred_language: e.target.value })}
                    style={inputStyle}
                  >
                    <option value="en">English</option>
                    <option value="en-GB">English (UK/IN)</option>
                    <option value="hi">Hindi</option>
                    <option value="ta">Tamil</option>
                  </select>
                </label>
              </div>

              <label style={labelStyle}>
                Temperature: {Number(aiSettings.temperature || 0.35).toFixed(2)}
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={aiSettings.temperature}
                  onChange={(e) => onSaveSettings?.({ temperature: Number(e.target.value) })}
                  style={{ accentColor: '#2E7D5B' }}
                />
              </label>

              <label style={labelStyle}>
                Max Output Tokens: {aiSettings.max_tokens}
                <input
                  type="range"
                  min={300}
                  max={4000}
                  step={100}
                  value={aiSettings.max_tokens}
                  onChange={(e) => onSaveSettings?.({ max_tokens: Number(e.target.value) })}
                  style={{ accentColor: '#2E7D5B' }}
                />
              </label>
            </div>

            <div style={cardStyle}>
              <div style={cardHeadStyle}>
                <Shield size={13} style={{ color: 'var(--primary)' }} /> Privacy, RAG & Retrieval
              </div>
              {[
                { key: 'streaming_enabled', label: 'Real-time Token Streaming' },
                { key: 'allow_portfolio_rag', label: 'Hybrid pgvector Portfolio RAG' },
                { key: 'allow_memory', label: 'Use Approved Personal Memory' },
                { key: 'allow_external_for_private_docs', label: 'Allow external LLMs when ID docs exist (PII masked)' },
              ].map((t) => (
                <label key={t.key} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.75rem', color: 'var(--text-1)', cursor: 'pointer', marginBottom: '4px' }}>
                  <input
                    type="checkbox"
                    checked={Boolean(aiSettings[t.key])}
                    onChange={(e) => onSaveSettings?.({ [t.key]: e.target.checked })}
                    style={{ accentColor: '#2E7D5B' }}
                  />
                  <span>{t.label}</span>
                </label>
              ))}

              <button
                type="button"
                onClick={handleReindex}
                disabled={reindexing}
                className="ei-btn-soft"
                style={{ width: '100%', height: '34px', fontSize: '0.75rem' }}
              >
                {reindexing ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
                Re-index Portfolio Vectors (pgvector)
              </button>
            </div>

            <div style={cardStyle}>
              <div style={cardHeadStyle}>Approved Persistent Memory ({memories.length})</div>
              <form onSubmit={handleAddMemory} style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '6px' }}>
                <input
                  value={memInput}
                  onChange={(e) => setMemInput(e.target.value)}
                  placeholder="e.g. Targeting backend SDE roles"
                  style={inputStyle}
                />
                <div style={{ display: 'flex', gap: '6px' }}>
                  <select value={memType} onChange={(e) => setMemType(e.target.value)} style={{ ...inputStyle, flex: 1 }}>
                    <option value="career">Career Goal</option>
                    <option value="academic">Academic</option>
                    <option value="preference">Preference</option>
                  </select>
                  <button
                    type="submit"
                    className="ei-btn-primary"
                    style={{ height: '31px', fontSize: '0.73rem', padding: '0 10px' }}
                  >
                    <Plus size={12} /> Save
                  </button>
                </div>
              </form>
              {memories.map((m) => (
                <div key={m.id} style={{ ...subCardStyle, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '6px' }}>
                  <div>
                    <span style={{ fontSize: '0.65rem', color: 'var(--primary)', textTransform: 'uppercase', fontWeight: 700 }}>{m.memory_type}</span>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-1)' }}>{m.memory_content}</div>
                  </div>
                  <button type="button" onClick={() => handleDeleteMemory(m.id)} style={{ background: 'none', border: 'none', color: 'var(--text-3)', cursor: 'pointer' }}>
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>
          </>
        )}

        {/* TAB 3: OBSERVABILITY METRICS & RAG EVALUATION */}
        {tab === 'diagnostics' && (
          <>
            <div style={cardStyle}>
              <div style={cardHeadStyle}>
                <Activity size={13} style={{ color: 'var(--primary)' }} /> Workspace Observability
              </div>
              {loadingObs ? (
                <div style={{ fontSize: '0.76rem', color: 'var(--text-3)' }}>Loading real metrics...</div>
              ) : !obs || obs.total_requests === 0 ? (
                <div style={{ fontSize: '0.75rem', color: 'var(--text-3)' }}>
                  No recorded telemetry yet. Send a message to capture real first-token latency, RAG retrieval timing, and tool execution stats.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                    <div style={statBox}><span>Requests</span><strong>{obs.total_requests}</strong></div>
                    <div style={statBox}><span>Avg 1st Token</span><strong>{obs.avg_first_token_ms} ms</strong></div>
                    <div style={statBox}><span>Avg Latency</span><strong>{obs.avg_latency_ms} ms</strong></div>
                    <div style={statBox}><span>Avg RAG Search</span><strong>{obs.avg_retrieval_ms} ms</strong></div>
                    <div style={statBox}><span>Tool Calls</span><strong>{obs.total_tool_calls}</strong></div>
                    <div style={statBox}><span>Failure Rate</span><strong>{obs.failure_rate_pct}%</strong></div>
                  </div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-2)', marginTop: '2px' }}>
                    <strong>Providers:</strong>{' '}
                    {Object.entries(obs.providers_used || {}).map(([k, v]) => `${k} (${v})`).join(', ')}
                  </div>
                </div>
              )}
            </div>

            <div style={cardStyle}>
              <div style={cardHeadStyle}>
                <BarChart3 size={13} style={{ color: 'var(--ai)' }} /> Hybrid RAG Evaluation
              </div>
              <div style={{ fontSize: '0.73rem', color: 'var(--text-2)' }}>
                Benchmark retrieval precision@5, recall@5, and citation coverage against your own authorized uploaded documents.
              </div>
              <button
                type="button"
                onClick={handleEvaluateRag}
                disabled={evaluatingRag}
                className="ei-btn-soft"
                style={{ width: '100%', height: '34px', fontSize: '0.75rem' }}
              >
                {evaluatingRag ? <Loader2 size={13} className="animate-spin" /> : <BarChart3 size={13} />}
                Run RAG Benchmark
              </button>
              {ragEval && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px', marginTop: '4px' }}>
                  <div style={statBox}><span>Docs Tested</span><strong>{ragEval.evaluated_cases}</strong></div>
                  <div style={statBox}><span>Precision@5</span><strong>{ragEval.precision_at_5}</strong></div>
                  <div style={statBox}><span>Recall@5</span><strong>{ragEval.recall_at_5}</strong></div>
                  <div style={statBox}><span>Citation Rate</span><strong>{ragEval.citation_coverage}</strong></div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </aside>
  )
}

const cardStyle = {
  background: 'var(--surface-2)',
  border: '1px solid var(--border)',
  borderRadius: '14px',
  padding: '11px',
  display: 'flex',
  flexDirection: 'column',
  gap: '7px',
}

const subCardStyle = {
  background: 'var(--surface-1)',
  border: '1px solid var(--border)',
  borderRadius: '10px',
  padding: '7px 9px',
}

const cardHeadStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: '6px',
  fontSize: '0.72rem',
  fontWeight: 700,
  color: 'var(--text-1)',
  textTransform: 'uppercase',
  letterSpacing: '0.04em',
}

const labelStyle = {
  display: 'flex',
  flexDirection: 'column',
  gap: '3px',
  fontSize: '0.72rem',
  fontWeight: 600,
  color: 'var(--text-2)',
}

const inputStyle = {
  width: '100%',
  padding: '6px 8px',
  borderRadius: '8px',
  border: '1px solid var(--border)',
  background: 'var(--surface-1)',
  color: 'var(--text-1)',
  fontSize: '0.76rem',
  outline: 'none',
  boxSizing: 'border-box',
}

const statBox = {
  background: 'var(--surface-1)',
  border: '1px solid var(--border)',
  borderRadius: '8px',
  padding: '7px 8px',
  display: 'flex',
  flexDirection: 'column',
  fontSize: '0.7rem',
  color: 'var(--text-3)',
}

const iconBtnStyle = {
  width: '30px',
  height: '30px',
  borderRadius: '8px',
  border: '1px solid var(--border)',
  background: 'var(--surface-2)',
  color: 'var(--text-1)',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
}
