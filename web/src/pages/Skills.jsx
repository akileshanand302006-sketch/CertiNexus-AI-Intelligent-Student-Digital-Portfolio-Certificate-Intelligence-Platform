import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  Cpu,
  IdCard,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { cleanDocumentTitle, useSkillStats } from '../hooks/useSkillStats.js';
import { useWorkspaceReadable } from '../components/chat/workspaceContext.jsx';
import {
  SKILL_CATEGORIES,
  SKILL_CATEGORY_META,
} from '../lib/categoryMeta.js';
import PageContainer from '../components/ui-kit/PageContainer.jsx';
import PageHeader from '../components/ui-kit/PageHeader.jsx';
import SectionCard from '../components/ui-kit/SectionCard.jsx';
import StatCard from '../components/ui-kit/StatCard.jsx';
import FilterBar, { DocumentCombobox } from '../components/ui-kit/FilterBar.jsx';
import { EvidenceStack, SkillChip } from '../components/ui-kit/SkillEvidence.jsx';
import DocumentViewerSheet from '../components/ui-kit/DocumentViewerSheet.jsx';
import DataTable from '../components/ui/DataTable.jsx';
import SpotlightCard from '../components/common/SpotlightCard.jsx';
import SpecularButton from '../components/common/SpecularButton.jsx';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/ui/StateViews.jsx';
import { ConfirmPopupModal, DeleteDocumentModal } from '../components/ui/DeleteDocumentModal.jsx';

export default function Skills() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const {
    uniqueSkills,
    totalDetections,
    verifiedSkillsCount,
    mentionedOnlyCount,
    skillsList,
    byDocumentList = [],
    certificates,
    documentCount,
    isLoading,
    isError,
    error,
    refetchAll,
  } = useSkillStats();

  const [searchQuery, setSearchQuery] = useState(searchParams.get('q') || '');
  const [activeCategory, setActiveCategory] = useState('All');
  const [selectedDocIds, setSelectedDocIds] = useState([]);
  const [sortBy, setSortBy] = useState('frequency');
  const [viewMode, setViewMode] = useState('grid');
  const [viewerCert, setViewerCert] = useState(null);
  const [deleteSkillTarget, setDeleteSkillTarget] = useState(null);
  const [deletingSkill, setDeletingSkill] = useState(false);

  const skillsReadable = useMemo(
    () => ({
      module: 'skills',
      label: 'Skills Intelligence',
      filters: { category: activeCategory, sortBy, uniqueSkills },
    }),
    [activeCategory, sortBy, uniqueSkills],
  );
  useWorkspaceReadable('activeModule', skillsReadable);
  const [cleanupOpen, setCleanupOpen] = useState(false);
  const [cleaningEmpty, setCleaningEmpty] = useState(false);
  const [deleteDocTarget, setDeleteDocTarget] = useState(null);
  const [deletingDoc, setDeletingDoc] = useState(false);
  const [skillGraph, setSkillGraph] = useState(null);
  const [selectedCompetencyTier, setSelectedCompetencyTier] = useState('All');

  useEffect(() => {
    let active = true;
    api.getPortfolioSkillGraph()
      .then((res) => { if (active) setSkillGraph(res); })
      .catch(() => {});
    return () => { active = false; };
  }, [uniqueSkills, documentCount]);

  const competencyMap = useMemo(() => {
    const m = {};
    (skillGraph?.skills || []).forEach((item) => {
      if (item?.skill) m[item.skill.toLowerCase()] = item;
    });
    return m;
  }, [skillGraph]);

  useEffect(() => {
    const q = searchParams.get('q');
    if (q !== null) setSearchQuery(q);
  }, [searchParams]);

  const docScopedSkills = useMemo(() => {
    if (selectedDocIds.length === 0) return skillsList;
    const idSet = new Set(selectedDocIds);
    return skillsList.filter((sk) => sk.sources.some((src) => idSet.has(src.id)));
  }, [skillsList, selectedDocIds]);

  const categoryCounts = useMemo(() => {
    const counts = { All: docScopedSkills.length };
    SKILL_CATEGORIES.forEach((cat) => { counts[cat] = 0; });
    docScopedSkills.forEach((sk) => {
      counts[sk.category] = (counts[sk.category] || 0) + 1;
    });
    return counts;
  }, [docScopedSkills]);

  const filteredSkills = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = docScopedSkills.filter((sk) => {
      if (activeCategory !== 'All' && sk.category !== activeCategory) return false;
      if (selectedCompetencyTier !== 'All') {
        const tier = competencyMap[sk.name.toLowerCase()]?.competency_level || (sk.isVerified ? 'Learned' : 'Mentioned');
        if (tier !== selectedCompetencyTier) return false;
      }
      if (q) {
        const matchesName = sk.name.toLowerCase().includes(q);
        const matchesDoc = sk.sources.some((src) => src.title.toLowerCase().includes(q));
        if (!matchesName && !matchesDoc) return false;
      }
      return true;
    });

    if (sortBy === 'alpha') {
      list = [...list].sort((a, b) => a.name.localeCompare(b.name));
    } else if (sortBy === 'verified') {
      list = [...list].sort((a, b) => (Number(b.verified) - Number(a.verified)) || (b.totalDetections - a.totalDetections));
    } else {
      list = [...list].sort((a, b) => (b.totalDetections - a.totalDetections) || a.name.localeCompare(b.name));
    }
    return list;
  }, [docScopedSkills, activeCategory, searchQuery, sortBy]);

  const selectedIdentityOnly = useMemo(() => {
    if (selectedDocIds.length === 0 || filteredSkills.length > 0) return false;
    return selectedDocIds.every((id) => {
      const doc = byDocumentList.find((d) => d.id === id);
      const docType = (doc?.docType || '').toLowerCase();
      return ['aadhaar', 'pan', 'voter_id', 'voter', 'driving_licence', 'vehicle_rc', 'passbook', 'patta'].includes(docType);
    });
  }, [selectedDocIds, filteredSkills.length, byDocumentList]);

  const verifiedRatio = uniqueSkills > 0 ? Math.round((verifiedSkillsCount / uniqueSkills) * 100) : 0;

  const tabs = useMemo(() => [
    { id: 'All', label: 'All Skills', count: categoryCounts.All },
    ...SKILL_CATEGORIES.map((cat) => ({
      id: cat,
      label: SKILL_CATEGORY_META[cat].shortLabel,
      icon: SKILL_CATEGORY_META[cat].icon,
      count: categoryCounts[cat] || 0,
    })),
  ], [categoryCounts]);

  const activeChips = useMemo(() => {
    const chips = [];
    if (searchQuery) {
      chips.push({
        key: 'q',
        label: `Search: "${searchQuery}"`,
        onRemove: () => {
          setSearchQuery('');
          if (searchParams.has('q')) {
            const next = new URLSearchParams(searchParams);
            next.delete('q');
            setSearchParams(next);
          }
        },
      });
    }
    if (activeCategory !== 'All') {
      chips.push({
        key: 'cat',
        label: activeCategory,
        onRemove: () => setActiveCategory('All'),
      });
    }
    selectedDocIds.forEach((docId) => {
      const doc = byDocumentList.find((d) => d.id === docId);
      if (doc) {
        chips.push({
          key: `doc-${docId}`,
          label: doc.title,
          onRemove: () => setSelectedDocIds((prev) => prev.filter((id) => id !== docId)),
        });
      }
    });
    return chips;
  }, [searchQuery, activeCategory, selectedDocIds, byDocumentList, searchParams, setSearchParams]);

  const handleOpenDocument = (src) => {
    const found = certificates.find((c) => c.id === src.id);
    if (found) setViewerCert(found);
  };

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
        <ErrorState message={error?.message || 'Unable to load extracted skills.'} onRetry={refetchAll} />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <PageHeader
        eyebrow="ENTITY EXTRACTION & SKILL GRAPH"
        eyebrowIcon={Cpu}
        title="Skills & Competencies Intelligence"
        subtitle={`Showing ${filteredSkills.length} of ${uniqueSkills} unique skills (${totalDetections} total detections) extracted across ${documentCount} documents.`}
        actions={(
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => setCleanupOpen(true)}
              className="ei-btn-ghost"
              style={{ height: '36px', padding: '0 12px', fontSize: '0.8rem', color: 'var(--danger)' }}
              title="Remove orphaned skills and empty records"
            >
              <Trash2 size={14} />
              <span>Clear Empty Data</span>
            </button>
            <SpecularButton variant="primary" size="sm" radius={12} autoAnimate onClick={() => navigate('/upload')}>
              <Upload size={15} />
              <span>Upload Document</span>
            </SpecularButton>
          </div>
        )}
      />

      {/* 5-Category Clickable Summary Strip */}
      <section className="ei-kpi-grid-5" aria-label="Skill category breakdown">
        {SKILL_CATEGORIES.map((cat) => {
          const meta = SKILL_CATEGORY_META[cat];
          const count = skillsList.filter((s) => s.category === cat).length;
          const active = activeCategory === cat;
          return (
            <StatCard
              key={cat}
              label={meta.shortLabel}
              value={count}
              helper={`${uniqueSkills > 0 ? Math.round((count / uniqueSkills) * 100) : 0}% of skills`}
              icon={meta.icon}
              iconColor={meta.color}
              active={active}
              onClick={() => setActiveCategory(active ? 'All' : cat)}
            />
          );
        })}
      </section>

      {/* 5-Tier Competency Evidence Distribution */}
      <SectionCard
        title="5-Tier Competency Evidence Graph"
        subtitle="Traceable evidence strength from resume claim (Mentioned) up to audited credentials (Endorsed)"
        icon={Cpu}
        actions={selectedCompetencyTier !== 'All' ? (
          <button
            type="button"
            onClick={() => setSelectedCompetencyTier('All')}
            className="ei-btn-ghost"
            style={{ height: 28, padding: '0 10px', fontSize: '0.72rem' }}
          >
            Clear Tier Filter ({selectedCompetencyTier})
          </button>
        ) : null}
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px' }}>
          {[
            { id: 'Mentioned', desc: 'Resume / CV claim only', color: '#94a3b8' },
            { id: 'Learned', desc: 'Course / Training cert', color: '#477EAA' },
            { id: 'Demonstrated', desc: 'Internship / Hackathon / Project', color: '#2E7D5B' },
            { id: 'Assessed', desc: 'University Marksheet / Exam', color: '#D5B779' },
            { id: 'Endorsed', desc: 'Instructor / Mentor verified', color: '#10b981' },
          ].map((tier) => {
            const count = skillGraph?.summary?.competency_tiers?.[tier.id] ?? 0;
            const isSelected = selectedCompetencyTier === tier.id;
            return (
              <button
                key={tier.id}
                type="button"
                onClick={() => setSelectedCompetencyTier(isSelected ? 'All' : tier.id)}
                style={{
                  textAlign: 'left',
                  padding: '10px 12px',
                  borderRadius: '12px',
                  border: isSelected ? `1.5px solid ${tier.color}` : '1px solid var(--border)',
                  background: isSelected ? `color-mix(in srgb, ${tier.color} 14%, var(--surface-2))` : 'var(--surface-2)',
                  cursor: 'pointer',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-1)' }}>{tier.id}</span>
                  <span style={{ fontFamily: 'var(--font-code)', fontSize: '0.9rem', fontWeight: 700, color: tier.color }}>{count}</span>
                </div>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-3)', marginTop: 3 }}>{tier.desc}</div>
              </button>
            );
          })}
        </div>
      </SectionCard>

      {/* Evidence Ratio Bar */}
      <SectionCard
        title="Credential Evidence Coverage"
        subtitle={`${verifiedSkillsCount} skills verified in academic records/certificates · ${mentionedOnlyCount} mentioned only in resumes`}
        icon={CheckCircle2}
        actions={(
          <span className="tabular-nums" style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--primary-hi)' }}>
            {verifiedRatio}% Verified
          </span>
        )}
      >
        <div
          style={{
            height: '8px',
            borderRadius: '999px',
            background: 'color-mix(in srgb, var(--warn) 32%, transparent)',
            overflow: 'hidden',
            display: 'flex',
          }}
        >
          <div
            style={{
              width: `${verifiedRatio}%`,
              height: '100%',
              background: 'linear-gradient(90deg, var(--primary), var(--primary-hi))',
              transition: 'width 0.35s var(--ease-out)',
            }}
          />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '8px', fontSize: '0.74rem', color: 'var(--text-3)' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ width: '8px', height: '8px', borderRadius: '999px', background: 'var(--primary-hi)' }} />
            Verified in Accredited Records ({verifiedSkillsCount})
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ width: '8px', height: '8px', borderRadius: '999px', background: 'var(--warn)' }} />
            Mentioned Only in Resumes ({mentionedOnlyCount})
          </span>
        </div>
      </SectionCard>

      {/* Filters & Document Combobox */}
      <SectionCard
        title="Competency Explorer"
        subtitle="Filter by source document or domain; click any linked document pill to preview its evidence"
        icon={Sparkles}
      >
        <FilterBar
          searchValue={searchQuery}
          onSearchChange={setSearchQuery}
          searchPlaceholder="Search detected skills or document names..."
          enableShortcut
          tabs={tabs}
          activeTab={activeCategory}
          onTabChange={setActiveCategory}
          tabLayoutId="skillsCategoryTabs"
          sortValue={sortBy}
          sortOptions={[
            { value: 'frequency', label: 'Sort: Most Detected' },
            { value: 'verified', label: 'Sort: Verified First' },
            { value: 'alpha', label: 'Sort: A – Z' },
          ]}
          onSortChange={setSortBy}
          viewMode={viewMode}
          onViewModeChange={setViewMode}
          rightSlot={(
            <DocumentCombobox
              documents={byDocumentList}
              selectedIds={selectedDocIds}
              onChange={setSelectedDocIds}
              totalUniqueSkills={uniqueSkills}
            />
          )}
          activeChips={activeChips}
          onClearAll={() => {
            setSearchQuery('');
            setActiveCategory('All');
            setSelectedDocIds([]);
          }}
        />

        <div style={{ marginTop: '18px' }}>
          {filteredSkills.length === 0 ? (
            selectedIdentityOnly ? (
              <div
                style={{
                  padding: '28px 20px',
                  borderRadius: '14px',
                  border: '1px dashed var(--border-strong)',
                  background: 'var(--surface-2)',
                  textAlign: 'center',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '10px',
                }}
              >
                <IdCard size={34} style={{ color: 'var(--info)' }} />
                <div style={{ fontSize: '0.96rem', fontWeight: 700, color: 'var(--text-1)' }}>
                  Government / Identity Documents Do Not Extract Technical Skills
                </div>
                <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-2)', maxWidth: '52ch' }}>
                  Identity records are parsed for PII-masked verification fields (name, DOB, masked ID) rather than competency graphs.
                </p>
                <button type="button" onClick={() => setSelectedDocIds([])} className="ei-btn-soft">
                  Show All Documents
                </button>
              </div>
            ) : (
              <EmptyState
                icon={ShieldAlert}
                title="No matching skills found"
                description="Try clearing your search query or selecting a broader category filter."
              />
            )
          ) : viewMode === 'table' ? (
            <DataTable
              columns={[
                {
                  key: 'name',
                  label: 'Skill',
                  render: (row) => <SkillChip skill={row} compact />,
                },
                {
                  key: 'category',
                  label: 'Domain',
                  render: (row) => (
                    <span style={{ fontSize: '0.78rem', color: 'var(--text-2)' }}>{row.category}</span>
                  ),
                },
                {
                  key: 'verified',
                  label: 'Evidence',
                  render: (row) => (
                    <span
                      style={{
                        fontSize: '0.74rem',
                        fontWeight: 600,
                        color: row.verified ? 'var(--primary-hi)' : 'var(--warn)',
                      }}
                    >
                      {row.verified ? 'Verified' : 'Mentioned only'}
                    </span>
                  ),
                },
                {
                  key: 'totalDetections',
                  label: 'Detections',
                  render: (row) => <span className="tabular-nums">{row.totalDetections}</span>,
                },
                {
                  key: 'sources',
                  label: 'Source Documents',
                  render: (row) => <EvidenceStack sources={row.sources} onSelectDocument={handleOpenDocument} />,
                },
                {
                  key: 'actions',
                  label: 'Actions',
                  render: (row) => (
                    <button
                      type="button"
                      onClick={() => setDeleteSkillTarget(row)}
                      title={`Delete skill "${row.name}"`}
                      aria-label={`Delete skill ${row.name}`}
                      style={{
                        width: '28px',
                        height: '28px',
                        borderRadius: '8px',
                        border: '1px solid var(--border)',
                        background: 'var(--surface-2)',
                        color: 'var(--danger)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  ),
                },
              ]}
              rows={filteredSkills}
              pageSize={15}
            />
          ) : (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))',
                gap: '14px',
              }}
            >
              {filteredSkills.map((sk) => {
                const catMeta = SKILL_CATEGORY_META[sk.category];
                return (
                  <SpotlightCard
                    key={sk.name}
                    shape="circle"
                    spotlightSize={200}
                    intensity={0.16}
                    borderGlow={0.6}
                    proximity={70}
                    flare
                    style={{
                      padding: '15px',
                      borderRadius: '14px',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: '12px',
                      minWidth: 0,
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '8px' }}>
                        <SkillChip skill={sk} />
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span
                            style={{
                              fontSize: '0.7rem',
                              fontWeight: 700,
                              padding: '3px 8px',
                              borderRadius: '999px',
                              background: sk.verified
                                ? 'color-mix(in srgb, var(--primary) 15%, transparent)'
                                : 'color-mix(in srgb, var(--warn) 16%, transparent)',
                              color: sk.verified ? 'var(--primary-hi)' : 'var(--warn)',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {sk.verified ? `${sk.totalDetections}× Verified` : `${sk.totalDetections}× Mentioned`}
                          </span>
                          <button
                            type="button"
                            onClick={() => setDeleteSkillTarget(sk)}
                            title={`Delete skill "${sk.name}"`}
                            aria-label={`Delete skill ${sk.name}`}
                            style={{
                              width: '26px',
                              height: '26px',
                              borderRadius: '8px',
                              border: '1px solid var(--border)',
                              background: 'var(--surface-2)',
                              color: 'var(--danger)',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              cursor: 'pointer',
                            }}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                      <div style={{ marginTop: '7px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.74rem', color: catMeta?.color || 'var(--text-3)', fontWeight: 600 }}>
                        <span>{sk.category}</span>
                        <span style={{ fontSize: '0.68rem', padding: '1px 7px', borderRadius: 999, background: 'var(--surface-2)', border: '1px solid var(--border)', color: 'var(--text-2)' }}>
                          {competencyMap[sk.name.toLowerCase()]?.competency_level || (sk.isVerified ? 'Learned' : 'Mentioned')}
                        </span>
                      </div>
                    </div>

                    <div style={{ borderTop: '1px solid var(--border)', paddingTop: '10px' }}>
                      <div style={{ fontSize: '0.67rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-3)', marginBottom: '6px' }}>
                        Detected In ({sk.sources.length} {sk.sources.length === 1 ? 'document' : 'documents'})
                      </div>
                      <EvidenceStack sources={sk.sources} onSelectDocument={handleOpenDocument} maxVisible={3} />
                    </div>
                  </SpotlightCard>
                );
              })}
            </div>
          )}
        </div>
      </SectionCard>

      <DocumentViewerSheet
        cert={viewerCert}
        open={Boolean(viewerCert)}
        onOpenChange={(open) => !open && setViewerCert(null)}
        user={user}
        onDelete={(c) => setDeleteDocTarget(c)}
        onNavigateInspector={(id) => navigate(`/certificates/${id}`)}
      />

      <ConfirmPopupModal
        open={Boolean(deleteSkillTarget)}
        title="Delete Extracted Skill?"
        description={
          deleteSkillTarget
            ? `Remove "${deleteSkillTarget.name}" permanently from Skills, Portfolio, Analytics, and all source certificates?`
            : ''
        }
        confirmLabel="Delete Skill"
        loading={deletingSkill}
        onClose={() => !deletingSkill && setDeleteSkillTarget(null)}
        onConfirm={async () => {
          if (!deleteSkillTarget) return;
          setDeletingSkill(true);
          try {
            await api.deleteSkill(deleteSkillTarget.name);
            toast.success(`Deleted skill "${deleteSkillTarget.name}"`);
            setDeleteSkillTarget(null);
            refetchAll();
          } catch {
            toast.error('Failed to delete skill');
          } finally {
            setDeletingSkill(false);
          }
        }}
      />

      <ConfirmPopupModal
        open={cleanupOpen}
        title="Clear Empty & Orphaned Data?"
        description="Removes skills no longer linked to any uploaded document, failed/empty scans, orphaned vector chunks, and empty chat sessions."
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
                ? `Cleaned ${res.deleted_skills} skill(s) & ${res.deleted_certificates} empty scan(s)`
                : 'No empty or orphaned records found',
            );
            setCleanupOpen(false);
            refetchAll();
          } catch {
            toast.error('Failed to clear empty data');
          } finally {
            setCleaningEmpty(false);
          }
        }}
      />

      <DeleteDocumentModal
        open={Boolean(deleteDocTarget)}
        title={deleteDocTarget ? cleanDocumentTitle(deleteDocTarget) : ''}
        loading={deletingDoc}
        onClose={() => !deletingDoc && setDeleteDocTarget(null)}
        onConfirm={async (cascadeData) => {
          if (!deleteDocTarget) return;
          setDeletingDoc(true);
          try {
            const res = await api.deleteCertificate(deleteDocTarget.id, cascadeData);
            toast.success(
              cascadeData
                ? `Removed document & ${res?.removed_skills || 0} linked skill(s)`
                : 'Removed document (skills kept)',
            );
            if (viewerCert?.id === deleteDocTarget.id) setViewerCert(null);
            setDeleteDocTarget(null);
            refetchAll();
          } catch {
            toast.error('Failed to remove document');
          } finally {
            setDeletingDoc(false);
          }
        }}
      />
    </PageContainer>
  );
}
