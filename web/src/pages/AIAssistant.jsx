/**
 * CertiNexus AI — Production AI Assistant Workspace
 * Combines @assistant-ui/react headless primitives, real-time SSE streaming,
 * multi-LLM provider routing, hybrid pgvector RAG with citations, allowlisted tool execution
 * indicators, 3-level memory, multimodal attachments, and full conversation management.
 *
 * Renders inside <main> strictly below the existing floating capsule navbar.
 */

import { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  AssistantRuntimeProvider,
  ComposerPrimitive,
  MessagePrimitive,
  ThreadPrimitive,
  useAuiState,
  useExternalStoreRuntime,
} from '@assistant-ui/react'
import {
  Bot, User, Send, Square, Paperclip, Mic, MicOff, Sparkles, Copy, Check,
  RotateCcw, ThumbsUp, ThumbsDown, Volume2, VolumeX, Edit3, Trash2, FileText,
  Wrench, AlertTriangle, X, Loader2, ArrowRight,
  Cpu, PanelLeftOpen, PanelRightOpen, Download, Play
} from 'lucide-react'
import toast from 'react-hot-toast'
import { api } from '../lib/api.js'
import { useAuth } from '../lib/auth.jsx'
import { useSkillStats } from '../hooks/useSkillStats.js'
import MarkdownMessageRenderer from '../components/chat/MarkdownMessageRenderer.jsx'
import ConversationSidebar from '../components/chat/ConversationSidebar.jsx'
import RightContextAndSettingsPanel from '../components/chat/RightContextAndSettingsPanel.jsx'

const ACCEPTED_MIME_EXT = '.pdf,.docx,.txt,.md,.png,.jpg,.jpeg,.webp'
const MAX_UPLOAD_BYTES = 12 * 1024 * 1024

const EMPTY_CATEGORY_CARDS = [
  {
    key: 'Academic',
    accent: 'var(--primary)',
    prompts: [
      'Analyze my academic performance.',
      'Summarize my semester results.',
      'Identify my strongest subjects.',
      'Help me improve my academic progress.',
    ],
  },
  {
    key: 'Documents',
    accent: 'var(--info)',
    prompts: [
      'Summarize my uploaded certificates.',
      'Find important details in my documents.',
      'Explain the information in my marksheet.',
      'Identify missing information in my portfolio.',
    ],
  },
  {
    key: 'Career',
    accent: 'var(--warn)',
    prompts: [
      'Review my resume.',
      'Suggest improvements for an SDE role.',
      'Identify skill gaps for software development.',
      'Help me prepare for placements.',
    ],
  },
  {
    key: 'Projects',
    accent: 'var(--ai)',
    prompts: [
      'Analyze my projects.',
      'Suggest improvements to my portfolio.',
      'Identify technologies used across my projects.',
      'Help me explain my projects in interviews.',
    ],
  },
]

function AssistantThreadMessage({
  onCopy,
  copiedId,
  onRegenerate,
  onContinue,
  onRetry,
  onFeedback,
  onSpeak,
  speakingId,
  onFollowupClick,
}) {
  const tMsg = useAuiState((s) => s.message)
  const custom = tMsg?.metadata?.custom || {}
  const contentText = tMsg?.content?.find((p) => p.type === 'text')?.text || custom.content || ''
  const citations = custom.citations || custom.message_parts?.find((p) => p.type === 'citations')?.items || []
  const tools = custom.tools || custom.message_parts?.find((p) => p.type === 'tools')?.items || []
  const followups = custom.followups || custom.message_parts?.find((p) => p.type === 'followups')?.items || []
  const status = custom.status || 'completed'

  return (
    <MessagePrimitive.Root
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-start',
        gap: '8px',
        padding: '6px 0',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '880px',
          background: 'var(--surface-2)',
          border: `1px solid ${status === 'error' ? 'var(--danger)' : 'var(--border)'}`,
          borderRadius: '16px',
          padding: '15px 18px',
          color: 'var(--text-1)',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        {/* Header Row */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px', gap: '10px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span
              style={{
                width: '24px', height: '24px', borderRadius: '8px',
                background: 'var(--ai-soft)',
                border: '1px solid color-mix(in srgb, var(--lavender) 65%, var(--border))',
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: 'var(--ai)',
              }}
            >
              <Bot size={14} />
            </span>
            <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-1)' }}>
              CertiNexus AI
            </span>
            {custom.model && (
              <span style={{ fontSize: '0.68rem', padding: '2px 7px', borderRadius: '999px', background: 'var(--ai-soft)', color: 'var(--ai)', border: '1px solid color-mix(in srgb, var(--lavender) 60%, var(--border))', fontWeight: 600 }}>
                {custom.provider}:{custom.model}
              </span>
            )}
            {status === 'streaming' && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.71rem', color: 'var(--ai)', fontWeight: 600 }}>
                <Loader2 size={12} className="animate-spin" /> Streaming...
              </span>
            )}
            {status === 'interrupted' && (
              <span style={{ fontSize: '0.7rem', color: 'var(--warn)', fontWeight: 600 }}>
                Stopped cleanly (partial)
              </span>
            )}
          </div>

          {custom.latency_ms > 0 && status === 'completed' && (
            <span style={{ fontSize: '0.68rem', color: 'var(--text-3)' }}>
              {custom.first_token_ms ? `1st token ${Math.round(custom.first_token_ms)}ms • ` : ''}
              {Math.round(custom.latency_ms)}ms
              {custom.token_usage?.total_tokens ? ` • ${custom.token_usage.total_tokens} tokens` : ''}
            </span>
          )}
        </div>

        {/* Live Tool Execution Strip */}
        {tools.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '10px' }}>
            {tools.map((tr, i) => (
              <span
                key={`${tr.tool_name}-${i}`}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: '5px',
                  padding: '3px 9px', borderRadius: '999px',
                  background: 'var(--sky-soft)', border: '1px solid color-mix(in srgb, var(--info) 30%, var(--border))',
                  fontSize: '0.7rem', color: 'var(--sky-ink)', fontFamily: 'var(--font-code)',
                }}
              >
                {tr.status === 'running' ? <Loader2 size={10} className="animate-spin" /> : <Wrench size={10} />}
                <span>{tr.tool_name}</span>
                {tr.execution_time_ms ? <span style={{ opacity: 0.7 }}>{tr.execution_time_ms}ms</span> : null}
              </span>
            ))}
          </div>
        )}

        {/* Markdown Body */}
        {contentText ? (
          <MarkdownMessageRenderer content={contentText} />
        ) : status === 'streaming' ? (
          <div style={{ fontSize: '0.84rem', color: 'var(--text-3)' }}>Retrieving verified records & reasoning...</div>
        ) : (
          <div style={{ fontSize: '0.84rem', color: 'var(--text-3)' }}>Empty response.</div>
        )}

        {/* Grounded Source Citations Chips */}
        {citations.length > 0 && (
          <div style={{ marginTop: '12px', paddingTop: '10px', borderTop: '1px solid rgba(94, 190, 151, 0.16)', display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
            <span style={{ fontSize: '0.69rem', fontWeight: 700, color: 'var(--text-3)', textTransform: 'uppercase', marginRight: '4px' }}>
              Sources:
            </span>
            {citations.map((cit, idx) => (
              cit.document_id ? (
                <Link
                  key={`${cit.document_id}-${idx}`}
                  to={`/certificates/${cit.document_id}`}
                  style={citeChipStyle}
                  title={`${cit.title} — Page ${cit.page || 1} (${cit.is_confirmed ? 'Confirmed' : 'Extracted'})`}
                >
                  <FileText size={11} style={{ color: '#5EBE97' }} />
                  <span>[{cit.index || idx + 1}] {cit.title} • p.{cit.page || 1}</span>
                </Link>
              ) : (
                <span key={idx} style={citeChipStyle}>
                  <FileText size={11} /> [{cit.index || idx + 1}] {cit.title}
                </span>
              )
            ))}
          </div>
        )}

        {/* Response Actions Bar */}
        {status !== 'streaming' && (
          <div style={{ marginTop: '10px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
              <button type="button" onClick={() => onCopy?.(tMsg.id, contentText)} style={msgActionBtn} title="Copy response">
                {copiedId === tMsg.id ? <Check size={13} style={{ color: '#5EBE97' }} /> : <Copy size={13} />}
                <span>{copiedId === tMsg.id ? 'Copied' : 'Copy'}</span>
              </button>
              <button type="button" onClick={() => onRegenerate?.(tMsg.id)} style={msgActionBtn} title="Regenerate response">
                <RotateCcw size={13} /> Regenerate
              </button>
              {status === 'interrupted' ? (
                <button type="button" onClick={() => onRetry?.(tMsg.id)} style={{ ...msgActionBtn, color: '#F5B942' }}>
                  <Play size={13} /> Retry
                </button>
              ) : (
                <button type="button" onClick={() => onContinue?.()} style={msgActionBtn}>
                  <ArrowRight size={13} /> Continue
                </button>
              )}
              <button
                type="button"
                onClick={() => onSpeak?.(tMsg.id, contentText)}
                style={msgActionBtn}
                title="Read aloud"
              >
                {speakingId === tMsg.id ? <VolumeX size={13} style={{ color: '#5EBE97' }} /> : <Volume2 size={13} />}
              </button>
              <button
                type="button"
                onClick={() => onFeedback?.(tMsg.id, custom.feedback === 'up' ? null : 'up')}
                style={{ ...msgActionBtn, color: custom.feedback === 'up' ? '#5EBE97' : 'var(--text-3)' }}
                title="Good response"
              >
                <ThumbsUp size={13} />
              </button>
              <button
                type="button"
                onClick={() => onFeedback?.(tMsg.id, custom.feedback === 'down' ? null : 'down')}
                style={{ ...msgActionBtn, color: custom.feedback === 'down' ? '#fca5a5' : 'var(--text-3)' }}
                title="Bad response"
              >
                <ThumbsDown size={13} />
              </button>
            </div>
          </div>
        )}

        {/* Follow-up Suggestions */}
        {status === 'completed' && followups.length > 0 && (
          <div style={{ marginTop: '10px', display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
            {followups.map((fq) => (
              <button
                key={fq}
                type="button"
                onClick={() => onFollowupClick?.(fq)}
                style={{
                  padding: '5px 10px',
                  borderRadius: '999px',
                  border: '1px solid var(--border-strong)',
                  background: 'var(--surface-soft)',
                  color: 'var(--text-1)',
                  fontSize: '0.73rem',
                  fontWeight: 500,
                  cursor: 'pointer',
                }}
              >
                {fq} ↗
              </button>
            ))}
          </div>
        )}
      </div>
    </MessagePrimitive.Root>
  )
}

function UserThreadMessage({ onCopy, copiedId, onEditSubmit, onDelete }) {
  const tMsg = useAuiState((s) => s.message)
  const custom = tMsg?.metadata?.custom || {}
  const text = tMsg?.content?.find((p) => p.type === 'text')?.text || custom.content || ''
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(text)

  return (
    <MessagePrimitive.Root
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-end',
        padding: '6px 0',
      }}
    >
      <div
        style={{
          maxWidth: '78%',
          background: 'linear-gradient(135deg, #2E7D5B, #174D38)',
          border: '1px solid rgba(23, 77, 56, 0.3)',
          borderRadius: '16px 16px 4px 16px',
          padding: '12px 15px',
          color: '#FFFFFF',
          boxShadow: '0 8px 20px -8px rgba(23, 77, 56, 0.35)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.7rem', color: '#D6F7E8', fontWeight: 700, marginBottom: '4px' }}>
          <User size={11} /> You
        </div>

        {editing ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', minWidth: '280px' }}>
            <textarea
              rows={3}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              style={{
                width: '100%', padding: '8px', borderRadius: '8px',
                background: 'var(--surface-2)', border: '1px solid var(--border-strong)',
                color: 'var(--text-1)', fontSize: '0.84rem', outline: 'none',
              }}
            />
            <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={() => {
                  setEditing(false)
                  if (draft.trim()) onEditSubmit?.(tMsg.id, draft.trim())
                }}
                style={{ padding: '4px 10px', borderRadius: '7px', border: 'none', background: '#2E7D5B', color: '#fff', fontSize: '0.74rem', cursor: 'pointer' }}
              >
                Save & Resubmit
              </button>
              <button
                type="button"
                onClick={() => setEditing(false)}
                style={{ padding: '4px 10px', borderRadius: '7px', border: '1px solid var(--border)', background: 'transparent', color: '#ccc', fontSize: '0.74rem', cursor: 'pointer' }}
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div style={{ fontSize: '0.88rem', lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>{text}</div>
        )}

        {!editing && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px', marginTop: '6px' }}>
            <button type="button" onClick={() => onCopy?.(tMsg.id, text)} style={msgActionBtn} title="Copy">
              {copiedId === tMsg.id ? <Check size={12} /> : <Copy size={12} />}
            </button>
            <button type="button" onClick={() => { setDraft(text); setEditing(true) }} style={msgActionBtn} title="Edit & Resubmit">
              <Edit3 size={12} />
            </button>
            <button type="button" onClick={() => onDelete?.(tMsg.id)} style={msgActionBtn} title="Delete message">
              <Trash2 size={12} />
            </button>
          </div>
        )}
      </div>
    </MessagePrimitive.Root>
  )
}

export default function AIAssistant() {
  const { user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const { documentCount, uniqueSkills } = useSkillStats()

  const [conversations, setConversations] = useState([])
  const [activeConvId, setActiveConvId] = useState(null)
  const [activeConvMeta, setActiveConvMeta] = useState(null)
  const [messages, setMessages] = useState([])
  const [isRunning, setIsRunning] = useState(false)

  const [modelsCatalog, setModelsCatalog] = useState({ providers: {}, models: [] })
  const [aiSettings, setAiSettings] = useState(null)
  const [selectedProvider, setSelectedProvider] = useState('certinexus')
  const [selectedModel, setSelectedModel] = useState('certinexus-rag-v2')

  const [attachments, setAttachments] = useState([])
  const [pendingAttachments, setPendingAttachments] = useState([]) // [{ id, filename, file_size, uploading, error }]
  const [summary, setSummary] = useState('')
  const [memories, setMemories] = useState([])
  const [toolHistory, setToolHistory] = useState([])

  const [searchQuery, setSearchQuery] = useState('')
  const [folderFilter, setFolderFilter] = useState('all')
  const [showArchived, setShowArchived] = useState(false)

  const [leftOpen, setLeftOpen] = useState(true)
  const [rightOpen, setRightOpen] = useState(true)
  const [copiedId, setCopiedId] = useState(null)
  const [speakingId, setSpeakingId] = useState(null)
  const [dictating, setDictating] = useState(false)
  const [dragActive, setDragActive] = useState(false)
  const [composerDraft, setComposerDraft] = useState('')

  const abortRef = useRef(null)
  const fileInputRef = useRef(null)
  const searchInputRef = useRef(null)
  const handledUrlPromptRef = useRef(null)
  const recognitionRef = useRef(null)

  const refreshConversations = useCallback(async (q = searchQuery, f = folderFilter, arch = showArchived) => {
    try {
      const res = await api.listAiConversations({ q, folderId: f, archived: arch })
      setConversations(res?.conversations || [])
    } catch {
      // ignore initial error
    }
  }, [searchQuery, folderFilter, showArchived])

  // Initial load: models, settings, memories, conversations
  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const [mCat, st, mems, convsRes] = await Promise.all([
          api.getAiModels(),
          api.getAiSettings(),
          api.listAiMemories().catch(() => ({ memories: [] })),
          api.listAiConversations(),
        ])
        if (!alive) return
        setModelsCatalog(mCat || { providers: {}, models: [] })
        setAiSettings(st)
        setSelectedProvider(st?.default_provider || 'certinexus')
        setSelectedModel(st?.default_model || 'certinexus-rag-v2')
        setMemories(mems?.memories || [])
        const list = convsRes?.conversations || []
        setConversations(list)
        if (list.length > 0) {
          const detail = await api.getAiConversation(list[0].id)
          if (!alive) return
          setActiveConvId(list[0].id)
          setActiveConvMeta(detail.conversation)
          setMessages(detail.messages || [])
          setAttachments(detail.attachments || [])
          setSummary(detail.summary || '')
          setToolHistory(detail.tool_executions || [])
        }
      } catch (err) {
        if (alive) toast.error(err.message || 'Could not initialize AI Workspace')
      }
    })()
    return () => { alive = false }
  }, [])

  // Debounced search & folder refresh
  useEffect(() => {
    const t = setTimeout(() => {
      refreshConversations(searchQuery, folderFilter, showArchived)
    }, 200)
    return () => clearTimeout(t)
  }, [searchQuery, folderFilter, showArchived, refreshConversations])

  const loadConversation = async (convId) => {
    try {
      const detail = await api.getAiConversation(convId)
      setActiveConvId(convId)
      setActiveConvMeta(detail.conversation)
      setMessages(detail.messages || [])
      setAttachments(detail.attachments || [])
      setSummary(detail.summary || '')
      setToolHistory(detail.tool_executions || [])
      setMemories(detail.memories || memories)
      setPendingAttachments([])
      if (detail.conversation?.provider) setSelectedProvider(detail.conversation.provider)
      if (detail.conversation?.model) setSelectedModel(detail.conversation.model)
    } catch (err) {
      toast.error(err.message || 'Could not load conversation')
    }
  }

  const handleNewChat = useCallback(async () => {
    try {
      const created = await api.createAiConversation({
        title: 'New Conversation',
        folder_id: folderFilter === 'all' ? 'general' : folderFilter,
        provider: selectedProvider,
        model: selectedModel,
      })
      setActiveConvId(created.id)
      setActiveConvMeta(created)
      setMessages([])
      setAttachments([])
      setSummary('')
      setToolHistory([])
      setPendingAttachments([])
      await refreshConversations()
      return created.id
    } catch (err) {
      toast.error(err.message || 'Could not create conversation')
      return null
    }
  }, [folderFilter, selectedProvider, selectedModel, refreshConversations])

  // Keyboard shortcuts: Escape (Stop), Ctrl/Cmd+K (Search), Ctrl/Cmd+Shift+O (New Chat)
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setLeftOpen(true)
        setTimeout(() => searchInputRef.current?.focus(), 60)
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'o') {
        e.preventDefault()
        handleNewChat()
      } else if (e.key === 'Escape' && isRunning) {
        abortRef.current?.abort()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isRunning, handleNewChat])

  const executeStreamingTurn = useCallback(async (text, opts = {}) => {
    const prompt = String(text || '').trim()
    if (!prompt || isRunning) return

    let convId = activeConvId
    if (!convId) {
      convId = await handleNewChat()
      if (!convId) return
    }

    const readyAttIds = pendingAttachments.filter((a) => !a.uploading && !a.error && a.id).map((a) => a.id)

    if (!opts.edit_message_id && !opts.regenerate_message_id) {
      const tempUser = {
        id: `u-temp-${Date.now()}`,
        role: 'user',
        content: prompt,
        status: 'completed',
        created_at: new Date().toISOString(),
      }
      setMessages((prev) => [...prev, tempUser])
    } else if (opts.edit_message_id) {
      setMessages((prev) => prev.map((m) => (m.id === opts.edit_message_id ? { ...m, content: prompt } : m)))
    }

    const tempAsstId = `a-stream-${Date.now()}`
    setMessages((prev) => [
      ...prev,
      {
        id: tempAsstId,
        role: 'assistant',
        content: '',
        status: 'streaming',
        provider: selectedProvider,
        model: selectedModel,
        citations: [],
        tools: [],
        followups: [],
      },
    ])

    setIsRunning(true)
    const ctrl = new AbortController()
    abortRef.current = ctrl
    let activeAsstId = tempAsstId

    try {
      await api.streamAiMessage(
        convId,
        {
          message: prompt,
          provider: selectedProvider,
          model: selectedModel,
          attachment_ids: readyAttIds,
          regenerate_message_id: opts.regenerate_message_id || null,
          edit_message_id: opts.edit_message_id || null,
        },
        {
          signal: ctrl.signal,
          onEvent: (ev, data) => {
            if (ev === 'meta') {
              if (data.message_id) {
                const newId = data.message_id
                setMessages((prev) =>
                  prev.map((m) => {
                    if (m.id === activeAsstId) return { ...m, id: newId, provider: data.provider, model: data.model }
                    if (m.id.startsWith('u-temp-') && data.user_message_id) return { ...m, id: data.user_message_id }
                    return m
                  })
                )
                activeAsstId = newId
              }
            } else if (ev === 'tool_start') {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === activeAsstId
                    ? { ...m, tools: [...(m.tools || []), { tool_name: data.tool_name, status: 'running' }] }
                    : m
                )
              )
            } else if (ev === 'tool_result') {
              setMessages((prev) =>
                prev.map((m) => {
                  if (m.id !== activeAsstId) return m
                  const others = (m.tools || []).filter((t) => t.tool_name !== data.tool_name)
                  return { ...m, tools: [...others, data] }
                })
              )
              setToolHistory((prev) => [data, ...prev.slice(0, 20)])
            } else if (ev === 'citation') {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === activeAsstId ? { ...m, citations: [...(m.citations || []), data] } : m
                )
              )
            } else if (ev === 'delta') {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === activeAsstId ? { ...m, content: (m.content || '') + (data.delta || '') } : m
                )
              )
            } else if (ev === 'followup') {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === activeAsstId ? { ...m, followups: data.items || [] } : m
                )
              )
            } else if (ev === 'done') {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === activeAsstId
                    ? {
                        ...m,
                        status: data.status || 'completed',
                        provider: data.provider || m.provider,
                        model: data.model || m.model,
                        first_token_ms: data.first_token_ms,
                        latency_ms: data.latency_ms,
                        token_usage: data.token_usage,
                        citations: data.citations || m.citations,
                        tools: data.tools || m.tools,
                        followups: data.followups || m.followups,
                      }
                    : m
                )
              )
            } else if (ev === 'error') {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === activeAsstId
                    ? { ...m, status: 'error', content: (m.content || '') + `\n\n> **Error:** ${data.message || 'Generation failed'}` }
                    : m
                )
              )
            }
          },
        }
      )
      setPendingAttachments([])
      await refreshConversations()
    } catch (err) {
      if (err.name === 'AbortError') {
        setMessages((prev) =>
          prev.map((m) => (m.id === activeAsstId ? { ...m, status: 'interrupted' } : m))
        )
        toast('Generation stopped', { icon: '⏹️' })
      } else {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === activeAsstId
              ? { ...m, status: 'error', content: err.message || 'Streaming error occurred.' }
              : m
          )
        )
        toast.error(err.message || 'Response interrupted')
      }
    } finally {
      setIsRunning(false)
      abortRef.current = null
    }
  }, [activeConvId, handleNewChat, isRunning, pendingAttachments, selectedProvider, selectedModel, refreshConversations])

  // Auto-handle ?prompt= query params from Dashboard/Analytics links
  useEffect(() => {
    const p = searchParams.get('prompt')
    if (p && handledUrlPromptRef.current !== p) {
      handledUrlPromptRef.current = p
      setComposerDraft(p)
      const next = new URLSearchParams(searchParams)
      next.delete('prompt')
      setSearchParams(next, { replace: true })
    }
  }, [searchParams, setSearchParams])

  // File Attachment Upload
  const handleFilesSelected = async (fileList) => {
    const files = Array.from(fileList || [])
    if (!files.length) return
    let convId = activeConvId
    if (!convId) {
      convId = await handleNewChat()
      if (!convId) return
    }

    for (const f of files) {
      if (f.size > MAX_UPLOAD_BYTES) {
        toast.error(`"${f.name}" exceeds 12 MB limit`)
        continue
      }
      const tempId = `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
      setPendingAttachments((p) => [...p, { tempId, filename: f.name, file_size: f.size, uploading: true, error: null }])
      try {
        const uploaded = await api.uploadAiAttachment(convId, f)
        setPendingAttachments((p) =>
          p.map((x) => (x.tempId === tempId ? { ...uploaded, tempId, uploading: false, error: null } : x))
        )
        setAttachments((p) => [uploaded, ...p])
        toast.success(`Analyzed & attached "${f.name}"`)
      } catch (err) {
        setPendingAttachments((p) =>
          p.map((x) => (x.tempId === tempId ? { ...x, uploading: false, error: err.message || 'Upload failed' } : x))
        )
        toast.error(err.message || `Failed to upload ${f.name}`)
      }
    }
  }

  // Voice Dictation Toggle (browser permission aware)
  const toggleVoiceInput = () => {
    if (dictating && recognitionRef.current) {
      recognitionRef.current.stop()
      setDictating(false)
      return
    }
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRec) {
      toast.error('Voice dictation is not supported in this browser.')
      return
    }
    const rec = new SpeechRec()
    rec.continuous = false
    rec.interimResults = false
    rec.lang = 'en-US'
    rec.onresult = (ev) => {
      const transcript = Array.from(ev.results).map((r) => r[0].transcript).join(' ')
      setComposerDraft((prev) => (prev ? `${prev} ${transcript}` : transcript))
    }
    rec.onerror = () => setDictating(false)
    rec.onend = () => setDictating(false)
    recognitionRef.current = rec
    setDictating(true)
    rec.start()
  }

  // Read Aloud toggle
  const handleSpeak = (id, text) => {
    if (!('speechSynthesis' in window)) {
      toast.error('Text-to-speech not supported in this browser.')
      return
    }
    if (speakingId === id) {
      window.speechSynthesis.cancel()
      setSpeakingId(null)
      return
    }
    window.speechSynthesis.cancel()
    const utt = new SpeechSynthesisUtterance(text.replace(/[#*`|>]/g, ' ').slice(0, 1800))
    utt.onend = () => setSpeakingId(null)
    setSpeakingId(id)
    window.speechSynthesis.speak(utt)
  }

  // Latest active turn's citations & tools for Right Context Panel
  const latestAssistant = useMemo(
    () => [...messages].reverse().find((m) => m.role === 'assistant'),
    [messages]
  )
  const activeCitations = latestAssistant?.citations || latestAssistant?.message_parts?.find((p) => p.type === 'citations')?.items || []
  const activeTools = latestAssistant?.tools || latestAssistant?.message_parts?.find((p) => p.type === 'tools')?.items || toolHistory

  // assistant-ui ExternalStoreRuntime adapter
  const convertMessage = useCallback(
    (msg) => ({
      id: msg.id,
      role: msg.role === 'user' ? 'user' : 'assistant',
      content: [{ type: 'text', text: msg.content || '' }],
      createdAt: msg.created_at ? new Date(msg.created_at) : undefined,
      metadata: { custom: msg },
    }),
    []
  )

  const runtime = useExternalStoreRuntime({
    isRunning,
    messages,
    convertMessage,
    onNew: async (appendMsg) => {
      const txtPart = appendMsg.content?.find((p) => p.type === 'text')
      const txt = txtPart?.text || composerDraft
      setComposerDraft('')
      await executeStreamingTurn(txt)
    },
    onCancel: async () => {
      abortRef.current?.abort()
    },
  })

  return (
    <div
      className="ai-workspace-outer"
      onDragOver={(e) => { e.preventDefault(); setDragActive(true) }}
      onDragLeave={() => setDragActive(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragActive(false)
        if (e.dataTransfer?.files?.length) handleFilesSelected(e.dataTransfer.files)
      }}
    >
      {/* Drag & Drop Overlay */}
      {dragActive && (
        <div
          style={{
            position: 'fixed', inset: 0, zIndex: 1300,
            background: 'rgba(14, 59, 46, 0.72)', backdropFilter: 'blur(8px)',
            display: 'grid', placeItems: 'center', pointerEvents: 'none',
          }}
        >
          <div style={{ padding: '28px 40px', borderRadius: '20px', border: '2px dashed #5EBE97', background: 'var(--surface-1)', color: 'var(--text-1)', textAlign: 'center' }}>
            <Paperclip size={32} style={{ margin: '0 auto 10px' }} />
            <div style={{ fontSize: '1.1rem', fontWeight: 700 }}>Drop PDF, DOCX, TXT, or Certificate Image to Analyze</div>
          </div>
        </div>
      )}

      <div
        className="ai-workspace-grid"
        style={{
          gridTemplateColumns: `${leftOpen ? '270px ' : ''}minmax(0, 1fr)${rightOpen ? ' 310px' : ''}`,
        }}
      >
        {/* LEFT SIDEBAR: CONVERSATIONS */}
        {leftOpen && (
          <ConversationSidebar
            conversations={conversations}
            activeId={activeConvId}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            searchInputRef={searchInputRef}
            folderFilter={folderFilter}
            onFolderFilterChange={setFolderFilter}
            showArchived={showArchived}
            onToggleArchived={() => setShowArchived((p) => !p)}
            onNewChat={handleNewChat}
            onSelectConversation={loadConversation}
            onRenameConversation={async (id, title) => {
              await api.patchAiConversation(id, { title })
              refreshConversations()
            }}
            onPinConversation={async (id, is_pinned) => {
              await api.patchAiConversation(id, { is_pinned })
              refreshConversations()
            }}
            onArchiveConversation={async (id, is_archived) => {
              await api.patchAiConversation(id, { is_archived })
              if (id === activeConvId) { setActiveConvId(null); setMessages([]) }
              refreshConversations()
            }}
            onChangeFolder={async (id, folder_id) => {
              await api.patchAiConversation(id, { folder_id })
              refreshConversations()
            }}
            onDuplicateConversation={async (id) => {
              const dup = await api.duplicateAiConversation(id)
              await refreshConversations()
              loadConversation(dup.id)
            }}
            onExportConversation={(id, title, fmt) => api.exportAiConversation(id, title, fmt)}
            onDeleteConversation={async (id) => {
              await api.deleteAiConversation(id)
              if (id === activeConvId) { setActiveConvId(null); setMessages([]) }
              refreshConversations()
            }}
            onCollapse={() => setLeftOpen(false)}
          />
        )}

        {/* CENTER WORKSPACE: @assistant-ui/react THREAD + COMPOSER */}
        <section
          style={{
            display: 'flex',
            flexDirection: 'column',
            height: '100%',
            background: 'var(--surface-glass)',
            backdropFilter: 'blur(20px)',
            border: '1px solid var(--border)',
            borderRadius: '18px',
            overflow: 'hidden',
          }}
        >
          {/* Top Thread Header: Sidebar Toggles, Active Title, Model Switcher, Quick Export */}
          <div
            style={{
              padding: '10px 14px',
              borderBottom: '1px solid var(--border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
              {!leftOpen && (
                <button type="button" onClick={() => setLeftOpen(true)} style={hdrIconBtn} title="Show conversations sidebar">
                  <PanelLeftOpen size={15} />
                </button>
              )}
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--text-1)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {activeConvMeta?.title || 'CertiNexus AI Intelligence Workspace'}
                </div>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-3)' }}>
                  {documentCount} indexed docs • {uniqueSkills} skills • Hybrid pgvector + Tools
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              {/* Model Selector */}
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '4px 9px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--surface-2)' }}>
                <Cpu size={13} style={{ color: 'var(--ai)' }} />
                <select
                  aria-label="Select AI Model"
                  value={`${selectedProvider}:${selectedModel}`}
                  onChange={(e) => {
                    const [prov, ...rest] = e.target.value.split(':')
                    setSelectedProvider(prov)
                    setSelectedModel(rest.join(':'))
                    if (activeConvId) {
                      api.patchAiConversation(activeConvId, { provider: prov, model: rest.join(':') }).catch(() => {})
                    }
                  }}
                  style={{
                    background: 'transparent', border: 'none', color: 'var(--text-1)',
                    fontSize: '0.76rem', fontWeight: 600, outline: 'none', cursor: 'pointer',
                  }}
                >
                  {(modelsCatalog.models || []).map((m) => (
                    <option key={m.id} value={m.id} disabled={!m.available} style={{ background: 'var(--surface-2)', color: m.available ? 'var(--text-1)' : 'var(--text-3)' }}>
                      {m.name} • {m.category} {m.available ? '' : '(Unconfigured)'}
                    </option>
                  ))}
                </select>
              </div>

              {activeConvId && messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => api.exportAiConversation(activeConvId, activeConvMeta?.title || 'chat', 'md')}
                  style={hdrIconBtn}
                  title="Export chat to Markdown"
                >
                  <Download size={14} />
                </button>
              )}

              {!rightOpen && (
                <button type="button" onClick={() => setRightOpen(true)} style={hdrIconBtn} title="Show context & settings">
                  <PanelRightOpen size={15} />
                </button>
              )}
            </div>
          </div>

          {/* @assistant-ui/react Runtime Thread & Composer */}
          <AssistantRuntimeProvider runtime={runtime}>
            <ThreadPrimitive.Root style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
              <ThreadPrimitive.Viewport style={{ flex: 1, overflowY: 'auto', padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {/* PREMIUM 4-CATEGORY EMPTY STATE */}
                <ThreadPrimitive.Empty>
                  <div style={{ maxWidth: '820px', margin: '18px auto', width: '100%', display: 'flex', flexDirection: 'column', gap: '20px', alignItems: 'center' }}>
                    <div style={{ textAlign: 'center', maxWidth: '580px' }}>
                      <div
                        style={{
                          width: '50px', height: '50px', borderRadius: '15px', margin: '0 auto 12px',
                          background: 'var(--ai-soft)', border: '1px solid color-mix(in srgb, var(--lavender) 75%, var(--border))',
                          display: 'grid', placeItems: 'center', color: 'var(--ai)',
                        }}
                      >
                        <Sparkles size={24} />
                      </div>
                      <h2 style={{ margin: 0, fontSize: '1.45rem', fontWeight: 700, color: 'var(--text-1)' }}>
                        Your intelligent academic and career companion.
                      </h2>
                      <p style={{ margin: '8px 0 0', fontSize: '0.86rem', color: 'var(--text-2)', lineHeight: 1.55 }}>
                        Ask questions about your certificates, academic progress, projects, skills, resumes, and career opportunities.
                      </p>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '12px', width: '100%' }}>
                      {EMPTY_CATEGORY_CARDS.map((cat) => (
                        <div
                          key={cat.key}
                          style={{
                            background: 'var(--surface-1)',
                            border: '1px solid var(--border)',
                            borderRadius: '14px',
                            padding: '13px',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '7px',
                            boxShadow: 'var(--shadow-card)',
                          }}
                        >
                          <div style={{ fontSize: '0.75rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', color: cat.accent }}>
                            {cat.key}
                          </div>
                          {cat.prompts.map((p) => (
                            <button
                              key={p}
                              type="button"
                              onClick={() => executeStreamingTurn(p)}
                              style={{
                                textAlign: 'left',
                                padding: '7px 9px',
                                borderRadius: '9px',
                                border: '1px solid var(--border-subtle)',
                                background: 'var(--surface-2)',
                                color: 'var(--text-1)',
                                fontSize: '0.77rem',
                                cursor: 'pointer',
                                transition: 'background 0.15s',
                              }}
                            >
                              {p}
                            </button>
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>
                </ThreadPrimitive.Empty>

                <ThreadPrimitive.Messages
                  components={{
                    UserMessage: () => (
                      <UserThreadMessage
                        copiedId={copiedId}
                        onCopy={(id, txt) => {
                          navigator.clipboard.writeText(txt)
                          setCopiedId(id)
                          toast.success('Copied')
                          setTimeout(() => setCopiedId(null), 1500)
                        }}
                        onEditSubmit={(id, newText) => executeStreamingTurn(newText, { edit_message_id: id })}
                        onDelete={async (id) => {
                          await api.deleteAiMessage(id)
                          setMessages((prev) => prev.filter((m) => m.id !== id))
                        }}
                      />
                    ),
                    AssistantMessage: () => (
                      <AssistantThreadMessage
                        copiedId={copiedId}
                        onCopy={(id, txt) => {
                          navigator.clipboard.writeText(txt)
                          setCopiedId(id)
                          toast.success('Copied response')
                          setTimeout(() => setCopiedId(null), 1500)
                        }}
                        onRegenerate={(asstId) => {
                          const idx = messages.findIndex((m) => m.id === asstId)
                          const prevUser = [...messages.slice(0, idx)].reverse().find((m) => m.role === 'user')
                          if (prevUser) executeStreamingTurn(prevUser.content, { regenerate_message_id: asstId })
                        }}
                        onRetry={(asstId) => {
                          const idx = messages.findIndex((m) => m.id === asstId)
                          const prevUser = [...messages.slice(0, idx)].reverse().find((m) => m.role === 'user')
                          if (prevUser) executeStreamingTurn(prevUser.content)
                        }}
                        onContinue={() => executeStreamingTurn('Continue your previous answer cleanly without repeating completed points.')}
                        onFeedback={async (id, fb) => {
                          await api.setAiMessageFeedback(id, fb)
                          setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, feedback: fb } : m)))
                        }}
                        onSpeak={handleSpeak}
                        speakingId={speakingId}
                        onFollowupClick={(q) => executeStreamingTurn(q)}
                      />
                    ),
                  }}
                />
              </ThreadPrimitive.Viewport>

              {/* ADVANCED COMPOSER AREA */}
              <div style={{ padding: '12px 16px 14px', borderTop: '1px solid var(--border)', background: 'var(--surface-1)' }}>
                {/* Pending Attachment Chips */}
                {pendingAttachments.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '9px' }}>
                    {pendingAttachments.map((att) => (
                      <div
                        key={att.tempId}
                        style={{
                          display: 'inline-flex', alignItems: 'center', gap: '7px',
                          padding: '5px 10px', borderRadius: '10px',
                          border: `1px solid ${att.error ? 'var(--danger)' : 'var(--border-strong)'}`,
                          background: att.error ? 'var(--danger-soft)' : 'var(--surface-2)', fontSize: '0.75rem', color: 'var(--text-1)',
                        }}
                      >
                        {att.uploading ? <Loader2 size={12} className="animate-spin" /> : att.error ? <AlertTriangle size={12} style={{ color: '#fca5a5' }} /> : <FileText size={12} style={{ color: '#5EBE97' }} />}
                        <span>{att.filename} ({Math.max(1, Math.round((att.file_size || 0) / 1024))} KB)</span>
                        {att.error && <span style={{ color: '#fca5a5' }}>• {att.error}</span>}
                        <button
                          type="button"
                          onClick={() => setPendingAttachments((p) => p.filter((x) => x.tempId !== att.tempId))}
                          style={{ background: 'none', border: 'none', color: 'var(--text-3)', cursor: 'pointer', padding: 0, display: 'inline-flex' }}
                          title="Remove attachment"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <ComposerPrimitive.Root
                  style={{
                    display: 'flex',
                    alignItems: 'flex-end',
                    gap: '8px',
                    padding: '8px 10px',
                    borderRadius: '14px',
                    border: '1px solid var(--border-strong)',
                    background: 'var(--surface-2)',
                  }}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={ACCEPTED_MIME_EXT}
                    multiple
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      if (e.target.files?.length) handleFilesSelected(e.target.files)
                      e.target.value = ''
                    }}
                  />

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    style={composerToolBtn}
                    title="Attach PDF, DOCX, TXT, or Image"
                  >
                    <Paperclip size={16} />
                  </button>

                  <button
                    type="button"
                    onClick={toggleVoiceInput}
                    style={{ ...composerToolBtn, color: dictating ? '#5EBE97' : 'var(--text-2)' }}
                    title={dictating ? 'Stop voice dictation' : 'Voice dictation'}
                  >
                    {dictating ? <MicOff size={16} /> : <Mic size={16} />}
                  </button>

                  <ComposerPrimitive.Input
                    value={composerDraft}
                    onChange={(e) => setComposerDraft(e.target.value)}
                    onPaste={(e) => {
                      const files = e.clipboardData?.files
                      if (files && files.length > 0) {
                        e.preventDefault()
                        handleFilesSelected(files)
                      }
                    }}
                    placeholder="Ask anything about your marksheets, certificates, skills, resume, or drop a file... (Enter to send, Shift+Enter newline)"
                    rows={1}
                    maxRows={6}
                    style={{
                      flex: 1,
                      resize: 'none',
                      background: 'transparent',
                      border: 'none',
                      color: 'var(--text-1)',
                      fontSize: '0.88rem',
                      lineHeight: 1.5,
                      outline: 'none',
                      padding: '6px 4px',
                    }}
                  />

                  {isRunning ? (
                    <ComposerPrimitive.Cancel
                      style={{
                        display: 'inline-flex', alignItems: 'center', gap: '5px',
                        padding: '8px 14px', borderRadius: '10px', border: '1px solid rgba(239,68,68,0.5)',
                        background: 'rgba(185, 28, 28, 0.75)', color: '#fff', fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer',
                      }}
                    >
                      <Square size={13} /> Stop
                    </ComposerPrimitive.Cancel>
                  ) : (
                    <ComposerPrimitive.Send
                      style={{
                        display: 'inline-flex', alignItems: 'center', gap: '6px',
                        padding: '8px 14px', borderRadius: '10px', border: '1px solid #5EBE97',
                        background: 'linear-gradient(135deg, #2E7D5B, #174D38)', color: '#fff', fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer',
                      }}
                    >
                      <Send size={14} /> Send
                    </ComposerPrimitive.Send>
                  )}
                </ComposerPrimitive.Root>

                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '6px', fontSize: '0.68rem', color: 'var(--text-3)' }}>
                  <span>Shortcuts: Enter Send • Shift+Enter New line • Esc Stop • Ctrl+K Search • Ctrl+Shift+O New Chat</span>
                  <span>Answers grounded strictly in your verified CertiNexus data</span>
                </div>
              </div>
            </ThreadPrimitive.Root>
          </AssistantRuntimeProvider>
        </section>

        {/* RIGHT CONTEXT, SETTINGS & DIAGNOSTICS PANEL */}
        {rightOpen && (
          <RightContextAndSettingsPanel
            user={user}
            activeConversation={activeConvMeta}
            citations={activeCitations}
            toolEvents={activeTools}
            attachments={attachments}
            summary={summary}
            modelsCatalog={modelsCatalog}
            aiSettings={aiSettings}
            onSaveSettings={async (patch) => {
              const updated = await api.updateAiSettings(patch)
              setAiSettings(updated)
              if (patch.default_provider) setSelectedProvider(patch.default_provider)
              if (patch.default_model) setSelectedModel(patch.default_model)
              toast.success('AI setting saved')
            }}
            memories={memories}
            onRefreshMemories={async () => {
              const r = await api.listAiMemories()
              setMemories(r?.memories || [])
            }}
            documentCount={documentCount}
            uniqueSkills={uniqueSkills}
            onCollapse={() => setRightOpen(false)}
          />
        )}
      </div>

      <style>{`
        .ai-workspace-outer {
          width: 100%;
          height: calc(100vh - 118px);
          min-height: 580px;
          padding-bottom: 12px;
        }
        .ai-workspace-grid {
          display: grid;
          gap: 12px;
          height: 100%;
        }
        @media (max-width: 1120px) {
          .ai-workspace-grid {
            grid-template-columns: 1fr !important;
            height: auto;
          }
          .ai-workspace-outer {
            height: auto;
          }
        }
      `}</style>
    </div>
  )
}

const hdrIconBtn = {
  width: '32px',
  height: '32px',
  borderRadius: '9px',
  border: '1px solid var(--border)',
  background: 'var(--surface-2)',
  color: 'var(--text-1)',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
}

const composerToolBtn = {
  width: '34px',
  height: '34px',
  borderRadius: '9px',
  border: '1px solid var(--border)',
  background: 'var(--surface-soft)',
  color: 'var(--text-2)',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
  flexShrink: 0,
}

const msgActionBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '4px',
  padding: '4px 8px',
  borderRadius: '7px',
  border: '1px solid transparent',
  background: 'transparent',
  color: 'var(--text-3)',
  fontSize: '0.72rem',
  cursor: 'pointer',
}

const citeChipStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '5px',
  padding: '3px 9px',
  borderRadius: '8px',
  border: '1px solid color-mix(in srgb, var(--lavender) 55%, var(--border))',
  background: 'var(--ai-soft)',
  color: 'var(--ai)',
  fontSize: '0.71rem',
  fontWeight: 600,
  textDecoration: 'none',
}
