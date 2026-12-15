/**
 * CertiNexus AI — AI Resume Intelligence & ATS Inspection Panel
 * 1. Job Description Matcher (Matched vs Missing keywords, relevant entries, suggestions)
 * 2. Structural ATS Quality Inspection
 * 3. Summary Translation & Grammar Assist with mandatory Accept / Reject approval
 */

import { useState, useEffect } from 'react'
import { Sparkles, CheckCircle2, AlertCircle, Target, Globe, Check, X } from 'lucide-react'
import api from '../../lib/api.js'
import toast from 'react-hot-toast'

export default function AIAssistantAndATSPanel({ resume, onUpdateSummary }) {
  const [jdText, setJdText] = useState('')
  const [jdResult, setJdResult] = useState(null)
  const [jdBusy, setJdBusy] = useState(false)
  const [audit, setAudit] = useState(null)
  const [lang, setLang] = useState('es')
  const [translated, setTranslated] = useState(null)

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

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* ATS Structural Quality Audit */}
      {audit && (
        <div style={{ background: 'var(--surface-glass)', border: '1px solid var(--border)', borderRadius: '16px', padding: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
            <div style={{ fontWeight: 700, fontSize: '0.96rem', color: 'var(--text-1)' }}>ATS Readability & Structural Check</div>
            <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--primary-hi)' }}>
              {audit.checks_passed} / {audit.checks_total} Checks Passed
            </span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
            {(audit.checks || []).map((c) => (
              <div key={c.id} style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', fontSize: '0.82rem', background: 'var(--bg)', padding: '8px 10px', borderRadius: '10px', border: '1px solid var(--border)' }}>
                {c.pass ? <CheckCircle2 size={15} style={{ color: '#5EBE97', marginTop: '2px', flexShrink: 0 }} /> : <AlertCircle size={15} style={{ color: '#F5B942', marginTop: '2px', flexShrink: 0 }} />}
                <div>
                  <div style={{ fontWeight: 600, color: 'var(--text-1)' }}>{c.label}</div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-2)' }}>{c.detail}</div>
                </div>
              </div>
            ))}
          </div>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-3)', marginTop: '8px' }}>{audit.disclaimer}</div>
        </div>
      )}

      {/* Job Description Tailoring */}
      <div style={{ background: 'var(--surface-glass)', border: '1px solid var(--border)', borderRadius: '16px', padding: '16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div style={{ fontWeight: 700, fontSize: '0.96rem', color: 'var(--text-1)', display: 'flex', alignItems: 'center', gap: '7px' }}>
          <Target size={16} style={{ color: 'var(--primary-hi)' }} /> Job Description Comparison
        </div>
        <textarea
          rows={4}
          value={jdText}
          onChange={(e) => setJdText(e.target.value)}
          placeholder="Paste a Job Description here to compare required skills, keywords, and relevant portfolio entries without inventing missing qualifications..."
          style={{ width: '100%', padding: '9px 11px', borderRadius: '10px', background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--text-1)', fontSize: '0.83rem' }}
        />
        <button
          type="button"
          disabled={jdBusy}
          onClick={handleMatchJD}
          style={{ alignSelf: 'flex-start', padding: '8px 14px', borderRadius: '10px', background: 'var(--primary)', border: '1px solid var(--primary-hi)', color: '#fff', fontWeight: 600, fontSize: '0.82rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
        >
          <Sparkles size={14} /> {jdBusy ? 'Analyzing JD...' : 'Analyze Keyword Alignment'}
        </button>

        {jdResult && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '4px', background: 'var(--bg)', padding: '12px', borderRadius: '12px', border: '1px solid var(--border)' }}>
            <div style={{ fontWeight: 700, fontSize: '0.85rem', color: 'var(--primary-hi)' }}>
              Verified Keyword Alignment: {jdResult.keyword_overlap_pct}%
            </div>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-1)' }}>
              <strong>Matched Skills:</strong> {jdResult.matched_skills?.length ? jdResult.matched_skills.join(', ') : 'None detected yet'}
            </div>
            <div style={{ fontSize: '0.8rem', color: '#F5B942' }}>
              <strong>Missing from Resume (Never auto-added):</strong> {jdResult.missing_skills?.length ? jdResult.missing_skills.join(', ') : 'None!'}
            </div>
            {jdResult.recommendations?.length > 0 && (
              <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '0.78rem', color: 'var(--text-2)' }}>
                {jdResult.recommendations.map((r, i) => <li key={i}>{r}</li>)}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* Translation Helper */}
      <div style={{ background: 'var(--surface-glass)', border: '1px solid var(--border)', borderRadius: '16px', padding: '16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--text-1)', display: 'flex', alignItems: 'center', gap: '7px' }}>
          <Globe size={15} style={{ color: 'var(--primary-hi)' }} /> Multilingual Summary Draft
        </div>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <select value={lang} onChange={(e) => setLang(e.target.value)} style={{ padding: '7px 10px', borderRadius: '9px', background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--text-1)', fontSize: '0.82rem' }}>
            <option value="es">Spanish (ES)</option>
            <option value="fr">French (FR)</option>
            <option value="de">German (DE)</option>
            <option value="hi">Hindi (HI)</option>
          </select>
          <button type="button" onClick={handleTranslateSummary} style={{ padding: '7px 12px', borderRadius: '9px', background: 'var(--glass-pill)', border: '1px solid var(--border-strong)', color: 'var(--text-1)', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer' }}>
            Generate Draft
          </button>
        </div>

        {translated && (
          <div style={{ background: 'var(--bg)', border: '1px solid var(--primary-hi)', borderRadius: '10px', padding: '10px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <textarea
              rows={2}
              value={translated.suggested}
              onChange={(e) => setTranslated((p) => ({ ...p, suggested: e.target.value }))}
              style={{ width: '100%', padding: '7px', borderRadius: '8px', background: 'var(--surface-1)', border: '1px solid var(--border)', color: 'var(--text-1)', fontSize: '0.82rem' }}
            />
            <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end' }}>
              <button type="button" onClick={() => setTranslated(null)} style={{ padding: '5px 10px', borderRadius: '7px', background: 'transparent', border: '1px solid var(--border)', color: 'var(--text-2)', cursor: 'pointer', fontSize: '0.76rem' }}><X size={12} /> Reject</button>
              <button type="button" onClick={() => { onUpdateSummary(translated.suggested); setTranslated(null); toast.success('Summary updated') }} style={{ padding: '5px 10px', borderRadius: '7px', background: 'var(--primary)', border: 'none', color: '#fff', cursor: 'pointer', fontSize: '0.76rem' }}><Check size={12} /> Accept</button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
