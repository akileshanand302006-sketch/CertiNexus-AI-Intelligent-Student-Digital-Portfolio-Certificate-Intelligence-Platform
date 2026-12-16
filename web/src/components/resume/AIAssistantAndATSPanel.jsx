/**
 * CertiNexus AI — AI Tools & ATS Analysis Workspace
 * Sub-tabs:
 *  1. ATS Check & Completeness
 *  2. JD Matcher & Resume Tailoring
 *  3. AI Summary & Writing Optimizer (tone / length / grammar / impact)
 *  4. Multilingual Translation Draft (mandatory approval)
 */

import { useState, useEffect } from 'react'
import { Sparkles, CheckCircle2, AlertCircle, Target, Globe, Check, X, ShieldCheck, Wand2 } from 'lucide-react'
import api from '../../lib/api.js'
import toast from 'react-hot-toast'

export default function AIAssistantAndATSPanel({ resume, onUpdateSummary }) {
  const [toolTab, setToolTab] = useState('ats') // 'ats' | 'jd' | 'writer' | 'translate'
  const [jdText, setJdText] = useState('')
  const [jdResult, setJdResult] = useState(null)
  const [jdBusy, setJdBusy] = useState(false)
  const [audit, setAudit] = useState(null)
  const [lang, setLang] = useState('es')
  const [translated, setTranslated] = useState(null)
  const [writerTone, setWriterTone] = useState('professional')
  const [writerDraft, setWriterDraft] = useState(null)
  const [writerBusy, setWriterBusy] = useState(false)

  useEffect(() => {
    if (!resume) return
    let alive = true
    api.aiAuditResumeAts(resume)
      .then((res) => { if (alive) setAudit(res) })
      .catch(() => {})
    return () => { alive = false }
  }, [resume])

  const handleMatchJD = async () => {
    if (!jdText.trim()) {
      toast.error('Paste a target job description first.')
      return
    }
    setJdBusy(true)
    try {
      const res = await api.aiMatchJobDescription({ resume, job_description: jdText })
      setJdResult(res)
    } catch (err) {
      toast.error(err.message || 'JD analysis failed')
    } finally {
      setJdBusy(false)
    }
  }

  const handleOptimizeSummary = async (mode) => {
    const src = (resume?.summary_text || '').trim()
    if (!src) {
      toast.error('Write a draft summary in Content first so AI has factual context.')
      return
    }
    setWriterBusy(true)
    try {
      const res = await api.aiAssistResumeText({
        text: src,
        mode,
        target_role: resume?.target_role || 'Software Developer',
        tone: writerTone,
      })
      setWriterDraft({ mode, original: src, suggested: res?.suggested || res?.suggested_text || src, notes: res?.notes || [] })
    } catch (err) {
      toast.error(err.message || 'AI optimization failed')
    } finally {
      setWriterBusy(false)
    }
  }

  const handleTranslateSummary = async () => {
    if (!resume?.summary_text?.trim()) {
      toast.error('Add a summary first before translating.')
      return
    }
    try {
      const res = await api.aiAssistResumeText({ text: resume.summary_text, mode: 'translate', target_language: lang })
      setTranslated(res)
    } catch (err) {
      toast.error(err.message || 'Translation failed')
    }
  }

  // Honest completeness metrics
  const p = resume?.personal || {}
  const sections = resume?.sections || []
  const filledCount =
    (p.full_name ? 1 : 0) +
    ((p.email || p.phone) ? 1 : 0) +
    (resume?.summary_text?.trim() ? 1 : 0) +
    sections.filter((s) => s.is_visible && (s.entries || []).length > 0).length
  const completenessPct = Math.min(100, Math.round((filledCount / 7) * 100))

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      {/* Sub-Tabs */}
      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
        {[
          { id: 'ats', label: 'ATS & Health', icon: ShieldCheck },
          { id: 'jd', label: 'JD Matcher', icon: Target },
          { id: 'writer', label: 'Summary AI', icon: Wand2 },
          { id: 'translate', label: 'Translate', icon: Globe },
        ].map((t) => {
          const Icon = t.icon
          const active = toolTab === t.id
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setToolTab(t.id)}
              style={{
                flex: '1 1 auto',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '5px',
                padding: '7px 10px',
                borderRadius: '10px',
                border: active ? '1px solid var(--primary)' : '1px solid var(--border)',
                background: active ? 'rgba(94, 190, 151, 0.16)' : 'var(--bg)',
                color: active ? 'var(--primary-hi)' : 'var(--text-2)',
                fontSize: '0.78rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <Icon size={13} /> {t.label}
            </button>
          )
        })}
      </div>

      {/* 1. ATS & Completeness */}
      {toolTab === 'ats' && (
        <div style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: '14px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--text-1)' }}>ATS Structural Audit &amp; Completeness</span>
            <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--primary-hi)' }}>
              {completenessPct}% Complete {audit ? `· ${audit.checks_passed}/${audit.checks_total} Rules` : ''}
            </span>
          </div>
          {(audit?.checks || []).map((c) => (
            <div key={c.id} style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', fontSize: '0.81rem', background: 'var(--surface-glass)', padding: '8px 10px', borderRadius: '10px', border: '1px solid var(--border)' }}>
              {c.pass ? <CheckCircle2 size={15} style={{ color: '#5EBE97', marginTop: '2px', flexShrink: 0 }} /> : <AlertCircle size={15} style={{ color: '#F5B942', marginTop: '2px', flexShrink: 0 }} />}
              <div>
                <div style={{ fontWeight: 600, color: 'var(--text-1)' }}>{c.label}</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-2)' }}>{c.detail}</div>
              </div>
            </div>
          ))}
          {audit?.disclaimer && <div style={{ fontSize: '0.72rem', color: 'var(--text-3)' }}>{audit.disclaimer}</div>}
        </div>
      )}

      {/* 2. JD Matcher */}
      {toolTab === 'jd' && (
        <div style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: '14px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--text-1)' }}>Target Job Description Matcher</div>
          <textarea
            rows={5}
            value={jdText}
            onChange={(e) => setJdText(e.target.value)}
            placeholder="Paste a real Job Description here to compare required skills & keywords without fabricating credentials..."
            style={{ width: '100%', padding: '9px 11px', borderRadius: '10px', background: 'var(--surface-glass)', border: '1px solid var(--border)', color: 'var(--text-1)', fontSize: '0.82rem' }}
          />
          <button
            type="button"
            disabled={jdBusy}
            onClick={handleMatchJD}
            style={{ alignSelf: 'flex-start', padding: '8px 14px', borderRadius: '10px', background: 'var(--primary)', border: 'none', color: '#fff', fontWeight: 700, fontSize: '0.82rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <Sparkles size={14} /> {jdBusy ? 'Analyzing...' : 'Analyze Alignment'}
          </button>

          {jdResult && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', background: 'var(--surface-glass)', padding: '12px', borderRadius: '12px', border: '1px solid var(--border)' }}>
              <div style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--primary-hi)' }}>
                Keyword Alignment: {jdResult.keyword_overlap_pct}%
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-1)' }}>
                <strong>Matched Skills:</strong> {jdResult.matched_skills?.length ? jdResult.matched_skills.join(', ') : 'None yet'}
              </div>
              <div style={{ fontSize: '0.78rem', color: '#F5B942' }}>
                <strong>Missing from Resume (Never auto-inserted):</strong> {jdResult.missing_skills?.length ? jdResult.missing_skills.join(', ') : 'None!'}
              </div>
              {jdResult.recommendations?.length > 0 && (
                <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '0.76rem', color: 'var(--text-2)' }}>
                  {jdResult.recommendations.map((r, i) => <li key={i}>{r}</li>)}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      {/* 3. Summary & AI Writer */}
      {toolTab === 'writer' && (
        <div style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: '14px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--text-1)' }}>Professional Summary Optimizer</div>
          <div style={{ fontSize: '0.76rem', color: 'var(--text-2)' }}>
            Rewrites your actual draft for target role "{resume?.target_role || 'Software Developer'}" without inventing unverified metrics.
          </div>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
            <select value={writerTone} onChange={(e) => setWriterTone(e.target.value)} style={{ padding: '6px 9px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--surface-glass)', color: 'var(--text-1)', fontSize: '0.78rem' }}>
              <option value="professional">Formal &amp; Balanced</option>
              <option value="technical">Technical &amp; Specific</option>
              <option value="concise">Executive Concise</option>
            </select>
            {['grammar', 'shorten', 'expand', 'ats_optimize'].map((m) => (
              <button key={m} type="button" disabled={writerBusy} onClick={() => handleOptimizeSummary(m)} style={{ padding: '6px 10px', borderRadius: '8px', border: '1px solid var(--border)', background: 'rgba(94,190,151,0.14)', color: 'var(--primary-hi)', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer' }}>
                {m === 'ats_optimize' ? 'ATS Tailor' : m.charAt(0).toUpperCase() + m.slice(1)}
              </button>
            ))}
          </div>

          {writerDraft && (
            <div style={{ background: 'var(--surface-glass)', border: '1px solid var(--primary)', borderRadius: '11px', padding: '10px', display: 'flex', flexDirection: 'column', gap: '7px' }}>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-3)' }}><strong>Original:</strong> {writerDraft.original}</div>
              <textarea
                rows={4}
                value={writerDraft.suggested}
                onChange={(e) => setWriterDraft((p) => ({ ...p, suggested: e.target.value }))}
                style={{ width: '100%', padding: '8px', borderRadius: '8px', background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--text-1)', fontSize: '0.8rem' }}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px' }}>
                <button type="button" onClick={() => setWriterDraft(null)} style={{ padding: '5px 10px', borderRadius: '7px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-2)', cursor: 'pointer', fontSize: '0.76rem' }}>Reject</button>
                <button type="button" onClick={() => { onUpdateSummary(writerDraft.suggested); setWriterDraft(null); toast.success('Summary updated') }} style={{ padding: '5px 12px', borderRadius: '7px', border: 'none', background: 'var(--primary)', color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: '0.76rem' }}>
                  Accept Rewrite
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 4. Multilingual Draft */}
      {toolTab === 'translate' && (
        <div style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: '14px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--text-1)' }}>Multilingual Summary Draft</div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <select value={lang} onChange={(e) => setLang(e.target.value)} style={{ padding: '7px 10px', borderRadius: '9px', background: 'var(--surface-glass)', border: '1px solid var(--border)', color: 'var(--text-1)', fontSize: '0.82rem' }}>
              <option value="es">Spanish (ES)</option>
              <option value="fr">French (FR)</option>
              <option value="de">German (DE)</option>
              <option value="hi">Hindi (HI)</option>
            </select>
            <button type="button" onClick={handleTranslateSummary} style={{ padding: '7px 12px', borderRadius: '9px', background: 'var(--primary)', border: 'none', color: '#fff', fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer' }}>
              Generate Draft
            </button>
          </div>

          {translated && (
            <div style={{ background: 'var(--surface-glass)', border: '1px solid var(--primary-hi)', borderRadius: '10px', padding: '10px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <textarea
                rows={3}
                value={translated.suggested_text || translated.suggested || ''}
                onChange={(e) => setTranslated((p) => ({ ...p, suggested_text: e.target.value, suggested: e.target.value }))}
                style={{ width: '100%', padding: '7px', borderRadius: '8px', background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--text-1)', fontSize: '0.82rem' }}
              />
              <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end' }}>
                <button type="button" onClick={() => setTranslated(null)} style={{ padding: '5px 10px', borderRadius: '7px', background: 'transparent', border: '1px solid var(--border)', color: 'var(--text-2)', cursor: 'pointer', fontSize: '0.76rem' }}><X size={12} /> Reject</button>
                <button type="button" onClick={() => { onUpdateSummary(translated.suggested_text || translated.suggested); setTranslated(null); toast.success('Summary updated') }} style={{ padding: '5px 10px', borderRadius: '7px', background: 'var(--primary)', border: 'none', color: '#fff', cursor: 'pointer', fontSize: '0.76rem' }}><Check size={12} /> Accept</button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
