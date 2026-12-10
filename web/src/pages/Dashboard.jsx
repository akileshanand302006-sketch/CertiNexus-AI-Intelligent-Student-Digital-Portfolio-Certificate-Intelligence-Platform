/**
 * CertiNexus AI — Student Intelligence Command Center
 * Editorial KPI strip, category telemetry, recent document activity,
 * growth milestones, and quick module launchpad backed strictly by stored records.
 */

import { useState, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import {
  Award, Sparkles, FolderOpen, TrendingUp, Upload, ArrowRight,
  Zap, LayoutDashboard, Compass, FileText, ShieldCheck, BarChart3,
  Bot, GraduationCap, Clock, FlaskConical
} from 'lucide-react'
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts'
import api from '../lib/api.js'
import { useAuth } from '../lib/auth.jsx'
import SpotlightCard from '../components/common/SpotlightCard.jsx'
import SpecularButton from '../components/common/SpecularButton.jsx'
import AnimatedContent from '../components/common/AnimatedContent.jsx'
import LuxuryTabBar from '../components/common/LuxuryTabBar.jsx'
import PageHeader from '../components/ui/PageHeader.jsx'
import MetricStripCard from '../components/ui/MetricStripCard.jsx'
import { LoadingSkeleton, EmptyState, ErrorState } from '../components/ui/StateViews.jsx'
import { StatusBadge, ConfidenceBadge } from '../components/ui/StatusBadges.jsx'
import DataTable from '../components/ui/DataTable.jsx'

const DASHBOARD_TABS = [
  { id: 'overview', label: 'Command Center', icon: LayoutDashboard },
  { id: 'activity', label: 'Recent Documents', icon: Clock },
  { id: 'telemetry', label: 'Domain Telemetry', icon: Compass },
]

const CHART_PALETTE = [
  '#5EBE97', '#2E7D5B', '#8CD9B9', '#174D38',
  '#4AA681', '#A8E6CE', '#34d399', '#6fb699',
]

const formatShortDate = (iso) => {
  if (!iso) return 'Recent'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10)
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

export default function Dashboard() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [activeTab, setActiveTab] = useState('overview')

  const {
    data: analytics,
    isLoading: analyticsLoading,
    isError: analyticsError,
    error: analyticsErrObj,
    refetch: refetchAnalytics,
  } = useQuery({
    queryKey: ['analytics'],
    queryFn: () => api.getAnalytics(),
    placeholderData: (prev) => prev,
  })

  const { data: portfolio, isLoading: portfolioLoading } = useQuery({
    queryKey: ['portfolio'],
    queryFn: () => api.getPortfolio(),
    placeholderData: (prev) => prev,
  })

  const { data: academicTrajectory } = useQuery({
    queryKey: ['academic-trajectory'],
    queryFn: () => api.getAcademicTrajectory(),
    placeholderData: (prev) => prev,
  })

  const certificates = useMemo(() => portfolio?.certificates || [], [portfolio])
  const verifiedCount = useMemo(
    () =>
      certificates.filter(
        (c) => c.verified === true || ['verified', 'confirmed'].includes(String(c.status || '').toLowerCase())
      ).length,
    [certificates]
  )
  const recentDocs = useMemo(
    () =>
      [...certificates]
        .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))
        .slice(0, 6),
    [certificates]
  )

  const catData = useMemo(
    () =>
      Object.entries(analytics?.category_distribution || {}).map(([name, value]) => ({
        name,
        value,
      })),
    [analytics]
  )
  const totalCatDocs = useMemo(() => catData.reduce((acc, curr) => acc + curr.value, 0), [catData])

  const firstName = (user?.full_name || user?.username || 'Student').split(' ')[0]
  const completeness = Math.round(analytics?.portfolio_completeness ?? portfolio?.portfolio_completeness ?? 0)
  const isLoading = analyticsLoading && portfolioLoading

  if (isLoading) {
    return (
      <div className="single-screen-tab-wrapper" style={{ maxWidth: 1240, width: '100%', margin: '0 auto' }}>
        <LoadingSkeleton cards={5} rows={5} />
      </div>
    )
  }

  if (analyticsError && !analytics) {
    return (
      <div className="single-screen-tab-wrapper" style={{ maxWidth: 1240, width: '100%', margin: '0 auto' }}>
        <ErrorState
          title="Could not load dashboard telemetry"
          message={analyticsErrObj?.message || 'Unable to fetch analytics metrics.'}
          onRetry={refetchAnalytics}
        />
      </div>
    )
  }

  const quickModules = [
    { label: 'Upload Documents', desc: 'Scan & classify', icon: Upload, to: '/upload', primary: true },
    { label: 'Digital Portfolio', desc: 'Credentials & timeline', icon: Award, to: '/portfolio' },
    { label: 'Skills Intelligence', desc: 'Provenance & taxonomy', icon: Sparkles, to: '/skills' },
    { label: 'Resume Studio', desc: 'ATS builder & export', icon: FileText, to: '/resume' },
    { label: 'Portfolio Analytics', desc: 'Distributions & trends', icon: BarChart3, to: '/analytics' },
    { label: 'AI Assistant', desc: 'Evidence career chat', icon: Bot, to: '/assistant' },
  ]

  return (
    <div className="single-screen-tab-wrapper" style={{ maxWidth: 1240, width: '100%', margin: '0 auto' }}>
      {/* Editorial Header */}
      <PageHeader
        kicker="Student Intelligence Command Center"
        title="Welcome back,"
        emphasis={firstName}
        subtitle={`${user?.institution || 'CertiNexus Scholar'} • Transform uploaded certificates, academic marksheets, and resumes into verified structured intelligence.`}
        tabs={
          <LuxuryTabBar
            tabs={DASHBOARD_TABS}
            activeId={activeTab}
            onChange={setActiveTab}
            layoutId="dashboardViewTab"
            variant="pill"
            size="sm"
          />
        }
        actions={
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <SpecularButton
              variant="primary"
              size="xs"
              autoAnimate
              onClick={() => navigate('/upload')}
              style={{ padding: '7px 14px', fontSize: '0.8rem', gap: '6px' }}
            >
              <Upload size={14} />
              <span>Upload Documents</span>
            </SpecularButton>
            <SpecularButton
              variant="ghost"
              size="xs"
              onClick={() => navigate('/portfolio')}
              style={{ padding: '7px 14px', fontSize: '0.8rem', gap: '6px' }}
            >
              <Award size={14} />
              <span>View Portfolio</span>
            </SpecularButton>
          </div>
        }
      />

      {/* 5-Column Editorial KPI Strip */}
      <AnimatedContent
        trigger="mount"
        distance={14}
        duration={0.45}
        stagger={0.04}
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
          gap: '10px',
          marginBottom: '12px',
          flexShrink: 0,
        }}
      >
        <MetricStripCard
          label="Documents Processed"
          value={analytics?.total_certificates || 0}
          icon={FileText}
          badge="Indexed"
          sublabel="Stored in vault"
          onClick={() => navigate('/portfolio')}
        />
        <MetricStripCard
          label="Verified Credentials"
          value={verifiedCount}
          icon={ShieldCheck}
          badge={certificates.length ? `${Math.round((verifiedCount / Math.max(1, certificates.length)) * 100)}%` : '0%'}
          sublabel="Confirmed records"
          accentColor="var(--brand-emerald)"
          onClick={() => navigate('/portfolio')}
        />
        <MetricStripCard
          label="Skills Identified"
          value={analytics?.total_skills || 0}
          icon={Sparkles}
          badge="NLP"
          sublabel="Cross-document normalized"
          onClick={() => navigate('/skills')}
        />
        <MetricStripCard
          label="Achievement Domains"
          value={analytics?.total_categories || 0}
          icon={FolderOpen}
          badge="Active"
          sublabel="Document taxonomy"
          onClick={() => setActiveTab('telemetry')}
        />
        <MetricStripCard
          label="Portfolio Completion"
          value={completeness}
          suffix="%"
          icon={TrendingUp}
          badge="Readiness"
          sublabel={academicTrajectory?.latest_printed_cgpa != null ? `CGPA ${academicTrajectory.latest_printed_cgpa}` : 'Profile strength'}
          onClick={() => navigate('/analytics')}
        />
      </AnimatedContent>

      {/* Main Content Area */}
      <AnimatedContent
        key={`dash-tab-${activeTab}`}
        trigger="mount"
        distance={16}
        duration={0.45}
        style={{
          flex: 1,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {activeTab === 'overview' && (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 1.38fr) minmax(0, 1fr)',
              gap: '12px',
              flex: 1,
              minHeight: 0,
              overflow: 'hidden',
            }}
          >
            {/* Left Column: Category Distribution + Recent Documents Feed */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', minHeight: 0, overflow: 'hidden' }}>
              {/* Achievement Category Distribution */}
              <SpotlightCard
                className="glass-panel"
                style={{ padding: '14px 18px', display: 'flex', flexDirection: 'column', minHeight: 0 }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px', flexShrink: 0 }}>
                  <div>
                    <h2 className="luxury-serif" style={{ fontSize: '1.18rem', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
                      Achievement Overview
                    </h2>
                    <span style={{ fontSize: '0.73rem', color: 'var(--text-tertiary)' }}>
                      Real-time document taxonomy across stored records
                    </span>
                  </div>
                  <SpecularButton variant="ghost" size="xs" onClick={() => navigate('/analytics')} style={{ fontSize: '0.72rem', padding: '4px 10px' }}>
                    Full Analytics <ArrowRight size={12} />
                  </SpecularButton>
                </div>

                {catData.length > 0 ? (
                  <div style={{ display: 'grid', gridTemplateColumns: '132px minmax(0, 1fr)', alignItems: 'center', gap: '14px' }}>
                    <div style={{ height: 128, width: 132, position: 'relative', margin: '0 auto' }}>
                      <ResponsiveContainer width={132} height={128}>
                        <PieChart>
                          <Pie
                            data={catData}
                            cx="50%"
                            cy="50%"
                            innerRadius={38}
                            outerRadius={58}
                            paddingAngle={3}
                            dataKey="value"
                            stroke="transparent"
                            isAnimationActive={false}
                          >
                            {catData.map((_, idx) => (
                              <Cell key={idx} fill={CHART_PALETTE[idx % CHART_PALETTE.length]} />
                            ))}
                          </Pie>
                          <Tooltip
                            contentStyle={{
                              background: 'var(--glass-elevated)',
                              borderColor: 'var(--glass-border-light)',
                              borderRadius: '10px',
                              fontSize: '0.76rem',
                            }}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                      <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', textAlign: 'center', pointerEvents: 'none' }}>
                        <div style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--text-primary)', lineHeight: 1 }}>{totalCatDocs}</div>
                        <div style={{ fontSize: '0.58rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.05em', marginTop: '2px' }}>Docs</div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '142px', overflowY: 'auto', paddingRight: '4px' }}>
                      {catData.map((item, idx) => {
                        const pct = totalCatDocs > 0 ? Math.round((item.value / totalCatDocs) * 100) : 0
                        const color = CHART_PALETTE[idx % CHART_PALETTE.length]
                        return (
                          <div key={item.name} style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.76rem' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '7px', minWidth: 0 }}>
                                <span style={{ width: 7, height: 7, borderRadius: '50%', background: color, flexShrink: 0 }} />
                                <span style={{ fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {item.name}
                                </span>
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                                <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)' }}>{item.value}</span>
                                <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.7rem', fontWeight: 600, color, minWidth: '30px', textAlign: 'right' }}>
                                  {pct}%
                                </span>
                              </div>
                            </div>
                            <div style={{ height: 4, width: '100%', borderRadius: 99, background: 'var(--glass-pill)', overflow: 'hidden' }}>
                              <div style={{ width: `${pct}%`, height: '100%', background: color, borderRadius: 99 }} />
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                ) : (
                  <EmptyState
                    icon={FolderOpen}
                    title="No categories indexed yet"
                    description="Upload your first certificate or academic record to inspect domain distribution."
                    actionLabel="Upload First Document"
                    onAction={() => navigate('/upload')}
                  />
                )}
              </SpotlightCard>

              {/* Recent Documents Activity */}
              <div
                className="ui-editorial-surface"
                style={{ padding: '14px 18px', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px', flexShrink: 0 }}>
                  <div>
                    <h2 className="luxury-serif" style={{ fontSize: '1.15rem', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
                      Recent Document Activity
                    </h2>
                    <span style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)' }}>
                      Latest processed credentials &amp; extraction confidence
                    </span>
                  </div>
                  <SpecularButton variant="ghost" size="xs" onClick={() => setActiveTab('activity')} style={{ fontSize: '0.72rem', padding: '4px 10px' }}>
                    View All ({certificates.length})
                  </SpecularButton>
                </div>

                {recentDocs.length > 0 ? (
                  <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '6px', paddingRight: '4px' }}>
                    {recentDocs.slice(0, 5).map((doc) => (
                      <div
                        key={doc.id}
                        onClick={() => navigate(`/certificates/${doc.id}`)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '10px',
                          padding: '8px 10px',
                          borderRadius: '10px',
                          border: '1px solid var(--glass-border)',
                          background: 'var(--glass-pill)',
                          cursor: 'pointer',
                          transition: 'border-color 0.16s ease, background 0.16s ease',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                          <div
                            style={{
                              width: 30,
                              height: 30,
                              borderRadius: '8px',
                              background: 'var(--glass-base)',
                              border: '1px solid var(--glass-border)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              color: 'var(--brand-emerald)',
                              flexShrink: 0,
                            }}
                          >
                            <FileText size={14} />
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {doc.title || doc.original_filename || 'Untitled Document'}
                            </div>
                            <div style={{ fontSize: '0.69rem', color: 'var(--text-tertiary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <span>{doc.category || doc.document_type || 'Uncategorized'}</span>
                              <span>•</span>
                              <span>{formatShortDate(doc.created_at || doc.issue_date)}</span>
                            </div>
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                          <ConfidenceBadge confidence={doc.ai_confidence} />
                          <StatusBadge status={doc.status} verified={doc.verified} size="xs" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <EmptyState
                    icon={Upload}
                    title="No uploaded documents yet"
                    description="Start by uploading a PDF or image certificate, marksheet, or resume."
                    actionLabel="Go to Upload"
                    onAction={() => navigate('/upload')}
                  />
                )}
              </div>
            </div>

            {/* Right Column: Student Growth Milestones + Quick Actions */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', minHeight: 0, overflow: 'hidden' }}>
              {/* Growth & Milestones */}
              <div className="ui-editorial-surface" style={{ padding: '14px 18px', display: 'flex', flexDirection: 'column', gap: '10px', flexShrink: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <h2 className="luxury-serif" style={{ fontSize: '1.15rem', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
                    Student Growth &amp; Milestones
                  </h2>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.72rem', fontWeight: 700, color: 'var(--brand-emerald)' }}>
                    {completeness}% Ready
                  </span>
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem', color: 'var(--text-tertiary)', marginBottom: '4px' }}>
                    <span>Portfolio Completeness</span>
                    <span>{certificates.length} document{certificates.length === 1 ? '' : 's'} indexed</span>
                  </div>
                  <div style={{ height: 6, borderRadius: 99, background: 'var(--glass-pill)', overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${Math.min(100, completeness)}%`,
                        height: '100%',
                        borderRadius: 99,
                        background: 'linear-gradient(90deg, var(--brand-primary), var(--brand-emerald))',
                      }}
                    />
                  </div>
                </div>

                {academicTrajectory?.total_marksheets > 0 && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '8px 12px',
                      borderRadius: '10px',
                      background: 'var(--glass-pill)',
                      border: '1px solid var(--glass-border)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <GraduationCap size={15} style={{ color: 'var(--brand-emerald)' }} />
                      <div>
                        <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                          Academic Record ({academicTrajectory.total_marksheets} Marksheets)
                        </div>
                        <div style={{ fontSize: '0.68rem', color: 'var(--text-tertiary)' }}>
                          {academicTrajectory.arrear_reconciliation?.total_subjects_tracked || 0} subjects tracked
                        </div>
                      </div>
                    </div>
                    {academicTrajectory.latest_printed_cgpa != null && (
                      <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem', fontWeight: 700, color: 'var(--brand-emerald)' }}>
                        CGPA {academicTrajectory.latest_printed_cgpa}
                      </span>
                    )}
                  </div>
                )}

                {portfolio?.skills?.length > 0 && (
                  <div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', marginBottom: '5px', display: 'flex', justifyContent: 'space-between' }}>
                      <span>Top Extracted Competencies</span>
                      <span style={{ color: 'var(--brand-emerald)', cursor: 'pointer' }} onClick={() => navigate('/skills')}>
                        Explore all ({portfolio.skills.length}) →
                      </span>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                      {portfolio.skills.slice(0, 7).map((s, idx) => (
                        <span key={idx} className="glass-pill" style={{ fontSize: '0.71rem', padding: '3px 9px' }}>
                          {s.skill_name}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Intelligent Quick Actions Grid */}
              <SpotlightCard
                className="glass-panel"
                style={{ padding: '14px 18px', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                    <h2 className="luxury-serif" style={{ fontSize: '1.15rem', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
                      Intelligent Quick Actions
                    </h2>
                    <Zap size={14} style={{ color: 'var(--brand-emerald)' }} />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '7px' }}>
                    {quickModules.map((mod) => {
                      const ModIcon = mod.icon
                      return (
                        <button
                          key={mod.to}
                          type="button"
                          onClick={() => navigate(mod.to)}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                            padding: '8px 10px',
                            borderRadius: '10px',
                            border: `1px solid ${mod.primary ? 'var(--glass-border-accent)' : 'var(--glass-border)'}`,
                            background: mod.primary ? 'rgba(94, 190, 151, 0.10)' : 'var(--glass-pill)',
                            cursor: 'pointer',
                            textAlign: 'left',
                            transition: 'all 0.16s ease',
                          }}
                        >
                          <div
                            style={{
                              width: 28,
                              height: 28,
                              borderRadius: '8px',
                              background: 'var(--glass-base)',
                              border: '1px solid var(--glass-border)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              color: 'var(--brand-emerald)',
                              flexShrink: 0,
                            }}
                          >
                            <ModIcon size={14} />
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: '0.77rem', fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {mod.label}
                            </div>
                            <div style={{ fontSize: '0.67rem', color: 'var(--text-tertiary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {mod.desc}
                            </div>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Research Lab Benchmark Shortcut */}
                <div
                  style={{
                    marginTop: '8px',
                    padding: '8px 12px',
                    borderRadius: '10px',
                    background: 'var(--glass-pill)',
                    border: '1px solid var(--glass-border)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                    <FlaskConical size={14} style={{ color: 'var(--brand-emerald)', flexShrink: 0 }} />
                    <span style={{ fontSize: '0.73rem', color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      Inspect Empirical ML Evaluation &amp; Dataset Storage
                    </span>
                  </div>
                  <SpecularButton variant="ghost" size="xs" onClick={() => navigate('/research')} style={{ padding: '4px 10px', fontSize: '0.72rem' }}>
                    Open ML Lab
                  </SpecularButton>
                </div>
              </SpotlightCard>
            </div>
          </div>
        )}

        {activeTab === 'activity' && (
          <div className="ui-editorial-surface" style={{ padding: '16px 20px', flex: 1, minHeight: 0, overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
              <div>
                <h2 className="luxury-serif" style={{ fontSize: '1.2rem', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
                  Uploaded Documents Registry ({certificates.length})
                </h2>
                <span style={{ fontSize: '0.74rem', color: 'var(--text-tertiary)' }}>
                  Click any document row to inspect extracted layout fields, source OCR evidence, or review status
                </span>
              </div>
              <SpecularButton variant="primary" size="xs" onClick={() => navigate('/upload')} style={{ padding: '6px 12px' }}>
                <Upload size={13} /> New Upload
              </SpecularButton>
            </div>
            <DataTable
              onRowClick={(row) => navigate(`/certificates/${row.id}`)}
              rows={recentDocs}
              emptyText="No uploaded documents found."
              columns={[
                {
                  key: 'title',
                  label: 'Document Title',
                  render: (r) => (
                    <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                      {r.title || r.original_filename || 'Untitled Document'}
                    </span>
                  ),
                },
                {
                  key: 'category',
                  label: 'Category',
                  render: (r) => r.category || r.document_type || 'General',
                },
                {
                  key: 'created_at',
                  label: 'Processed',
                  render: (r) => formatShortDate(r.created_at || r.issue_date),
                },
                {
                  key: 'ai_confidence',
                  label: 'Confidence',
                  render: (r) => <ConfidenceBadge confidence={r.ai_confidence} />,
                },
                {
                  key: 'status',
                  label: 'Status',
                  render: (r) => <StatusBadge status={r.status} verified={r.verified} size="xs" />,
                },
              ]}
            />
          </div>
        )}

        {activeTab === 'telemetry' && (
          <SpotlightCard className="glass-panel" style={{ padding: '18px 22px', flex: 1, minHeight: 0, overflowY: 'auto' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
              <div>
                <h2 className="luxury-serif" style={{ fontSize: '1.25rem', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
                  Domain Distribution Telemetry
                </h2>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>
                  {totalCatDocs} total records mapped across {catData.length} recognized categories
                </span>
              </div>
              <SpecularButton variant="ghost" size="xs" onClick={() => navigate('/portfolio')}>
                Inspect in Portfolio <ArrowRight size={13} />
              </SpecularButton>
            </div>

            {catData.length > 0 ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '10px' }}>
                {catData.map((item, idx) => {
                  const pct = totalCatDocs > 0 ? Math.round((item.value / totalCatDocs) * 100) : 0
                  const color = CHART_PALETTE[idx % CHART_PALETTE.length]
                  return (
                    <div key={item.name} className="ui-editorial-surface" style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--text-primary)' }}>{item.name}</span>
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem', fontWeight: 700, color }}>{pct}%</span>
                      </div>
                      <div style={{ height: 6, borderRadius: 99, background: 'var(--glass-pill)', overflow: 'hidden' }}>
                        <div style={{ width: `${pct}%`, height: '100%', background: color, borderRadius: 99 }} />
                      </div>
                      <span style={{ fontSize: '0.73rem', color: 'var(--text-tertiary)' }}>
                        {item.value} indexed document{item.value === 1 ? '' : 's'}
                      </span>
                    </div>
                  )
                })}
              </div>
            ) : (
              <EmptyState icon={Compass} title="No domain telemetry recorded" actionLabel="Upload Document" onAction={() => navigate('/upload')} />
            )}
          </SpotlightCard>
        )}
      </AnimatedContent>
    </div>
  )
}
