import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  Award,
  BarChart3,
  Bot,
  Briefcase,
  CheckCircle2,
  Compass,
  Download,
  Layers,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '../lib/api.js';
import { useSkillStats } from '../hooks/useSkillStats.js';
import { useWorkspaceReadable } from '../components/chat/workspaceContext.jsx';
import {
  getCategoryMeta,
  SKILL_CATEGORIES,
  SKILL_CATEGORY_META,
} from '../lib/categoryMeta.js';
import PageContainer from '../components/ui-kit/PageContainer.jsx';
import PageHeader from '../components/ui-kit/PageHeader.jsx';
import SectionCard from '../components/ui-kit/SectionCard.jsx';
import SegmentedTabs from '../components/ui-kit/SegmentedTabs.jsx';
import StatCard from '../components/ui-kit/StatCard.jsx';
import {
  AcademicJourneyPanel,
  CareerPrepPanel,
} from '../components/analytics/AcademicAndCareerPanels.jsx';
import {
  CompetencyRadarChart,
  DonutChart,
  EvidenceStackedChart,
  HBarChart,
  RadialGauge,
  UploadAreaChart,
} from '../components/ui-kit/Charts.jsx';
import SpecularButton from '../components/common/SpecularButton.jsx';
import { ErrorState, LoadingSkeleton } from '../components/ui/StateViews.jsx';
import { ConfirmPopupModal } from '../components/ui/DeleteDocumentModal.jsx';

const SDE_TARGETS = ['python', 'java', 'javascript', 'typescript', 'react', 'node.js', 'sql', 'git', 'fastapi', 'docker'];
const ML_TARGETS = ['python', 'scikit-learn', 'pandas', 'numpy', 'machine learning', 'ai', 'pytorch', 'tensorflow', 'sql', 'deep learning'];

function computeRoleFit(skillsList, targets) {
  const owned = new Set(skillsList.map((s) => s.name.toLowerCase()));
  const matched = [];
  const missing = [];
  targets.forEach((t) => {
    const found = Array.from(owned).some((name) => name.includes(t) || t.includes(name));
    if (found) matched.push(t);
    else missing.push(t);
  });
  const pct = targets.length > 0 ? Math.round((matched.length / targets.length) * 100) : 0;
  return { pct, matchedCount: matched.length, total: targets.length, missing: missing.slice(0, 3) };
}

export default function Analytics() {
  const analyticsReadable = useMemo(
    () => ({ module: 'analytics', label: 'Academic & Career Analytics' }),
    [],
  );
  useWorkspaceReadable('activeModule', analyticsReadable);
  const navigate = useNavigate();
  const [cleanupOpen, setCleanupOpen] = useState(false);
  const [cleaningEmpty, setCleaningEmpty] = useState(false);
  const [analyticsTab, setAnalyticsTab] = useState('overview');
  const {
    uniqueSkills,
    totalDetections,
    verifiedSkillsCount,
    skillsList,
    byCategory,
    certificates,
    documentCount,
    domainCount,
    completeness,
    analytics,
    isLoading,
    isError,
    error,
    refetchAll,
  } = useSkillStats();

  const categoryChartData = useMemo(() => {
    const dist = analytics?.category_distribution;
    if (Array.isArray(dist) && dist.length > 0) {
      return dist.map((item) => {
        const meta = getCategoryMeta(item.category || item.name);
        return {
          name: meta.label,
          value: Number(item.count ?? item.value ?? 0),
          color: meta.color,
          icon: meta.icon,
        };
      }).filter((d) => d.value > 0);
    }
    if (dist && typeof dist === 'object' && !Array.isArray(dist)) {
      const entries = Object.entries(dist).map(([name, count]) => {
        const meta = getCategoryMeta(name);
        return {
          name: meta.label,
          value: Number(count || 0),
          color: meta.color,
          icon: meta.icon,
        };
      }).filter((d) => d.value > 0);
      if (entries.length > 0) return entries.sort((a, b) => b.value - a.value);
    }

    const map = new Map();
    certificates.forEach((cert) => {
      const meta = getCategoryMeta(cert.category, cert.document_type);
      const prev = map.get(meta.label) || { name: meta.label, value: 0, color: meta.color, icon: meta.icon };
      prev.value += 1;
      map.set(meta.label, prev);
    });
    return Array.from(map.values()).sort((a, b) => b.value - a.value);
  }, [analytics, certificates]);

  const topSkillBars = useMemo(() => (
    skillsList.slice(0, 10).map((sk) => ({
      name: sk.name,
      count: sk.totalDetections,
      sourcesSummary: `${sk.sources.length} document${sk.sources.length === 1 ? '' : 's'}`,
    }))
  ), [skillsList]);

  const radarData = useMemo(() => (
    SKILL_CATEGORIES.map((cat) => {
      const bucket = byCategory[cat];
      const list = Array.isArray(bucket) ? bucket : (bucket?.skills || []);
      return {
        axis: SKILL_CATEGORY_META[cat]?.shortLabel || cat,
        count: list.length,
      };
    })
  ), [byCategory]);

  const evidenceStackedData = useMemo(() => (
    SKILL_CATEGORIES.map((cat) => {
      const bucket = byCategory[cat];
      const list = Array.isArray(bucket) ? bucket : (bucket?.skills || []);
      const verified = list.filter((s) => s.verified || s.isVerified).length;
      const mentioned = list.length - verified;
      return {
        axis: SKILL_CATEGORY_META[cat]?.shortLabel || cat,
        verified,
        mentioned,
      };
    })
  ), [byCategory]);

  const monthlyActivityData = useMemo(() => {
    const raw = analytics?.monthly_activity;
    if (!Array.isArray(raw) || raw.length === 0) return [];
    return raw.map((item) => ({
      month: item.month || item.label || '',
      count: Number(item.count ?? item.uploads ?? 0),
    })).filter((d) => d.month);
  }, [analytics]);

  const sdeFit = useMemo(() => computeRoleFit(skillsList, SDE_TARGETS), [skillsList]);
  const mlFit = useMemo(() => computeRoleFit(skillsList, ML_TARGETS), [skillsList]);

  const handleExportReport = async () => {
    const toastId = toast.loading('Generating portfolio analytics PDF...');
    try {
      await api.downloadAuthenticatedFile(api.getPortfolioReportUrl(), 'portfolio_analytics_report.pdf');
      toast.success('Analytics PDF report downloaded!', { id: toastId });
    } catch {
      toast.dismiss(toastId);
      window.print();
    }
  };

  if (isLoading) {
    return (
      <PageContainer>
        <LoadingSkeleton rows={4} />
        <ConfirmPopupModal
        open={cleanupOpen}
        title="Clear Empty & Orphaned Data?"
        description="Removes empty/failed scans, orphaned vector chunks, empty chats, and skills without backing documents."
        confirmLabel="Clear Empty Data"
        tone="warn"
        loading={cleaningEmpty}
        onClose={() => !cleaningEmpty && setCleanupOpen(false)}
        onConfirm={async () => {
          setCleaningEmpty(true);
          try {
            const res = await api.cleanupEmptyData({
              prune_orphaned_skills: true,
              prune_empty_certificates: true,
              prune_empty_chats: true,
            });
            toast.success(
              res?.total_removed > 0
                ? `Cleaned ${res.deleted_certificates} empty doc(s) & ${res.deleted_skills} orphaned skill(s)`
                : 'Analytics data is already clean',
            );
            setCleanupOpen(false);
            refetchAll();
          } catch {
            toast.error('Failed to clean empty data');
          } finally {
            setCleaningEmpty(false);
          }
        }}
      />
    </PageContainer>
    );
  }

  if (isError) {
    return (
      <PageContainer>
        <ErrorState message={error?.message || 'Unable to load analytics metrics.'} onRetry={refetchAll} />
        <ConfirmPopupModal
        open={cleanupOpen}
        title="Clear Empty & Orphaned Data?"
        description="Removes empty/failed scans, orphaned vector chunks, empty chats, and skills without backing documents."
        confirmLabel="Clear Empty Data"
        tone="warn"
        loading={cleaningEmpty}
        onClose={() => !cleaningEmpty && setCleanupOpen(false)}
        onConfirm={async () => {
          setCleaningEmpty(true);
          try {
            const res = await api.cleanupEmptyData({
              prune_orphaned_skills: true,
              prune_empty_certificates: true,
              prune_empty_chats: true,
            });
            toast.success(
              res?.total_removed > 0
                ? `Cleaned ${res.deleted_certificates} empty doc(s) & ${res.deleted_skills} orphaned skill(s)`
                : 'Analytics data is already clean',
            );
            setCleanupOpen(false);
            refetchAll();
          } catch {
            toast.error('Failed to clean empty data');
          } finally {
            setCleaningEmpty(false);
          }
        }}
      />
    </PageContainer>
    );
  }

  return (
    <PageContainer>
      <PageHeader
        eyebrow="COMPETENCY EVALUATION MATRIX"
        eyebrowIcon={BarChart3}
        title="Portfolio Analytics"
        subtitle={`Unified intelligence across ${documentCount} documents, ${uniqueSkills} unique skills (${totalDetections} detections), and ${domainCount} achievement domains.`}
        actions={(
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => setCleanupOpen(true)}
              className="ei-btn-ghost"
              style={{ height: '36px', padding: '0 12px', fontSize: '0.8rem', color: 'var(--danger)' }}
            >
              <Trash2 size={14} />
              <span>Clear Empty Data</span>
            </button>
            <SpecularButton variant="primary" size="sm" radius={12} autoAnimate onClick={handleExportReport}>
              <Download size={15} />
              <span>Export Report</span>
            </SpecularButton>
          </div>
        )}
      />

      <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
        <SegmentedTabs
          layoutId="analyticsWorkspaceTabs"
          value={analyticsTab}
          onChange={setAnalyticsTab}
          tabs={[
            { id: 'overview', label: 'Analytics Overview' },
            { id: 'academic', label: 'Academic Journey' },
            { id: 'career', label: 'Career & Interview Prep' },
          ]}
        />
      </div>

      {analyticsTab === 'academic' && <AcademicJourneyPanel />}
      {analyticsTab === 'career' && <CareerPrepPanel />}

      {analyticsTab === 'overview' && (
      <>
      <section className="ei-kpi-grid-4">
        <StatCard
          label="Credentials"
          value={documentCount}
          helper="Accredited uploaded records"
          icon={Award}
          iconColor="var(--primary)"
          iconBg="var(--mint-pale)"
          spotlight
        />
        <StatCard
          label="Unique Skills"
          value={uniqueSkills}
          helper={`${totalDetections} detections · ${verifiedSkillsCount} verified`}
          icon={Sparkles}
          iconColor="var(--ai)"
          iconBg="var(--ai-soft)"
          spotlight
        />
        <StatCard
          label="Domains Covered"
          value={domainCount}
          helper="Distinct ML document classes"
          icon={Layers}
          iconColor="var(--info)"
          iconBg="var(--info-soft)"
          spotlight
        />
        <StatCard
          label="Readiness Index"
          value={Math.round(completeness)}
          unit="%"
          helper="Cross-domain completeness"
          progress={completeness}
          icon={CheckCircle2}
          iconColor="var(--warn)"
          iconBg="var(--champagne-soft)"
          spotlight
        />
      </section>

      <section className="ei-bento-grid">
        {/* Category Distribution */}
        <SectionCard
          className="ei-col-7"
          title="Document Category Distribution"
          subtitle="Proportional split across your uploaded portfolio credentials"
          icon={Compass}
        >
          {categoryChartData.length > 0 ? (
            <DonutChart data={categoryChartData} centerLabel="Docs" />
          ) : (
            <div style={{ padding: '24px', color: 'var(--text-3)' }}>No document categories recorded yet.</div>
          )}
        </SectionCard>

        {/* Competency Radar */}
        <SectionCard
          className="ei-col-5"
          title="Competency Shape Radar"
          subtitle="Balance across 5 technical & professional axes"
          icon={Activity}
        >
          <CompetencyRadarChart data={radarData} height={260} />
        </SectionCard>

        {/* Top Skill Frequency */}
        <SectionCard
          className="ei-col-7"
          title="Top Skill Frequency (Top 10)"
          subtitle="Ranked by total detections across marksheets, certificates, and resumes"
          icon={BarChart3}
        >
          {topSkillBars.length > 0 ? (
            <HBarChart data={topSkillBars} height={Math.max(240, topSkillBars.length * 32)} />
          ) : (
            <div style={{ padding: '24px', color: 'var(--text-3)' }}>Upload resumes or certificates to analyze skill frequencies.</div>
          )}
        </SectionCard>

        {/* Readiness Assessment & Role Fit */}
        <SectionCard
          className="ei-col-5"
          title="Readiness Assessment"
          subtitle="Role alignment computed directly from your verified competencies"
          icon={ShieldCheck}
          variant="highlight"
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '16px',
                padding: '12px 14px',
                borderRadius: '12px',
                border: '1px solid var(--border)',
                background: 'var(--surface-1)',
              }}
            >
              <RadialGauge value={completeness} size={96} strokeWidth={8} label="Overall" />
              <div style={{ fontSize: '0.8rem', color: 'var(--text-2)', lineHeight: 1.5 }}>
                <strong style={{ color: 'var(--text-1)' }}>{verifiedSkillsCount}</strong> verified competencies across credentials out of{' '}
                <strong style={{ color: 'var(--text-1)' }}>{uniqueSkills}</strong> total unique skills ({totalDetections} total mentions).
              </div>
            </div>

            {[
              { title: 'Software Development (SDE)', fit: sdeFit },
              { title: 'Data Science & AI / ML', fit: mlFit },
            ].map((role) => (
              <div
                key={role.title}
                style={{
                  padding: '12px 14px',
                  borderRadius: '12px',
                  border: '1px solid var(--border)',
                  background: 'var(--surface-2)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '7px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-1)' }}>
                    <Briefcase size={13} style={{ display: 'inline', verticalAlign: '-2px', marginRight: '6px', color: 'var(--primary-hi)' }} />
                    {role.title}
                  </span>
                  <span className="tabular-nums" style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--primary-hi)' }}>
                    {role.fit.pct}% match ({role.fit.matchedCount}/{role.fit.total})
                  </span>
                </div>
                <div style={{ height: '6px', borderRadius: '999px', background: 'color-mix(in srgb, var(--text-3) 20%, transparent)', overflow: 'hidden' }}>
                  <div style={{ width: `${role.fit.pct}%`, height: '100%', background: 'linear-gradient(90deg, var(--primary), var(--primary-hi))', borderRadius: '999px' }} />
                </div>
                {role.fit.missing.length > 0 && (
                  <div style={{ fontSize: '0.73rem', color: 'var(--text-3)' }}>
                    Suggested additions: <strong style={{ color: 'var(--text-2)' }}>{role.fit.missing.join(', ')}</strong>
                  </div>
                )}
              </div>
            ))}

            <SpecularButton
              variant="cyan"
              size="sm"
              radius={11}
              onClick={() => navigate('/assistant?prompt=Give%20me%20a%20personalized%20roadmap%20based%20on%20my%20skill%20analytics')}
              style={{ width: '100%', justifyContent: 'center' }}
            >
              <Bot size={15} />
              <span>Open AI Career Roadmap</span>
            </SpecularButton>
          </div>
        </SectionCard>

        {/* Verified vs Mentioned Stacked Chart */}
        <SectionCard
          className={monthlyActivityData.length > 0 ? 'ei-col-6' : 'ei-col-12'}
          title="Verification Evidence by Category"
          subtitle="Skills backed by accredited certificates/marksheets vs. resume mentions alone"
          icon={ShieldCheck}
        >
          <EvidenceStackedChart data={evidenceStackedData} height={240} />
        </SectionCard>

        {/* Monthly Activity (only when real dates exist) */}
        {monthlyActivityData.length > 0 && (
          <SectionCard
            className="ei-col-6"
            title="Upload Activity Timeline"
            subtitle="Monthly credential ingestion history"
            icon={Activity}
          >
            <UploadAreaChart data={monthlyActivityData} height={240} />
          </SectionCard>
        )}
      </section>
      </>
      )}
      <ConfirmPopupModal
        open={cleanupOpen}
        title="Clear Empty & Orphaned Data?"
        description="Removes empty/failed scans, orphaned vector chunks, empty chats, and skills without backing documents."
        confirmLabel="Clear Empty Data"
        tone="warn"
        loading={cleaningEmpty}
        onClose={() => !cleaningEmpty && setCleanupOpen(false)}
        onConfirm={async () => {
          setCleaningEmpty(true);
          try {
            const res = await api.cleanupEmptyData({
              prune_orphaned_skills: true,
              prune_empty_certificates: true,
              prune_empty_chats: true,
            });
            toast.success(
              res?.total_removed > 0
                ? `Cleaned ${res.deleted_certificates} empty doc(s) & ${res.deleted_skills} orphaned skill(s)`
                : 'Analytics data is already clean',
            );
            setCleanupOpen(false);
            refetchAll();
          } catch {
            toast.error('Failed to clean empty data');
          } finally {
            setCleaningEmpty(false);
          }
        }}
      />
    </PageContainer>
  );
}
