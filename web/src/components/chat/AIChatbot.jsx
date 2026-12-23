/**
 * CertiNexus AI — Context-Aware Floating & Resizable Docked Side-Panel Agent
 * + Global Ctrl/Cmd + K Command Bar
 *
 * Powers real-time SSE streaming (`/conversations/:id/stream`), transparent execution steps,
 * Zod-validated Generative UI cards, HITL approvals, and automatic user session isolation
 * without modifying the global floating navbar.
 */

import { useState, useRef, useEffect, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  X, Send, Square, Sparkles, Award, RotateCcw,
  Bot, ExternalLink, PanelRight, Maximize2, Minimize2, Command
} from 'lucide-react'
import { useNavigate, useLocation } from 'react-router-dom'
import toast from 'react-hot-toast'
import api from '../../lib/api.js'
import { useAuth } from '../../lib/auth.jsx'
import { useSkillStats } from '../../hooks/useSkillStats.js'
import SpotlightCard from '../common/SpotlightCard.jsx'
import SpecularButton from '../common/SpecularButton.jsx'
import MarkdownMessageRenderer from './MarkdownMessageRenderer.jsx'
import AgentExecutionTimeline from './AgentExecutionTimeline.jsx'
import { GenerativeUiCard } from './GenerativeUiRegistry.jsx'
import CommandPaletteModal from './CommandPaletteModal.jsx'
import { useWorkspaceContext } from './workspaceContext.jsx'

const DEFAULT_SUGGESTIONS = [
  'Analyze my latest semester results',
  'Find inconsistencies in my certificates',
  'Prepare an SDE resume using my evidence',
  'Identify skill gaps for an SDE internship',
]

function inferRouteContext(pathname, readableState) {
  const active = readableState?.activeModule || {}
  if (active.module) {
    return {
      current_route: pathname,
      module: active.module,
      selected_document_id: active.selected_document_id || '',
      selected_resume_id: active.selected_resume_id || '',
      portfolio_section: active.portfolio_section || '',
      active_semester: active.active_semester || '',
      label: active.label || active.module,
    }
  }
  if (pathname.startsWith('/certificates/')) {
    return {
      current_route: pathname,
      module: 'documents',
      selected_document_id: pathname.split('/certificates/')[1]?.split('/')[0] || '',
      label: 'Document Inspector',
    }
  }
  if (pathname.startsWith('/resume')) return { current_route: pathname, module: 'resume', label: 'Resume Studio' }
  if (pathname.startsWith('/portfolio')) return { current_route: pathname, module: 'portfolio', label: 'Digital Portfolio' }
  if (pathname.startsWith('/skills')) return { current_route: pathname, module: 'skills', label: 'Skills Evidence' }
  if (pathname.startsWith('/analytics')) return { current_route: pathname, module: 'analytics', label: 'Analytics' }
  if (pathname.startsWith('/research')) return { current_route: pathname, module: 'research', label: 'ML Lab' }
  if (pathname.startsWith('/security')) return { current_route: pathname, module: 'security', label: 'Security Center' }
  return { current_route: pathname, module: 'dashboard', label: 'Dashboard' }
}

export default function AIChatbot() {
  const { user } = useAuth()
  const { readableState } = useWorkspaceContext()
  const { certificates } = useSkillStats()
  const navigate = useNavigate()
  const location = useLocation()

  const [isOpen, setIsOpen] = useState(false)
  const [panelMode, setPanelMode] = useState('floating') // 'floating' | 'docked'
  const [dockWidth, setDockWidth] = useState(460)
  const [cmdOpen, setCmdOpen] = useState(false)
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [convId, setConvId] = useState(null)
  const [messages, setMessages] = useState([])
  const [suggestedQuestions, setSuggestedQuestions] = useState(DEFAULT_SUGGESTIONS)

  const messagesEndRef = useRef(null)
  const inputRef = useRef(null)
  const abortRef = useRef(null)
  const resizingRef = useRef(false)

  const appContext = useMemo(
    () => inferRouteContext(location.pathname, readableState),
    [location.pathname, readableState]
  )

  // Clear local agent state immediately on account logout / user switch
  useEffect(() => {
    abortRef.current?.abort()
    setConvId(null)
    setMessages([])
    setInput('')
    setLoading(false)
  }, [user?.id])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, loading])

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 160)
      if (messages.length === 0) {
        api.getChatSuggestions()
          .then((res) => {
            if (res?.suggestions?.length) setSuggestedQuestions(res.suggestions)
            setMessages([{
              id: 'welcome',
              sender: 'bot',
              text: res?.welcome || `Hello ${user?.full_name || user?.username || 'there'}! I can inspect your documents, academic records, skills, and resumes with verified citations.`,
              steps: [],
              tools: [],
              genUi: [],
              citations: [],
            }])
          })
          .catch(() => {
            setMessages([{
              id: 'welcome',
              sender: 'bot',
              text: `Hello ${user?.full_name || user?.username || 'there'}! Ask anything about your verified portfolio, academic marksheets, or resumes.`,
              steps: [],
              tools: [],
              genUi: [],
              citations: [],
            }])
          })
      }
    }
  }, [isOpen, messages.length, user?.full_name, user?.username])

  // Resizable docked panel drag listener
  useEffect(() => {
    const onMove = (e) => {
      if (!resizingRef.current) return
      const next = Math.min(720, Math.max(360, window.innerWidth - e.clientX - 16))
      setDockWidth(next)
    }
    const onUp = () => {
      resizingRef.current = false
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
  }, [])

  const ensureConversation = async () => {
    if (convId) return convId
    const created = await api.createAiConversation({
      title: `Workspace (${appContext.label})`,
      folder_id: 'general',
      mode: 'general',
    })
    setConvId(created.id)
    return created.id
  }

  const handleStop = () => {
    abortRef.current?.abort()
    abortRef.current = null
    setLoading(false)
  }

  const handleSend = async (textToSend) => {
    const query = (textToSend || input).trim()
    if (!query || loading) return

    const userMsg = { id: `u-${Date.now()}`, sender: 'user', text: query }
    const botMsgId = `a-${Date.now() + 1}`
    setMessages((prev) => [
      ...prev,
      userMsg,
      { id: botMsgId, sender: 'bot', text: '', steps: [], tools: [], genUi: [], citations: [], streaming: true },
    ])
    setInput('')
    setLoading(true)

    const ac = new AbortController()
    abortRef.current = ac

    try {
      const activeId = await ensureConversation()
      await api.streamAiMessage(
        activeId,
        {
          message: query,
          app_context: appContext,
        },
        {
          signal: ac.signal,
          onEvent: (evName, payload) => {
            setMessages((prev) =>
              prev.map((m) => {
                if (m.id !== botMsgId) return m
                if (evName === 'delta' && payload?.delta) {
                  return { ...m, text: (m.text || '') + payload.delta }
                }
                if (evName === 'agent_step' && payload) {
                  const filtered = (m.steps || []).filter((s) => s.step_index !== payload.step_index)
                  return { ...m, steps: [...filtered, payload].sort((a, b) => a.step_index - b.step_index) }
                }
                if (evName === 'tool_result' && payload) {
                  return { ...m, tools: [...(m.tools || []), payload] }
                }
                if (evName === 'gen_ui' && payload) {
                  return { ...m, genUi: [...(m.genUi || []).filter((g) => g.id !== payload.id), payload] }
                }
                if (evName === 'citation' && payload) {
                  return { ...m, citations: [...(m.citations || []), payload] }
                }
                if (evName === 'followup' && Array.isArray(payload?.items) && payload.items.length) {
                  setSuggestedQuestions(payload.items)
                }
                if (evName === 'done') {
                  return { ...m, streaming: false }
                }
                if (evName === 'error') {
                  return {
                    ...m,
                    streaming: false,
                    text: m.text || payload?.message || 'Unable to complete response.',
                  }
                }
                return m
              })
            )
          },
        }
      )
      setMessages((prev) => prev.map((m) => (m.id === botMsgId ? { ...m, streaming: false } : m)))
    } catch (err) {
      if (err?.name !== 'AbortError') {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === botMsgId
              ? {
                  ...m,
                  streaming: false,
                  text: m.text || 'Unable to reach CertiNexus AI right now. Verify your session or try again.',
                }
              : m
          )
        )
      } else {
        setMessages((prev) => prev.map((m) => (m.id === botMsgId ? { ...m, streaming: false } : m)))
      }
    } finally {
      abortRef.current = null
      setLoading(false)
    }
  }

  const handleResolveApproval = async (approvalId, decision, token) => {
    const res = await api.resolveAiApproval(approvalId, decision, token)
    toast.success(res.status === 'executed' ? 'Authorized action executed' : 'Action rejected')
    return res
  }

  const handleClear = () => {
    abortRef.current?.abort()
    setConvId(null)
    setLoading(false)
    setMessages([{
      id: 'reset',
      sender: 'bot',
      text: `Started a fresh thread anchored to **${appContext.label}**. Ask anything about your records.`,
      steps: [],
      tools: [],
      genUi: [],
      citations: [],
    }])
  }

  if (location.pathname === '/assistant') return null

  const commandDocs = (certificates || []).slice(0, 12).map((c) => ({
    id: c.id,
    title: c.title || c.original_filename,
    document_type: c.document_type,
  }))

  const isDocked = panelMode === 'docked'

  return (
    <>
      <CommandPaletteModal
        open={cmdOpen}
        onOpenChange={setCmdOpen}
        documents={commandDocs}
        onNewChat={() => {
          setIsOpen(true)
          handleClear()
        }}
        onRunPrompt={(promptText) => {
          setIsOpen(true)
          setTimeout(() => handleSend(promptText), 80)
        }}
      />

      {/* Floating Launcher & Global Command Shortcut Chip */}
      <AnimatePresence>
        {!isOpen && (
          <motion.div
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.9, opacity: 0 }}
            style={{
              position: 'fixed',
              bottom: 24,
              right: 24,
              zIndex: 10020,
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              title="Open Global Command Bar (Ctrl/Cmd + K)"
              style={{
                padding: '10px 13px',
                borderRadius: '9999px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                background: 'var(--surface-2)',
                color: 'var(--text-1)',
                border: '1px solid var(--border-strong)',
                boxShadow: 'var(--shadow-card)',
                cursor: 'pointer',
                fontSize: '0.76rem',
                fontWeight: 700,
              }}
            >
              <Command size={14} style={{ color: 'var(--primary)' }} />
              <span>⌘K</span>
            </button>

            <motion.button
              type="button"
              whileHover={{ y: -2, scale: 1.02 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => setIsOpen(true)}
              aria-label="Open CertiNexus AI Assistant"
              title="Open CertiNexus AI Assistant"
              style={{
                padding: '11px 18px',
                borderRadius: '9999px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '9px',
                background: 'linear-gradient(180deg, #2E7D5B 0%, #174D38 100%)',
                color: '#FFFFFF',
                border: '1px solid rgba(255, 255, 255, 0.22)',
                boxShadow: '0 12px 30px -6px rgba(23, 77, 56, 0.45)',
                cursor: 'pointer',
                pointerEvents: 'auto',
              }}
            >
              <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
                <Bot size={18} />
                <span className="status-beacon" style={{ position: 'absolute', top: -3, right: -3, width: 7, height: 7 }} />
              </div>
              <span style={{ fontFamily: "'Sora', sans-serif", fontWeight: 700, fontSize: '0.84rem', letterSpacing: '0.01em' }}>
                AI Assistant
              </span>
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating OR Resizable Docked Side-Panel Agent */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, x: isDocked ? 40 : 0, y: isDocked ? 0 : 30, scale: isDocked ? 1 : 0.94 }}
            animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
            exit={{ opacity: 0, x: isDocked ? 40 : 0, y: isDocked ? 0 : 30, scale: isDocked ? 1 : 0.94 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            style={
              isDocked
                ? {
                    position: 'fixed',
                    top: 84,
                    right: 16,
                    bottom: 16,
                    width: `min(${dockWidth}px, calc(100vw - 32px))`,
                    zIndex: 10030,
                  }
                : {
                    position: 'fixed',
                    bottom: 24,
                    right: 24,
                    width: 'min(450px, calc(100vw - 32px))',
                    height: 'min(640px, calc(100vh - 96px))',
                    zIndex: 10030,
                  }
            }
          >
            {isDocked && (
              <div
                onMouseDown={() => { resizingRef.current = true }}
                title="Drag to resize docked panel"
                style={{
                  position: 'absolute',
                  left: -6,
                  top: 24,
                  bottom: 24,
                  width: 10,
                  cursor: 'ew-resize',
                  zIndex: 2,
                }}
              />
            )}

            <SpotlightCard
              className="glass-panel"
              spotlightSize={300}
              intensity={0.14}
              style={{
                width: '100%',
                height: '100%',
                padding: 0,
                display: 'flex',
                flexDirection: 'column',
                borderRadius: isDocked ? '22px' : '26px',
                overflow: 'hidden',
                boxShadow: 'var(--shadow-elevated)',
                background: 'var(--surface-1)',
                border: '1px solid var(--border-strong)',
              }}
            >
              {/* Header */}
              <div
                style={{
                  padding: '13px 16px',
                  borderBottom: '1px solid var(--border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                  background: 'var(--surface-2)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '9px', minWidth: 0 }}>
                  <div
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: '11px',
                      background: 'var(--mint-pale)',
                      border: '1px solid var(--border-strong)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: 'var(--text-on-mint)',
                      flexShrink: 0,
                    }}
                  >
                    <Sparkles size={16} />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--text-1)' }}>
                        CertiNexus Agent
                      </span>
                      <span
                        style={{
                          fontSize: '0.64rem',
                          fontWeight: 700,
                          padding: '1px 7px',
                          borderRadius: '999px',
                          background: 'var(--surface-soft)',
                          border: '1px solid var(--border)',
                          color: 'var(--primary)',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {appContext.label}
                      </span>
                    </div>
                    <span style={{ fontSize: '0.7rem', color: 'var(--text-3)' }}>
                      Streaming RAG • Context-Aware • HITL Protected
                    </span>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <SpecularButton
                    variant="icon"
                    onClick={() => setPanelMode((p) => (p === 'docked' ? 'floating' : 'docked'))}
                    title={isDocked ? 'Switch to Compact Floating Window' : 'Switch to Resizable Docked Panel'}
                    style={{ width: 29, height: 29 }}
                  >
                    {isDocked ? <Minimize2 size={13} /> : <PanelRight size={13} />}
                  </SpecularButton>
                  <SpecularButton
                    variant="icon"
                    onClick={() => {
                      setIsOpen(false)
                      navigate('/assistant')
                    }}
                    title="Open Full AI Workspace"
                    style={{ width: 29, height: 29 }}
                  >
                    <Maximize2 size={13} />
                  </SpecularButton>
                  <SpecularButton variant="icon" onClick={handleClear} title="New thread" style={{ width: 29, height: 29 }}>
                    <RotateCcw size={13} />
                  </SpecularButton>
                  <SpecularButton variant="icon" onClick={() => setIsOpen(false)} title="Close assistant" style={{ width: 29, height: 29 }}>
                    <X size={14} />
                  </SpecularButton>
                </div>
              </div>

              {/* Messages Scroll Area */}
              <div
                style={{
                  flex: 1,
                  overflowY: 'auto',
                  padding: '14px 16px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                }}
              >
                {messages.map((m) => {
                  const isUser = m.sender === 'user'
                  return (
                    <div
                      key={m.id}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: isUser ? 'flex-end' : 'flex-start',
                        maxWidth: '100%',
                      }}
                    >
                      <div
                        style={{
                          maxWidth: isUser ? '86%' : '96%',
                          width: isUser ? 'auto' : '100%',
                          padding: '11px 14px',
                          borderRadius: isUser ? '18px 18px 4px 18px' : '16px',
                          background: isUser ? 'linear-gradient(135deg, #2E7D5B, #174D38)' : 'var(--surface-2)',
                          border: isUser ? '1px solid rgba(23, 77, 56, 0.35)' : '1px solid var(--border)',
                          color: isUser ? '#FFFFFF' : 'var(--text-1)',
                          fontSize: '0.84rem',
                          lineHeight: 1.55,
                          boxShadow: 'var(--shadow-card)',
                        }}
                      >
                        {!isUser && (m.steps?.length > 0 || m.tools?.length > 0) && (
                          <AgentExecutionTimeline steps={m.steps} tools={m.tools} defaultExpanded={Boolean(m.streaming)} />
                        )}
                        {isUser ? m.text : <MarkdownMessageRenderer content={m.text || (m.streaming ? 'Retrieving verified context...' : '')} />}
                        {!isUser && Array.isArray(m.genUi) && m.genUi.length > 0 && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '6px' }}>
                            {m.genUi.map((spec) => (
                              <GenerativeUiCard key={spec.id} spec={spec} onResolveApproval={handleResolveApproval} />
                            ))}
                          </div>
                        )}
                        {!isUser && Array.isArray(m.citations) && m.citations.length > 0 && !m.genUi?.some((g) => g.component === 'SourceCitationCard') && (
                          <div style={{ marginTop: '8px', display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                            {m.citations.slice(0, 5).map((rc, i) => (
                              <button
                                key={`${rc.document_id || i}-${i}`}
                                type="button"
                                onClick={() => rc.document_id && navigate(`/certificates/${rc.document_id}`)}
                                className="glass-pill"
                                style={{ fontSize: '0.7rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '3px 7px' }}
                              >
                                <Award size={11} style={{ color: 'var(--primary)' }} />
                                <span>[{rc.index || i + 1}] {rc.title}</span>
                                <ExternalLink size={9} />
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )
                })}
                <div ref={messagesEndRef} />
              </div>

              {/* Suggestion Chips */}
              {suggestedQuestions.length > 0 && (
                <div
                  style={{
                    padding: '7px 14px',
                    borderTop: '1px solid var(--border)',
                    background: 'var(--surface-soft)',
                    display: 'flex',
                    gap: '6px',
                    overflowX: 'auto',
                    scrollbarWidth: 'none',
                  }}
                >
                  {suggestedQuestions.slice(0, 4).map((q, idx) => (
                    <SpecularButton
                      key={idx}
                      variant="ghost"
                      size="xs"
                      radius={999}
                      onClick={() => handleSend(q)}
                      disabled={loading}
                      style={{ fontSize: '0.72rem', whiteSpace: 'nowrap', padding: '4px 10px', flexShrink: 0 }}
                    >
                      {q}
                    </SpecularButton>
                  ))}
                </div>
              )}

              {/* Composer */}
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  handleSend()
                }}
                style={{
                  padding: '10px 14px',
                  borderTop: '1px solid var(--border)',
                  background: 'var(--surface-2)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                <input
                  ref={inputRef}
                  type="text"
                  placeholder={`Ask about ${appContext.label.toLowerCase()}...`}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  disabled={loading}
                  className="glass-input-spatial"
                  style={{ flex: 1, padding: '9px 12px', fontSize: '0.82rem', borderRadius: '14px' }}
                />

                {loading ? (
                  <SpecularButton
                    type="button"
                    variant="ghost"
                    radius={12}
                    onClick={handleStop}
                    style={{ width: 38, height: 38, padding: 0, flexShrink: 0, color: 'var(--danger)' }}
                    title="Stop generation"
                  >
                    <Square size={14} />
                  </SpecularButton>
                ) : (
                  <SpecularButton
                    type="submit"
                    variant="primary"
                    radius={12}
                    disabled={!input.trim()}
                    style={{ width: 38, height: 38, padding: 0, flexShrink: 0 }}
                    title="Send message"
                  >
                    <Send size={15} />
                  </SpecularButton>
                )}
              </form>
            </SpotlightCard>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
