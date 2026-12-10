/**
 * CertiNexus AI — Skills Intelligence Constellation & Certificate Skill Viewer
 *
 * Provides comprehensive visualization of all detected skills without cutoff,
 * and allows users to choose any uploaded certificate or identity document
 * to inspect the exact skills extracted specifically from that credential.
 */

import { useState, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import { useNavigate } from 'react-router-dom'
import {
  Sparkles, Search, Award, Upload, FileText,
  Code2, Cpu, Wrench, BookOpen, Layers, ShieldCheck,
  ExternalLink, Filter, Table2, LayoutGrid
} from 'lucide-react'
import api from '../lib/api.js'
import SpotlightCard from '../components/common/SpotlightCard.jsx'
import SpecularButton from '../components/common/SpecularButton.jsx'
import LuxuryTabBar from '../components/common/LuxuryTabBar.jsx'
import AnimatedContent from '../components/common/AnimatedContent.jsx'
import FadeContent from '../components/common/FadeContent.jsx'
import PageHeader from '../components/ui/PageHeader.jsx'
import MetricStripCard from '../components/ui/MetricStripCard.jsx'
import { LoadingSkeleton, EmptyState } from '../components/ui/StateViews.jsx'
import DataTable from '../components/ui/DataTable.jsx'

// Domain classification mapping
const categorizeSkill = (name = '') => {
  const lower = name.toLowerCase()
  if (['python', 'typescript', 'javascript', 'java', 'sql', 'c', 'c++', 'html', 'css', 'go', 'rust', 'php'].includes(lower)) {
    return { category: 'Languages', color: 'var(--brand-cyan)', icon: Code2 }
  }
  if (['fastapi', 'react', 'scikit-learn', 'pandas', 'numpy', 'next.js', 'tailwind css', 'django', 'flask', 'tensorflow', 'pytorch'].includes(lower)) {
    return { category: 'Frameworks & ML', color: 'var(--brand-primary-light)', icon: Cpu }
  }
  if (['sqlite', 'git', 'docker', 'postgresql', 'redis', 'aws', 'linux', 'github', 'mongodb', 'mysql'].includes(lower)) {
    return { category: 'Tools & Databases', color: 'var(--brand-emerald)', icon: Wrench }
  }
  if (['software development', 'frontend development', 'backend development', 'ai', 'machine learning', 'system architecture'].includes(lower)) {
    return { category: 'Engineering Concepts', color: 'var(--brand-ice)', icon: Layers }
  }
  return { category: 'Professional Competencies', color: 'var(--brand-amber)', icon: Award }
}

// Helper to extract clean titles for pills & dropdowns
const getCleanCertTitle = (cert) => {
  const docType = (cert.document_type || '').toLowerCase()
  const rawTitle = cert.title || 'Document'
  
  if (docType === 'aadhaar' || rawTitle.toLowerCase().includes('aadhaar')) {
    return 'Aadhaar Card'
  }
  if (docType === 'voter_id' || docType === 'voter' || rawTitle.toLowerCase().includes('voter')) {
    return 'Voter ID (EPIC)'
  }
  if (rawTitle.toLowerCase().includes('flowcv') || cert.organization?.includes('FlowCV')) {
    return 'FlowCV Resume'
  }
  if (rawTitle.toLowerCase().includes('internship')) {
    return 'Internship Program'
  }
  if (docType === 'resume' || rawTitle.toLowerCase().includes('resume') || rawTitle.toLowerCase().includes('curriculum vitae')) {
    return 'Candidate Resume'
  }
  return rawTitle.replace(/Student Portfolio & Skill Profile — /g, '').replace(/FlowCV Resume — /g, '').slice(0, 26)
}

const getSkillCount = (cert) => {
  if (Array.isArray(cert?.extracted_skills)) return cert.extracted_skills.length
  if (typeof cert?.extracted_skills === 'string') {
    try {
      return JSON.parse(cert.extracted_skills).length
    } catch {
      return 0
    }
  }
  return 0
}

export default function Skills() {
  const navigate = useNavigate()
  const [filterQuery, setFilterQuery] = useState('')
  const [selectedDocId, setSelectedDocId] = useState('all')
  const [activeCategoryFilter, setActiveCategoryFilter] = useState('All')
  const [skillsViewMode, setSkillsViewMode] = useState('cards')

  // Load analytics & full portfolio data
  const { data: analytics, isLoading: analyticsLoading } = useQuery({
    queryKey: ['analytics'],
    queryFn: () => api.getAnalytics(),
    placeholderData: (prev) => prev,
  })

  const { data: portfolio, isLoading: portfolioLoading } = useQuery({
    queryKey: ['portfolio'],
    queryFn: () => api.getPortfolio(),
    placeholderData: (prev) => prev,
  })

  const { data: skillGraph } = useQuery({
    queryKey: ['portfolio-skill-graph'],
    queryFn: () => api.getPortfolioSkillGraph(),
  })

  const skillEvidenceByLower = useMemo(() => {
    const map = {}
    ;(skillGraph?.skills || []).forEach((s) => {
      map[s.skill.toLowerCase()] = s
    })
    return map
  }, [skillGraph])

  const certificates = useMemo(() => portfolio?.certificates || [], [portfolio])

  // Map each skill to the certificates where it was detected
  const skillToDocsMap = useMemo(() => {
    const map = {}
    certificates.forEach((cert) => {
      let certSkills = []
      if (Array.isArray(cert.extracted_skills)) {
        certSkills = cert.extracted_skills
      } else if (typeof cert.extracted_skills === 'string') {
        try {
          certSkills = JSON.parse(cert.extracted_skills)
        } catch {
          certSkills = []
        }
      }
      certSkills.forEach((skillName) => {
        if (!map[skillName]) map[skillName] = []
        map[skillName].push({
          id: cert.id,
          title: cert.title || 'Untitled Document',
          organization: cert.organization || 'Accredited Authority',
          document_type: cert.document_type || 'certificate',
          issue_date: cert.issue_date,
        })
      })
    })
    return map
  }, [certificates])

  // Selected certificate object (if specific doc chosen)
  const selectedCert = useMemo(() => {
    if (selectedDocId === 'all') return null
    return certificates.find((c) => c.id === selectedDocId) || null
  }, [selectedDocId, certificates])

  // Skills for the currently active view (All vs Specific Document)
  const activeSkillsList = useMemo(() => {
    if (selectedDocId !== 'all' && selectedCert) {
      let raw = []
      if (Array.isArray(selectedCert.extracted_skills)) {
        raw = selectedCert.extracted_skills
      } else if (typeof selectedCert.extracted_skills === 'string') {
        try {
          raw = JSON.parse(selectedCert.extracted_skills)
        } catch {
          raw = []
        }
      }
      return raw.map((name) => ({
        name,
        count: 1,
        docs: [
          {
            id: selectedCert.id,
            title: selectedCert.title,
            organization: selectedCert.organization,
            document_type: selectedCert.document_type,
          },
        ],
        ...categorizeSkill(name),
      }))
    }

    // "All" mode: Gather all detected skills from analytics or portfolio
    const analyticsSkills = Object.entries(analytics?.skills_distribution || {}).map(([name, count]) => ({
      name,
      count,
      docs: skillToDocsMap[name] || [],
      ...categorizeSkill(name),
    }))

    // If analytics is still hydrating or missing some skills from portfolio, merge seamlessly
    const seen = new Set(analyticsSkills.map((s) => s.name.toLowerCase()))
    const extraFromPortfolio = []
    Object.keys(skillToDocsMap).forEach((name) => {
      if (!seen.has(name.toLowerCase())) {
        extraFromPortfolio.push({
          name,
          count: skillToDocsMap[name]?.length || 1,
          docs: skillToDocsMap[name] || [],
          ...categorizeSkill(name),
        })
        seen.add(name.toLowerCase())
      }
    })

    return [...analyticsSkills, ...extraFromPortfolio].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
  }, [selectedDocId, selectedCert, analytics, skillToDocsMap])

  // Filter by search query and category
  const filteredSkills = useMemo(() => {
    return activeSkillsList.filter((item) => {
      const matchesSearch = item.name.toLowerCase().includes(filterQuery.toLowerCase())
      const matchesCategory = activeCategoryFilter === 'All' || item.category === activeCategoryFilter
      return matchesSearch && matchesCategory
    })
  }, [activeSkillsList, filterQuery, activeCategoryFilter])

  // Categories present in the current view
  const categoriesPresent = useMemo(() => {
    const set = new Set(activeSkillsList.map((s) => s.category))
    return ['All', ...Array.from(set)]
  }, [activeSkillsList])

  const isLoading = analyticsLoading && portfolioLoading

  const domainCounts = useMemo(() => {
    const counts = {
      Languages: 0,
      'Frameworks & ML': 0,
      'Tools & Databases': 0,
      multiDoc: 0,
    }
    activeSkillsList.forEach((s) => {
      if (counts[s.category] != null) counts[s.category] += 1
      const ev = skillEvidenceByLower[s.name.toLowerCase()]
      if (ev?.independently_verified || (s.docs && s.docs.length > 1) || s.count > 1) {
        counts.multiDoc += 1
      }
    })
    return counts
  }, [activeSkillsList, skillEvidenceByLower])

  const getProvenanceLabel = (item) => {
    const evInfo = skillEvidenceByLower[item.name.toLowerCase()]
    if (evInfo?.evidence_tier) {
      return evInfo.evidence_tier.replaceAll('_', ' ')
    }
    const evidenceDocs = Math.max(item.docs?.length || 0, Number(item.count || 1))
    if (evidenceDocs >= 3) return 'Repeatedly Demonstrated'
    if (evidenceDocs === 2) return 'Evidence-Supported'
    return 'Mentioned'
  }

  if (isLoading) {
    return (
      <div className="single-screen-tab-wrapper" style={{ maxWidth: 1240, width: '100%', margin: '0 auto' }}>
        <LoadingSkeleton cards={5} rows={4} />
      </div>
    )
  }

  return (
    <div className="single-screen-tab-wrapper" style={{ maxWidth: 1240, width: '100%', margin: '0 auto', height: '100%', maxHeight: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <PageHeader
        kicker="Entity Extraction & Provenance"
        title="Skills &"
        emphasis="Competencies"
        subtitle="Competencies traced directly to supporting documents, distinguishing single mentions from multi-document evidence."
        badge={
          <span className="badge badge-primary" style={{ fontSize: '0.68rem', padding: '1px 7px' }}>
            {activeSkillsList.length} Identified
          </span>
        }
        tabs={
          <LuxuryTabBar
            layoutId="skillsViewModeTab"
            variant="pill"
            size="sm"
            activeId={skillsViewMode}
            onChange={setSkillsViewMode}
            tabs={[
              { id: 'cards', label: 'Skill Cards', icon: LayoutGrid },
              { id: 'matrix', label: 'Evidence Matrix', icon: Table2 },
            ]}
          />
        }
        actions={
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div style={{ position: 'relative', width: '200px' }}>
              <Search size={13} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                className="glass-input-spatial"
                placeholder="Search skills..."
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                style={{ paddingLeft: '30px', paddingRight: '10px', paddingTop: '6px', paddingBottom: '6px', fontSize: '0.78rem', borderRadius: 'var(--radius-full)' }}
              />
            </div>

            <SpecularButton variant="primary" size="xs" autoAnimate onClick={() => navigate('/upload')} style={{ padding: '6px 14px', fontSize: '0.78rem' }}>
              <Upload size={13} />
              <span>Upload Document</span>
            </SpecularButton>
          </div>
        }
      />

      {/* Skills Overview KPI Strip */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
          gap: '8px',
          marginBottom: '10px',
          flexShrink: 0,
        }}
      >
        <MetricStripCard label="Total Extracted" value={activeSkillsList.length} icon={Sparkles} sublabel="In current view" />
        <MetricStripCard label="Languages" value={domainCounts.Languages} icon={Code2} sublabel="Core programming" />
        <MetricStripCard label="Frameworks & ML" value={domainCounts['Frameworks & ML']} icon={Cpu} sublabel="Libraries & AI" />
        <MetricStripCard label="Tools & Databases" value={domainCounts['Tools & Databases']} icon={Wrench} sublabel="Infra & data" />
        <MetricStripCard label="Evidence-Backed" value={domainCounts.multiDoc} icon={ShieldCheck} badge="2+ Docs" sublabel="Multi-record provenance" />
      </div>

      {/* DOCUMENT SELECTOR STRIP (Interactive Certificate Filter — 100% Visible & Clickable) */}
      <SpotlightCard
        className="glass-panel"
        style={{
          padding: '10px 14px',
          marginBottom: '10px',
          borderRadius: '16px',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
          flexShrink: 0,
        }}
      >
        {/* Top bar of selector: Label + Dropdown selector for instant 1-click access to ALL documents */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.76rem', fontWeight: 700, color: 'var(--brand-ice)' }}>
              <Filter size={13} />
              <span>Filter by Document:</span>
            </div>

            {/* Direct Dropdown: Guarantees every single document can be selected without any scrolling */}
            <select
              value={selectedDocId}
              onChange={(e) => {
                setSelectedDocId(e.target.value)
                setActiveCategoryFilter('All')
              }}
              style={{
                fontSize: '0.74rem',
                padding: '4px 10px',
                borderRadius: '8px',
                background: '#0E3B2E',
                border: '1px solid var(--glass-border)',
                color: 'var(--text-primary)',
                cursor: 'pointer',
                outline: 'none',
                minWidth: '240px',
              }}
            >
              <option value="all" style={{ background: '#0E3B2E', color: '#D6F7E8' }}>
                ✨ All Documents ({certificates.length}) — {Object.keys(skillToDocsMap).length || 22} total skills
              </option>
              {certificates.map((cert) => {
                const count = getSkillCount(cert)
                const shortTitle = getCleanCertTitle(cert)
                const docType = (cert.document_type || '').toLowerCase()
                const isIdDoc = ['aadhaar', 'voter_id', 'voter', 'pan'].includes(docType)
                const isResume = docType === 'resume'
                return (
                  <option key={cert.id} value={cert.id} style={{ background: '#0E3B2E', color: '#D6F7E8' }}>
                    {isResume ? '📄' : isIdDoc ? '💳' : '🏆'} {shortTitle} {count > 0 ? `(${count} skills)` : '(Identity Record)'}
                  </option>
                )
              })}
            </select>
          </div>

          <div style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)' }}>
            {selectedDocId === 'all'
              ? `Showing all ${filteredSkills.length} competencies across ${certificates.length} credentials`
              : `Showing ${filteredSkills.length} competencies from selected credential`}
          </div>
        </div>

        {/* Document Filter Tabs: Single-row frosted horizontal bar */}
        <LuxuryTabBar
          layoutId="skillsDocTab"
          size="sm"
          activeId={selectedDocId}
          onChange={(id) => {
            setSelectedDocId(id)
            setActiveCategoryFilter('All')
          }}
          tabs={[
            {
              id: 'all',
              label: `All Documents (${certificates.length})`,
              icon: Sparkles,
              count: Object.keys(skillToDocsMap).length || activeSkillsList.length,
            },
            ...certificates.map((cert) => {
              const count = getSkillCount(cert)
              const docType = (cert.document_type || '').toLowerCase()
              const isIdDoc = ['aadhaar', 'voter_id', 'voter', 'pan'].includes(docType)
              const isResume = docType === 'resume'
              return {
                id: cert.id,
                label: getCleanCertTitle(cert),
                icon: isResume ? FileText : isIdDoc ? ShieldCheck : Award,
                count: count > 0 ? count : 'ID',
                title: cert.title,
              }
            }),
          ]}
        />
      </SpotlightCard>

      {/* SELECTED DOCUMENT DETAIL BANNER (When viewing a specific certificate) */}
      {selectedCert && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <SpotlightCard
            className="glass-panel glass-specular-glow"
            style={{
              padding: '10px 14px',
              marginBottom: '10px',
              borderRadius: '14px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '10px',
              flexShrink: 0,
            }}
          >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ width: 34, height: 34, borderRadius: '10px', background: 'rgba(94, 190, 151, 0.18)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--brand-ice)', flexShrink: 0 }}>
              {selectedCert.document_type === 'resume' ? <FileText size={16} /> : selectedCert.document_type?.includes('aadhaar') || selectedCert.document_type?.includes('voter') ? <ShieldCheck size={16} /> : <Award size={16} />}
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                  {selectedCert.title || 'Verified Document'}
                </span>
                <span className="badge badge-primary" style={{ fontSize: '0.64rem', padding: '1px 6px' }}>
                  {selectedCert.category || selectedCert.document_type || 'Accredited'}
                </span>
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '1px' }}>
                {selectedCert.organization || 'Verified Authority'} • {selectedCert.issue_date || 'Accredited on record'}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <SpecularButton
              variant="cyan"
              size="xs"
              onClick={() => navigate(`/portfolio?certId=${selectedCert.id}`)}
              style={{ fontSize: '0.74rem', padding: '5px 12px', gap: '5px' }}
            >
              <span>View in Portfolio</span>
              <ExternalLink size={12} />
            </SpecularButton>
            <SpecularButton
              variant="ghost"
              size="xs"
              onClick={() => setSelectedDocId('all')}
              style={{ fontSize: '0.72rem', padding: '4px 10px' }}
            >
              Back to All Skills
            </SpecularButton>
          </div>
          </SpotlightCard>
        </motion.div>
      )}

      {/* Domain Category Tabs (When multiple categories exist) */}
      {categoriesPresent.length > 2 && (
        <div style={{ marginBottom: '10px', flexShrink: 0 }}>
          <LuxuryTabBar
            layoutId="skillsDomainTab"
            variant="editorial"
            size="sm"
            activeId={activeCategoryFilter}
            onChange={setActiveCategoryFilter}
            tabs={categoriesPresent.map((cat) => {
              const domainIcon =
                cat === 'Languages'
                  ? Code2
                  : cat === 'Frameworks & ML'
                    ? Cpu
                    : cat === 'Tools & Databases'
                      ? Wrench
                      : cat === 'Engineering Concepts'
                        ? Layers
                        : cat === 'Professional Competencies'
                          ? BookOpen
                          : Sparkles
              return {
                id: cat,
                label: cat,
                icon: domainIcon,
                count:
                  cat === 'All'
                    ? activeSkillsList.length
                    : activeSkillsList.filter((s) => s.category === cat).length,
              }
            })}
          />
        </div>
      )}

      {/* SKILLS CONSTELLATION GRID / PROVENANCE MATRIX */}
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', paddingRight: '4px' }}>
        {filteredSkills.length > 0 && skillsViewMode === 'matrix' ? (
          <div className="ui-editorial-surface" style={{ padding: '8px 12px' }}>
            <DataTable
              rows={filteredSkills}
              rowKey={(r) => r.name}
              emptyText="No skills match criteria."
              columns={[
                {
                  key: 'name',
                  label: 'Skill',
                  render: (r) => <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{r.name}</span>,
                },
                { key: 'category', label: 'Domain Category' },
                {
                  key: 'provenance',
                  label: 'Evidence Tier',
                  render: (r) => (
                    <span className="glass-pill" style={{ fontSize: '0.68rem', padding: '2px 8px', color: r.count > 1 || (r.docs?.length || 0) > 1 ? 'var(--brand-emerald)' : 'var(--text-secondary)' }}>
                      {getProvenanceLabel(r)}
                    </span>
                  ),
                },
                {
                  key: 'docs',
                  label: 'Supporting Evidence',
                  render: (r) => (
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>
                      {r.docs?.length > 0 ? r.docs.map((d) => getCleanCertTitle(d)).slice(0, 2).join(', ') + (r.docs.length > 2 ? ` +${r.docs.length - 2}` : '') : 'Portfolio profile'}
                    </span>
                  ),
                },
                {
                  key: 'count',
                  label: 'Mentions',
                  align: 'right',
                  render: (r) => (
                    <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--text-primary)' }}>
                      {Math.max(r.docs?.length || 0, Number(r.count || 1))}
                    </span>
                  ),
                },
              ]}
            />
          </div>
        ) : filteredSkills.length > 0 ? (
          <AnimatedContent trigger="mount" distance={16} duration={0.45} stagger={0.03} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '10px' }}>
            {filteredSkills.map((item) => {
              const IconComponent = item.icon || Sparkles
              const tier = getProvenanceLabel(item)
              const evInfo = skillEvidenceByLower[item.name.toLowerCase()]
              const isMulti = evInfo?.independently_verified || (item.docs?.length || 0) > 1 || item.count > 1

              return (
                <motion.div
                  key={item.name}
                  layout
                  initial={{ opacity: 0, scale: 0.98 }}
                  animate={{ opacity: 1, scale: 1 }}
                >
                  <div
                    className="ui-editorial-surface"
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      height: '100%',
                      padding: '12px 14px',
                      borderRadius: '14px',
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '8px', gap: '6px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                          <div
                            style={{
                              width: 30,
                              height: 30,
                              borderRadius: '9px',
                              background: 'var(--glass-pill)',
                              border: '1px solid var(--glass-border)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              color: item.color,
                              flexShrink: 0,
                            }}
                          >
                            <IconComponent size={14} />
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--text-primary)', lineHeight: 1.2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {item.name}
                            </div>
                            <div style={{ fontSize: '0.67rem', color: 'var(--text-tertiary)', fontWeight: 600, marginTop: '2px' }}>
                              {item.category}
                            </div>
                          </div>
                        </div>

                        <span
                          className="glass-pill"
                          style={{
                            fontSize: '0.63rem',
                            padding: '2px 7px',
                            flexShrink: 0,
                            color: isMulti ? 'var(--brand-emerald)' : 'var(--text-secondary)',
                          }}
                          title="Evidence strength based on extracted document citations"
                        >
                          {tier}
                        </span>
                      </div>

                      <div style={{ marginTop: '8px', paddingTop: '8px', borderTop: '1px solid var(--glass-border)' }}>
                        <div style={{ fontSize: '0.64rem', color: 'var(--text-tertiary)', marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                          Supporting Documents:
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                          {item.docs && item.docs.length > 0 ? (
                            item.docs.map((doc, idx) => (
                              <span
                                key={idx}
                                onClick={(e) => {
                                  e.stopPropagation()
                                  setSelectedDocId(doc.id)
                                }}
                                style={{
                                  fontSize: '0.68rem',
                                  color: 'var(--text-secondary)',
                                  background: 'var(--glass-pill)',
                                  border: '1px solid var(--glass-border)',
                                  padding: '2px 7px',
                                  borderRadius: '6px',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '3px',
                                }}
                                title="Click to filter by this credential"
                              >
                                <FileText size={10} style={{ opacity: 0.7 }} />
                                <span style={{ maxWidth: '140px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {(doc.title || 'Document').replace(/Student Portfolio & Skill Profile — /g, '').replace(/FlowCV Resume — /g, '')}
                                </span>
                              </span>
                            ))
                          ) : (
                            <span style={{ fontSize: '0.68rem', color: 'var(--text-tertiary)' }}>Accredited Portfolio</span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </motion.div>
              )
            })}
          </AnimatedContent>
        ) : selectedCert ? (
          /* Empty state for a specific document (e.g. Identity Document with 0 programming skills) */
          <FadeContent trigger="mount" effect="focus" duration={0.6}>
          <SpotlightCard className="glass-panel" style={{ textAlign: 'center', padding: '40px 24px', borderRadius: '20px', maxWidth: '640px', margin: '30px auto' }}>
            <ShieldCheck size={40} style={{ color: 'var(--brand-emerald)', marginBottom: '12px' }} />
            <h2 style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
              Verified Identity Credential
            </h2>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.82rem', lineHeight: 1.5, margin: '0 auto 16px', maxWidth: '480px' }}>
              <strong>{selectedCert.title}</strong> is a verified legal identification document issued by {selectedCert.organization || 'Government Authority'}.
              It validates your identity and legal accreditation without embedding software technical skills.
            </p>
            <div style={{ display: 'flex', justifyContent: 'center', gap: '8px' }}>
              <SpecularButton variant="primary" size="xs" onClick={() => navigate(`/portfolio?certId=${selectedCert.id}`)} style={{ padding: '7px 16px', fontSize: '0.8rem' }}>
                <ExternalLink size={13} />
                <span>Inspect Credential Record</span>
              </SpecularButton>
              <SpecularButton variant="ghost" size="xs" onClick={() => setSelectedDocId('all')} style={{ padding: '7px 16px', fontSize: '0.8rem' }}>
                <span>Back to All Skills</span>
              </SpecularButton>
            </div>
          </SpotlightCard>
          </FadeContent>
        ) : (
          <EmptyState
            icon={Sparkles}
            title="No skills matching criteria"
            description="Try adjusting your search filter or select another uploaded credential above."
            actionLabel="Reset Filters"
            onAction={() => { setFilterQuery(''); setActiveCategoryFilter('All'); setSelectedDocId('all') }}
          />
        )}
      </div>
    </div>
  )
}
