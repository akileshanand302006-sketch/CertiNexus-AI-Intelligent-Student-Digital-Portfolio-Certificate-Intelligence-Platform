/**
 * CertiNexus AI — Next-Generation AI Agent Workspace
 *
 * Stack separation:
 * - Vercel AI SDK (`@ai-sdk/react` useChat + `ai` DefaultChatTransport): UI Message Stream state & cancellation
 * - `@assistant-ui/react`: Thread, Message, and Composer UI primitives via `useExternalStoreRuntime`
 * - `AgentExecutionTimeline`: Collapsible step-by-step graph progress
 * - `GenerativeUiRegistry` (Zod + Recharts): Validated rich interactive cards
 * - `CommandPaletteModal` (`cmdk`): Global Ctrl/Cmd+K command bar
 * - `AgentWorkspaceProvider`: App-aware workspace context & navigation actions
 *
 * Strictly preserves the existing global floating navbar & botanical emerald theme identity.
 */

import { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useChat } from '@ai-sdk/react'
import { DefaultChatTransport } from 'ai'
import {
  AssistantRuntimeProvider,
  ComposerPrimitive,
  MessagePrimitive,
  ThreadPrimitive,
  useAuiState,
  useExternalStoreRuntime,
} from '@assistant-ui/react'
import { motion } from 'framer-motion'
import {
  Bot, User, Send, Square, Paperclip, Mic, MicOff, Sparkles, Copy, Check,
  RotateCcw, ThumbsUp, ThumbsDown, Volume2, VolumeX, Edit3, Trash2, FileText,
  AlertTriangle, X, Loader2, ArrowRight, Cpu, PanelLeftOpen, PanelRightOpen,
  Download, Play, Bookmark, Share2, AtSign, CheckSquare, FileBarChart2,
  Briefcase, GraduationCap, Compass, Upload, ShieldCheck, Command
} from 'lucide-react'
import toast from 'react-hot-toast'
import { api } from '../lib/api.js'
import { useAuth } from '../lib/auth.jsx'
import { useSkillStats } from '../hooks/useSkillStats.js'
import MarkdownMessageRenderer from '../components/chat/MarkdownMessageRenderer.jsx'
import ConversationSidebar from '../components/chat/ConversationSidebar.jsx'
import RightContextAndSettingsPanel from '../components/chat/RightContextAndSettingsPanel.jsx'
import AgentExecutionTimeline from '../components/chat/AgentExecutionTimeline.jsx'
import { GenerativeUiCard } from '../components/chat/GenerativeUiRegistry.jsx'
import CommandPaletteModal from '../components/chat/CommandPaletteModal.jsx'
import { useWorkspaceContext, useWorkspaceReadable } from '../components/chat/workspaceContext.jsx'

const ACCEPTED_MIME_EXT = '.pdf,.docx,.txt,.md,.png,.jpg,.jpeg,.webp'
const MAX_UPLOAD_BYTES = 12 * 1024 * 1024

const CAPABILITY_PILLARS = [
  {
    key: 'document_analyst',
    title: 'Document Intelligence',
    desc: 'Analyze uploaded documents, OCR fields & evidence.',
    prompt: 'Find inconsistencies in my certificates and summarize key extracted fields',
    icon: FileText,
    tint: 'var(--champagne-soft)',
    ink: 'var(--champagne-ink)',
  },
  {
    key: 'academic_advisor',
    title: 'Academic Analytics',
    desc: 'Explore SGPA/CGPA trends and subject performance.',
    prompt: 'Analyze my latest semester results',
    icon: GraduationCap,
    tint: 'var(--sky-soft)',
    ink: 'var(--sky-ink)',
  },
  {
    key: 'resume_coach',
    title: 'Resume Intelligence',
    desc: 'Build evidence-backed CVs and check ATS compatibility.',
    prompt: 'Prepare an SDE resume using my evidence',
    icon: Briefcase,
    tint: 'var(--lavender-soft)',
    ink: 'var(--lavender-ink)',
  },
  {
    key: 'career_assistant',
    title: 'Career Intelligence',
    desc: 'Identify verified skill gaps and interview questions.',
    prompt: 'Identify skill gaps for an SDE internship role using my evidence',
    icon: Compass,
    tint: 'var(--mint-pale)',
    ink: 'var(--text-on-mint)',
  },
]

const SUGGESTED_PROMPTS = [
  'Analyze my latest semester results',
  'Find inconsistencies in my certificates',
  'Prepare an SDE resume using my evidence',
  'Show my verified technical skills',
]

function dbMessageToUiMessage(m) {
  const parts = []
  if (m.content) parts.push({ type: 'text', text: m.content })
  const mp = Array.isArray(m.message_parts) ? m.message_parts : []
  for (const p of mp) {
    if (p?.type === 'agent_steps' && Array.isArray(p.items)) {
      for (const st of p.items) parts.push({ type: 'data-agent_step', data: st })
    } else if (p?.type === 'gen_ui' && Array.isArray(p.items)) {
      for (const ui of p.items) parts.push({ type: 'data-gen_ui', data: ui })
    } else if (p?.type === 'citations' && Array.isArray(p.items)) {
      for (const cit of p.items) parts.push({ type: 'data-citation', data: cit })
    } else if (p?.type === 'approvals' && Array.isArray(p.items)) {
      for (const ap of p.items) parts.push({ type: 'data-approval', data: ap })
    } else if (p?.type === 'followups' && Array.isArray(p.items)) {
      parts.push({ type: 'data-followup', data: { items: p.items } })
    } else if (p?.type === 'tools' && Array.isArray(p.items)) {
      for (const t of p.items) parts.push({ type: 'data-tool_record', data: t })
    }
  }
  return {
    id: m.id,
    role: m.role === 'user' ? 'user' : 'assistant',
    parts,
    metadata: { ...m },
  }
}

function extractPartsSummary(uiMsg) {
  const parts = Array.isArray(uiMsg?.parts) ? uiMsg.parts : []
  const meta = uiMsg?.metadata || {}
  const custom = meta.custom || meta

  const text = parts
    .filter((p) => p.type === 'text')
    .map((p) => p.text || '')
    .join('')

  const agentStepMap = new Map()
  for (const p of parts) {
    if (p.type === 'data-agent_step' && p.data) {
      agentStepMap.set(`${p.data.step_index}-${p.data.node_name}`, p.data)
    }
  }

  const tools = []
  for (const p of parts) {
    if (p.type?.startsWith('tool-')) {
      const toolName = p.toolName || p.type.replace(/^tool-/, '')
      const out = p.output
      tools.push(
        out && typeof out === 'object' && 'tool_name' in out
          ? out
          : { tool_name: toolName, status: p.state === 'output-available' ? 'completed' : 'running' }
      )
    } else if (p.type === 'data-tool_record' && p.data) {
      tools.push(p.data)
    }
  }

  const genUi = parts.filter((p) => p.type === 'data-gen_ui' && p.data).map((p) => p.data)
  const citations = parts.filter((p) => p.type === 'data-citation' && p.data).map((p) => p.data)
  const approvals = parts.filter((p) => p.type === 'data-approval' && p.data).map((p) => p.data)
  const followupPart = [...parts].reverse().find((p) => p.type === 'data-followup')
  const followups = followupPart?.data?.items || custom.followups || []

  // Ensure streamed approval events also appear cleanly as ApprovalRequestCard if not already in genUi
  const mergedGenUi = [...genUi]
  for (const ap of approvals) {
    const id = `ui-app-${ap.approval_id}`
    if (!mergedGenUi.some((g) => g.id === id)) {
      mergedGenUi.unshift({ component: 'ApprovalRequestCard', id, props: ap })
    }
  }

  return {
    text,
    steps: Array.from(agentStepMap.values()).sort((a, b) => (a.step_index || 0) - (b.step_index || 0)),
    tools,
    genUi: mergedGenUi,
    citations,
    followups,
    custom,
  }
}

function AssistantThreadMessage({
  activeStatus,
  isLast,
  onCopy,
  copiedId,
  onSaveResponse,
  onRegenerate,
  onContinue,
  onRetry,
  onFeedback,
  onSpeak,
  speakingId,
  onFollowupClick,
  onResolveApproval,
}) {
  const tMsg = useAuiState((s) => s.message)
  const rawUiMsg = tMsg?.metadata?.custom?.uiMessage || {}
  const { text, steps, tools, genUi, citations, followups, custom } = extractPartsSummary(rawUiMsg)

  const streamingNow = isLast && (activeStatus === 'submitted' || activeStatus === 'streaming')
  const msgStatus = streamingNow ? 'streaming' : (custom.status || 'completed')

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
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18 }}
        style={{
          width: '100%',
          maxWidth: '900px',
          background: 'var(--surface-2)',
          border: `1px solid ${msgStatus === 'error' ? 'var(--danger)' : 'var(--border)'}`,
          borderRadius: '18px',
          padding: '15px 18px',
          color: 'var(--text-1)',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px', gap: '10px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span
              style={{
                width: '25px', height: '25px', borderRadius: '8px',
                background: 'var(--mint-pale)', border: '1px solid var(--border-strong)',
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-on-mint)',
              }}
            >
              <Bot size={14} />
            </span>
            <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-1)' }}>CertiNexus AI</span>
            {(custom.model || custom.mode) && (
              <span style={{ fontSize: '0.68rem', padding: '2px 8px', borderRadius: '999px', background: 'var(--surface-soft)', color: 'var(--text-2)', border: '1px solid var(--border)', fontWeight: 600 }}>
                {custom.mode ? `${custom.mode.replace('_', ' ')} • ` : ''}{custom.model || 'certinexus-rag-v2'}
              </span>
            )}
            {msgStatus === 'streaming' && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.71rem', color: 'var(--primary)', fontWeight: 600 }}>
                <Loader2 size={12} className="animate-spin" /> Working...
              </span>
            )}
          </div>

          {custom.latency_ms > 0 && msgStatus === 'completed' && (
            <span style={{ fontSize: '0.68rem', color: 'var(--text-3)' }}>
              {custom.first_token_ms ? `1st token ${Math.round(custom.first_token_ms)}ms • ` : ''}
              {Math.round(custom.latency_ms)}ms
            </span>
          )}
        </div>

        {/* Collapsible Transparent Execution Steps */}
        <AgentExecutionTimeline steps={steps} tools={tools} defaultExpanded={msgStatus === 'streaming'} />

        {/* Markdown Body */}
        {text ? (
          <MarkdownMessageRenderer content={text} />
        ) : msgStatus === 'streaming' ? (
          <div style={{ fontSize: '0.84rem', color: 'var(--text-3)' }}>Synthesizing verified portfolio evidence...</div>
        ) : null}

        {/* Zod-Validated Generative UI Cards */}
        {genUi.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '6px' }}>
            {genUi.map((spec) => (
              <GenerativeUiCard key={spec.id} spec={spec} onResolveApproval={onResolveApproval} />
            ))}
          </div>
        )}

        {/* Fallback Citation Strip if no SourceCitationCard rendered */}
        {citations.length > 0 && !genUi.some((g) => g.component === 'SourceCitationCard') && (
          <div style={{ marginTop: '10px', display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
            {citations.map((cit, idx) =>
              cit.document_id ? (
                <Link key={`${cit.document_id}-${idx}`} to={`/certificates/${cit.document_id}`} style={citeChipStyle}>
                  <FileText size={11} /> [{cit.index || idx + 1}] {cit.title} • p.{cit.page || 1}
                </Link>
              ) : (
                <span key={idx} style={citeChipStyle}>[{cit.index || idx + 1}] {cit.title}</span>
              )
            )}
          </div>
        )}

        {/* Response Actions Bar */}
        {msgStatus !== 'streaming' && (
          <div style={{ marginTop: '10px', paddingTop: '8px', borderTop: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
              <button type="button" onClick={() => onCopy?.(tMsg.id, text)} style={msgActionBtn}>
                {copiedId === tMsg.id ? <Check size={13} style={{ color: 'var(--success)' }} /> : <Copy size={13} />}
                <span>{copiedId === tMsg.id ? 'Copied' : 'Copy'}</span>
              </button>
              <button type="button" onClick={() => onSaveResponse?.(tMsg.id, text, citations)} style={msgActionBtn} title="Save answer to workspace library">
                <Bookmark size={13} /> Save
              </button>
              <button type="button" onClick={() => onRegenerate?.(tMsg.id)} style={msgActionBtn}>
                <RotateCcw size={13} /> Regenerate
              </button>
              {msgStatus === 'interrupted' ? (
                <button type="button" onClick={() => onRetry?.(tMsg.id)} style={{ ...msgActionBtn, color: 'var(--warn)' }}>
                  <Play size={13} /> Retry
                </button>
              ) : (
                <button type="button" onClick={() => onContinue?.()} style={msgActionBtn}>
                  <ArrowRight size={13} /> Continue
                </button>
              )}
              <button type="button" onClick={() => onSpeak?.(tMsg.id, text)} style={msgActionBtn} title="Read aloud">
                {speakingId === tMsg.id ? <VolumeX size={13} style={{ color: 'var(--primary)' }} /> : <Volume2 size={13} />}
              </button>
              <button
                type="button"
                onClick={() => onFeedback?.(tMsg.id, custom.feedback === 'up' ? null : 'up')}
                style={{ ...msgActionBtn, color: custom.feedback === 'up' ? 'var(--success)' : 'var(--text-3)' }}
              >
                <ThumbsUp size={13} />
              </button>
              <button
                type="button"
                onClick={() => onFeedback?.(tMsg.id, custom.feedback === 'down' ? null : 'down')}
                style={{ ...msgActionBtn, color: custom.feedback === 'down' ? 'var(--danger)' : 'var(--text-3)' }}
              >
                <ThumbsDown size={13} />
              </button>
            </div>
          </div>
        )}

        {/* Follow-up Suggestions */}
        {msgStatus === 'completed' && followups.length > 0 && (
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
      </motion.div>
    </MessagePrimitive.Root>
  )
}

function UserThreadMessage({ onCopy, copiedId, onEditSubmit, onDelete }) {
  const tMsg = useAuiState((s) => s.message)
  const rawUiMsg = tMsg?.metadata?.custom?.uiMessage || {}
  const text = rawUiMsg?.parts?.filter((p) => p.type === 'text').map((p) => p.text).join('') || tMsg?.content?.find((p) => p.type === 'text')?.text || ''
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(text)

  return (
    <MessagePrimitive.Root style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', padding: '6px 0' }}>
      <div
        style={{
          maxWidth: '76%',
          background: 'linear-gradient(135deg, #2E7D5B, #174D38)',
          border: '1px solid rgba(23, 77, 56, 0.35)',
          borderRadius: '18px 18px 4px 18px',
          padding: '11px 15px',
          color: '#FFFFFF',
          boxShadow: '0 8px 20px -10px rgba(23, 77, 56, 0.35)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '0.68rem', color: '#D6F7E8', fontWeight: 700, marginBottom: '3px' }}>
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
                style={{ padding: '4px 10px', borderRadius: '7px', border: 'none', background: '#5EBE97', color: '#071D16', fontWeight: 700, fontSize: '0.74rem', cursor: 'pointer' }}
              >
                Save & Resubmit
              </button>
              <button
                type="button"
                onClick={() => setEditing(false)}
                style={{ padding: '4px 10px', borderRadius: '7px', border: '1px solid rgba(255,255,255,0.28)', background: 'transparent', color: '#fff', fontSize: '0.74rem', cursor: 'pointer' }}
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div style={{ fontSize: '0.88rem', lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>{text}</div>
        )}

        {!editing && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '4px', marginTop: '4px' }}>
            <button type="button" onClick={() => onCopy?.(tMsg.id, text)} style={{ ...msgActionBtn, color: 'rgba(255,255,255,0.82)' }}>
              {copiedId === tMsg.id ? <Check size={12} /> : <Copy size={12} />}
            </button>
            <button type="button" onClick={() => { setDraft(text); setEditing(true) }} style={{ ...msgActionBtn, color: 'rgba(255,255,255,0.82)' }}>
              <Edit3 size={12} />
            </button>
            <button type="button" onClick={() => onDelete?.(tMsg.id)} style={{ ...msgActionBtn, color: 'rgba(255,255,255,0.82)' }}>
              <Trash2 size={12} />
            </button>
          </div>
        )}
      </div>
    </MessagePrimitive.Root>
  )
}

function AIAssistantWorkspaceInner() {
  const { user } = useAuth()
  const { readableState } = useWorkspaceContext()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { documentCount, uniqueSkills } = useSkillStats()

  const [centerView, setCenterView] = useState('home') // 'home' | 'chat' | 'documents' | 'tasks' | 'reports' | 'saved'
  const [conversations, setConversations] = useState([])
  const [activeConvId, setActiveConvId] = useState(null)
  const [activeConvMeta, setActiveConvMeta] = useState(null)

  const [workspaceOverview, setWorkspaceOverview] = useState(null)
  const [savedResponses, setSavedResponses] = useState([])
  const [approvals, setApprovals] = useState([])
  const [taskSearch, setTaskSearch] = useState('')

  const [modelsCatalog, setModelsCatalog] = useState({ providers: {}, models: [] })
  const [aiSettings, setAiSettings] = useState(null)
  const [selectedProvider, setSelectedProvider] = useState('certinexus')
  const [selectedModel, setSelectedModel] = useState('certinexus-rag-v2')
  const [selectedMode, setSelectedMode] = useState('general')

  const [attachments, setAttachments] = useState([])
  const [pendingAttachments, setPendingAttachments] = useState([])
  const [mentionedDocIds, setMentionedDocIds] = useState([])
  const [showDocPicker, setShowDocPicker] = useState(false)
  const [summary, setSummary] = useState('')
  const [memories, setMemories] = useState([])
  const [toolHistory, setToolHistory] = useState([])

  const [searchQuery, setSearchQuery] = useState('')
  const [folderFilter, setFolderFilter] = useState('all')
  const [showArchived, setShowArchived] = useState(false)

  const [leftOpen, setLeftOpen] = useState(true)
  const [rightOpen, setRightOpen] = useState(false)
  const [rightTab, setRightTab] = useState('context')
  const [cmdOpen, setCmdOpen] = useState(false)

  const [copiedId, setCopiedId] = useState(null)
  const [speakingId, setSpeakingId] = useState(null)
  const [dictating, setDictating] = useState(false)
  const [dragActive, setDragActive] = useState(false)
  const [composerDraft, setComposerDraft] = useState('')

  const fileInputRef = useRef(null)
  const searchInputRef = useRef(null)
  const handledUrlPromptRef = useRef(null)
  const recognitionRef = useRef(null)
  const activeConvIdRef = useRef(null)
  const extraSendOptsRef = useRef({})

  useEffect(() => {
    activeConvIdRef.current = activeConvId
  }, [activeConvId])

  const refreshConversations = useCallback(async (q = searchQuery, f = folderFilter, arch = showArchived) => {
    try {
      const res = await api.listAiConversations({ q, folderId: f, archived: arch })
      setConversations(res?.conversations || [])
    } catch {
      // ignore initial error
    }
  }, [searchQuery, folderFilter, showArchived])

  const refreshOverview = useCallback(async () => {
    try {
      const [ov, sr, ap] = await Promise.all([
        api.getAiWorkspaceOverview(),
        api.listAiSavedResponses().catch(() => ({ responses: [] })),
        api.listAiApprovals().catch(() => ({ approvals: [] })),
      ])
      setWorkspaceOverview(ov)
      setSavedResponses(sr?.responses || [])
      setApprovals(ap?.approvals || [])
    } catch {
      // ignore
    }
  }, [])

  const createConversationAndSelect = useCallback(async (modeOverride = null) => {
    const useMode = modeOverride || selectedMode || 'general'
    const created = await api.createAiConversation({
      title: 'New Conversation',
      folder_id: folderFilter === 'all' ? 'general' : folderFilter,
      mode: useMode,
      provider: selectedProvider,
      model: selectedModel,
    })
    activeConvIdRef.current = created.id
    setActiveConvId(created.id)
    setActiveConvMeta(created)
    setAttachments([])
    setSummary('')
    setToolHistory([])
    setPendingAttachments([])
    await refreshConversations()
    return created.id
  }, [folderFilter, selectedMode, selectedProvider, selectedModel, refreshConversations])

  // Vercel AI SDK Transport wired directly to FastAPI `/ui-stream`
  const aiSdkTransport = useMemo(() => {
    return new DefaultChatTransport({
      api: '/api/chat/ui-stream',
      fetch: async (_url, init) => {
        let convId = activeConvIdRef.current
        if (!convId) {
          convId = await createConversationAndSelect()
        }
        const buildHeaders = () => {
          const headers = new Headers(init?.headers || {})
          headers.set('Content-Type', 'application/json')
          const tok = api.getToken()
          if (tok) headers.set('Authorization', `Bearer ${tok}`)
          const csrf = api.getCsrfToken()
          if (csrf) headers.set('X-CSRF-Token', csrf)
          return headers
        }
        let resp = await fetch(api.getAiSdkStreamUrl(convId), {
          ...init,
          credentials: 'include',
          headers: buildHeaders(),
        })
        if (resp.status === 401 && (await api.refreshSession())) {
          resp = await fetch(api.getAiSdkStreamUrl(convId), {
            ...init,
            credentials: 'include',
            headers: buildHeaders(),
          })
        }
        return resp
      },
      prepareSendMessagesRequest: ({ messages: sdkMessages, body }) => {
        const lastUser = [...sdkMessages].reverse().find((m) => m.role === 'user')
        const rawText = lastUser?.parts?.filter((p) => p.type === 'text').map((p) => p.text).join('') || ''
        const readyAttIds = pendingAttachments.filter((a) => !a.uploading && !a.error && a.id).map((a) => a.id)
        const docTitles = (workspaceOverview?.all_selectable_documents || [])
          .filter((d) => mentionedDocIds.includes(d.id))
          .map((d) => d.title)
        const augmentedText = docTitles.length ? `${rawText}\n\n[Referenced Documents: ${docTitles.join(', ')}]` : rawText

        const extra = extraSendOptsRef.current || {}
        extraSendOptsRef.current = {}

        return {
          body: {
            ...(body || {}),
            message: augmentedText,
            provider: selectedProvider,
            model: selectedModel,
            mode: selectedMode,
            attachment_ids: readyAttIds,
            regenerate_message_id: extra.regenerate_message_id || null,
            edit_message_id: extra.edit_message_id || null,
            app_context: readableState || {},
          },
        }
      },
    })
  }, [createConversationAndSelect, pendingAttachments, workspaceOverview, mentionedDocIds, selectedProvider, selectedModel, selectedMode])

  const {
    messages: sdkMessages,
    setMessages: setSdkMessages,
    sendMessage: sdkSendMessage,
    stop: sdkStop,
    status: sdkStatus,
  } = useChat({
    id: 'certinexus-agent-workspace',
    transport: aiSdkTransport,
    onFinish: async () => {
      setPendingAttachments([])
      setMentionedDocIds([])
      await Promise.all([refreshConversations(), refreshOverview()])
      if (activeConvIdRef.current) {
        try {
          const detail = await api.getAiConversation(activeConvIdRef.current)
          setActiveConvMeta(detail.conversation)
          setSummary(detail.summary || '')
          setToolHistory(detail.tool_executions || [])
          if (detail.approvals) setApprovals(detail.approvals)
          if (detail.messages?.length) {
            setSdkMessages(detail.messages.map(dbMessageToUiMessage))
          }
        } catch {
          // ignore
        }
      }
    },
    onError: (err) => {
      toast.error(err?.message || 'AI response interrupted')
    },
  })

  const isRunning = sdkStatus === 'submitted' || sdkStatus === 'streaming'

  useWorkspaceReadable('activeView', centerView)
  useWorkspaceReadable('activeMode', selectedMode)
  useWorkspaceReadable('documentCount', documentCount)

  // Initial workspace load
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
        setSelectedMode(st?.default_mode || 'general')
        setMemories(mems?.memories || [])
        setConversations(convsRes?.conversations || [])
        await refreshOverview()
      } catch (err) {
        if (alive) toast.error(err.message || 'Could not initialize AI Workspace')
      }
    })()
    return () => { alive = false }
  }, [refreshOverview])

  useEffect(() => {
    const t = setTimeout(() => {
      refreshConversations(searchQuery, folderFilter, showArchived)
    }, 200)
    return () => clearTimeout(t)
  }, [searchQuery, folderFilter, showArchived, refreshConversations])

  const loadConversation = useCallback(async (convId) => {
    try {
      const detail = await api.getAiConversation(convId)
      activeConvIdRef.current = convId
      setActiveConvId(convId)
      setActiveConvMeta(detail.conversation)
      setSdkMessages((detail.messages || []).map(dbMessageToUiMessage))
      setAttachments(detail.attachments || [])
      setSummary(detail.summary || '')
      setToolHistory(detail.tool_executions || [])
      if (detail.approvals) setApprovals(detail.approvals)
      setMemories(detail.memories || [])
      setPendingAttachments([])
      setCenterView('chat')
      if (detail.conversation?.provider) setSelectedProvider(detail.conversation.provider)
      if (detail.conversation?.model) setSelectedModel(detail.conversation.model)
      if (detail.conversation?.mode) setSelectedMode(detail.conversation.mode)
    } catch (err) {
      toast.error(err.message || 'Could not load conversation')
    }
  }, [setSdkMessages])

  const handleNewChat = useCallback(async () => {
    try {
      await createConversationAndSelect()
      setSdkMessages([])
      setCenterView('chat')
    } catch (err) {
      toast.error(err.message || 'Could not create conversation')
    }
  }, [createConversationAndSelect, setSdkMessages])

  const executePrompt = useCallback(async (promptText, opts = {}) => {
    const clean = String(promptText || '').trim()
    if (!clean || isRunning) return
    extraSendOptsRef.current = opts
    setCenterView('chat')
    await sdkSendMessage({ text: clean })
  }, [isRunning, sdkSendMessage])

  // Keyboard shortcuts: Escape (Stop) & Ctrl+Shift+O (New Chat)
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'o') {
        e.preventDefault()
        handleNewChat()
      } else if (e.key === 'Escape' && isRunning) {
        sdkStop()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isRunning, handleNewChat, sdkStop])

  // Auto-populate ?prompt= query params from other pages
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

  const handleFilesSelected = async (fileList) => {
    const files = Array.from(fileList || [])
    if (!files.length) return
    let convId = activeConvIdRef.current
    if (!convId) {
      convId = await createConversationAndSelect()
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
        setPendingAttachments((p) => p.map((x) => (x.tempId === tempId ? { ...uploaded, tempId, uploading: false, error: null } : x)))
        setAttachments((p) => [uploaded, ...p])
        toast.success(`Analyzed & attached "${f.name}"`)
      } catch (err) {
        setPendingAttachments((p) => p.map((x) => (x.tempId === tempId ? { ...x, uploading: false, error: err.message || 'Upload failed' } : x)))
        toast.error(err.message || `Failed to upload ${f.name}`)
      }
    }
  }

  const handleResolveApproval = async (approvalId, decision, token) => {
    const res = await api.resolveAiApproval(approvalId, decision, token)
    toast.success(res.status === 'executed' ? 'Authorized action executed cleanly' : 'Action cancelled')
    await refreshOverview()
    if (activeConvIdRef.current) {
      const detail = await api.getAiConversation(activeConvIdRef.current)
      if (detail.messages?.length) setSdkMessages(detail.messages.map(dbMessageToUiMessage))
      if (detail.approvals) setApprovals(detail.approvals)
    }
    return res
  }

  const handleSaveResponse = async (msgId, contentText, citations) => {
    try {
      await api.saveAiResponse({
        title: (contentText.split('\n')[0] || 'Saved AI Insight').replace(/^#+\s*/, '').slice(0, 90),
        content: contentText,
        conversation_id: activeConvIdRef.current,
        source_message_id: msgId,
        citations: citations || [],
      })
      toast.success('Saved to Saved Responses')
      refreshOverview()
    } catch (err) {
      toast.error(err.message || 'Could not save response')
    }
  }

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

  const handleSpeak = (id, text) => {
    if (!('speechSynthesis' in window)) return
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

  const latestAssistant = useMemo(
    () => [...sdkMessages].reverse().find((m) => m.role === 'assistant'),
    [sdkMessages]
  )
  const latestExtracted = useMemo(() => extractPartsSummary(latestAssistant), [latestAssistant])
  const activeCitations = latestExtracted.citations
  const activeTools = latestExtracted.tools.length ? latestExtracted.tools : toolHistory

  // @assistant-ui/react ExternalStoreRuntime bridging AI SDK UIMessages seamlessly
  const convertMessage = useCallback((uiMsg) => {
    const txt = (uiMsg.parts || []).filter((p) => p.type === 'text').map((p) => p.text || '').join('')
    return {
      id: uiMsg.id,
      role: uiMsg.role === 'user' ? 'user' : 'assistant',
      content: [{ type: 'text', text: txt }],
      createdAt: uiMsg.metadata?.created_at ? new Date(uiMsg.metadata.created_at) : undefined,
      metadata: { custom: { ...(uiMsg.metadata || {}), uiMessage: uiMsg } },
    }
  }, [])

  const runtime = useExternalStoreRuntime({
    isRunning,
    messages: centerView === 'chat' ? sdkMessages : [],
    convertMessage,
    onNew: async (appendMsg) => {
      const txtPart = appendMsg.content?.find((p) => p.type === 'text')
      const txt = txtPart?.text || composerDraft
      setComposerDraft('')
      await executePrompt(txt)
    },
    onCancel: async () => {
      sdkStop()
    },
  })

  const activeModelMeta = modelsCatalog.models?.find((m) => m.provider === selectedProvider && m.model === selectedModel)
  const filteredTasks = (workspaceOverview?.tasks || []).filter((t) =>
    !taskSearch.trim() || t.title.toLowerCase().includes(taskSearch.toLowerCase()) || t.category.toLowerCase().includes(taskSearch.toLowerCase())
  )
  const modesList = workspaceOverview?.modes || Object.entries({
    general: 'General Assistant',
    document_analyst: 'Document Analyst',
    academic_advisor: 'Academic Advisor',
    resume_coach: 'Resume Coach',
    career_assistant: 'Career Assistant',
    portfolio_assistant: 'Portfolio Assistant',
    research_assistant: 'Research Assistant',
  }).map(([id, label]) => ({ id, label }))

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
      <CommandPaletteModal
        open={cmdOpen}
        onOpenChange={setCmdOpen}
        conversations={conversations}
        documents={workspaceOverview?.all_selectable_documents || []}
        onNewChat={handleNewChat}
        onSelectConversation={loadConversation}
        onRunPrompt={(p) => executePrompt(p)}
        onReindexRag={async () => {
          const r = await api.reindexAiRag()
          toast.success(`Synced ${r.indexed_chunks} pgvector chunks`)
        }}
      />

      {dragActive && (
        <div
          style={{
            position: 'fixed', inset: 0, zIndex: 10030,
            background: 'rgba(14, 59, 46, 0.7)', backdropFilter: 'blur(8px)',
            display: 'grid', placeItems: 'center', pointerEvents: 'none',
          }}
        >
          <div style={{ padding: '28px 40px', borderRadius: '20px', border: '2px dashed #5EBE97', background: 'var(--surface-1)', color: 'var(--text-1)', textAlign: 'center' }}>
            <Paperclip size={32} style={{ margin: '0 auto 10px' }} />
            <div style={{ fontSize: '1.05rem', fontWeight: 700 }}>Drop PDF, DOCX, TXT, or Certificate Image to Analyze</div>
          </div>
        </div>
      )}

      <div
        className="ai-workspace-grid"
        style={{ gridTemplateColumns: `${leftOpen ? '265px ' : ''}minmax(0, 1fr)${rightOpen ? ' 315px' : ''}` }}
      >
        {/* LEFT SIDEBAR */}
        {leftOpen && (
          <ConversationSidebar
            user={user}
            activeView={centerView}
            onSelectView={(v) => setCenterView(v)}
            pendingTasksCount={(workspaceOverview?.tasks || []).length}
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
              if (id === activeConvId) { setActiveConvId(null); setSdkMessages([]); setCenterView('home') }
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
            onShareConversation={async (c) => {
              const res = await api.shareAiConversation(c.id, !c.is_shared)
              if (res.is_shared && res.share_token) {
                const url = `${window.location.origin}/api/chat/shared/${res.share_token}`
                navigator.clipboard?.writeText(url).catch(() => {})
                toast.success('Shared read-only link enabled (API URL copied)')
              } else {
                toast('Conversation sharing disabled')
              }
              refreshConversations()
            }}
            onExportConversation={(id, title, fmt) => api.exportAiConversation(id, title, fmt)}
            onDeleteConversation={async (id) => {
              await api.deleteAiConversation(id)
              if (id === activeConvId) { setActiveConvId(null); setSdkMessages([]); setCenterView('home') }
              refreshConversations()
            }}
            onOpenCommandBar={() => setCmdOpen(true)}
            onOpenSettings={() => { setRightOpen(true); setRightTab('settings') }}
            onCollapse={() => setLeftOpen(false)}
            activeModelName={activeModelMeta?.name || 'CertiNexus Portfolio AI'}
          />
        )}

        {/* CENTER AI WORKSPACE */}
        <section
          style={{
            display: 'flex',
            flexDirection: 'column',
            height: '100%',
            background: 'var(--surface-1)',
            border: '1px solid var(--border)',
            borderRadius: '20px',
            overflow: 'hidden',
            boxShadow: 'var(--shadow-card)',
          }}
        >
          {/* Compact Workspace Top Bar */}
          <div
            style={{
              padding: '10px 16px',
              borderBottom: '1px solid var(--border)',
              background: 'var(--surface-2)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
              {!leftOpen && (
                <button type="button" onClick={() => setLeftOpen(true)} style={hdrIconBtn} title="Show sidebar">
                  <PanelLeftOpen size={15} />
                </button>
              )}
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--text-1)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {centerView === 'chat'
                    ? (activeConvMeta?.title || 'CertiNexus AI Agent')
                    : centerView === 'documents'
                      ? 'My Documents'
                      : centerView === 'tasks'
                        ? 'Workspace Tasks & Approvals'
                        : centerView === 'reports'
                          ? 'Verification Reports'
                          : centerView === 'saved'
                            ? 'Saved AI Responses'
                            : 'CertiNexus AI Workspace'}
                </div>
                <div style={{ fontSize: '0.69rem', color: 'var(--text-3)' }}>
                  {documentCount} indexed docs • {uniqueSkills} skills • Hybrid pgvector + Bounded Agent
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '7px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => setCmdOpen(true)}
                style={{ ...hdrPillBtn }}
                title="Open Command Bar (Ctrl+K)"
              >
                <Command size={12} /> <span>⌘K</span>
              </button>

              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '4px 9px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--surface-1)' }}>
                <Cpu size={13} style={{ color: 'var(--primary)' }} />
                <select
                  aria-label="Select AI Model"
                  value={`${selectedProvider}:${selectedModel}`}
                  onChange={(e) => {
                    const [prov, ...rest] = e.target.value.split(':')
                    setSelectedProvider(prov)
                    setSelectedModel(rest.join(':'))
                    if (activeConvId) api.patchAiConversation(activeConvId, { provider: prov, model: rest.join(':') }).catch(() => {})
                  }}
                  style={{ background: 'transparent', border: 'none', color: 'var(--text-1)', fontSize: '0.75rem', fontWeight: 600, outline: 'none', cursor: 'pointer' }}
                >
                  {(modelsCatalog.models || []).map((m) => (
                    <option key={m.id} value={m.id} disabled={!m.available} style={{ background: 'var(--surface-2)', color: 'var(--text-1)' }}>
                      {m.name} {m.available ? '' : '(Unconfigured)'}
                    </option>
                  ))}
                </select>
              </div>

              {centerView === 'chat' && activeConvId && sdkMessages.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => api.exportAiConversation(activeConvId, activeConvMeta?.title || 'chat', 'md')}
                    style={hdrIconBtn}
                    title="Export Markdown"
                  >
                    <Download size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await api.shareAiConversation(activeConvId, !activeConvMeta?.is_shared)
                      setActiveConvMeta((p) => (p ? { ...p, ...res } : p))
                      toast.success(res.is_shared ? 'Share link enabled' : 'Share link disabled')
                    }}
                    style={hdrIconBtn}
                    title="Share privacy-controlled link"
                  >
                    <Share2 size={14} />
                  </button>
                </>
              )}

              {!rightOpen && (
                <button type="button" onClick={() => setRightOpen(true)} style={hdrIconBtn} title="Open Context & AI Settings">
                  <PanelRightOpen size={15} />
                </button>
              )}
            </div>
          </div>

          <AssistantRuntimeProvider runtime={runtime}>
            <ThreadPrimitive.Root style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
              {/* MAIN SCROLLABLE CANVAS */}
              <div style={{ flex: 1, overflowY: 'auto', padding: '18px 22px', display: 'flex', flexDirection: 'column' }}>
                {centerView === 'documents' && (
                  <div style={{ maxWidth: '880px', margin: '0 auto', width: '100%', display: 'flex', flexDirection: 'column', gap: '14px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <h3 style={{ margin: 0, fontSize: '1.1rem' }}>Authorized Student Documents</h3>
                      <Link to="/upload" className="ei-btn-soft" style={{ height: '32px', fontSize: '0.76rem' }}>
                        <Upload size={13} /> Upload New
                      </Link>
                    </div>
                    {(workspaceOverview?.recent_documents || []).length === 0 ? (
                      <div style={emptyCard}>No documents uploaded yet. Upload a certificate, marksheet, or resume in `/upload`.</div>
                    ) : (
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: '10px' }}>
                        {(workspaceOverview?.recent_documents || []).map((doc) => (
                          <div key={doc.id} style={whiteCard}>
                            <div style={{ fontWeight: 700, fontSize: '0.84rem', color: 'var(--text-1)' }}>{doc.title}</div>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-3)' }}>
                              {doc.category || doc.document_type} • {doc.is_confirmed ? 'Confirmed' : 'Extracted'}
                            </div>
                            <div style={{ display: 'flex', gap: '8px', marginTop: '6px' }}>
                              <Link to={`/certificates/${doc.id}`} className="ei-btn-ghost" style={{ height: '28px', fontSize: '0.72rem', padding: '0 9px' }}>
                                View Page
                              </Link>
                              <button
                                type="button"
                                onClick={() => executePrompt(`Summarize and verify all extracted details in "${doc.title}"`)}
                                className="ei-btn-soft"
                                style={{ height: '28px', fontSize: '0.72rem', padding: '0 9px' }}
                              >
                                Ask AI
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {centerView === 'tasks' && (
                  <div style={{ maxWidth: '880px', margin: '0 auto', width: '100%', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <h3 style={{ margin: 0, fontSize: '1.1rem' }}>Workspace Tasks & Pending Confirmations</h3>
                    {filteredTasks.length === 0 ? (
                      <div style={emptyCard}>All uploaded credentials are confirmed and up to date.</div>
                    ) : (
                      filteredTasks.map((t) => (
                        <div key={t.id} style={{ ...whiteCard, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
                          <div>
                            <div style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-1)' }}>{t.title}</div>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-3)' }}>{t.category} • {t.status} • Priority: {t.priority}</div>
                          </div>
                          <div style={{ display: 'flex', gap: '8px' }}>
                            {t.action_route && (
                              <button type="button" onClick={() => navigate(t.action_route)} className="ei-btn-ghost" style={{ height: '30px', fontSize: '0.73rem' }}>
                                Open
                              </button>
                            )}
                            {t.prompt && (
                              <button type="button" onClick={() => executePrompt(t.prompt)} className="ei-btn-primary" style={{ height: '30px', fontSize: '0.73rem' }}>
                                Run with AI
                              </button>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {centerView === 'reports' && (
                  <div style={{ maxWidth: '880px', margin: '0 auto', width: '100%', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                      <h3 style={{ margin: 0, fontSize: '1.1rem' }}>Generated Verification Reports</h3>
                      <button
                        type="button"
                        onClick={() => executePrompt('Generate report for my verified portfolio')}
                        className="ei-btn-primary"
                        style={{ height: '34px', fontSize: '0.78rem' }}
                      >
                        <FileBarChart2 size={14} /> Prepare Verified Report (Requires Approval)
                      </button>
                    </div>
                    {(workspaceOverview?.recent_reports || []).length === 0 ? (
                      <div style={emptyCard}>No saved reports yet. Ask the assistant to prepare a verified portfolio PDF report.</div>
                    ) : (
                      (workspaceOverview?.recent_reports || []).map((rp) => (
                        <div key={rp.id} style={{ ...whiteCard, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                          <div>
                            <div style={{ fontWeight: 700, fontSize: '0.84rem', textTransform: 'capitalize' }}>{rp.report_type} Report</div>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-3)', fontFamily: 'var(--font-code)' }}>
                              SHA-256: {(rp.report_sha256 || '').slice(0, 18)}...
                            </div>
                          </div>
                          <Link to={rp.verify_path} className="ei-btn-soft" style={{ height: '30px', fontSize: '0.73rem' }}>
                            <ShieldCheck size={13} /> Verify
                          </Link>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {centerView === 'saved' && (
                  <div style={{ maxWidth: '880px', margin: '0 auto', width: '100%', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <h3 style={{ margin: 0, fontSize: '1.1rem' }}>Saved AI Insights</h3>
                    {savedResponses.length === 0 ? (
                      <div style={emptyCard}>Click "Save" on any assistant answer to bookmark verified insights here.</div>
                    ) : (
                      savedResponses.map((sr) => (
                        <div key={sr.id} style={whiteCard}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <strong style={{ fontSize: '0.85rem' }}>{sr.title}</strong>
                            <button
                              type="button"
                              onClick={async () => {
                                await api.deleteAiSavedResponse(sr.id)
                                refreshOverview()
                              }}
                              style={{ background: 'none', border: 'none', color: 'var(--text-3)', cursor: 'pointer' }}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                          <MarkdownMessageRenderer content={sr.content} />
                        </div>
                      ))
                    )}
                  </div>
                )}

                {/* HOME WELCOME WORKSPACE OR ACTIVE CONVERSATION THREAD */}
                {(centerView === 'home' || (centerView === 'chat' && sdkMessages.length === 0)) && (
                  <div style={{ maxWidth: '860px', margin: '6px auto', width: '100%', display: 'flex', flexDirection: 'column', gap: '18px' }}>
                    {/* Spacious Greeting Header (Ref Image Style) */}
                    <div style={{ textAlign: 'center', paddingTop: '6px' }}>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', padding: '4px 12px', borderRadius: '999px', background: 'var(--mint-pale)', color: 'var(--text-on-mint)', fontSize: '0.73rem', fontWeight: 700, marginBottom: '10px' }}>
                        <Sparkles size={13} /> CertiNexus AI Agent Workspace
                      </div>
                      <h2 style={{ margin: 0, fontSize: '1.85rem', fontWeight: 700, color: 'var(--text-1)', letterSpacing: '-0.025em' }}>
                        Welcome back, {workspaceOverview?.first_name || (user?.full_name || user?.username || 'Student').split(' ')[0]}!
                      </h2>
                      <p style={{ margin: '6px 0 0', fontSize: '1.05rem', color: 'var(--text-2)', fontWeight: 500 }}>
                        How can I help with your documents, academics, or career today?
                      </p>
                    </div>

                    {/* 7 Assistant Modes Selector Bar */}
                    <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '6px' }}>
                      {modesList.map((m) => {
                        const active = selectedMode === m.id
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              setSelectedMode(m.id)
                              if (activeConvId) api.patchAiConversation(activeConvId, { mode: m.id }).catch(() => {})
                            }}
                            style={{
                              padding: '5px 11px',
                              borderRadius: '999px',
                              border: active ? '1px solid var(--primary)' : '1px solid var(--border)',
                              background: active ? 'var(--primary)' : 'var(--surface-2)',
                              color: active ? '#fff' : 'var(--text-2)',
                              fontSize: '0.73rem',
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            {m.label}
                          </button>
                        )
                      })}
                    </div>

                    {/* Top Contextual Bento Cards Row (Matching Reference Layout) */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '12px' }}>
                      {/* Card 1: Warm Champagne Recent Documents Card */}
                      <div
                        style={{
                          background: 'var(--champagne-soft)',
                          border: '1px solid color-mix(in srgb, var(--champagne) 48%, var(--border))',
                          borderRadius: '16px',
                          padding: '14px 16px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '8px',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.78rem', fontWeight: 700, color: 'var(--champagne-ink)' }}>
                          <span>Recently Uploaded Files</span>
                          <Link to="/portfolio" style={{ color: 'var(--champagne-ink)', fontSize: '0.71rem', textDecoration: 'underline' }}>Vault ▸</Link>
                        </div>
                        {(workspaceOverview?.recent_documents || []).length === 0 ? (
                          <div style={{ fontSize: '0.76rem', color: 'var(--text-2)' }}>
                            No documents uploaded yet. <Link to="/upload" style={{ color: 'var(--primary)', fontWeight: 700 }}>Upload your first certificate ▸</Link>
                          </div>
                        ) : (
                          workspaceOverview.recent_documents.slice(0, 3).map((doc) => (
                            <Link
                              key={doc.id}
                              to={`/certificates/${doc.id}`}
                              style={{
                                display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px',
                                padding: '6px 9px', borderRadius: '9px', background: 'rgba(255,255,255,0.72)',
                                border: '1px solid rgba(38,58,48,0.08)', color: 'var(--text-1)', textDecoration: 'none', fontSize: '0.76rem', fontWeight: 600,
                              }}
                            >
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                                <FileText size={13} style={{ color: 'var(--primary)', flexShrink: 0 }} />
                                <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{doc.title}</span>
                              </span>
                              <span style={{ fontSize: '0.66rem', color: doc.is_confirmed ? 'var(--success)' : 'var(--warn)', flexShrink: 0 }}>
                                {doc.is_confirmed ? 'Confirmed' : 'Review'}
                              </span>
                            </Link>
                          ))
                        )}
                      </div>

                      {/* Card 2: Academic / Resume Context Card */}
                      <div style={whiteCard}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-1)' }}>
                          <span>Academic & Resume Context</span>
                          <Link to="/analytics" style={{ color: 'var(--primary)', fontSize: '0.71rem', textDecoration: 'none', fontWeight: 700 }}>Analytics ▸</Link>
                        </div>
                        {workspaceOverview?.latest_academic ? (
                          <div style={{ fontSize: '0.77rem', color: 'var(--text-2)', lineHeight: 1.45 }}>
                            Latest: <strong>{workspaceOverview.latest_academic.semester}</strong> • SGPA{' '}
                            <strong>{workspaceOverview.latest_academic.sgpa ?? 'N/A'}</strong> ({workspaceOverview.latest_academic.marksheets_count} marksheet(s))
                          </div>
                        ) : (
                          <div style={{ fontSize: '0.76rem', color: 'var(--text-3)' }}>Upload a university marksheet to unlock SGPA & subject charts.</div>
                        )}
                        {(workspaceOverview?.recent_resumes || []).length > 0 ? (
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-2)', paddingTop: '4px', borderTop: '1px solid var(--border-subtle)' }}>
                            Resume Studio: <strong>{workspaceOverview.recent_resumes[0].title}</strong>
                          </div>
                        ) : (
                          <button type="button" onClick={() => executePrompt('Prepare an SDE resume using my evidence')} className="ei-btn-soft" style={{ height: '30px', fontSize: '0.74rem', marginTop: '4px' }}>
                            Build SDE Resume Draft
                          </button>
                        )}
                      </div>
                    </div>

                    {/* 4 Core Capability Pillars */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '10px' }}>
                      {CAPABILITY_PILLARS.map((cap) => {
                        const Icon = cap.icon
                        return (
                          <button
                            key={cap.key}
                            type="button"
                            onClick={() => {
                              setSelectedMode(cap.key)
                              executePrompt(cap.prompt)
                            }}
                            style={{
                              ...whiteCard,
                              textAlign: 'left',
                              cursor: 'pointer',
                              transition: 'transform 0.15s ease, border-color 0.15s ease',
                            }}
                          >
                            <div style={{ width: '28px', height: '28px', borderRadius: '8px', background: cap.tint, color: cap.ink, display: 'grid', placeItems: 'center' }}>
                              <Icon size={14} />
                            </div>
                            <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-1)' }}>{cap.title}</div>
                            <div style={{ fontSize: '0.73rem', color: 'var(--text-2)', lineHeight: 1.4 }}>{cap.desc}</div>
                          </button>
                        )
                      })}
                    </div>

                    {/* Real My Tasks / Action Items Panel (Matching Reference Bottom Card) */}
                    <div style={whiteCard}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '7px', fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-1)' }}>
                          <CheckSquare size={14} style={{ color: 'var(--primary)' }} />
                          <span>My Workspace Tasks ({filteredTasks.length})</span>
                        </div>
                        <input
                          value={taskSearch}
                          onChange={(e) => setTaskSearch(e.target.value)}
                          placeholder="Filter real tasks..."
                          style={{
                            padding: '4px 10px', borderRadius: '999px', border: '1px solid var(--border)',
                            background: 'var(--surface-1)', color: 'var(--text-1)', fontSize: '0.73rem', outline: 'none',
                          }}
                        />
                      </div>

                      {filteredTasks.length === 0 ? (
                        <div style={{ fontSize: '0.76rem', color: 'var(--text-3)' }}>
                          No pending reviews or unaddressed tasks found across your uploaded records.
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                          {filteredTasks.slice(0, 4).map((t) => (
                            <div
                              key={t.id}
                              style={{
                                display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap',
                                padding: '6px 9px', borderRadius: '10px', background: 'var(--surface-1)', border: '1px solid var(--border-subtle)',
                              }}
                            >
                              <span style={{ fontSize: '0.76rem', fontWeight: 600, color: 'var(--text-1)' }}>{t.title}</span>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <span style={{ fontSize: '0.67rem', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', background: t.priority === 'High' ? 'var(--danger-soft)' : 'var(--sky-soft)', color: t.priority === 'High' ? 'var(--coral-ink)' : 'var(--sky-ink)' }}>
                                  {t.status}
                                </span>
                                {t.prompt && (
                                  <button
                                    type="button"
                                    onClick={() => executePrompt(t.prompt)}
                                    style={{ border: 'none', background: 'var(--mint-pale)', color: 'var(--text-on-mint)', borderRadius: '7px', padding: '3px 8px', fontSize: '0.7rem', fontWeight: 700, cursor: 'pointer' }}
                                  >
                                    Analyze ▸
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Quick Suggested Prompt Pills */}
                    <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '7px' }}>
                      {SUGGESTED_PROMPTS.map((sp) => (
                        <button
                          key={sp}
                          type="button"
                          onClick={() => executePrompt(sp)}
                          style={{
                            padding: '6px 12px', borderRadius: '999px', border: '1px solid var(--border)',
                            background: 'var(--surface-2)', color: 'var(--text-1)', fontSize: '0.74rem', fontWeight: 600, cursor: 'pointer',
                          }}
                        >
                          {sp} ↗
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* ACTIVE CHAT THREAD VIA @assistant-ui/react */}
                {centerView === 'chat' && sdkMessages.length > 0 && (
                  <ThreadPrimitive.Viewport style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '8px' }}>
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
                            onEditSubmit={(id, newText) => executePrompt(newText, { edit_message_id: id })}
                            onDelete={async (id) => {
                              await api.deleteAiMessage(id)
                              setSdkMessages((prev) => prev.filter((m) => m.id !== id))
                            }}
                          />
                        ),
                        AssistantMessage: () => (
                          <AssistantThreadMessage
                            activeStatus={sdkStatus}
                            isLast={true}
                            copiedId={copiedId}
                            onCopy={(id, txt) => {
                              navigator.clipboard.writeText(txt)
                              setCopiedId(id)
                              toast.success('Copied response')
                              setTimeout(() => setCopiedId(null), 1500)
                            }}
                            onSaveResponse={handleSaveResponse}
                            onRegenerate={(asstId) => {
                              const idx = sdkMessages.findIndex((m) => m.id === asstId)
                              const prevUser = [...sdkMessages.slice(0, idx)].reverse().find((m) => m.role === 'user')
                              const prevTxt = prevUser?.parts?.filter((p) => p.type === 'text').map((p) => p.text).join('') || ''
                              if (prevTxt) executePrompt(prevTxt, { regenerate_message_id: asstId })
                            }}
                            onRetry={(asstId) => {
                              const idx = sdkMessages.findIndex((m) => m.id === asstId)
                              const prevUser = [...sdkMessages.slice(0, idx)].reverse().find((m) => m.role === 'user')
                              const prevTxt = prevUser?.parts?.filter((p) => p.type === 'text').map((p) => p.text).join('') || ''
                              if (prevTxt) executePrompt(prevTxt)
                            }}
                            onContinue={() => executePrompt('Continue your previous answer concisely without repeating completed sections.')}
                            onFeedback={async (id, fb) => {
                              await api.setAiMessageFeedback(id, fb)
                              setSdkMessages((prev) => prev.map((m) => (m.id === id ? { ...m, metadata: { ...(m.metadata || {}), feedback: fb } } : m)))
                            }}
                            onSpeak={handleSpeak}
                            speakingId={speakingId}
                            onFollowupClick={(q) => executePrompt(q)}
                            onResolveApproval={handleResolveApproval}
                          />
                        ),
                      }}
                    />
                  </ThreadPrimitive.Viewport>
                )}
              </div>

              {/* PROMINENT FLOATING COMPOSER (Ref Image Aesthetic) */}
              <div style={{ padding: '10px 18px 14px', borderTop: '1px solid var(--border)', background: 'var(--surface-1)', position: 'relative' }}>
                {/* Referenced Document Chips + Pending Attachment Chips */}
                {(pendingAttachments.length > 0 || mentionedDocIds.length > 0) && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '7px', marginBottom: '8px' }}>
                    {mentionedDocIds.map((did) => {
                      const doc = (workspaceOverview?.all_selectable_documents || []).find((d) => d.id === did)
                      return (
                        <span key={did} style={chipPill}>
                          <AtSign size={11} style={{ color: 'var(--primary)' }} />
                          <span>{doc?.title || 'Document'}</span>
                          <button type="button" onClick={() => setMentionedDocIds((p) => p.filter((x) => x !== did))} style={chipCloseBtn}>
                            <X size={11} />
                          </button>
                        </span>
                      )
                    })}
                    {pendingAttachments.map((att) => (
                      <span key={att.tempId} style={{ ...chipPill, borderColor: att.error ? 'var(--danger)' : 'var(--border-strong)' }}>
                        {att.uploading ? <Loader2 size={11} className="animate-spin" /> : att.error ? <AlertTriangle size={11} style={{ color: 'var(--danger)' }} /> : <FileText size={11} style={{ color: 'var(--success)' }} />}
                        <span>{att.filename} ({Math.max(1, Math.round((att.file_size || 0) / 1024))} KB)</span>
                        <button type="button" onClick={() => setPendingAttachments((p) => p.filter((x) => x.tempId !== att.tempId))} style={chipCloseBtn}>
                          <X size={11} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                {/* Existing Document @ Tag Picker Popover */}
                {showDocPicker && (
                  <div
                    style={{
                      position: 'absolute', bottom: '86px', left: '18px', zIndex: 40,
                      width: '320px', maxHeight: '240px', overflowY: 'auto',
                      background: 'var(--surface-2)', border: '1px solid var(--border-strong)',
                      borderRadius: '14px', padding: '8px', boxShadow: 'var(--shadow-elevated)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.73rem', fontWeight: 700, padding: '4px 6px', color: 'var(--text-1)' }}>
                      <span>Reference Uploaded Document (@)</span>
                      <button type="button" onClick={() => setShowDocPicker(false)} style={chipCloseBtn}><X size={13} /></button>
                    </div>
                    {(workspaceOverview?.all_selectable_documents || []).length === 0 ? (
                      <div style={{ padding: '10px', fontSize: '0.75rem', color: 'var(--text-3)' }}>No uploaded documents yet.</div>
                    ) : (
                      (workspaceOverview?.all_selectable_documents || []).map((d) => {
                        const checked = mentionedDocIds.includes(d.id)
                        return (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => {
                              setMentionedDocIds((p) => (checked ? p.filter((x) => x !== d.id) : [...p, d.id]))
                              setShowDocPicker(false)
                            }}
                            style={{
                              width: '100%', textAlign: 'left', padding: '6px 8px', borderRadius: '8px',
                              border: 'none', background: checked ? 'var(--mint-pale)' : 'transparent',
                              color: 'var(--text-1)', fontSize: '0.76rem', cursor: 'pointer', display: 'flex', justifyContent: 'space-between',
                            }}
                          >
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.title}</span>
                            <span style={{ fontSize: '0.67rem', color: 'var(--text-3)' }}>{d.document_type}</span>
                          </button>
                        )
                      })
                    )}
                  </div>
                )}

                <ComposerPrimitive.Root
                  style={{
                    display: 'flex',
                    alignItems: 'flex-end',
                    gap: '8px',
                    padding: '9px 12px',
                    borderRadius: '18px',
                    border: '1px solid var(--border-strong)',
                    background: 'var(--surface-2)',
                    boxShadow: 'var(--shadow-elevated)',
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

                  <button type="button" onClick={() => fileInputRef.current?.click()} style={composerToolBtn} title="Attach PDF, DOCX, TXT, or Image">
                    <Paperclip size={15} />
                  </button>
                  <button type="button" onClick={() => setShowDocPicker((p) => !p)} style={{ ...composerToolBtn, color: showDocPicker ? 'var(--primary)' : 'var(--text-2)' }} title="Tag existing uploaded document (@)">
                    <AtSign size={15} />
                  </button>
                  <button type="button" onClick={toggleVoiceInput} style={{ ...composerToolBtn, color: dictating ? 'var(--primary)' : 'var(--text-2)' }} title="Voice dictation">
                    {dictating ? <MicOff size={15} /> : <Mic size={15} />}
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
                    placeholder="Ask anything about your documents, academics or career... Use @ to tag a document"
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
                        padding: '8px 14px', borderRadius: '11px', border: '1px solid var(--danger)',
                        background: 'var(--danger)', color: '#fff', fontWeight: 700, fontSize: '0.79rem', cursor: 'pointer',
                      }}
                    >
                      <Square size={12} /> Stop
                    </ComposerPrimitive.Cancel>
                  ) : (
                    <ComposerPrimitive.Send
                      style={{
                        display: 'inline-flex', alignItems: 'center', gap: '5px',
                        padding: '8px 14px', borderRadius: '11px', border: '1px solid #174D38',
                        background: 'linear-gradient(135deg, #2E7D5B, #174D38)', color: '#fff', fontWeight: 700, fontSize: '0.79rem', cursor: 'pointer',
                      }}
                    >
                      <Send size={13} /> Send
                    </ComposerPrimitive.Send>
                  )}
                </ComposerPrimitive.Root>

                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '6px', fontSize: '0.67rem', color: 'var(--text-3)' }}>
                  <span>Enter Send • Shift+Enter New line • ⌘/Ctrl+K Command Bar • Esc Stop</span>
                  <span>Strict evidence mode • Never invents grades or credentials</span>
                </div>
              </div>
            </ThreadPrimitive.Root>
          </AssistantRuntimeProvider>
        </section>

        {/* RIGHT CONTEXT, SETTINGS & METRICS PANEL */}
        {rightOpen && (
          <RightContextAndSettingsPanel
            user={user}
            activeConversation={activeConvMeta}
            activeTab={rightTab}
            onTabChange={setRightTab}
            citations={activeCitations}
            toolEvents={activeTools}
            approvals={approvals}
            onResolveApproval={handleResolveApproval}
            attachments={attachments}
            summary={summary}
            modelsCatalog={modelsCatalog}
            modes={modesList}
            aiSettings={aiSettings}
            onSaveSettings={async (patch) => {
              const updated = await api.updateAiSettings(patch)
              setAiSettings(updated)
              if (patch.default_provider) setSelectedProvider(patch.default_provider)
              if (patch.default_model) setSelectedModel(patch.default_model)
              if (patch.default_mode) setSelectedMode(patch.default_mode)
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
          padding-bottom: 10px;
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

export default function AIAssistant() {
  return <AIAssistantWorkspaceInner />
}

const whiteCard = {
  background: 'var(--surface-2)',
  border: '1px solid var(--border)',
  borderRadius: '16px',
  padding: '13px 15px',
  display: 'flex',
  flexDirection: 'column',
  gap: '7px',
  boxShadow: 'var(--shadow-card)',
}

const emptyCard = {
  background: 'var(--surface-2)',
  border: '1px dashed var(--border-strong)',
  borderRadius: '14px',
  padding: '22px',
  textAlign: 'center',
  fontSize: '0.82rem',
  color: 'var(--text-2)',
}

const hdrIconBtn = {
  width: '32px',
  height: '32px',
  borderRadius: '9px',
  border: '1px solid var(--border)',
  background: 'var(--surface-1)',
  color: 'var(--text-1)',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
}

const hdrPillBtn = {
  height: '30px',
  padding: '0 10px',
  borderRadius: '9px',
  border: '1px solid var(--border)',
  background: 'var(--surface-1)',
  color: 'var(--text-2)',
  display: 'inline-flex',
  alignItems: 'center',
  gap: '5px',
  fontSize: '0.73rem',
  fontWeight: 700,
  cursor: 'pointer',
}

const composerToolBtn = {
  width: '32px',
  height: '32px',
  borderRadius: '9px',
  border: '1px solid var(--border)',
  background: 'var(--surface-1)',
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

const chipPill = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '6px',
  padding: '4px 10px',
  borderRadius: '999px',
  border: '1px solid var(--border)',
  background: 'var(--surface-2)',
  color: 'var(--text-1)',
  fontSize: '0.73rem',
  fontWeight: 600,
}

const chipCloseBtn = {
  background: 'none',
  border: 'none',
  color: 'var(--text-3)',
  cursor: 'pointer',
  padding: 0,
  display: 'inline-flex',
}

const citeChipStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '5px',
  padding: '3px 9px',
  borderRadius: '8px',
  border: '1px solid var(--border-strong)',
  background: 'var(--surface-soft)',
  color: 'var(--text-1)',
  fontSize: '0.71rem',
  fontWeight: 600,
  textDecoration: 'none',
}
