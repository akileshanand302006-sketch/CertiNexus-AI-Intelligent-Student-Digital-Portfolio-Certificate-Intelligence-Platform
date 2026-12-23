import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import * as Switch from '@radix-ui/react-switch';
import * as Tooltip from '@radix-ui/react-tooltip';
import {
  Award,
  Bot,
  Calendar,
  CheckCircle2,
  Compass,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  Layers,
  Lock,
  Network,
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
import {
  SKILL_CATEGORIES,
  SKILL_CATEGORY_META,
  getCategoryMeta,
} from '../lib/categoryMeta.js';
import PageContainer from '../components/ui-kit/PageContainer.jsx';
import SectionCard from '../components/ui-kit/SectionCard.jsx';
import StatCard from '../components/ui-kit/StatCard.jsx';
import SegmentedTabs from '../components/ui-kit/SegmentedTabs.jsx';
import FilterBar from '../components/ui-kit/FilterBar.jsx';
import {
  IdentityConsistencyPanel,
  ProvenanceSharingPrivacyPanel,
  ReviewQueuePanel,
} from '../components/portfolio/PortfolioIntelligencePanels.jsx';
import { CategoryBadge, CategoryIcon } from '../components/ui-kit/CategoryBadge.jsx';
import { ConfidenceMeter } from '../components/ui-kit/AiIndicators.jsx';
import { SkillChip } from '../components/ui-kit/SkillEvidence.jsx';
import DocumentViewerSheet from '../components/ui-kit/DocumentViewerSheet.jsx';
import CredentialHoloCard from '../components/portfolio/CredentialHoloCard.jsx';
import { CircularText, GlareHover } from '../components/reactbits/SurfaceEffects.jsx';
import { GradientText } from '../components/reactbits/ShinyGradientText.jsx';
import GlassSurface from '../components/common/GlassSurface.jsx';
import BorderGlow from '../components/common/BorderGlow.jsx';
import SpotlightCard from '../components/common/SpotlightCard.jsx';
import SpecularButton from '../components/common/SpecularButton.jsx';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/ui/StateViews.jsx';
import { ConfirmPopupModal, DeleteDocumentModal } from '../components/ui/DeleteDocumentModal.jsx';

const HOLO_PRESETS = ['bursts', 'stars', 'shards', 'cosmos', 'rainbow', 'swirl', 'glitter', 'gold'];

export default function Portfolio() {
  const { user } = useAuth();
  const { isDark } = useTheme() ?? { isDark: false };
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const {
    uniqueSkills,
    totalDetections,
    verifiedSkillsCount,
    skillsList,
    byCategory,
    certificates,
    documentCount,
    completeness,
    analytics,
    portfolio,
    isLoading,
    isError,
    error,
    refetchAll,
  } = useSkillStats();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState(searchParams.get('category') || 'All');
  const [sortBy, setSortBy] = useState('recent');
  const [viewMode, setViewMode] = useState('grid');
  const [selectedCert, setSelectedCert] = useState(null);
  const [showAllSkills, setShowAllSkills] = useState(false);
  const [isPublic, setIsPublic] = useState(false);
  const [togglingVisibility, setTogglingVisibility] = useState(false);
  const [holoPreset, setHoloPreset] = useState('shards');
  const [vaultMode, setVaultMode] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deletingDoc, setDeletingDoc] = useState(false);
  const [deleteSkillTarget, setDeleteSkillTarget] = useState(null);
  const [deletingSkill, setDeletingSkill] = useState(false);
  const [cleanupModalOpen, setCleanupModalOpen] = useState(false);
  const [cleaningEmpty, setCleaningEmpty] = useState(false);
  const [portfolioTab, setPortfolioTab] = useState('records');
  const reviewNeededCount = useMemo(
    () => (certificates || []).filter((c) => !c.is_reviewed && (c.status === 'review_required' || (c.ai_confidence || 0) < 0.7)).length,
    [certificates],
  );

  const portfolioReadable = useMemo(
    () => ({
      module: 'portfolio',
      label: 'Digital Portfolio',
      selected_document_id: selectedCert?.id || '',
      portfolio_section: portfolioTab,
      filters: { category: selectedCategory },
    }),
    [selectedCert?.id, portfolioTab, selectedCategory],
  );
  useWorkspaceReadable('activeModule', portfolioReadable);

  useEffect(() => {
    const pub = portfolio?.user?.portfolio_public ?? portfolio?.portfolio_public ?? portfolio?.is_public;
    if (typeof pub === 'boolean') {
      setIsPublic(pub);
    }
  }, [portfolio]);

  useEffect(() => {
    const cat = searchParams.get('category');
    if (cat) setSelectedCategory(cat);
  }, [searchParams]);

  const categoryCounts = useMemo(() => {
    const map = new Map();
    certificates.forEach((cert) => {
      const meta = getCategoryMeta(cert.category, cert.document_type);
      map.set(meta.label, (map.get(meta.label) || 0) + 1);
    });
    return map;
  }, [certificates]);

  const categoryTabs = useMemo(() => [
    { id: 'All', label: 'All', count: certificates.length },
    ...Array.from(categoryCounts.entries()).map(([label, count]) => ({
      id: label,
      label,
      icon: getCategoryMeta(label).icon,
      count,
    })),
  ], [categoryCounts, certificates.length]);

  const filteredCerts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = certificates.filter((cert) => {
      const meta = getCategoryMeta(cert.category, cert.document_type);
      if (selectedCategory !== 'All' && meta.label !== selectedCategory) return false;
      if (q) {
        const title = cleanDocumentTitle(cert).toLowerCase();
        const org = (cert.organization || '').toLowerCase();
        if (!title.includes(q) && !org.includes(q) && !meta.label.toLowerCase().includes(q)) {
          return false;
        }
      }
      return true;
    });

    if (sortBy === 'confidence') {
      list = [...list].sort((a, b) => (b.ai_confidence || 0) - (a.ai_confidence || 0));
    } else if (sortBy === 'alpha') {
      list = [...list].sort((a, b) => cleanDocumentTitle(a).localeCompare(cleanDocumentTitle(b)));
    }
    return list;
  }, [certificates, selectedCategory, searchQuery, sortBy]);

  const duplicateTitleCount = useMemo(() => {
    const seen = new Map();
    certificates.forEach((c) => {
      const t = cleanDocumentTitle(c).toLowerCase();
      seen.set(t, (seen.get(t) || 0) + 1);
    });
    return Array.from(seen.values()).filter((n) => n > 1).length;
  }, [certificates]);

  const academicSubjectsCount = analytics?.academic_summary?.total_subjects ?? 0;

  const handleTogglePublic = async (checked) => {
    setTogglingVisibility(true);
    try {
      await api.updatePortfolio({ portfolio_public: checked, is_public: checked });
      setIsPublic(checked);
      toast.success(checked ? 'Portfolio is now live at your public link!' : 'Portfolio set to private');
      refetchAll();
    } catch {
      toast.error('Failed to update portfolio visibility');
    } finally {
      setTogglingVisibility(false);
    }
  };

  const publicUrl = `${window.location.origin}/portfolio/${user?.username || 'student'}`;

  const handleCopyPublicUrl = () => {
    navigator.clipboard.writeText(publicUrl);
    toast.success('Public portfolio link copied');
  };

  const handleDeleteCert = (cert) => {
    setDeleteTarget(cert);
  };

  const confirmDeleteCert = async (cascadeData) => {
    if (!deleteTarget) return;
    setDeletingDoc(true);
    try {
      const res = await api.deleteCertificate(deleteTarget.id, cascadeData);
      toast.success(
        cascadeData
          ? `Removed file & cleaned ${res?.removed_skills || 0} linked skill(s)`
          : 'Document file removed (extracted skills kept)',
      );
      if (selectedCert?.id === deleteTarget.id) setSelectedCert(null);
      setDeleteTarget(null);
      refetchAll();
    } catch {
      toast.error('Unable to delete document');
    } finally {
      setDeletingDoc(false);
    }
  };

  const confirmDeleteSkill = async () => {
    if (!deleteSkillTarget) return;
    setDeletingSkill(true);
    try {
      await api.deleteSkill(deleteSkillTarget.name);
      toast.success(`Removed skill "${deleteSkillTarget.name}"`);
      setDeleteSkillTarget(null);
      refetchAll();
    } catch {
      toast.error('Unable to delete skill');
    } finally {
      setDeletingSkill(false);
    }
  };

  const confirmCleanupEmpty = async () => {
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
          : 'Workspace is already clean — no empty data found',
      );
      setCleanupModalOpen(false);
      refetchAll();
    } catch {
      toast.error('Unable to clean empty data');
    } finally {
      setCleaningEmpty(false);
    }
  };

  const fullName = user?.full_name || user?.username || 'Student Scholar';
  const initials = fullName.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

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
        <ErrorState message={error?.message || 'Unable to load portfolio workspace.'} onRetry={refetchAll} />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      {/* Profile Header Banner */}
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
          padding: '22px 26px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '20px',
          flexWrap: 'wrap',
          width: '100%',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '18px', minWidth: 0, flex: '1 1 320px' }}>
          <div style={{ position: 'relative', width: '76px', height: '76px', flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
            <CircularText
              text="CERTINEXUS • VERIFIED • "
              size={76}
              spinDuration={18}
              style={{ position: 'absolute', inset: 0 }}
            />
            <div
              style={{
                width: '48px',
                height: '48px',
                borderRadius: '999px',
                background: 'linear-gradient(135deg, #2E7D5B, #174D38)',
                color: '#FFFFFF',
                fontFamily: "'Sora', sans-serif",
                fontWeight: 700,
                fontSize: '1rem',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 4px 16px -4px var(--primary-glow)',
              }}
            >
              {initials}
            </div>
          </div>

          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '5px' }}>
              <span className="ei-eyebrow" style={{ margin: 0 }}>
                <span>Verified Digital Portfolio</span>
              </span>
              <span
                style={{
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  padding: '2px 9px',
                  borderRadius: '999px',
                  background: isPublic ? 'rgba(94, 190, 151, 0.16)' : 'rgba(213, 183, 121, 0.16)',
                  color: isPublic ? '#5EBE97' : '#D5B779',
                  border: `1px solid ${isPublic ? 'rgba(94, 190, 151, 0.35)' : 'rgba(213, 183, 121, 0.35)'}`,
                }}
              >
                {isPublic ? 'PUBLIC SHOWCASE LIVE' : 'PRIVATE WORKSPACE'}
              </span>
            </div>
            <h1
              style={{
                fontFamily: "'Sora', sans-serif",
                fontSize: 'clamp(1.4rem, 2.3vw, 1.95rem)',
                fontWeight: 800,
                margin: 0,
                color: 'var(--text-1)',
                overflow: 'visible',
              }}
            >
              <GradientText>{fullName}</GradientText>
            </h1>
            <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: 'var(--text-2)' }}>
              {user?.department || portfolio?.headline || 'Student Scholar'}
              {user?.institution ? ` · ${user.institution}` : ''}
              {' · '}@{user?.username || 'scholar'}
            </p>
            {user?.bio && (
              <p style={{ margin: '6px 0 0', fontSize: '0.8rem', color: 'var(--text-3)', maxWidth: '58ch' }}>
                {user.bio}
              </p>
            )}
          </div>
        </div>

        {/* Actions + Shareable URL Strip */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '9px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '0 12px',
                height: '38px',
                borderRadius: '11px',
                border: `1px solid ${isPublic ? 'rgba(94, 190, 151, 0.45)' : 'var(--border)'}`,
                background: isPublic ? 'rgba(94, 190, 151, 0.12)' : 'var(--surface-1)',
                fontSize: '0.8rem',
                fontWeight: 600,
                color: 'var(--text-1)',
              }}
            >
              {isPublic ? <Globe size={14} style={{ color: '#5EBE97' }} /> : <Lock size={14} style={{ color: '#D5B779' }} />}
              <span>{isPublic ? 'Public' : 'Private'}</span>
              <Switch.Root
                className="uk-switch"
                checked={isPublic}
                disabled={togglingVisibility}
                onCheckedChange={handleTogglePublic}
                aria-label="Toggle public portfolio visibility"
              >
                <Switch.Thumb className="uk-switch__thumb" />
              </Switch.Root>
            </div>

            <Tooltip.Provider delayDuration={180}>
              <Tooltip.Root>
                <Tooltip.Trigger asChild>
                  <button
                    type="button"
                    onClick={handleCopyPublicUrl}
                    aria-label="Copy public portfolio URL"
                    className="ei-btn-ghost"
                    style={{ width: '38px', height: '38px', padding: 0, justifyContent: 'center' }}
                  >
                    <Copy size={15} />
                  </button>
                </Tooltip.Trigger>
                <Tooltip.Portal>
                  <Tooltip.Content className="uk-tooltip-content" sideOffset={6}>
                    Copy Public Portfolio URL
                  </Tooltip.Content>
                </Tooltip.Portal>
              </Tooltip.Root>

              <Tooltip.Root>
                <Tooltip.Trigger asChild>
                  <Link
                    to={`/portfolio/${user?.username || 'student'}`}
                    aria-label="Open public portfolio page"
                    className="ei-btn-soft"
                    style={{ height: '38px', padding: '0 12px', display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem' }}
                  >
                    <ExternalLink size={14} />
                    <span>Open Showcase</span>
                  </Link>
                </Tooltip.Trigger>
                <Tooltip.Portal>
                  <Tooltip.Content className="uk-tooltip-content" sideOffset={6}>
                    {isPublic ? 'Open live public portfolio' : 'Preview (currently Private — enable Public to share)'}
                  </Tooltip.Content>
                </Tooltip.Portal>
              </Tooltip.Root>
            </Tooltip.Provider>

            <SpecularButton
              variant="ghost"
              size="sm"
              radius={11}
              onClick={async () => {
                const id = toast.loading('Downloading portfolio PDF report...');
                try {
                  await api.downloadAuthenticatedFile(
                    api.getPortfolioReportUrl(),
                    `${user?.username || 'student'}_portfolio_report.pdf`,
                  );
                  toast.success('Portfolio PDF downloaded!', { id });
                } catch {
                  toast.error('Failed to download PDF report', { id });
                }
              }}
            >
              <Download size={14} />
              <span>PDF Report</span>
            </SpecularButton>

            <SpecularButton
              variant="primary"
              size="sm"
              radius={11}
              autoAnimate
              onClick={() => navigate('/upload')}
            >
              <Upload size={14} />
              <span>Upload</span>
            </SpecularButton>
          </div>

          <div style={{ fontSize: '0.73rem', color: 'var(--text-3)', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span>Share URL:</span>
            <code style={{ padding: '2px 8px', borderRadius: '6px', background: 'var(--surface-2)', border: '1px solid var(--border)', color: isPublic ? 'var(--primary-hi)' : 'var(--text-2)' }}>
              {publicUrl}
            </code>
          </div>
        </div>
      </section>
      </GlassSurface>
      </BorderGlow>

      {/* Balanced 4-KPI Portfolio Telemetry Strip */}
      <section className="ei-kpi-grid-4">
        <StatCard
          label="Accredited Credentials"
          value={documentCount}
          helper={`${categoryCounts.size} achievement domain(s)`}
          icon={Award}
          iconColor="var(--primary-hi)"
          iconBg="var(--mint-pale)"
          spotlight
        />
        <StatCard
          label="Verified Skills"
          value={verifiedSkillsCount}
          helper={`of ${uniqueSkills} unique skills (${totalDetections} mentions)`}
          icon={Sparkles}
          iconColor="#D5B779"
          iconBg="var(--champagne-soft)"
          spotlight
        />
        <StatCard
          label="Academic Subjects"
          value={academicSubjectsCount}
          helper={academicSubjectsCount > 0 ? 'Extracted from marksheets' : 'Upload marksheet to populate'}
          icon={Compass}
          iconColor="#5CA4E0"
          iconBg="var(--info-soft)"
          spotlight
        />
        <StatCard
          label="Portfolio Completeness"
          value={Math.round(completeness)}
          unit="%"
          progress={completeness}
          helper={completeness >= 85 ? 'Recruiter & placement ready' : 'Add credentials or bio to boost'}
          icon={CheckCircle2}
          iconColor="var(--success)"
          iconBg="var(--mint-pale)"
          spotlight
        />
      </section>

      {/* Portfolio Intelligence Sub-Navigation Tabs */}
      <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
        <SegmentedTabs
          layoutId="portfolioIntelligenceTabs"
          value={portfolioTab}
          onChange={setPortfolioTab}
          tabs={[
            { id: 'records', label: 'Credentials & Holo Vault', count: documentCount },
            { id: 'review', label: 'Review Queue', count: reviewNeededCount },
            { id: 'identity', label: 'Consistency & Duplicates' },
            { id: 'provenance', label: 'Provenance, Sharing & Privacy' },
          ]}
        />
      </div>

      {portfolioTab === 'review' && (
        <ReviewQueuePanel onChanged={refetchAll} />
      )}

      {portfolioTab === 'identity' && (
        <IdentityConsistencyPanel onInspectCert={(id) => navigate(`/certificates/${id}`)} />
      )}

      {portfolioTab === 'provenance' && (
        <ProvenanceSharingPrivacyPanel />
      )}

      {/* Main 12-Col Bento */}
      {portfolioTab === 'records' && (
      <section className="ei-bento-grid">
        {/* Left Column: Accredited Certificates + Timeline & Roadmap (eliminates empty vertical void) */}
        <div className="ei-col-8" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
        <SectionCard
          title={`Accredited Certificates (${documentCount})`}
          subtitle="Click any record to inspect its original preview, extracted fields, or interactive Holo Seal"
          icon={Award}
          style={{ alignSelf: 'stretch' }}
          actions={(
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => setCleanupModalOpen(true)}
                className="ei-btn-ghost"
                style={{ height: '32px', padding: '0 10px', fontSize: '0.75rem', color: 'var(--danger)' }}
                title="Remove empty/failed scans and orphaned skills"
              >
                <Trash2 size={12} />
                <span>Clear Empty</span>
              </button>
              <button
                type="button"
                onClick={() => setVaultMode(!vaultMode)}
                className={vaultMode ? 'ei-btn-soft' : 'ei-btn-ghost'}
                style={{ height: '32px', padding: '0 10px', fontSize: '0.76rem' }}
              >
                <Layers size={13} />
                <span>{vaultMode ? 'Standard View' : 'Holo Vault'}</span>
              </button>
            </div>
          )}
        >
          <FilterBar
            searchValue={searchQuery}
            onSearchChange={setSearchQuery}
            searchPlaceholder="Search certificates, institutions, or document types..."
            tabs={categoryTabs}
            activeTab={selectedCategory}
            onTabChange={setSelectedCategory}
            tabLayoutId="portfolioCategoryTabs"
            sortValue={sortBy}
            sortOptions={[
              { value: 'recent', label: 'Sort: Recent' },
              { value: 'confidence', label: 'Sort: AI Confidence' },
              { value: 'alpha', label: 'Sort: A – Z' },
            ]}
            onSortChange={setSortBy}
            viewMode={vaultMode ? undefined : viewMode}
            onViewModeChange={vaultMode ? undefined : setViewMode}
          />

          {duplicateTitleCount > 0 && (
            <div
              style={{
                marginTop: '12px',
                padding: '8px 12px',
                borderRadius: '10px',
                border: '1px solid color-mix(in srgb, var(--info) 30%, var(--border))',
                background: 'color-mix(in srgb, var(--info) 10%, var(--surface-2))',
                fontSize: '0.76rem',
                color: 'var(--text-2)',
              }}
            >
              Tip: {duplicateTitleCount} credential group{duplicateTitleCount === 1 ? ' shares' : 's share'} identical names — use card preview to compare timestamps or delete older duplicates.
            </div>
          )}

          {vaultMode && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginTop: '14px' }}>
              <span style={{ fontSize: '0.74rem', color: 'var(--text-3)', fontWeight: 600 }}>Foil Preset:</span>
              {HOLO_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setHoloPreset(preset)}
                  className={holoPreset === preset ? 'ei-btn-soft' : 'ei-btn-ghost'}
                  style={{ height: '28px', padding: '0 10px', fontSize: '0.72rem', textTransform: 'capitalize' }}
                >
                  {preset}
                </button>
              ))}
            </div>
          )}

          <div style={{ marginTop: '16px' }}>
            {filteredCerts.length === 0 ? (
              <EmptyState
                icon={FileText}
                title="No matching documents"
                description="Try selecting another category or upload a new certificate or marksheet."
              />
            ) : vaultMode ? (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))',
                  gap: '18px',
                  justifyItems: 'center',
                }}
              >
                {filteredCerts.map((cert) => (
                  <div
                    key={cert.id}
                    style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px', cursor: 'pointer' }}
                    onClick={() => setSelectedCert(cert)}
                  >
                    <CredentialHoloCard
                      cert={cert}
                      fallbackRecipient={fullName}
                      fallbackOrg={user?.institution || 'CertiNexus Accreditation'}
                      preset={holoPreset}
                      width={245}
                      radius={16}
                    />
                  </div>
                ))}
              </div>
            ) : viewMode === 'list' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {filteredCerts.map((cert) => {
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
                        padding: '12px 14px',
                        borderRadius: '12px',
                        border: '1px solid var(--border)',
                        background: 'var(--surface-2)',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: 1 }}>
                        <CategoryIcon category={cert.category} documentType={cert.document_type} />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--text-1)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {title}
                          </div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-3)', marginTop: '2px' }}>
                            {cert.organization || cert.original_filename || 'Verified Record'}
                          </div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexShrink: 0 }}>
                        <CategoryBadge category={cert.category} documentType={cert.document_type} />
                        {cert.ai_confidence != null && (
                          <div style={{ width: '92px' }}>
                            <ConfidenceMeter confidence={cert.ai_confidence} />
                          </div>
                        )}
                        <Eye size={15} style={{ color: 'var(--text-3)' }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
                  gap: '14px',
                }}
              >
                {filteredCerts.map((cert) => {
                  const title = cleanDocumentTitle(cert);
                  const skills = (cert.extracted_skills || cert.skills || []).slice(0, 3);
                  return (
                    <GlareHover key={cert.id} glareOpacity={0.14} borderRadius="14px">
                      <SpotlightCard
                        shape="beam"
                        spotlightSize={210}
                        intensity={0.16}
                        borderGlow={0.6}
                        proximity={70}
                        flare
                        onClick={() => setSelectedCert(cert)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => e.key === 'Enter' && setSelectedCert(cert)}
                        style={{
                          padding: '15px',
                          borderRadius: '14px',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between',
                          gap: '12px',
                          minHeight: '176px',
                          cursor: 'pointer',
                        }}
                      >
                        <div>
                          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '8px', marginBottom: '10px' }}>
                            <CategoryBadge category={cert.category} documentType={cert.document_type} />
                            <div style={{ display: 'flex', gap: '4px' }} onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                aria-label="Preview document"
                                title="Preview document"
                                onClick={() => setSelectedCert(cert)}
                                style={{
                                  width: '28px',
                                  height: '28px',
                                  borderRadius: '8px',
                                  border: '1px solid var(--border)',
                                  background: 'var(--surface-1)',
                                  color: 'var(--text-2)',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                              >
                                <Eye size={13} />
                              </button>
                              <button
                                type="button"
                                aria-label="Delete document"
                                title="Delete document"
                                onClick={() => handleDeleteCert(cert)}
                                style={{
                                  width: '28px',
                                  height: '28px',
                                  borderRadius: '8px',
                                  border: '1px solid var(--border)',
                                  background: 'var(--surface-1)',
                                  color: 'var(--danger)',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </div>

                          <h3
                            style={{
                              fontFamily: "'Sora', sans-serif",
                              fontSize: '0.94rem',
                              fontWeight: 600,
                              color: 'var(--text-1)',
                              margin: 0,
                              lineHeight: 1.35,
                            }}
                          >
                            {title}
                          </h3>
                          <p style={{ margin: '4px 0 0', fontSize: '0.76rem', color: 'var(--text-3)' }}>
                            {cert.organization || cert.original_filename || 'Verified Credential'}
                          </p>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                          {skills.length > 0 && (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                              {skills.map((s, idx) => {
                                const name = typeof s === 'string' ? s : s.name;
                                return (
                                  <span
                                    key={`${name}-${idx}`}
                                    style={{
                                      fontSize: '0.68rem',
                                      padding: '2px 7px',
                                      borderRadius: '6px',
                                      border: '1px solid var(--border)',
                                      background: 'var(--surface-1)',
                                      color: 'var(--text-2)',
                                    }}
                                  >
                                    {name}
                                  </span>
                                );
                              })}
                            </div>
                          )}
                          {cert.ai_confidence != null && (
                            <ConfidenceMeter confidence={cert.ai_confidence} />
                          )}
                        </div>
                      </SpotlightCard>
                    </GlareHover>
                  );
                })}
              </div>
            )}
          </div>
        </SectionCard>

        {/* Secondary Left-Column Card: Achievement Timeline & Portfolio Completion Roadmap */}
        <SectionCard
          title="Credential Timeline & Next Milestones"
          subtitle="Chronological log of uploaded records & high-impact improvements"
          icon={Calendar}
        >
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ fontSize: '0.73rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--primary-hi)' }}>
                Recent Timeline
              </div>
              {certificates.slice(0, 4).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedCert(c)}
                  style={{
                    textAlign: 'left',
                    padding: '9px 11px',
                    borderRadius: '10px',
                    border: '1px solid var(--border)',
                    background: 'var(--surface-2)',
                    cursor: 'pointer',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '10px',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-1)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {cleanDocumentTitle(c)}
                    </div>
                    <div style={{ fontSize: '0.71rem', color: 'var(--text-3)' }}>
                      {c.organization || c.category || 'Document'}
                    </div>
                  </div>
                  <span style={{ fontSize: '0.69rem', fontFamily: 'var(--font-code)', color: 'var(--gold)', flexShrink: 0 }}>
                    {c.issue_date && c.issue_date !== 'Not specified' ? c.issue_date : 'Recorded'}
                  </span>
                </button>
              ))}
              {certificates.length === 0 && (
                <div style={{ fontSize: '0.8rem', color: 'var(--text-3)' }}>Upload your first certificate or marksheet to start your timeline.</div>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ fontSize: '0.73rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#D5B779' }}>
                Strength Checklist
              </div>
              {[
                { label: 'Academic Marksheets Indexed', done: certificates.some((c) => (c.document_type || '').toLowerCase() === 'marksheet') },
                { label: '3+ Verified Technical Skills', done: uniqueSkills >= 3 },
                { label: '5+ Accredited Credentials Uploaded', done: documentCount >= 5 },
                { label: 'Public Showcase Active for Recruiters', done: isPublic },
              ].map((step) => (
                <div
                  key={step.label}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '8px 11px',
                    borderRadius: '10px',
                    border: '1px solid var(--border)',
                    background: 'var(--surface-2)',
                    fontSize: '0.78rem',
                    color: step.done ? 'var(--text-1)' : 'var(--text-2)',
                  }}
                >
                  <CheckCircle2 size={14} style={{ color: step.done ? '#5EBE97' : 'var(--text-3)', flexShrink: 0 }} />
                  <span>{step.label}</span>
                </div>
              ))}
            </div>
          </div>
        </SectionCard>
        </div>

        {/* Right Sidebar: Grouped Skills + Ask AI */}
        <div className="ei-col-4" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <SectionCard
            title={`Verified Competencies (${uniqueSkills})`}
            subtitle={`${verifiedSkillsCount} credential-backed · ${totalDetections} total detections`}
            icon={Sparkles}
            actions={(
              <Link to="/skills" className="ei-btn-ghost" style={{ height: '30px', padding: '0 9px', fontSize: '0.72rem' }}>
                <Network size={12} />
                <span>Explore Graph</span>
              </Link>
            )}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {SKILL_CATEGORIES.map((cat) => {
                const bucket = byCategory[cat];
                const items = Array.isArray(bucket) ? bucket : (bucket?.skills || []);
                if (items.length === 0) return null;
                const visible = showAllSkills ? items : items.slice(0, 6);
                const meta = SKILL_CATEGORY_META[cat];
                return (
                  <div key={cat} style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: meta.color }}>
                      {meta.shortLabel} ({items.length})
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                      {visible.map((sk) => (
                        <div key={sk.name} style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                          <SkillChip
                            skill={sk}
                            compact
                            onClick={() => navigate(`/skills?q=${encodeURIComponent(sk.name)}`)}
                          />
                          <button
                            type="button"
                            onClick={() => setDeleteSkillTarget(sk)}
                            title={`Delete skill "${sk.name}"`}
                            aria-label={`Delete skill ${sk.name}`}
                            style={{
                              width: '22px',
                              height: '22px',
                              borderRadius: '999px',
                              border: '1px solid var(--border)',
                              background: 'var(--surface-2)',
                              color: 'var(--text-3)',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              cursor: 'pointer',
                            }}
                          >
                            <Trash2 size={11} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}

              {skillsList.length > 18 && (
                <button
                  type="button"
                  onClick={() => setShowAllSkills(!showAllSkills)}
                  className="ei-btn-ghost"
                  style={{ width: '100%', justifyContent: 'center', height: '34px', fontSize: '0.78rem' }}
                >
                  {showAllSkills ? 'Show fewer skills' : `Show all ${uniqueSkills} skills`}
                </button>
              )}
            </div>
          </SectionCard>

          <SectionCard
            title="Ask AI Assistant"
            subtitle="Generate portfolio insights from your uploaded documents"
            icon={Bot}
            variant="highlight"
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {[
                'Summarize my strengths for SDE internships',
                'Which certificates should I add next?',
                'Compare my resume skills vs verified certificates',
              ].map((promptText) => (
                <Link
                  key={promptText}
                  to={`/assistant?prompt=${encodeURIComponent(promptText)}`}
                  className="ei-card-interactive"
                  style={{
                    padding: '9px 12px',
                    borderRadius: '10px',
                    border: '1px solid var(--border)',
                    background: 'var(--surface-1)',
                    color: 'var(--text-1)',
                    fontSize: '0.78rem',
                    fontWeight: 500,
                    textDecoration: 'none',
                  }}
                >
                  “{promptText}”
                </Link>
              ))}
              <SpecularButton
                variant="primary"
                size="sm"
                radius={11}
                autoAnimate
                onClick={() => navigate('/assistant')}
                style={{ justifyContent: 'center', marginTop: '4px', width: '100%' }}
              >
                <Bot size={15} />
                <span>Launch AI Assistant</span>
              </SpecularButton>
            </div>
          </SectionCard>
        </div>
      </section>
      )}

      <DocumentViewerSheet
        cert={selectedCert}
        open={Boolean(selectedCert)}
        onOpenChange={(open) => !open && setSelectedCert(null)}
        user={user}
        holoPreset={holoPreset}
        onDelete={handleDeleteCert}
        onNavigateInspector={(id) => navigate(`/certificates/${id}`)}
      />

      <DeleteDocumentModal
        open={Boolean(deleteTarget)}
        title={deleteTarget ? cleanDocumentTitle(deleteTarget) : ''}
        loading={deletingDoc}
        onClose={() => !deletingDoc && setDeleteTarget(null)}
        onConfirm={confirmDeleteCert}
      />

      <ConfirmPopupModal
        open={Boolean(deleteSkillTarget)}
        title="Delete Extracted Skill?"
        description={
          deleteSkillTarget
            ? `Remove "${deleteSkillTarget.name}" from your Skills, Portfolio, Analytics, and linked certificates?`
            : ''
        }
        confirmLabel="Delete Skill"
        loading={deletingSkill}
        onClose={() => !deletingSkill && setDeleteSkillTarget(null)}
        onConfirm={confirmDeleteSkill}
      />

      <ConfirmPopupModal
        open={cleanupModalOpen}
        title="Clear Empty & Orphaned Data?"
        description="This removes failed/empty document scans, orphaned vector chunks, empty AI chat threads, and skills no longer backed by any certificate."
        confirmLabel="Clear Empty Data"
        tone="warn"
        loading={cleaningEmpty}
        onClose={() => !cleaningEmpty && setCleanupModalOpen(false)}
        onConfirm={confirmCleanupEmpty}
      />
    </PageContainer>
  );
}
