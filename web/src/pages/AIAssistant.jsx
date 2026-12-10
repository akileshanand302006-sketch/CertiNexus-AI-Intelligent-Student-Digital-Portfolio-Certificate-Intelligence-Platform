/**
 * CertiNexus AI — Contextual Academic & Career Intelligence Assistant
 * Document-aware RAG workspace with citations, copy-to-clipboard, retry handling,
 * and safe inline markdown rendering.
 */

import { useState, useRef, useEffect, Fragment } from 'react'
import { useQuery } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import {
  Bot, Send, Award, RotateCcw, ExternalLink, Brain, Lightbulb,
  Copy, Check, FileText, Sparkles, GraduationCap, Compass, RefreshCw
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import api from '../lib/api.js'
import { useAuth } from '../lib/auth.jsx'
import SpotlightCard from '../components/common/SpotlightCard.jsx'
import SpecularButton from '../components/common/SpecularButton.jsx'
import AnimatedContent from '../components/common/AnimatedContent.jsx'
import PageHeader from '../components/ui/PageHeader.jsx'

const CORE_PROMPTS = [
  { label: 'Analyze my certificates', icon: Award, prompt: 'Analyze all my uploaded certificates by category and issuer.' },
  { label: 'Identify evidence skills', icon: Sparkles, prompt: 'Identify the top skills supported across my achievements and documents.' },
  { label: 'Improve my resume', icon: FileText, prompt: 'Suggest specific ways to improve my resume based on my verified certificates.' },
  { label: 'Summarize academic progress', icon: GraduationCap, prompt: 'Summarize my academic progress and marksheet highlights.' },
  { label: 'Career paths from evidence', icon: Compass, prompt: 'Suggest suitable career paths and next certifications based on my evidence.' },
]

function renderInlineMarkdown(text) {
  const tokens = String(text || '').split(/(\*\*.*?\*\*|\*[^*]+?\*|`[^`]+?`)/g)
  return tokens.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={i}>{part.slice(2, -2)}</strong>
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return <em key={i}>{part.slice(1, -1)}</em>
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={i}
          style={{
            background: 'rgba(94, 190, 151, 0.14)',
            padding: '1px 6px',
            borderRadius: '4px',
            fontSize: '0.86em',
            fontFamily: 'var(--font-mono)',
            color: 'var(--brand-emerald)',
          }}
        >
          {part.slice(1, -1)}
        </code>
      )
    }
    return <Fragment key={i}>{part}</Fragment>
  })
}

export default function AIAssistant() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [messages, setMessages] = useState([])
  const [copiedIdx, setCopiedIdx] = useState(null)
  const [suggestedQuestions, setSuggestedQuestions] = useState([
    'What skills have I demonstrated across my certificates?',
    'Suggest certifications I should pursue next',
    'Summarize all my certificates by category and issuer',
    'What skill gaps should I address for a tech interview?',
  ])
  const messagesEndRef = useRef(null)
  const inputRef = useRef(null)

  const { data: analytics } = useQuery({
    queryKey: ['analytics'],
    queryFn: () => api.getAnalytics(),
    placeholderData: (prev) => prev,
  })

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, loading])

  useEffect(() => {
    api.getChatSuggestions()
      .then((res) => {
        if (res?.suggestions) setSuggestedQuestions(res.suggestions)
        setMessages([
          {
            sender: 'bot',
            text:
              res?.welcome ||
              `Hello **${user?.full_name || user?.username || 'there'}**! I am your **CertiNexus AI Academic & Career Assistant**.\n\nI have indexed your uploaded certificates, validated skills, and credentials. Ask me any question about your achievements or request tailored career suggestions.`,
            referenced: [],
          },
        ])
      })
      .catch(() => {
        setMessages([
          {
            sender: 'bot',
            text: `Hello **${user?.full_name || user?.username || 'there'}**! I am your **CertiNexus AI Assistant**.\n\nAsk me anything about your uploaded certificates, verified skills, or career next steps.`,
            referenced: [],
          },
        ])
      })
    setTimeout(() => inputRef.current?.focus(), 150)
  }, [user?.full_name, user?.username])

  const handleSend = async (textToSend) => {
    const query = (textToSend || input).trim()
    if (!query || loading) return

    const newMessages = [...messages, { sender: 'user', text: query }]
    setMessages(newMessages)
    setInput('')
    setLoading(true)

    try {
      const history = newMessages.slice(-6).map((m) => ({
        role: m.sender === 'user' ? 'user' : 'assistant',
        content: m.text,
      }))

      const res = await api.sendChatMessage(query, history)
      setMessages((prev) => [
        ...prev,
        {
          sender: 'bot',
          text: res.reply,
          referenced: res.referenced_certificates || [],
          retrievalBackend: res.retrieval_backend,
        },
      ])
      if (res.suggested_questions && res.suggested_questions.length > 0) {
        setSuggestedQuestions(res.suggested_questions)
      }
    } catch (err) {
      const detail = err?.message || 'Server communication error'
      setMessages((prev) => [
        ...prev,
        {
          sender: 'bot',
          text: `I could not complete that request right now (${detail}).`,
          referenced: [],
          isError: true,
          retryQuery: query,
        },
      ])
    } finally {
      setLoading(false)
    }
  }

  const handleClear = () => {
    setMessages([
      {
        sender: 'bot',
        text: 'Conversation reset. Ask any question grounded in your stored certificates, marksheets, or extracted skills.',
        referenced: [],
      },
    ])
  }

  const copyResponse = (text, idx) => {
    navigator.clipboard.writeText(text)
    setCopiedIdx(idx)
    toast.success('Response copied')
    setTimeout(() => setCopiedIdx(null), 1600)
  }

  const renderFormattedText = (text) => {
    const lines = String(text || '').split('\n')
    return lines.map((line, idx) => {
      if (line.startsWith('### ')) {
        return (
          <h3 key={idx} style={{ fontSize: '0.98rem', fontWeight: 700, margin: '8px 0 4px', color: 'var(--brand-emerald)' }}>
            {line.replace('### ', '')}
          </h3>
        )
      }
      if (line.startsWith('• ') || line.startsWith('- ')) {
        const content = line.substring(2)
        return (
          <div key={idx} style={{ display: 'flex', gap: '8px', margin: '3px 0', alignItems: 'flex-start' }}>
            <span style={{ color: 'var(--brand-emerald)', lineHeight: 1.45 }}>•</span>
            <span style={{ flex: 1 }}>{renderInlineMarkdown(content)}</span>
          </div>
        )
      }
      if (line.trim() === '---') {
        return <hr key={idx} style={{ border: 'none', borderTop: '1px solid var(--glass-border)', margin: '8px 0' }} />
      }
      if (!line.trim()) {
        return <div key={idx} style={{ height: '6px' }} />
      }
      return (
        <p key={idx} style={{ margin: '3px 0' }}>
          {renderInlineMarkdown(line)}
        </p>
      )
    })
  }

  return (
    <div className="assistant-page-wrapper" style={{ maxWidth: 1200, width: '100%', margin: '0 auto' }}>
      <PageHeader
        kicker="Evidence-Grounded Career Intelligence"
        title="AI Academic & Career"
        emphasis="Assistant"
        subtitle="Conversational retrieval over your verified documents, extracted competencies, and academic milestones."
        actions={
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <SpecularButton
              variant="ghost"
              size="xs"
              onClick={() => navigate('/portfolio')}
              style={{ padding: '7px 14px', fontSize: '0.78rem' }}
            >
              <Award size={14} />
              <span>View Portfolio</span>
            </SpecularButton>
            <SpecularButton
              variant="ghost"
              size="xs"
              onClick={handleClear}
              style={{ padding: '7px 14px', fontSize: '0.78rem' }}
              title="Reset conversation"
            >
              <RotateCcw size={13} />
              <span>Reset Chat</span>
            </SpecularButton>
          </div>
        }
      />

      <AnimatedContent
        trigger="mount"
        distance={16}
        duration={0.45}
        style={{
          flex: 1,
          minHeight: 0,
          display: 'grid',
          gridTemplateColumns: 'minmax(250px, 0.72fr) minmax(0, 1.75fr)',
          gap: '12px',
          overflow: 'hidden',
        }}
      >
        {/* Left Context & Quick Prompts Sidebar */}
        <div className="ui-editorial-surface" style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: '12px', minHeight: 0, overflowY: 'auto' }}>
          <div style={{ padding: '10px 12px', borderRadius: '10px', background: 'var(--glass-pill)', border: '1px solid var(--glass-border)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '4px' }}>
              <Brain size={14} style={{ color: 'var(--brand-emerald)' }} /> Indexed Context
            </div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', lineHeight: 1.45 }}>
              Grounded on <strong>{analytics?.total_certificates ?? 0}</strong> uploaded documents and{' '}
              <strong>{analytics?.total_skills ?? 0}</strong> extracted competencies.
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <span className="luxury-kicker" style={{ fontSize: '0.62rem' }}>Suggested Analyses</span>
            {CORE_PROMPTS.map((item) => {
              const PromptIcon = item.icon
              return (
                <button
                  key={item.label}
                  type="button"
                  disabled={loading}
                  onClick={() => handleSend(item.prompt)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '9px',
                    padding: '9px 10px',
                    borderRadius: '10px',
                    border: '1px solid var(--glass-border)',
                    background: 'var(--glass-pill)',
                    color: 'var(--text-primary)',
                    fontSize: '0.76rem',
                    fontWeight: 600,
                    textAlign: 'left',
                    cursor: loading ? 'not-allowed' : 'pointer',
                    transition: 'border-color 0.16s ease, background 0.16s ease',
                  }}
                >
                  <PromptIcon size={14} style={{ color: 'var(--brand-emerald)', flexShrink: 0 }} />
                  <span>{item.label}</span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Right Conversation Canvas */}
        <SpotlightCard
          className="glass-panel"
          spotlightSize={320}
          intensity={0.16}
          style={{
            padding: 0,
            display: 'flex',
            flexDirection: 'column',
            borderRadius: '22px',
            overflow: 'hidden',
            minHeight: 0,
            background: 'var(--glass-elevated)',
          }}
        >
          {/* Messages Stream */}
          <div
            style={{
              flex: 1,
              overflowY: 'auto',
              padding: '20px 22px',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
            }}
          >
            {messages.map((m, idx) => {
              const isUser = m.sender === 'user'
              return (
                <motion.div
                  key={idx}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2 }}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: isUser ? 'flex-end' : 'flex-start',
                    maxWidth: '100%',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                    {!isUser && <Bot size={13} style={{ color: 'var(--brand-emerald)' }} />}
                    <span style={{ fontSize: '0.71rem', color: 'var(--text-tertiary)', fontWeight: 600 }}>
                      {isUser ? (user?.full_name || user?.username || 'You') : 'CertiNexus AI'}
                    </span>
                    {!isUser && m.retrievalBackend && (
                      <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.62rem', color: 'var(--text-muted)' }}>
                        • {m.retrievalBackend}
                      </span>
                    )}
                  </div>

                  <div
                    style={{
                      position: 'relative',
                      maxWidth: '84%',
                      padding: '12px 16px',
                      borderRadius: isUser ? '18px 18px 4px 18px' : '18px 18px 18px 4px',
                      background: isUser
                        ? 'linear-gradient(135deg, #2E7D5B, #174D38)'
                        : 'var(--glass-pill)',
                      border: isUser ? '1px solid rgba(94, 190, 151, 0.35)' : '1px solid var(--glass-border)',
                      color: isUser ? '#F2FBF7' : 'var(--text-primary)',
                      fontSize: '0.86rem',
                      lineHeight: 1.55,
                    }}
                  >
                    {isUser ? m.text : renderFormattedText(m.text)}

                    {!isUser && !m.isError && idx > 0 && (
                      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '6px' }}>
                        <button
                          type="button"
                          onClick={() => copyResponse(m.text, idx)}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            border: 'none',
                            background: 'transparent',
                            color: 'var(--text-tertiary)',
                            fontSize: '0.68rem',
                            cursor: 'pointer',
                            padding: '2px 4px',
                          }}
                        >
                          {copiedIdx === idx ? <Check size={11} style={{ color: 'var(--brand-emerald)' }} /> : <Copy size={11} />}
                          <span>{copiedIdx === idx ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    )}

                    {m.isError && m.retryQuery && (
                      <div style={{ marginTop: '8px' }}>
                        <SpecularButton variant="ghost" size="xs" onClick={() => handleSend(m.retryQuery)} style={{ padding: '4px 10px', fontSize: '0.72rem' }}>
                          <RefreshCw size={12} /> Retry
                        </SpecularButton>
                      </div>
                    )}
                  </div>

                  {/* Evidence Citations */}
                  {!isUser && m.referenced && m.referenced.length > 0 && (
                    <div style={{ marginTop: '8px', display: 'flex', flexWrap: 'wrap', gap: '6px', maxWidth: '84%' }}>
                      {m.referenced.map((rc) => (
                        <div
                          key={rc.id}
                          onClick={() => navigate(`/certificates/${rc.id}`)}
                          className="glass-pill"
                          style={{
                            fontSize: '0.72rem',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                            padding: '4px 10px',
                          }}
                          title="Open source document in Inspector"
                        >
                          <Award size={12} style={{ color: 'var(--brand-emerald)' }} />
                          <span style={{ maxWidth: '170px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {rc.title}
                          </span>
                          <span style={{ fontSize: '0.64rem', color: rc.is_confirmed ? 'var(--brand-emerald)' : 'var(--text-tertiary)' }}>
                            {rc.is_confirmed ? 'Confirmed' : 'Extracted'} • p.{rc.page || 1}
                          </span>
                          <ExternalLink size={11} style={{ color: 'var(--text-muted)' }} />
                        </div>
                      ))}
                    </div>
                  )}
                </motion.div>
              )
            })}

            {loading && (
              <div
                style={{
                  alignSelf: 'flex-start',
                  padding: '10px 14px',
                  borderRadius: '14px',
                  background: 'var(--glass-pill)',
                  border: '1px solid var(--glass-border)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                <div style={{ width: 7, height: 7, borderRadius: '50%', background: '#5EBE97', animation: 'beacon-pulse 1.2s infinite' }} />
                <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  Retrieving document context &amp; composing response...
                </span>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Suggested Follow-ups */}
          {suggestedQuestions.length > 0 && (
            <div
              style={{
                padding: '6px 14px',
                borderTop: '1px solid var(--glass-border)',
                display: 'flex',
                gap: '6px',
                overflowX: 'auto',
                scrollbarWidth: 'none',
                flexShrink: 0,
              }}
            >
              {suggestedQuestions.map((q, idx) => (
                <SpecularButton
                  key={idx}
                  variant="ghost"
                  size="xs"
                  onClick={() => handleSend(q)}
                  disabled={loading}
                  style={{
                    fontSize: '0.74rem',
                    whiteSpace: 'nowrap',
                    padding: '5px 11px',
                    flexShrink: 0,
                    gap: '5px',
                  }}
                >
                  <Lightbulb size={12} style={{ color: 'var(--brand-emerald)' }} />
                  <span>{q}</span>
                </SpecularButton>
              ))}
            </div>
          )}

          {/* Input Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault()
              handleSend()
            }}
            style={{
              padding: '10px 14px',
              borderTop: '1px solid var(--glass-border)',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              flexShrink: 0,
            }}
          >
            <input
              ref={inputRef}
              type="text"
              placeholder="Ask about your uploaded certificates, verified skills, or career direction..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={loading}
              className="glass-input-spatial"
              style={{
                flex: 1,
                padding: '9px 14px',
                fontSize: '0.84rem',
                borderRadius: '14px',
              }}
            />

            <SpecularButton
              type="submit"
              variant="primary"
              size="sm"
              radius={12}
              autoAnimate
              disabled={!input.trim() || loading}
              style={{
                padding: '9px 18px',
                flexShrink: 0,
                fontSize: '0.82rem',
              }}
            >
              <span>Ask AI</span>
              <Send size={14} />
            </SpecularButton>
          </form>
        </SpotlightCard>
      </AnimatedContent>
    </div>
  )
}
