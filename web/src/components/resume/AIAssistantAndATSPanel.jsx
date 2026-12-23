/**
 * CertiNexus AI — AI Tools & ATS Analysis Workspace
 * Complete 6-tool workbench operating strictly on verified resume & portfolio data:
 *  1. ATS Analyzer, Readability & Cross-Version Comparison
 *  2. Bullet Optimizer (section/entry/bullet picker + Before/After approval)
 *  3. Summary Rewriter & Variants (tone, length, grammar, factual variants)
 *  4. Job Description Matcher & Tailoring
 *  5. Skills Gap Analyzer (compares against verified CertiNexus Portfolio skills)
 *  6. Multilingual Summary Draft
 */

import { useState, useEffect, useMemo } from 'react'
import {
  Sparkles, CheckCircle2, AlertCircle, Target, Globe, Check, X,
  ShieldCheck, Wand2, ListChecks, Wrench, Plus
} from 'lucide-react'
import api from '../../lib/api.js'
import { makeClientUuid } from './resumeConstants.js'
import toast from 'react-hot-toast'

export default function AIAssistantAndATSPanel({
  resume,
  resumes = [],
  onUpdateSummary,
  onUpdateSections,
}) {
  const [toolTab, setToolTab] = useState('ats') // 'ats' | 'bullets' | 'writer' | 'jd' | 'skills_gap' | 'translate'
  const [audit, setAudit] = useState(null)
  const [compareResumeId, setCompareResumeId] = useState('')
  const [compareAudit, setCompareAudit] = useState(null)

  const [jdText, setJdText] = useState('')
  const [jdResult, setJdResult] = useState(null)
  const [jdBusy, setJdBusy] = useState(false)

  const [writerTone, setWriterTone] = useState('professional')
  const [writerDraft, setWriterDraft] = useState(null)
  const [writerVariants, setWriterVariants] = useState([])
  const [writerBusy, setWriterBusy] = useState(false)

  const [selectedBulletKey, setSelectedBulletKey] = useState('')
  const [bulletDraft, setBulletDraft] = useState(null)
  const [bulletBusy, setBulletBusy] = useState(false)

  const [portfolioSkills, setPortfolioSkills] = useState([])
  const [loadingPortfolioSkills, setLoadingPortfolioSkills] = useState(false)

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

  useEffect(() => {
    if (!compareResumeId) {
      setCompareAudit(null)
      return
    }
    const target = resumes.find((r) => r.id === compareResumeId)
    if (!target) return
    let alive = true
    api.aiAuditResumeAts(target)
      .then((res) => { if (alive) setCompareAudit(res) })
      .catch(() => { if (alive) setCompareAudit(null) })
    return () => { alive = false }
  }, [compareResumeId, resumes])

  useEffect(() => {
    if (toolTab !== 'skills_gap' || portfolioSkills.length > 0) return
    let alive = true
    setLoadingPortfolioSkills(true)
    api.getResumePortfolioSources()
      .then((res) => {
        if (!alive) return
        setPortfolioSkills(res?.skills || res?.verified_skills || [])
      })
      .catch(() => {
        if (alive) setPortfolioSkills([])
      })
      .finally(() => {
        if (alive) setLoadingPortfolioSkills(false)
      })
    return () => { alive = false }
  }, [toolTab, portfolioSkills.length])

  // Flatten editable bullets across sections for Bullet Optimizer
  const allBullets = useMemo(() => {
    const out = []
    for (const sec of resume?.sections || []) {
      for (const ent of sec.entries || []) {
        const c = ent.content || {}
        const label = c.job_title || c.name || c.title || c.degree || sec.heading
        ;(c.bullets || []).forEach((b, bIdx) => {
          if (String(b || '').trim()) {
            out.push({
              key: `${sec.id}::${ent.id}::${bIdx}`,
              secId: sec.id,
              entId: ent.id,
              bulletIdx: bIdx,
              sectionHeading: sec.heading,
              entryLabel: label,
              text: String(b),
            })
          }
        })
      }
    }
    return out
  }, [resume?.sections])

  const activeBullet = useMemo(
    () => allBullets.find((b) => b.key === selectedBulletKey) || allBullets[0] || null,
    [allBullets, selectedBulletKey]
  )

  const resumeSkillsLower = useMemo(() => {
    const set = new Set()
    for (const sec of resume?.sections || []) {
      if (sec.section_type !== 'skills') continue
      for (const ent of sec.entries || []) {
        const c = ent.content || {}
        for (const item of c.items || []) {
          set.add(String(item).trim().toLowerCase())
        }
      }
    }
    return set
  }, [resume?.sections])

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
      if (mode === 'variants' && Array.isArray(res?.variants)) {
        setWriterVariants(res.variants)
        setWriterDraft(null)
      } else {
        setWriterVariants([])
        setWriterDraft({
          mode,
          original: src,
          suggested: res?.suggested || res?.suggested_text || src,
          notes: res?.notes || [],
        })
      }
    } catch (err) {
      toast.error(err.message || 'AI optimization failed')
    } finally {
      setWriterBusy(false)
    }
  }

  const handleOptimizeBullet = async (mode) => {
    if (!activeBullet) {
      toast.error('Add at least one bullet point in Experience, Internships, or Projects first.')
      return
    }
    setBulletBusy(true)
    try {
      const res = await api.aiAssistResumeText({
        text: activeBullet.text,
        mode,
        target_role: resume?.target_role || 'Software Developer',
      })
      setBulletDraft({
        target: activeBullet,
        original: activeBullet.text,
        suggested: res?.suggested || activeBullet.text,
        notes: res?.notes || [],
      })
    } catch (err) {
      toast.error(err.message || 'Bullet optimization failed')
    } finally {
      setBulletBusy(false)
    }
  }

  const handleAcceptBulletDraft = () => {
    if (!bulletDraft || !onUpdateSections) return
    const { secId, entId, bulletIdx } = bulletDraft.target
    const nextSections = (resume?.sections || []).map((sec) => {
      if (sec.id !== secId) return sec
      return {
        ...sec,
        entries: (sec.entries || []).map((ent) => {
          if (ent.id !== entId) return ent
          const nextBullets = [...(ent.content?.bullets || [])]
          nextBullets[bulletIdx] = bulletDraft.suggested
          return { ...ent, content: { ...(ent.content || {}), bullets: nextBullets } }
        }),
      }
    })
    onUpdateSections(nextSections)
    setBulletDraft(null)
    toast.success('Updated bullet point with approved suggestion')
  }

  const handleAddVerifiedSkill = (skillName, category = 'Verified Skills') => {
    if (!onUpdateSections) return
    const sections = [...(resume?.sections || [])]
    let skSec = sections.find((s) => s.section_type === 'skills')
    if (!skSec) {
      skSec = {
        id: makeClientUuid(),
        section_type: 'skills',
        heading: 'Technical Skills',
        column_slot: 'sidebar',
        display_order: sections.length,
        is_visible: true,
        settings: {},
        entries: [{ id: makeClientUuid(), entry_type: 'skills', is_visible: true, display_order: 0, content: { category, items: [skillName] } }],
      }
      sections.push(skSec)
    } else {
      const nextEntries = [...(skSec.entries || [])]
      if (nextEntries.length === 0) {
        nextEntries.push({ id: makeClientUuid(), entry_type: 'skills', is_visible: true, display_order: 0, content: { category, items: [skillName] } })
      } else {
        const first = nextEntries[0]
        const curItems = [...(first.content?.items || [])]
        if (!curItems.some((i) => i.toLowerCase() === skillName.toLowerCase())) curItems.push(skillName)
        nextEntries[0] = { ...first, content: { ...(first.content || {}), items: curItems } }
      }
      skSec = { ...skSec, is_visible: true, entries: nextEntries }
    }
    onUpdateSections(sections.map((s) => (s.id === skSec.id ? skSec : s)))
    toast.success(`Added verified skill "${skillName}"`)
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
          { id: 'bullets', label: 'Bullet AI', icon: ListChecks },
          { id: 'writer', label: 'Summary AI', icon: Wand2 },
          { id: 'jd', label: 'JD Matcher', icon: Target },
          { id: 'skills_gap', label: 'Skills Gap', icon: Wrench },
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
                padding: '7px 9px',
                borderRadius: '10px',
                border: active ? '1px solid var(--primary)' : '1px solid var(--border)',
                background: active ? 'rgba(94, 190, 151, 0.16)' : 'var(--bg)',
                color: active ? 'var(--primary-hi)' : 'var(--text-2)',
                fontSize: '0.76rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <Icon size={13} /> {t.label}
            </button>
          )
        })}
      </div>

      {/* 1. ATS, READABILITY & COMPARISON */}
      {toolTab === 'ats' && (
        <div style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: '14px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
            <span style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--text-1)' }}>ATS Structural Audit &amp; Readability</span>
            <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--primary-hi)' }}>
              {completenessPct}% Complete {audit ? `· ${audit.score_pct ?? Math.round((audit.checks_passed / Math.max(1, audit.checks_total)) * 100)}% Checks (${audit.checks_passed}/${audit.checks_total})` : ''}
            </span>
          </div>

          {audit?.readability && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '6px' }}>
              {[
                ['Words', audit.readability.total_words],
                ['Bullets', audit.readability.bullet_count],
                ['Avg Words/Bullet', audit.readability.avg_words_per_bullet],
                ['Populated Secs', audit.readability.populated_sections],
              ].map(([lbl, val]) => (
                <div key={lbl} style={{ padding: '7px 8px', borderRadius: '9px', border: '1px solid var(--border)', background: 'var(--surface-glass)', textAlign: 'center' }}>
                  <div style={{ fontSize: '0.86rem', fontWeight: 800, color: 'var(--text-1)' }}>{val}</div>
                  <div style={{ fontSize: '0.67rem', color: 'var(--text-3)' }}>{lbl}</div>
                </div>
              ))}
            </div>
          )}

          {(audit?.checks || []).map((c) => (
            <div key={c.id} style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', fontSize: '0.81rem', background: 'var(--surface-glass)', padding: '8px 10px', borderRadius: '10px', border: '1px solid var(--border)' }}>
              {c.pass ? <CheckCircle2 size={15} style={{ color: '#5EBE97', marginTop: '2px', flexShrink: 0 }} /> : <AlertCircle size={15} style={{ color: '#F5B942', marginTop: '2px', flexShrink: 0 }} />}
              <div>
                <div style={{ fontWeight: 600, color: 'var(--text-1)' }}>{c.label}</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-2)' }}>{c.detail}</div>
              </div>
            </div>
          ))}

          {resumes.length > 1 && (
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: '10px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-2)' }}>
                Compare Structural ATS Checks Against Another Resume:
              </label>
              <select
                value={compareResumeId}
                onChange={(e) => setCompareResumeId(e.target.value)}
                style={{ padding: '7px 10px', borderRadius: '9px', border: '1px solid var(--border)', background: 'var(--surface-glass)', color: 'var(--text-1)', fontSize: '0.8rem' }}
              >
                <option value="">Select another resume to compare...</option>
                {resumes.filter((r) => r.id !== resume?.id).map((r) => (
                  <option key={r.id} value={r.id}>{r.title} ({r.target_role})</option>
                ))}
              </select>
              {compareAudit && audit && (
                <div style={{ fontSize: '0.77rem', color: 'var(--text-2)', padding: '8px 10px', borderRadius: '9px', background: 'rgba(94,190,151,0.09)', border: '1px solid var(--border-strong)' }}>
                  Current: <strong>{audit.checks_passed}/{audit.checks_total}</strong> ({audit.readability?.total_words || 0} words) vs Selected: <strong>{compareAudit.checks_passed}/{compareAudit.checks_total}</strong> ({compareAudit.readability?.total_words || 0} words)
                </div>
              )}
            </div>
          )}

          {audit?.calculation_explanation && (
            <div style={{ fontSize: '0.71rem', color: 'var(--text-2)' }}>{audit.calculation_explanation}</div>
          )}
          {audit?.disclaimer && <div style={{ fontSize: '0.71rem', color: 'var(--text-3)' }}>{audit.disclaimer}</div>}
        </div>
      )}

      {/* 2. BULLET POINT OPTIMIZER */}
      {toolTab === 'bullets' && (
        <div style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: '14px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--text-1)' }}>Resume Bullet Optimizer</div>
          {allBullets.length === 0 ? (
            <div style={{ fontSize: '0.8rem', color: 'var(--text-3)' }}>Add experience, internship, or project bullet points in Content to optimize them here.</div>
          ) : (
            <>
              <select
                value={activeBullet?.key || ''}
                onChange={(e) => { setSelectedBulletKey(e.target.value); setBulletDraft(null) }}
                style={{ width: '100%', padding: '8px 10px', borderRadius: '9px', border: '1px solid var(--border)', background: 'var(--surface-glass)', color: 'var(--text-1)', fontSize: '0.8rem' }}
              >
                {allBullets.map((b) => (
                  <option key={b.key} value={b.key}>
                    [{b.sectionHeading} · {b.entryLabel}] {b.text.slice(0, 68)}
                  </option>
                ))}
              </select>
              {activeBullet && (
                <div style={{ fontSize: '0.78rem', color: 'var(--text-2)', padding: '8px 10px', borderRadius: '9px', border: '1px solid var(--border)', background: 'var(--surface-glass)' }}>
                  <strong>Selected Bullet:</strong> {activeBullet.text}
                </div>
              )}
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                {[
                  ['bullet', 'Improve Wording'],
                  ['concise', 'Make Concise'],
                  ['technical', 'More Technical'],
                  ['achievement', 'Emphasize Impact'],
                ].map(([m, lbl]) => (
                  <button
                    key={m}
                    type="button"
                    disabled={bulletBusy}
                    onClick={() => handleOptimizeBullet(m)}
                    style={{ padding: '6px 10px', borderRadius: '8px', border: '1px solid var(--border)', background: 'rgba(94,190,151,0.14)', color: 'var(--primary-hi)', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer' }}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              {bulletDraft && (
                <div style={{ background: 'var(--surface-glass)', border: '1px solid var(--primary)', borderRadius: '11px', padding: '10px', display: 'flex', flexDirection: 'column', gap: '7px' }}>
                  <div style={{ fontSize: '0.73rem', color: 'var(--text-3)' }}><strong>Before:</strong> {bulletDraft.original}</div>
                  <textarea
                    rows={3}
                    value={bulletDraft.suggested}
                    onChange={(e) => setBulletDraft((d) => ({ ...d, suggested: e.target.value }))}
                    style={{ width: '100%', padding: '8px', borderRadius: '8px', background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--text-1)', fontSize: '0.8rem' }}
                  />
                  {bulletDraft.notes?.length > 0 && (
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-2)' }}>{bulletDraft.notes.join(' • ')}</div>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px' }}>
                    <button type="button" onClick={() => setBulletDraft(null)} style={{ padding: '5px 10px', borderRadius: '7px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-2)', cursor: 'pointer', fontSize: '0.76rem' }}>Reject</button>
                    <button type="button" onClick={handleAcceptBulletDraft} style={{ padding: '5px 12px', borderRadius: '7px', border: 'none', background: 'var(--primary)', color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: '0.76rem' }}>
                      Accept &amp; Replace Bullet
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* 3. SUMMARY & VARIANTS */}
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
            {['grammar', 'concise', 'technical', 'variants'].map((m) => (
              <button key={m} type="button" disabled={writerBusy} onClick={() => handleOptimizeSummary(m)} style={{ padding: '6px 10px', borderRadius: '8px', border: '1px solid var(--border)', background: 'rgba(94,190,151,0.14)', color: 'var(--primary-hi)', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer' }}>
                {m === 'variants' ? 'Generate Variants' : m.charAt(0).toUpperCase() + m.slice(1)}
              </button>
            ))}
          </div>

          {writerVariants.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {writerVariants.map((v, i) => (
                <div key={i} style={{ background: 'var(--surface-glass)', border: '1px solid var(--border)', borderRadius: '10px', padding: '10px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: '0.76rem', color: 'var(--primary-hi)' }}>{v.label}</strong>
                    <button type="button" onClick={() => { onUpdateSummary(v.text); setWriterVariants([]); toast.success(`Applied ${v.label} variant`) }} style={{ padding: '4px 10px', borderRadius: '7px', border: 'none', background: 'var(--primary)', color: '#fff', fontSize: '0.73rem', fontWeight: 700, cursor: 'pointer' }}>
                      Use Variant
                    </button>
                  </div>
                  <div style={{ fontSize: '0.79rem', color: 'var(--text-1)', lineHeight: 1.45 }}>{v.text}</div>
                </div>
              ))}
            </div>
          )}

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

      {/* 4. JD MATCHER */}
      {toolTab === 'jd' && (
        <div style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: '14px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--text-1)' }}>Target Job Description Matcher &amp; Tailoring</div>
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

      {/* 5. SKILLS GAP VS VERIFIED CERTINEXUS PORTFOLIO */}
      {toolTab === 'skills_gap' && (
        <div style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: '14px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--text-1)' }}>Verified Portfolio Skills Gap</div>
          <div style={{ fontSize: '0.76rem', color: 'var(--text-2)' }}>
            Compares your current resume skills against verified skills extracted from your CertiNexus certificates and marksheets. Click to insert only approved skills.
          </div>
          {loadingPortfolioSkills ? (
            <div style={{ fontSize: '0.8rem', color: 'var(--text-3)' }}>Loading verified CertiNexus skills...</div>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '7px' }}>
              {portfolioSkills.map((sk) => {
                const name = sk.name || sk.skill_name || ''
                if (!name) return null
                const onResume = resumeSkillsLower.has(name.toLowerCase())
                return (
                  <button
                    key={sk.id || name}
                    type="button"
                    disabled={onResume}
                    onClick={() => handleAddVerifiedSkill(name, sk.category || 'Verified Skills')}
                    title={sk.source_label || name}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      padding: '5px 10px',
                      borderRadius: '999px',
                      fontSize: '0.75rem',
                      fontWeight: 600,
                      border: '1px solid var(--border)',
                      background: onResume ? 'rgba(94,190,151,0.16)' : 'var(--surface-glass)',
                      color: onResume ? 'var(--primary-hi)' : 'var(--text-1)',
                      cursor: onResume ? 'default' : 'pointer',
                    }}
                  >
                    {onResume ? <Check size={12} /> : <Plus size={12} />}
                    <span>{name}</span>
                  </button>
                )
              })}
              {portfolioSkills.length === 0 && (
                <div style={{ fontSize: '0.8rem', color: 'var(--text-3)' }}>No extracted portfolio skills found yet. Upload certificates to populate evidence-backed skills.</div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 6. MULTILINGUAL DRAFT */}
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
