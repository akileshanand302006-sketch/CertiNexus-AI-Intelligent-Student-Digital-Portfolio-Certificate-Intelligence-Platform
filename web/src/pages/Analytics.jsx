/**
 * CertiNexus AI — Portfolio, Skills & Document Intelligence Analytics
 * Clear visual separation between personal portfolio usage metrics and empirical ML Lab benchmarks.
 */

import { useState, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import {
  PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, ResponsiveContainer,
  Tooltip, CartesianGrid, AreaChart, Area
} from 'recharts'
import {
  Award, Compass, TrendingUp, ShieldCheck, Printer, Brain, Sparkles,
  Layers, BarChart2, Cpu, CheckCircle2, AlertCircle, FlaskConical, ArrowRight
} from 'lucide-react'
import api from '../lib/api.js'
import SpotlightCard from '../components/common/SpotlightCard.jsx'
import SpecularButton from '../components/common/SpecularButton.jsx'
import AnimatedContent from '../components/common/AnimatedContent.jsx'
import LuxuryTabBar from '../components/common/LuxuryTabBar.jsx'
import PageHeader from '../components/ui/PageHeader.jsx'
import MetricStripCard from '../components/ui/MetricStripCard.jsx'
import { LoadingSkeleton, EmptyState, ErrorState } from '../components/ui/StateViews.jsx'

const ANALYTICS_TABS = [
  { id: 'matrix', label: 'Achievements & Trends', icon: Layers },
  { id: 'velocity', label: 'Skills Coverage', icon: BarChart2 },
  { id: 'intelligence', label: 'Document Intelligence', icon: Cpu },
]

const CHART_PALETTE = [
  '#5EBE97', '#2E7D5B', '#8CD9B9', '#174D38',
  '#4AA681', '#A8E6CE', '#34d399', '#6fb699',
]

export default function Analytics() {
  const navigate = useNavigate()
  const [activeTab, setActiveTab] = useState('matrix')

  const { data: analytics, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['analytics'],
    queryFn: () => api.getAnalytics(),
    placeholderData: (prev) => prev,
  })

  const { data: portfolio } = useQuery({
    queryKey: ['portfolio'],
    queryFn: () => api.getPortfolio(),
    placeholderData: (prev) => prev,
  })

  const { data: mlOverview } = useQuery({
    queryKey: ['ml-evaluation-overview'],
    queryFn: () => api.getEvaluationOverview(),
    placeholderData: (prev) => prev,
  })

  const certificates = useMemo(() => portfolio?.certificates || [], [portfolio])

  const catData = useMemo(
    () => Object.entries(analytics?.category_distribution || {}).map(([name, value]) => ({ name, value })),
    [analytics]
  )

  const skillData = useMemo(
    () => Object.entries(analytics?.skills_distribution || {}).slice(0, 10).map(([name, value]) => ({ name, value })),
    [analytics]
  )

  // Honest monthly upload/issue timeline computed strictly from stored certificate records
  const monthlyTimeline = useMemo(() => {
    const map = {}
    certificates.forEach((c) => {
      const rawDate = c.created_at || c.issue_date
      if (!rawDate) return
      const d = new Date(rawDate)
      if (Number.isNaN(d.getTime())) return
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
      const label = d.toLocaleDateString(undefined, { month: 'short', year: '2-digit' })
      if (!map[key]) map[key] = { key, label, documents: 0 }
      map[key].documents += 1
    })
    return Object.values(map).sort((a, b) => a.key.localeCompare(b.key)).slice(-8)
  }, [certificates])

  // Technical vs Professional competency breakdown
  const skillMix = useMemo(() => {
    const technicalTokens = new Set([
      'python', 'typescript', 'javascript', 'java', 'sql', 'c', 'c++', 'html', 'css', 'go', 'rust', 'php',
      'fastapi', 'react', 'scikit-learn', 'pandas', 'numpy', 'next.js', 'tailwind css', 'django', 'flask',
      'tensorflow', 'pytorch', 'sqlite', 'git', 'docker', 'postgresql', 'redis', 'aws', 'linux', 'github',
      'mongodb', 'mysql', 'software development', 'frontend development', 'backend development', 'ai', 'machine learning',
    ])
    let technical = 0
    let professional = 0
    let multiDoc = 0
    Object.entries(analytics?.skills_distribution || {}).forEach(([name, count]) => {
      if (technicalTokens.has(name.toLowerCase())) technical += 1
      else professional += 1
      if (Number(count) > 1) multiDoc += 1
    })
    return { technical, professional, multiDoc }
  }, [analytics])

  // Confidence distribution & status breakdown from real uploaded docs
  const intelligenceBreakdown = useMemo(() => {
    const buckets = [
      { band: 'High (≥ 90%)', count: 0 },
      { band: 'Good (75–89%)', count: 0 },
      { band: 'Needs Review (< 75%)', count: 0 },
    ]
    let verified = 0
    let processed = 0
    let review = 0

    certificates.forEach((c) => {
      const conf = Number(c.ai_confidence)
      if (!Number.isNaN(conf)) {
        const pct = conf <= 1 ? conf * 100 : conf
        if (pct >= 90) buckets[0].count += 1
        else if (pct >= 75) buckets[1].count += 1
        else buckets[2].count += 1
      }
      const st = String(c.status || '').toLowerCase()
      if (c.verified === true || st === 'verified' || st === 'confirmed') verified += 1
      else if (st === 'review_required' || st === 'needs_review') review += 1
      else processed += 1
    })

    return { buckets, verified, processed, review }
  }, [certificates])

  const totalCerts = analytics?.total_certificates || 0
  const totalSkills = analytics?.total_skills || 0
  const completenessScore = Math.round(analytics?.portfolio_completeness ?? portfolio?.portfolio_completeness ?? 0)

  const profileSections = [
    { label: 'Uploaded Credentials', ok: certificates.length > 0, detail: `${certificates.length} stored` },
    { label: 'Extracted Skills', ok: totalSkills > 0, detail: `${totalSkills} normalized` },
    { label: 'Multiple Categories', ok: (analytics?.total_categories || 0) >= 2, detail: `${analytics?.total_categories || 0} active` },
    { label: 'Verified Accreditation', ok: intelligenceBreakdown.verified > 0, detail: `${intelligenceBreakdown.verified} verified` },
    { label: 'Public Portfolio URL', ok: Boolean(portfolio?.portfolio_public), detail: portfolio?.portfolio_public ? 'Published' : 'Private' },
  ]

  if (isLoading) {
    return (
      <div className="single-screen-tab-wrapper" style={{ maxWidth: 1240, width: '100%', margin: '0 auto' }}>
        <LoadingSkeleton cards={4} rows={5} />
      </div>
    )
  }

  if (isError && !analytics) {
    return (
      <div className="single-screen-tab-wrapper" style={{ maxWidth: 1240, width: '100%', margin: '0 auto' }}>
        <ErrorState title="Could not load analytics" message={error?.message} onRetry={refetch} />
      </div>
    )
  }

  return (
    <div className="single-screen-tab-wrapper" style={{ maxWidth: 1240, width: '100%', margin: '0 auto', height: '100%', maxHeight: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <PageHeader
        kicker="Portfolio Telemetry & Document Insights"
        title="Portfolio"
        emphasis="Analytics"
        subtitle="Real-time distribution of your achievements, evidence-supported skills, and document classification confidence."
        tabs={
          <LuxuryTabBar
            tabs={ANALYTICS_TABS}
            activeId={activeTab}
            onChange={setActiveTab}
            layoutId="analyticsViewTab"
            variant="pill"
            size="sm"
          />
        }
        actions={
          <SpecularButton variant="ghost" size="xs" onClick={() => window.print()} style={{ padding: '6px 14px', fontSize: '0.78rem' }}>
            <Printer size={14} />
            <span>Export Report</span>
          </SpecularButton>
        }
      />

      {/* KPI Metrics Strip */}
      <AnimatedContent
        trigger="mount"
        distance={14}
        duration={0.45}
        stagger={0.04}
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))',
          gap: '10px',
          marginBottom: '10px',
          flexShrink: 0,
        }}
      >
        <MetricStripCard label="Credentials Indexed" value={totalCerts} icon={Award} sublabel="Stored certificates & records" />
        <MetricStripCard label="Demonstrated Skills" value={totalSkills} icon={Sparkles} sublabel={`${skillMix.multiDoc} multi-document`} />
        <MetricStripCard label="Achievement Domains" value={analytics?.total_categories || 0} icon={Compass} sublabel="Distinct categories" />
        <MetricStripCard label="Portfolio Completeness" value={completenessScore} suffix="%" icon={TrendingUp} sublabel={`${profileSections.filter((s) => s.ok).length}/${profileSections.length} sections ready`} />
      </AnimatedContent>

      {/* Main Content Workspace */}
      <AnimatedContent
        key={`analytics-tab-${activeTab}`}
        trigger="mount"
        distance={16}
        duration={0.45}
        style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
      >
        {activeTab === 'matrix' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.3fr) minmax(0, 1fr)', gap: '12px', flex: 1, minHeight: 0, overflow: 'hidden' }}>
            {/* Left: Category Distribution + Monthly Timeline */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', minHeight: 0, overflow: 'hidden' }}>
              <SpotlightCard className="glass-panel" style={{ padding: '14px 18px', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexShrink: 0 }}>
                  <h2 className="luxury-serif" style={{ fontSize: '1.18rem', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
                    Category Distribution
                  </h2>
                  <span className="glass-pill" style={{ fontSize: '0.68rem', padding: '2px 8px' }}>
                    {catData.length} Domains
                  </span>
                </div>

                {catData.length > 0 ? (
                  <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: '125px minmax(0, 1fr)', gap: '14px', alignItems: 'center' }}>
                    <div style={{ width: 125, height: 125, position: 'relative', margin: '0 auto' }}>
                      <ResponsiveContainer width={125} height={125}>
                        <PieChart>
                          <Pie data={catData} cx="50%" cy="50%" innerRadius={36} outerRadius={56} paddingAngle={3} dataKey="value" stroke="transparent" isAnimationActive={false}>
                            {catData.map((_, idx) => (
                              <Cell key={idx} fill={CHART_PALETTE[idx % CHART_PALETTE.length]} />
                            ))}
                          </Pie>
                          <Tooltip contentStyle={{ background: 'var(--glass-elevated)', borderColor: 'var(--glass-border-light)', borderRadius: 10, fontSize: '0.76rem' }} />
                        </PieChart>
                      </ResponsiveContainer>
                      <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', textAlign: 'center', pointerEvents: 'none' }}>
                        <div style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--text-primary)', lineHeight: 1 }}>{totalCerts}</div>
                        <div style={{ fontSize: '0.58rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em', marginTop: '2px' }}>Docs</div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', overflowY: 'auto', maxHeight: '100%', paddingRight: '4px' }}>
                      {catData.map((item, idx) => {
                        const color = CHART_PALETTE[idx % CHART_PALETTE.length]
                        const pct = totalCerts > 0 ? Math.round((item.value / totalCerts) * 100) : 0
                        return (
                          <div key={item.name} style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem' }}>
                              <span style={{ color: 'var(--text-primary)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                <span style={{ width: 7, height: 7, borderRadius: '50%', background: color, flexShrink: 0 }} />
                                {item.name}
                              </span>
                              <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.72rem', color, flexShrink: 0, marginLeft: '8px' }}>
                                {item.value} ({pct}%)
                              </span>
                            </div>
                            <div style={{ height: 4, borderRadius: 99, background: 'var(--glass-pill)', overflow: 'hidden' }}>
                              <div style={{ width: `${pct}%`, height: '100%', background: color, borderRadius: 99 }} />
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                ) : (
                  <EmptyState icon={Layers} title="No category records yet" description="Upload documents to visualize your category breakdown." />
                )}
              </SpotlightCard>

              {/* Upload Activity Timeline */}
              <div className="ui-editorial-surface" style={{ padding: '14px 18px', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', flexShrink: 0 }}>
                  <h2 className="luxury-serif" style={{ fontSize: '1.15rem', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
                    Monthly Credential Activity
                  </h2>
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)' }}>Derived from stored timestamps</span>
                </div>
                {monthlyTimeline.length > 0 ? (
                  <div style={{ flex: 1, minHeight: 110, width: '100%' }}>
                    <ResponsiveContainer width="100%" height={125}>
                      <AreaChart data={monthlyTimeline} margin={{ top: 6, right: 12, left: -18, bottom: 0 }}>
                        <defs>
                          <linearGradient id="emeraldAreaFill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#5EBE97" stopOpacity={0.38} />
                            <stop offset="95%" stopColor="#5EBE97" stopOpacity={0.02} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--glass-border)" />
                        <XAxis dataKey="label" stroke="var(--text-muted)" fontSize={10} />
                        <YAxis stroke="var(--text-muted)" fontSize={10} allowDecimals={false} />
                        <Tooltip contentStyle={{ background: 'var(--glass-elevated)', borderColor: 'var(--glass-border-light)', borderRadius: 10, fontSize: '0.78rem' }} />
                        <Area type="monotone" dataKey="documents" stroke="#5EBE97" strokeWidth={2} fillOpacity={1} fill="url(#emeraldAreaFill)" isAnimationActive={false} />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <EmptyState icon={TrendingUp} title="No timeline history yet" description="Dated documents and uploads will automatically chart monthly growth." />
                )}
              </div>
            </div>

            {/* Right Column: Portfolio Completeness Checklist & Qualitative Summary */}
            <div className="ui-editorial-surface" style={{ padding: '16px 20px', height: '100%', minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <ShieldCheck size={18} style={{ color: 'var(--brand-emerald)' }} />
                  <h2 className="luxury-serif" style={{ fontSize: '1.18rem', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
                    Portfolio Coverage &amp; Readiness
                  </h2>
                </div>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.76rem', fontWeight: 700, color: 'var(--brand-emerald)' }}>
                  {completenessScore}%
                </span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {profileSections.map((sec) => (
                  <div
                    key={sec.label}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '8px 10px',
                      borderRadius: '10px',
                      background: 'var(--glass-pill)',
                      border: '1px solid var(--glass-border)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                      {sec.ok ? (
                        <CheckCircle2 size={14} style={{ color: 'var(--brand-emerald)', flexShrink: 0 }} />
                      ) : (
                        <AlertCircle size={14} style={{ color: 'var(--brand-amber)', flexShrink: 0 }} />
                      )}
                      <span>{sec.label}</span>
                    </div>
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.7rem', color: sec.ok ? 'var(--brand-emerald)' : 'var(--text-tertiary)' }}>
                      {sec.detail}
                    </span>
                  </div>
                ))}
              </div>

              <div style={{ padding: '12px 14px', borderRadius: '12px', background: 'var(--glass-pill)', border: '1px solid var(--glass-border)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '4px' }}>
                  <Brain size={14} style={{ color: 'var(--brand-emerald)' }} /> Evidence-Backed Profile Summary
                </div>
                <p style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', lineHeight: 1.5, margin: 0 }}>
                  {totalCerts > 0
                    ? `Your portfolio contains ${totalCerts} document${totalCerts === 1 ? '' : 's'} across ${catData.length} domain${catData.length === 1 ? '' : 's'} with ${totalSkills} normalized competencies (${skillMix.multiDoc} reinforced by multiple sources).`
                    : 'Upload certificates, marksheets, or resumes to generate evidence-backed analytics.'}
                </p>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'velocity' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.45fr) minmax(0, 0.9fr)', gap: '12px', flex: 1, minHeight: 0, overflow: 'hidden' }}>
            <SpotlightCard className="glass-panel" style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <div>
                  <h2 className="luxury-serif" style={{ fontSize: '1.2rem', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
                    Top Skill Frequency
                  </h2>
                  <span style={{ fontSize: '0.73rem', color: 'var(--text-tertiary)' }}>
                    Frequency counts across extracted certificates &amp; resumes
                  </span>
                </div>
                <SpecularButton variant="ghost" size="xs" onClick={() => navigate('/skills')}>
                  Explore Constellation <ArrowRight size={12} />
                </SpecularButton>
              </div>

              {skillData.length > 0 ? (
                <div style={{ flex: 1, minHeight: 200, width: '100%' }}>
                  <ResponsiveContainer width="100%" height={260}>
                    <BarChart data={skillData} layout="vertical" margin={{ left: 14, right: 16, top: 4, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--glass-border)" />
                      <XAxis type="number" stroke="var(--text-muted)" fontSize={10} allowDecimals={false} />
                      <YAxis type="category" dataKey="name" stroke="var(--text-muted)" fontSize={11} width={118} />
                      <Tooltip
                        contentStyle={{ background: 'var(--glass-elevated)', borderColor: 'var(--glass-border-light)', borderRadius: 10, fontSize: '0.78rem' }}
                        formatter={(val) => [`${val} document${val === 1 ? '' : 's'}`, 'Frequency']}
                      />
                      <Bar dataKey="value" fill="#5EBE97" radius={[0, 5, 5, 0]} isAnimationActive={false} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <EmptyState icon={BarChart2} title="No skills extracted yet" description="Process certificates or resumes to view skill frequencies." />
              )}
            </SpotlightCard>

            <div className="ui-editorial-surface" style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: '12px', overflowY: 'auto' }}>
              <h2 className="luxury-serif" style={{ fontSize: '1.2rem', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
                Technical vs Professional Split
              </h2>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                <MetricStripCard label="Technical & Tools" value={skillMix.technical} icon={Cpu} sublabel="Languages, ML, infra" />
                <MetricStripCard label="Domain & Soft" value={skillMix.professional} icon={Award} sublabel="Leadership & domain" />
              </div>
              <MetricStripCard label="Multi-Document Evidence" value={skillMix.multiDoc} icon={ShieldCheck} badge="2+ Docs" sublabel="Confirmed across independent records" />
              <p style={{ fontSize: '0.76rem', color: 'var(--text-tertiary)', margin: 0, lineHeight: 1.5 }}>
                Notice: CertiNexus counts actual appearances across documents rather than inventing artificial skill percentage ratings.
              </p>
            </div>
          </div>
        )}

        {activeTab === 'intelligence' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.2fr) minmax(0, 1fr)', gap: '12px', flex: 1, minHeight: 0, overflow: 'hidden' }}>
            <SpotlightCard className="glass-panel" style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <div>
                  <h2 className="luxury-serif" style={{ fontSize: '1.18rem', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
                    Classification Confidence Distribution
                  </h2>
                  <span style={{ fontSize: '0.73rem', color: 'var(--text-tertiary)' }}>
                    Platform inference confidence across your {certificates.length} uploaded documents
                  </span>
                </div>
              </div>

              {certificates.length > 0 ? (
                <div style={{ flex: 1, minHeight: 190, width: '100%' }}>
                  <ResponsiveContainer width="100%" height={220}>
                    <BarChart data={intelligenceBreakdown.buckets} margin={{ top: 8, right: 14, left: -14, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--glass-border)" />
                      <XAxis dataKey="band" stroke="var(--text-muted)" fontSize={11} />
                      <YAxis stroke="var(--text-muted)" fontSize={10} allowDecimals={false} />
                      <Tooltip contentStyle={{ background: 'var(--glass-elevated)', borderColor: 'var(--glass-border-light)', borderRadius: 10, fontSize: '0.78rem' }} />
                      <Bar dataKey="count" fill="#2E7D5B" radius={[6, 6, 0, 0]} isAnimationActive={false} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <EmptyState icon={Cpu} title="No processed documents yet" />
              )}
            </SpotlightCard>

            <div className="ui-editorial-surface" style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '10px', overflowY: 'auto' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div>
                  <div className="luxury-kicker" style={{ marginBottom: '2px' }}>Platform Usage Telemetry</div>
                  <h2 className="luxury-serif" style={{ fontSize: '1.18rem', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
                    Processing &amp; Verification Status
                  </h2>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
                  <MetricStripCard label="Verified" value={intelligenceBreakdown.verified} sublabel="User/QR confirmed" />
                  <MetricStripCard label="Processed" value={intelligenceBreakdown.processed} sublabel="Auto extracted" />
                  <MetricStripCard label="Needs Review" value={intelligenceBreakdown.review} sublabel="Low conf / flagged" />
                </div>
              </div>

              <div style={{ padding: '12px 14px', borderRadius: '12px', background: 'var(--glass-pill)', border: '1px solid var(--glass-border)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <FlaskConical size={14} style={{ color: 'var(--brand-emerald)' }} /> Empirical ML Evaluation Metrics
                  </span>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.68rem', color: 'var(--text-tertiary)' }}>
                    {mlOverview?.classification_24?.metrics?.accuracy != null
                      ? `24-Class Acc: ${(Number(mlOverview.classification_24.metrics.accuracy) * 100).toFixed(1)}%`
                      : 'Not evaluated'}
                  </span>
                </div>
                <p style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', margin: 0, lineHeight: 1.45 }}>
                  Held-out model accuracy, OCR CER/WER, confusion matrices, and dataset storage audits are strictly separated from personal analytics and live in the ML Research Lab.
                </p>
                <SpecularButton variant="ghost" size="xs" onClick={() => navigate('/research')} style={{ alignSelf: 'flex-start', padding: '5px 12px', fontSize: '0.74rem' }}>
                  Open ML Research Lab <ArrowRight size={12} />
                </SpecularButton>
              </div>
            </div>
          </div>
        )}
      </AnimatedContent>
    </div>
  )
}
