import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Award,
  Bot,
  Check,
  Copy,
  FileText,
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
  User,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '../lib/api.js';
import { useSkillStats, cleanDocumentTitle } from '../hooks/useSkillStats.js';
import PageContainer from '../components/ui-kit/PageContainer.jsx';
import PageHeader from '../components/ui-kit/PageHeader.jsx';
import SectionCard from '../components/ui-kit/SectionCard.jsx';
import { SkillChip } from '../components/ui-kit/SkillEvidence.jsx';
import SpecularButton from '../components/common/SpecularButton.jsx';

const INITIAL_MESSAGE = {
  id: 'welcome',
  role: 'assistant',
  content: 'Hello! I am the CertiNexus Career & Credential Intelligence Copilot. Ask me anything about your uploaded certificates, marksheets, skill gaps, or role readiness.',
  sources: [],
};

export default function AIAssistant() {
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    uniqueSkills,
    totalDetections,
    skillsList,
    certificates,
    documentCount,
  } = useSkillStats();

  const [messages, setMessages] = useState([INITIAL_MESSAGE]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [copiedId, setCopiedId] = useState(null);
  const threadRef = useRef(null);
  const handledPromptRef = useRef(null);

  const { data: suggestionsData } = useQuery({
    queryKey: ['chat-suggestions'],
    queryFn: () => api.getChatSuggestions(),
    staleTime: 60000,
  });

  const suggestions = Array.isArray(suggestionsData?.suggestions)
    ? suggestionsData.suggestions
    : [
        'Summarize my strengths for SDE internships',
        'Compare my resume skills vs verified certificates',
        'Which documents or certificates should I upload next?',
        'Generate interview talking points from my portfolio',
      ];

  useEffect(() => {
    if ((messages.length > 1 || sending) && threadRef.current) {
      threadRef.current.scrollTop = threadRef.current.scrollHeight;
    }
  }, [messages, sending]);

  const sendMessage = useCallback(async (text) => {
    const trimmed = String(text || '').trim();
    if (!trimmed || sending) return;

    const userMsg = { id: `u-${Date.now()}`, role: 'user', content: trimmed };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setSending(true);

    try {
      const apiHistory = nextHistory
        .filter((m) => m.id !== 'welcome')
        .map((m) => ({ role: m.role, content: m.content }));
      const res = await api.sendChatMessage(trimmed, apiHistory);
      const reply = res?.response || res?.reply || res?.message || 'Unable to generate a response right now.';
      const sources = res?.sources || res?.citations || res?.matched_certificates || [];
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: reply,
          sources: Array.isArray(sources) ? sources : [],
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content: err?.message || 'I hit a temporary connection error while querying your portfolio.',
          isError: true,
          retryText: trimmed,
        },
      ]);
    } finally {
      setSending(false);
    }
  }, [messages, sending]);

  useEffect(() => {
    const urlPrompt = searchParams.get('prompt');
    if (urlPrompt && handledPromptRef.current !== urlPrompt) {
      handledPromptRef.current = urlPrompt;
      setInput(urlPrompt);
      const next = new URLSearchParams(searchParams);
      next.delete('prompt');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const handleCopy = (id, text) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    toast.success('Copied response');
    setTimeout(() => setCopiedId(null), 1600);
  };

  const handleReset = () => {
    setMessages([INITIAL_MESSAGE]);
    toast.success('Conversation reset');
  };

  return (
    <PageContainer>
      <PageHeader
        eyebrow="PORTFOLIO INTELLIGENCE COPILOT"
        eyebrowIcon={Bot}
        title="AI Career & Credential Assistant"
        subtitle={`Grounded in ${documentCount} uploaded records and ${uniqueSkills} unique normalized skills (${totalDetections} cross-document detections).`}
        actions={(
          <SpecularButton variant="ghost" size="sm" radius={11} onClick={handleReset}>
            <RotateCcw size={14} />
            <span>Reset Chat</span>
          </SpecularButton>
        )}
      />

      <section className="ei-bento-grid" style={{ alignItems: 'start' }}>
        {/* Left: Chat Canvas */}
        <SectionCard
          className="ei-col-8"
          title="Interactive Intelligence Session"
          subtitle="Ask questions grounded in your extracted certificates, marksheets, and resumes"
          icon={Sparkles}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {/* Quick Prompt Chips */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '7px' }}>
              {suggestions.slice(0, 4).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => sendMessage(q)}
                  className="ei-btn-ghost"
                  style={{ height: 'auto', padding: '6px 11px', fontSize: '0.75rem', whiteSpace: 'normal', textAlign: 'left' }}
                >
                  {q}
                </button>
              ))}
            </div>

            {/* Messages Thread */}
            <div
              ref={threadRef}
              style={{
                minHeight: '340px',
                maxHeight: '520px',
                overflowY: 'auto',
                padding: '14px',
                borderRadius: '14px',
                border: '1px solid var(--border)',
                background: 'var(--surface-1)',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
              }}
            >
              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                return (
                  <div
                    key={msg.id}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: isUser ? 'flex-end' : 'flex-start',
                      gap: '6px',
                    }}
                  >
                    <div
                      style={{
                        maxWidth: '88%',
                        padding: '12px 14px',
                        borderRadius: '14px',
                        border: `1px solid ${
                          msg.isError
                            ? 'color-mix(in srgb, var(--danger) 40%, transparent)'
                            : isUser
                              ? 'color-mix(in srgb, var(--primary) 35%, transparent)'
                              : 'var(--border)'
                        }`,
                        background: isUser
                          ? 'color-mix(in srgb, var(--primary) 16%, var(--surface-2))'
                          : 'var(--surface-2)',
                        color: 'var(--text-1)',
                        fontSize: '0.86rem',
                        lineHeight: 1.58,
                        whiteSpace: 'pre-wrap',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', marginBottom: '5px' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: isUser ? 'var(--primary-hi)' : 'var(--text-3)' }}>
                          {isUser ? <User size={12} /> : <Bot size={12} />}
                          <span>{isUser ? 'You' : 'CertiNexus Copilot'}</span>
                        </span>
                        {!isUser && !msg.isError && (
                          <button
                            type="button"
                            onClick={() => handleCopy(msg.id, msg.content)}
                            aria-label="Copy assistant response"
                            style={{
                              background: 'transparent',
                              border: 'none',
                              color: 'var(--text-3)',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              padding: '2px',
                            }}
                          >
                            {copiedId === msg.id ? <Check size={13} style={{ color: 'var(--primary-hi)' }} /> : <Copy size={13} />}
                          </button>
                        )}
                      </div>
                      <div>{msg.content}</div>

                      {msg.isError && msg.retryText && (
                        <button
                          type="button"
                          onClick={() => sendMessage(msg.retryText)}
                          className="ei-btn-soft"
                          style={{ marginTop: '8px', height: '30px', fontSize: '0.74rem' }}
                        >
                          Retry Prompt
                        </button>
                      )}

                      {Array.isArray(msg.sources) && msg.sources.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '10px', paddingTop: '8px', borderTop: '1px solid var(--border)' }}>
                          {msg.sources.map((src, idx) => {
                            const cid = src.id || src.certificate_id;
                            const label = src.title || src.filename || `Credential ${idx + 1}`;
                            return cid ? (
                              <Link
                                key={`${cid}-${idx}`}
                                to={`/certificates/${cid}`}
                                className="ei-btn-ghost"
                                style={{ height: '26px', padding: '0 8px', fontSize: '0.72rem' }}
                              >
                                <FileText size={11} style={{ color: 'var(--primary-hi)' }} />
                                <span>{label}</span>
                              </Link>
                            ) : (
                              <span key={idx} style={{ fontSize: '0.72rem', color: 'var(--text-3)' }}>{label}</span>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

              {sending && (
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '10px 14px', borderRadius: '12px', border: '1px solid var(--border)', background: 'var(--surface-2)', color: 'var(--text-2)', fontSize: '0.82rem', alignSelf: 'flex-start' }}>
                  <Loader2 size={14} className="animate-spin" style={{ color: 'var(--primary-hi)' }} />
                  <span>Synthesizing credential intelligence...</span>
                </div>
              )}
            </div>

            {/* Input Form */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendMessage(input);
              }}
              style={{ display: 'flex', gap: '10px' }}
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask about your skill gaps, marksheet GPA, certificates, or target roles..."
                className="uk-search-input"
                style={{ paddingLeft: '14px', flex: 1, height: '42px' }}
                disabled={sending}
              />
              <SpecularButton
                type="submit"
                variant="primary"
                size="sm"
                radius={11}
                disabled={sending || !input.trim()}
                style={{ height: '42px', padding: '0 18px' }}
              >
                {sending ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
                <span>Send</span>
              </SpecularButton>
            </form>
          </div>
        </SectionCard>

        {/* Right: Grounded Portfolio Context Rail */}
        <div className="ei-col-4" style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          <SectionCard
            title="Indexed Context Rail"
            subtitle="Live portfolio facts powering assistant answers"
            icon={Award}
            variant="highlight"
          >
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '12px' }}>
              <div style={{ padding: '10px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--surface-1)' }}>
                <div style={{ fontSize: '0.68rem', color: 'var(--text-3)', textTransform: 'uppercase' }}>Credentials</div>
                <div className="tabular-nums" style={{ fontFamily: "'Sora', sans-serif", fontSize: '1.3rem', fontWeight: 700, color: 'var(--text-1)' }}>
                  {documentCount}
                </div>
              </div>
              <div style={{ padding: '10px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--surface-1)' }}>
                <div style={{ fontSize: '0.68rem', color: 'var(--text-3)', textTransform: 'uppercase' }}>Unique Skills</div>
                <div className="tabular-nums" style={{ fontFamily: "'Sora', sans-serif", fontSize: '1.3rem', fontWeight: 700, color: 'var(--primary-hi)' }}>
                  {uniqueSkills}
                </div>
              </div>
            </div>

            <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-3)', marginBottom: '6px' }}>
              Top Grounded Skills
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '12px' }}>
              {skillsList.slice(0, 8).map((sk) => (
                <SkillChip
                  key={sk.name}
                  skill={sk}
                  compact
                  onClick={() => setInput(`How does ${sk.name} strengthen my engineering profile and what should I build next?`)}
                />
              ))}
            </div>

            {certificates.length > 0 && (
              <>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-3)', marginBottom: '6px' }}>
                  Indexed Documents
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {certificates.slice(0, 4).map((c) => (
                    <Link
                      key={c.id}
                      to={`/certificates/${c.id}`}
                      className="ei-card-interactive"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        padding: '8px 10px',
                        borderRadius: '9px',
                        border: '1px solid var(--border)',
                        background: 'var(--surface-1)',
                        color: 'var(--text-1)',
                        fontSize: '0.78rem',
                        textDecoration: 'none',
                      }}
                    >
                      <FileText size={13} style={{ color: 'var(--primary-hi)', flexShrink: 0 }} />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {cleanDocumentTitle(c)}
                      </span>
                    </Link>
                  ))}
                </div>
              </>
            )}
          </SectionCard>
        </div>
      </section>
    </PageContainer>
  );
}
