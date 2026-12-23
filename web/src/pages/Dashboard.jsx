import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  BarChart3,
  Bot,
  Brain,
  Briefcase,
  CheckCircle2,
  Cpu,
  FileSpreadsheet,
  FlaskConical,
  FolderKanban,
  Layers,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import { cleanDocumentTitle, useSkillStats } from '../hooks/useSkillStats.js';
import { useWorkspaceReadable } from '../components/chat/workspaceContext.jsx';
import { getCategoryMeta } from '../lib/categoryMeta.js';
import PageContainer from '../components/ui-kit/PageContainer.jsx';
import SectionCard from '../components/ui-kit/SectionCard.jsx';
import StatCard from '../components/ui-kit/StatCard.jsx';
import { CategoryBadge } from '../components/ui-kit/CategoryBadge.jsx';
import { ConfidenceMeter } from '../components/ui-kit/AiIndicators.jsx';
import { SkillChip } from '../components/ui-kit/SkillEvidence.jsx';
import { DonutChart, RadialGauge } from '../components/ui-kit/Charts.jsx';
import DocumentViewerSheet from '../components/ui-kit/DocumentViewerSheet.jsx';
import { GradientText } from '../components/reactbits/ShinyGradientText.jsx';
import RotatingText from '../components/reactbits/RotatingText.jsx';
import GlassSurface from '../components/common/GlassSurface.jsx';
import BorderGlow from '../components/common/BorderGlow.jsx';
import SpecularButton from '../components/common/SpecularButton.jsx';
import { ErrorState, LoadingSkeleton } from '../components/ui/StateViews.jsx';
import { ConfirmPopupModal, DeleteDocumentModal } from '../components/ui/DeleteDocumentModal.jsx';

export default function Dashboard() {
  const { user } = useAuth();
  const { isDark } = useTheme() ?? { isDark: false };
  const navigate = useNavigate();
  const {
    uniqueSkills,
    totalDetections,
    verifiedSkillsCount,
    skillsList,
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

  const [selectedCert, setSelectedCert] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deletingDoc, setDeletingDoc] = useState(false);
  const [cleanupOpen, setCleanupOpen] = useState(false);
  const [cleaningEmpty, setCleaningEmpty] = useState(false);

  const firstName = useMemo(() => {
    const raw = user?.full_name || user?.username || 'Scholar';
    return String(raw).trim().split(/\s+/)[0];
  }, [user]);

  const dashboardReadable = useMemo(
    () => ({
      module: 'dashboard',
      label: 'Dashboard Overview',
      selected_document_id: selectedCert?.id || '',
      filters: { documentCount, uniqueSkills, completeness },
    }),
    [selectedCert?.id, documentCount, uniqueSkills, completeness],
  );
  useWorkspaceReadable('activeModule', dashboardReadable);

  const categoryChartData = useMemo(() => {
    const dist = analytics?.category_distribution;
    if (Array.isArray(dist) && dist.length > 0) {
      return dist.map((item) => {
        const meta = getCategoryMeta(item.category || item.name);
        return {
          name: meta.label,
          rawName: item.category || item.name,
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
          rawName: name,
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
      const prev = map.get(meta.label) || { name: meta.label, rawName: cert.category, value: 0, color: meta.color, icon: meta.icon };
      prev.value += 1;
      map.set(meta.label, prev);
    });
    return Array.from(map.values()).sort((a, b) => b.value - a.value);
  }, [analytics, certificates]);

  const nextBestActions = useMemo(() => {
    const present = new Set(certificates.map((c) => (c.document_type || c.category || '').toLowerCase()));
    const suggestions = [];
    if (!present.has('resume') && !categoryChartData.some((c) => c.name.includes('Resume'))) {
      suggestions.push({ label: 'Upload Resume / CV', to: '/upload?type=resume' });
    }
    if (!present.has('marksheet') && !categoryChartData.some((c) => c.name.includes('Marksheet'))) {
      suggestions.push({ label: 'Add Academic Marksheet', to: '/upload?type=marksheet' });
    }
    if (!categoryChartData.some((c) => c.name.includes('Internship'))) {
      suggestions.push({ label: 'Add Internship Letter', to: '/upload?type=internship' });
    }
    if (!categoryChartData.some((c) => c.name.includes('Workshop') || c.name.includes('Course'))) {
      suggestions.push({ label: 'Scan Course Certificate', to: '/upload' });
    }
    if (suggestions.length === 0) {
      suggestions.push({ label: 'Generate ATS Resume', to: '/resume' });
    }
    return suggestions.slice(0, 3);
  }, [certificates, categoryChartData]);

  const recentUploads = useMemo(() => certificates.slice(0, 5), [certificates]);
  const topSkills = useMemo(() => skillsList.slice(0, 14), [skillsList]);

  const verifiedRecordsCount = analytics?.verified_count ?? certificates.filter((c) => !c.needs_review).length;
  const reviewCount = analytics?.review_required_count ?? certificates.filter((c) => c.needs_review).length;

  if (isLoading) {
    return (
      <PageContainer>
        <LoadingSkeleton rows={4} />
      </PageContainer>
    );
  }

  if (isError) {
    return (
      <PageContainer>
        <ErrorState message={error?.message || 'Unable to load workspace intelligence.'} onRetry={refetchAll} />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      {/* Hero Banner */}
      <BorderGlow
        borderRadius={20}
        glowRadius={32}
        glowIntensity={0.95}
        edgeSensitivity={26}
        animated
        backgroundColor={isDark ? '#144432' : '#F8F7F0'}
        colors={isDark ? ['#5EBE97', '#D5B779', '#C8BCE8'] : ['#2E7D5B', '#D5B779', '#477EAA']}
        glowColor="155 64 52"
      >
      <GlassSurface
        width="100%"
        height="auto"
        borderRadius={20}
        blur={12}
        backgroundOpacity={0.18}
        distortionScale={-160}
        displace={0.4}
        refraction
        className="glass-surface--panel ei-card-highlight"
        style={{ border: 'none', boxShadow: 'none' }}
      >
      <section
        style={{
          padding: '24px 26px',
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1.5fr) minmax(250px, 0.85fr)',
          gap: '24px',
          alignItems: 'center',
          width: '100%',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', minWidth: 0 }}>
          <div className="ei-eyebrow">
            <Sparkles size={13} style={{ color: 'var(--primary-hi)' }} />
            <span>CertiNexus Document Intelligence</span>
          </div>

          <h1
            style={{
              fontFamily: "'Sora', sans-serif",
              fontSize: 'clamp(1.6rem, 2.7vw, 2.25rem)',
              fontWeight: 700,
              letterSpacing: '-0.025em',
              lineHeight: 1.15,
              margin: 0,
              color: 'var(--text-1)',
              overflow: 'visible',
            }}
          >
            Welcome back, <GradientText>{firstName}</GradientText>
          </h1>

          <div
            style={{
              fontSize: '0.94rem',
              color: 'var(--text-2)',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              flexWrap: 'wrap',
              minHeight: '26px',
            }}
          >
            <RotatingText
              texts={[
                `${documentCount} records structured across ${domainCount} achievement domains`,
                `${uniqueSkills} unique skills normalized from ${totalDetections} document detections`,
                'Deep OCR layout extraction paired with traditional ML categorization',
              ]}
              interval={3400}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginTop: '4px' }}>
            <SpecularButton
              variant="primary"
              size="sm"
              radius={12}
              autoAnimate
              onClick={() => navigate('/upload')}
            >
              <ScanLine size={16} />
              <span>Scan Certificate</span>
            </SpecularButton>

            <SpecularButton
              variant="ghost"
              size="sm"
              radius={12}
              onClick={() => navigate('/portfolio')}
            >
              <Award size={15} style={{ color: 'var(--primary-hi)' }} />
              <span>Digital Portfolio</span>
            </SpecularButton>

            <SpecularButton
              variant="ghost"
              size="sm"
              radius={12}
              onClick={() => navigate('/security')}
            >
              <ShieldCheck size={15} style={{ color: 'var(--primary-hi)' }} />
              <span>Security &amp; Sessions</span>
            </SpecularButton>

            <SpecularButton
              variant="cyan"
              size="sm"
              radius={12}
              onClick={() => navigate('/resume')}
            >
              <FileSpreadsheet size={15} style={{ color: 'var(--info)' }} />
              <span>Resume Studio</span>
            </SpecularButton>
          </div>
        </div>

        {/* Right Hero Completeness + Next Actions */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '18px',
            padding: '16px 18px',
            borderRadius: '16px',
            border: '1px solid var(--border)',
            background: 'var(--surface-1)',
            flexWrap: 'wrap',
          }}
        >
          <RadialGauge
            value={completeness}
            size={112}
            strokeWidth={9}
            label="Readiness"
          />
          <div style={{ flex: '1 1 150px', display: 'flex', flexDirection: 'column', gap: '7px', minWidth: 0 }}>
            <div style={{ fontSize: '0.74rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-3)' }}>
              Next Recommended Steps
            </div>
            {nextBestActions.map((act) => (
              <Link
                key={act.label}
                to={act.to}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '6px',
                  padding: '6px 10px',
                  borderRadius: '8px',
                  border: '1px solid var(--border)',
                  background: 'var(--surface-2)',
                  color: 'var(--text-1)',
                  fontSize: '0.78rem',
                  fontWeight: 500,
                  textDecoration: 'none',
                }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{act.label}</span>
                <ArrowRight size={12} style={{ color: 'var(--primary-hi)', flexShrink: 0 }} />
              </Link>
            ))}
          </div>
        </div>
      </section>
      </GlassSurface>
      </BorderGlow>

      {/* KPI Strip */}
      <section className="ei-kpi-grid-4" aria-label="Workspace key metrics">
        <StatCard
          label="Accredited Records"
          value={documentCount}
          helper={`${verifiedRecordsCount} verified · ${reviewCount} review`}
          icon={Award}
          iconColor="var(--primary)"
          iconBg="var(--mint-pale)"
          spotlight
          onClick={() => navigate('/portfolio')}
        />
        <StatCard
          label="Unique Skills Normalized"
          value={uniqueSkills}
          helper={`${totalDetections} detections · ${verifiedSkillsCount} verified`}
          icon={Sparkles}
          iconColor="var(--ai)"
          iconBg="var(--ai-soft)"
          spotlight
          onClick={() => navigate('/skills')}
        />
        <StatCard
          label="Achievement Domains"
          value={domainCount}
          helper="ML classified document classes"
          icon={Layers}
          iconColor="var(--info)"
          iconBg="var(--info-soft)"
          spotlight
          onClick={() => navigate('/analytics')}
        />
        <StatCard
          label="Portfolio Completeness"
          value={Math.round(completeness)}
          unit="%"
          helper={completeness >= 75 ? 'Strong multi-domain coverage' : 'Add credentials to strengthen'}
          progress={completeness}
          icon={CheckCircle2}
          iconColor="var(--warn)"
          iconBg="var(--champagne-soft)"
          spotlight
          onClick={() => navigate('/analytics')}
        />
      </section>

      {/* Main 12-column Bento */}
      <section className="ei-bento-grid">
        {/* Category Distribution */}
        <SectionCard
          className="ei-col-7"
          title="Category Distribution"
          subtitle="Click any domain to inspect matching documents in Portfolio"
          icon={BarChart3}
          actions={(
            <Link to="/analytics" className="ei-btn-ghost" style={{ height: '32px', padding: '0 10px', fontSize: '0.76rem' }}>
              <span>Deep Dive</span>
              <ArrowRight size={13} />
            </Link>
          )}
        >
          {categoryChartData.length > 0 ? (
            <DonutChart
              data={categoryChartData}
              centerLabel="Records"
              onSliceClick={(entry) => navigate(`/portfolio?category=${encodeURIComponent(entry.name)}`)}
            />
          ) : (
            <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-3)', fontSize: '0.86rem' }}>
              Upload your first certificate, marksheet, or resume to populate domain distribution.
            </div>
          )}
        </SectionCard>

        {/* Recent Uploads Feed */}
        <SectionCard
          className="ei-col-5"
          title="Recent Intelligence Captures"
          subtitle="Latest documents processed by the OCR & ML pipeline"
          icon={ScanLine}
          actions={(
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <button
                type="button"
                onClick={() => setCleanupOpen(true)}
                className="ei-btn-ghost"
                style={{ height: '32px', padding: '0 10px', fontSize: '0.75rem', color: 'var(--danger)' }}
                title="Clear empty scans & orphaned skills"
              >
                <Trash2 size={12} />
                <span>Clear Empty</span>
              </button>
              <Link to="/upload" className="ei-btn-soft" style={{ height: '32px', padding: '0 10px', fontSize: '0.76rem' }}>
                <Upload size={13} />
                <span>Upload</span>
              </Link>
            </div>
          )}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {recentUploads.map((cert) => {
              const title = cleanDocumentTitle(cert);
              return (
                <div
                  key={cert.id}
                  onClick={() => setSelectedCert(cert)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && setSelectedCert(cert)}
                  className="ei-card-interactive"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '12px',
                    padding: '10px 12px',
                    borderRadius: '12px',
                    border: '1px solid var(--border)',
                    background: 'var(--surface-2)',
                    cursor: 'pointer',
                    textAlign: 'left',
                    width: '100%',
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        fontSize: '0.84rem',
                        fontWeight: 600,
                        color: 'var(--text-1)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {title}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '4px', flexWrap: 'wrap' }}>
                      <CategoryBadge category={cert.category} documentType={cert.document_type} />
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                    {cert.ai_confidence != null ? (
                      <div style={{ minWidth: '82px' }}>
                        <ConfidenceMeter confidence={cert.ai_confidence} />
                      </div>
                    ) : (
                      <span style={{ fontSize: '0.74rem', color: 'var(--text-3)' }}>View</span>
                    )}
                    <button
                      type="button"
                      aria-label="Delete document"
                      title="Delete document"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDeleteTarget(cert);
                      }}
                      style={{
                        width: '28px',
                        height: '28px',
                        borderRadius: '8px',
                        border: '1px solid var(--border)',
                        background: 'var(--surface-1)',
                        color: 'var(--danger)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </SectionCard>

        {/* AI Pipeline Overview */}
        <SectionCard
          className="ei-col-7"
          title="Document AI Architecture"
          subtitle="Live execution flow combining Deep Learning OCR + Traditional ML classification"
          icon={Cpu}
          iconColor="var(--ai)"
          iconBg="var(--ai-soft)"
          actions={(
            <Link to="/research" className="ei-btn-ghost" style={{ height: '32px', padding: '0 10px', fontSize: '0.76rem' }}>
              <FlaskConical size={13} />
              <span>ML Lab</span>
            </Link>
          )}
        >
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
              gap: '10px',
            }}
          >
            {[
              {
                stage: '01 · Ingestion',
                title: 'OpenCV Normalize',
                metric: `${documentCount} files`,
                detail: 'Orientation, deskew, PDF raster',
              },
              {
                stage: '02 · Deep Learning',
                title: 'Layout & OCR',
                metric: `${verifiedRecordsCount} parsed`,
                detail: 'Reading order & marksheet tables',
              },
              {
                stage: '03 · Traditional ML',
                title: 'Category Classifier',
                metric: `${domainCount} active domains`,
                detail: 'RVL-CDIP + TF-IDF ensemble',
              },
              {
                stage: '04 · Structuring',
                title: 'Skill Normalization',
                metric: `${uniqueSkills} unique skills`,
                detail: `${totalDetections} cross-doc detections`,
              },
            ].map((item) => (
              <div
                key={item.stage}
                style={{
                  padding: '12px',
                  borderRadius: '12px',
                  border: '1px solid var(--border)',
                  background: 'var(--surface-2)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '5px',
                }}
              >
                <span style={{ fontFamily: 'var(--font-code)', fontSize: '0.68rem', color: 'var(--primary-hi)', fontWeight: 700 }}>
                  {item.stage}
                </span>
                <span style={{ fontSize: '0.86rem', fontWeight: 600, color: 'var(--text-1)' }}>{item.title}</span>
                <span className="tabular-nums" style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-1)' }}>
                  {item.metric}
                </span>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-3)', lineHeight: 1.35 }}>{item.detail}</span>
              </div>
            ))}
          </div>
        </SectionCard>

        {/* Quick Navigation + AI Career Advice */}
        <SectionCard
          className="ei-col-5"
          title="Quick Navigation"
          subtitle="Jump directly to workspace modules or ask the AI Career Advisor"
          icon={FolderKanban}
        >
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '12px' }}>
            {[
              { label: 'Scan Document', sub: 'OCR & Extract', icon: Upload, to: '/upload' },
              { label: 'Portfolio', sub: `${documentCount} records`, icon: Award, to: '/portfolio' },
              { label: 'Skills Graph', sub: `${uniqueSkills} unique`, icon: Brain, to: '/skills' },
              { label: 'Analytics', sub: `${Math.round(completeness)}% ready`, icon: BarChart3, to: '/analytics' },
            ].map((nav) => {
              const Icon = nav.icon;
              return (
                <Link
                  key={nav.to}
                  to={nav.to}
                  className="ei-card-interactive"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    padding: '10px 12px',
                    borderRadius: '12px',
                    border: '1px solid var(--border)',
                    background: 'var(--surface-2)',
                    textDecoration: 'none',
                  }}
                >
                  <span
                    style={{
                      width: '30px',
                      height: '30px',
                      borderRadius: '8px',
                      background: 'color-mix(in srgb, var(--primary) 14%, transparent)',
                      color: 'var(--primary-hi)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <Icon size={14} />
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-1)' }}>{nav.label}</div>
                    <div style={{ fontSize: '0.71rem', color: 'var(--text-3)' }}>{nav.sub}</div>
                  </div>
                </Link>
              );
            })}
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              padding: '12px 14px',
              borderRadius: '12px',
              border: '1px solid color-mix(in srgb, var(--primary) 30%, var(--border))',
              background: 'color-mix(in srgb, var(--primary) 10%, var(--surface-2))',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
              <Bot size={18} style={{ color: 'var(--primary-hi)', flexShrink: 0 }} />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '0.83rem', fontWeight: 700, color: 'var(--text-1)' }}>Ask AI Career Advisor</div>
                <div style={{ fontSize: '0.73rem', color: 'var(--text-2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  Role readiness, skill gaps & certificate roadmap
                </div>
              </div>
            </div>
            <SpecularButton
              variant="primary"
              size="xs"
              radius={10}
              onClick={() => navigate('/assistant?prompt=Evaluate%20my%20uploaded%20credentials%20for%20SDE%20vs%20AI%2FML%20roles')}
              style={{ flexShrink: 0 }}
            >
              <span>Ask AI</span>
              <ArrowRight size={13} />
            </SpecularButton>
          </div>
        </SectionCard>

        {/* Normalized Skills Strip */}
        <SectionCard
          className="ei-col-12"
          title={`Top Extracted Competencies (${uniqueSkills} unique skills · ${totalDetections} detections)`}
          subtitle="Cross-verified across your academic marksheets, certificates, and resumes"
          icon={Briefcase}
          actions={(
            <Link to="/skills" className="ei-btn-ghost" style={{ height: '32px', padding: '0 10px', fontSize: '0.76rem' }}>
              <span>Explore All {uniqueSkills}</span>
              <ArrowRight size={13} />
            </Link>
          )}
        >
          {topSkills.length > 0 ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {topSkills.map((sk) => (
                <SkillChip
                  key={sk.name}
                  skill={sk}
                  onClick={() => navigate(`/skills?q=${encodeURIComponent(sk.name)}`)}
                />
              ))}
            </div>
          ) : (
            <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-3)' }}>
              Skills are automatically extracted whenever you upload a certificate, marksheet, or resume.
            </p>
          )}
        </SectionCard>
      </section>

      <DocumentViewerSheet
        cert={selectedCert}
        open={Boolean(selectedCert)}
        onOpenChange={(open) => !open && setSelectedCert(null)}
        user={user}
        onDelete={(c) => setDeleteTarget(c)}
        onNavigateInspector={(id) => navigate(`/certificates/${id}`)}
      />

      <DeleteDocumentModal
        open={Boolean(deleteTarget)}
        title={deleteTarget ? cleanDocumentTitle(deleteTarget) : ''}
        loading={deletingDoc}
        onClose={() => !deletingDoc && setDeleteTarget(null)}
        onConfirm={async (cascadeData) => {
          if (!deleteTarget) return;
          setDeletingDoc(true);
          try {
            const res = await api.deleteCertificate(deleteTarget.id, cascadeData);
            toast.success(
              cascadeData
                ? `Removed file & ${res?.removed_skills || 0} linked skill(s)`
                : 'Removed file (extracted skills kept)',
            );
            if (selectedCert?.id === deleteTarget.id) setSelectedCert(null);
            setDeleteTarget(null);
            refetchAll();
          } catch {
            toast.error('Unable to delete document');
          } finally {
            setDeletingDoc(false);
          }
        }}
      />

      <ConfirmPopupModal
        open={cleanupOpen}
        title="Clear Empty & Orphaned Data?"
        description="Removes failed/empty scans, orphaned skills with no backing document, orphaned RAG chunks, and empty chat sessions."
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
                ? `Cleaned ${res.deleted_certificates} empty scan(s) & ${res.deleted_skills} orphaned skill(s)`
                : 'Workspace is already clean',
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
