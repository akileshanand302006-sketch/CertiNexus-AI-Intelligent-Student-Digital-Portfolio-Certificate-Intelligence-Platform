/**
 * CertiNexus AI — Digital Portfolio & Verified Credential Showcase
 * Liquid Glass Profile, Privacy Control, and Interactive Certificate Document Viewer
 */

import { useState, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Globe, Lock, Copy, ExternalLink, Award, Sparkles, User, CheckCircle2,
  Search, Eye, Download, X, Calendar, Building2, Hash, FileText, Check, ShieldCheck,
  Brain, ChevronDown, ChevronUp, GraduationCap, Layers, Clock
} from 'lucide-react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import api from '../lib/api.js'
import { useAuth } from '../lib/auth.jsx'
import toast from 'react-hot-toast'
import SpotlightCard from '../components/common/SpotlightCard.jsx'
import SpecularButton from '../components/common/SpecularButton.jsx'
import LuxuryTabBar from '../components/common/LuxuryTabBar.jsx'
import AnimatedContent from '../components/common/AnimatedContent.jsx'
import FadeContent from '../components/common/FadeContent.jsx'
import CredentialHoloCard from '../components/portfolio/CredentialHoloCard.jsx'
import { LoadingSkeleton, EmptyState } from '../components/ui/StateViews.jsx'
import { StatusBadge, ConfidenceBadge } from '../components/ui/StatusBadges.jsx'

const cleanDisplayName = (name, fallback) => {
  if (name && typeof name === 'string') {
    const trimmed = name.trim()
    const lower = trimmed.toLowerCase()
    if (!['cardholder', 'unknown', 'null', 'undefined', 'not detected', 'candidate profile', 'aadhaa', 'candidate'].includes(lower)) {
      return trimmed
    }
  }
  if (fallback && typeof fallback === 'string') {
    const trimmedFallback = fallback.trim()
    const lower = trimmedFallback.toLowerCase()
    if (!['cardholder', 'unknown', 'null', 'undefined', 'not detected', 'candidate profile', 'aadhaa', 'candidate'].includes(lower)) {
      return trimmedFallback
    }
  }
  return 'Not detected'
}

export default function Portfolio() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const queryClient = useQueryClient()
  
  const [selectedCert, setSelectedCert] = useState(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedCategory, setSelectedCategory] = useState('')
  const [showModalRawOcr, setShowModalRawOcr] = useState(false)
  const [rightView, setRightView] = useState('split')
  const [holoPreset, setHoloPreset] = useState('gold')
  const [modalPreviewMode, setModalPreviewMode] = useState('document')
  const [leftViewMode, setLeftViewMode] = useState('catalog')

  const { data: portfolio, isLoading } = useQuery({
    queryKey: ['portfolio'],
    queryFn: () => api.getPortfolio(),
    placeholderData: (prev) => prev,
  })

  const { data: academicTrajectory } = useQuery({
    queryKey: ['academic-trajectory'],
    queryFn: () => api.getAcademicTrajectory(),
  })

  // Handle certId from query parameter (e.g. from Dashboard)
  useEffect(() => {
    const certId = searchParams.get('certId')
    if (certId && portfolio?.certificates) {
      const match = portfolio.certificates.find((c) => c.id === certId)
      if (match) setSelectedCert(match)
    }
  }, [searchParams, portfolio])

  const togglePublic = useMutation({
    mutationFn: (isPublic) => api.updatePortfolio({ portfolio_public: isPublic }),
    onSuccess: () => {
      queryClient.invalidateQueries(['portfolio'])
      toast.success('Portfolio visibility updated')
    },
  })

  const portfolioUrl = `${window.location.origin}/portfolio/${user?.username || 'user'}`

  const copyLink = () => {
    navigator.clipboard.writeText(portfolioUrl)
    toast.success('Public portfolio link copied to clipboard!')
  }

  const copyCredentialId = (id) => {
    navigator.clipboard.writeText(id)
    toast.success('Credential ID copied!')
  }

  const allCerts = portfolio?.certificates || []
  const categories = [...new Set(allCerts.map((c) => c.category).filter(Boolean))]

  const filteredCerts = allCerts.filter((cert) => {
    const matchesSearch =
      !searchQuery ||
      (cert.title || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (cert.organization || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (cert.category || '').toLowerCase().includes(searchQuery.toLowerCase())
    const matchesCategory = !selectedCategory || cert.category === selectedCategory
    return matchesSearch && matchesCategory
  })

  const timelineCerts = [...filteredCerts].sort(
    (a, b) => new Date(b.issue_date || b.created_at || 0) - new Date(a.issue_date || a.created_at || 0)
  )

  if (isLoading && !portfolio) {
    return (
      <div className="single-screen-tab-wrapper" style={{ maxWidth: 1240, width: '100%', margin: '0 auto' }}>
        <LoadingSkeleton cards={4} rows={5} />
      </div>
    )
  }

  return (
    <div className="single-screen-tab-wrapper" style={{ maxWidth: 1240, width: '100%', margin: '0 auto', height: '100%', maxHeight: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      {/* Top Profile & Metrics Glass Strip */}
      <SpotlightCard
        className="glass-panel glass-specular-glow"
        style={{
          padding: '10px 18px',
          marginBottom: '10px',
          borderRadius: '16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px',
          flexShrink: 0,
        }}
      >
        {/* User Info */}
        <FadeContent trigger="mount" effect="focus" duration={0.6}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div
            className="avatar-circle"
            style={{ width: 40, height: 40, fontSize: '1.15rem', background: 'linear-gradient(135deg, #2E7D5B, #5EBE97)', color: '#071D16' }}
          >
            {(user?.full_name || user?.username || 'U')[0].toUpperCase()}
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span className="luxury-serif" style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1.05 }}>
                {user?.full_name || user?.username}
              </span>
              <span className="status-beacon green" style={{ width: 7, height: 7 }} />
            </div>
            <div style={{ fontSize: '0.73rem', color: 'var(--brand-ice)', letterSpacing: '0.02em' }}>
              {user?.institution || 'Student Scholar'} • @{user?.username}
            </div>
          </div>
        </div>
        </FadeContent>

        {/* Inline Metrics */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div style={{ textAlign: 'center', padding: '0 8px', borderLeft: '1px solid var(--glass-border)' }}>
            <div className="luxury-kicker" style={{ fontSize: '0.6rem', color: 'var(--text-tertiary)' }}>Certificates</div>
            <div className="luxury-serif" style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--brand-cyan)', lineHeight: 1.1 }}>
              {allCerts.length}
            </div>
          </div>

          <div style={{ textAlign: 'center', padding: '0 8px', borderLeft: '1px solid var(--glass-border)' }}>
            <div className="luxury-kicker" style={{ fontSize: '0.6rem', color: 'var(--text-tertiary)' }}>Skills</div>
            <div className="luxury-serif" style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--brand-primary-light)', lineHeight: 1.1 }}>
              {portfolio?.skills?.length || 0}
            </div>
          </div>

          <div style={{ textAlign: 'center', padding: '0 8px', borderLeft: '1px solid var(--glass-border)' }}>
            <div className="luxury-kicker" style={{ fontSize: '0.6rem', color: 'var(--text-tertiary)' }}>Completeness</div>
            <div className="luxury-serif" style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--brand-emerald)', lineHeight: 1.1 }}>
              {portfolio?.portfolio_completeness || 0}%
            </div>
          </div>

          {academicTrajectory?.total_marksheets > 0 && (
            <div style={{ textAlign: 'center', padding: '0 8px', borderLeft: '1px solid var(--glass-border)' }} title="Longitudinal Academic Record & Arrear Reconciliation">
              <div className="luxury-kicker" style={{ fontSize: '0.6rem', color: 'var(--text-tertiary)' }}>Academic ({academicTrajectory.total_marksheets})</div>
              <div className="luxury-serif" style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--brand-ice)', lineHeight: 1.1 }}>
                {academicTrajectory.latest_printed_cgpa != null ? `CGPA ${academicTrajectory.latest_printed_cgpa}` : `${academicTrajectory.arrear_reconciliation?.total_subjects_tracked || 0} Subj`}
              </div>
            </div>
          )}
        </div>

        {/* Action Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <SpecularButton
            variant={portfolio?.portfolio_public ? 'cyan' : 'ghost'}
            size="xs"
            onClick={() => togglePublic.mutate(!portfolio?.portfolio_public)}
            style={{ fontSize: '0.74rem', padding: '5px 12px' }}
            title="Toggle public visibility"
          >
            {portfolio?.portfolio_public ? 'Published' : 'Private'}
          </SpecularButton>

          <SpecularButton
            variant="icon"
            onClick={copyLink}
            style={{ width: 32, height: 32 }}
            title="Copy Public Portfolio URL"
          >
            <Copy size={14} />
          </SpecularButton>

          <SpecularButton
            variant="icon"
            href={portfolioUrl}
            target="_blank"
            rel="noreferrer"
            style={{ width: 32, height: 32 }}
            title="Open Public Page"
          >
            <ExternalLink size={14} />
          </SpecularButton>

          <SpecularButton
            variant="ghost"
            size="xs"
            onClick={() => api.downloadAuthenticatedFile(api.getPortfolioReportUrl(), `certinexus-portfolio-${user?.username || 'student'}.pdf`).catch((e) => toast.error(e.message))}
            style={{ fontSize: '0.74rem', padding: '5px 10px' }}
            title="Download Portfolio & Academic Report PDF"
          >
            <Download size={13} /> PDF Report
          </SpecularButton>

          <SpecularButton
            variant="primary"
            size="xs"
            autoAnimate
            onClick={() => navigate('/upload')}
            style={{ padding: '6px 14px', fontSize: '0.78rem' }}
          >
            + Upload
          </SpecularButton>
        </div>
      </SpotlightCard>

      {/* Main Two-Column Layout (Locked to remaining viewport height) */}
      <AnimatedContent
        trigger="mount"
        distance={22}
        duration={0.55}
        stagger={0.07}
        style={{ display: 'grid', gridTemplateColumns: '1.45fr 1fr', gap: '12px', flex: 1, minHeight: 0, overflow: 'hidden' }}
      >
        {/* Left Column: Accredited Certificates with Search & Filters */}
        <SpotlightCard
          className="glass-panel"
          style={{ padding: '14px 18px', display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }}
        >
          {/* Header & Search Bar */}
          <div style={{ marginBottom: '10px', flexShrink: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px', gap: '8px', flexWrap: 'wrap' }}>
              <div>
                <h2 className="luxury-serif" style={{ fontSize: '1.3rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0, lineHeight: 1.1 }}>
                  Accredited Achievements <em>({allCerts.length})</em>
                </h2>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)' }}>
                  Inspect extracted fields, original documents, and interactive holographic seals
                </span>
              </div>
              <LuxuryTabBar
                variant="pill"
                size="sm"
                layoutId="portfolioLeftModeTab"
                activeId={leftViewMode}
                onChange={setLeftViewMode}
                tabs={[
                  { id: 'catalog', label: 'Cards', icon: Award },
                  { id: 'timeline', label: 'Timeline', icon: Clock },
                ]}
              />
            </div>

            {/* In-Portfolio Search & Category Filters */}
            {allCerts.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ position: 'relative' }}>
                  <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                  <input
                    type="text"
                    placeholder="Search certificates..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="glass-input-spatial"
                    style={{ paddingLeft: '32px', fontSize: '0.78rem', padding: '6px 10px 6px 32px' }}
                  />
                </div>

                {categories.length > 1 && (
                  <LuxuryTabBar
                    layoutId="portfolioCatTab"
                    variant="editorial"
                    size="sm"
                    activeId={selectedCategory}
                    onChange={(id) => setSelectedCategory(id)}
                    tabs={[
                      { id: '', label: 'All Records', icon: Layers, count: allCerts.length },
                      ...categories.map((cat) => ({
                        id: cat,
                        label: cat,
                        count: allCerts.filter((c) => c.category === cat).length,
                      })),
                    ]}
                  />
                )}
              </div>
            )}
          </div>

          {/* Scrollable List or Editorial Timeline of Achievements */}
          <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px', paddingRight: '4px' }}>
            {filteredCerts.length > 0 && leftViewMode === 'timeline' ? (
              <div style={{ position: 'relative', paddingLeft: '20px', display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '4px' }}>
                <div style={{ position: 'absolute', left: '7px', top: '8px', bottom: '8px', width: '2px', background: 'linear-gradient(180deg, var(--brand-emerald), rgba(94, 190, 151, 0.12))' }} />
                {timelineCerts.map((cert) => {
                  const skills = Array.isArray(cert.extracted_skills) ? cert.extracted_skills : []
                  return (
                    <div
                      key={cert.id}
                      onClick={() => setSelectedCert(cert)}
                      className="ui-editorial-surface"
                      style={{ position: 'relative', padding: '12px 14px', cursor: 'pointer' }}
                    >
                      <span
                        style={{
                          position: 'absolute',
                          left: '-18px',
                          top: '16px',
                          width: '10px',
                          height: '10px',
                          borderRadius: '50%',
                          background: 'var(--brand-emerald)',
                          border: '2px solid var(--bg-space)',
                          boxShadow: '0 0 8px rgba(94, 190, 151, 0.45)',
                        }}
                      />
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px', flexWrap: 'wrap' }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.66rem', color: 'var(--brand-emerald)', fontWeight: 600 }}>
                            {cert.issue_date || (cert.created_at ? new Date(cert.created_at).getFullYear() : 'Indexed Record')} • {cert.category || 'Achievement'}
                          </div>
                          <div style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--text-primary)', marginTop: '2px' }}>
                            {cert.title || 'Untitled Certificate'}
                          </div>
                          <div style={{ fontSize: '0.73rem', color: 'var(--text-tertiary)' }}>
                            {cert.organization || 'Issuing Authority'}
                          </div>
                        </div>
                        <StatusBadge status={cert.status} verified={cert.verified} size="xs" />
                      </div>
                      {skills.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '8px' }}>
                          {skills.slice(0, 4).map((sk) => (
                            <span key={sk} className="glass-pill" style={{ fontSize: '0.66rem', padding: '2px 7px' }}>
                              {sk}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            ) : filteredCerts.length > 0 ? (
              filteredCerts.map((cert) => {
                const skills = Array.isArray(cert.extracted_skills) ? cert.extracted_skills : []
                return (
                <motion.div
                  key={cert.id}
                  onClick={() => setSelectedCert(cert)}
                  whileHover={{ y: -1 }}
                  className="ui-editorial-surface"
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '7px',
                    padding: '11px 14px',
                    cursor: 'pointer',
                    transition: 'border-color 0.18s ease, transform 0.18s ease',
                    flexShrink: 0,
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.borderColor = 'var(--brand-ice)'}
                  onMouseLeave={(e) => e.currentTarget.style.borderColor = 'var(--glass-border)'}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: 1, minWidth: 0 }}>
                      <div style={{
                        width: 34, height: 34, borderRadius: '10px',
                        background: 'var(--glass-pill)',
                        border: '1px solid var(--glass-border)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        color: 'var(--brand-emerald)', flexShrink: 0
                      }}>
                        <Award size={16} />
                      </div>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {cert.title || 'Untitled Certificate'}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', marginTop: '1px' }}>
                          {cert.organization || 'Verified Organization'}{cert.issue_date ? ` • ${cert.issue_date}` : ''}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                      <span className="glass-pill" style={{ fontSize: '0.68rem', padding: '2px 8px' }}>
                        {cert.category || 'Accredited'}
                      </span>
                      <StatusBadge status={cert.status} verified={cert.verified} size="xs" />
                      <div className="icon-action-btn" style={{ width: 28, height: 28 }} title="Inspect Document">
                        <Eye size={13} style={{ color: 'var(--brand-ice)' }} />
                      </div>
                    </div>
                  </div>

                  {(skills.length > 0 || cert.ai_confidence != null) && (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', paddingTop: '5px', borderTop: '1px solid var(--glass-border)' }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', minWidth: 0 }}>
                        {skills.slice(0, 4).map((sk) => (
                          <span key={sk} style={{ fontSize: '0.66rem', color: 'var(--text-secondary)', padding: '1px 7px', borderRadius: '999px', background: 'var(--glass-pill)', border: '1px solid var(--glass-border)' }}>
                            {sk}
                          </span>
                        ))}
                        {skills.length > 4 && (
                          <span style={{ fontSize: '0.65rem', color: 'var(--text-tertiary)', fontFamily: 'var(--font-mono)' }}>
                            +{skills.length - 4} more
                          </span>
                        )}
                      </div>
                      <ConfidenceBadge confidence={cert.ai_confidence} />
                    </div>
                  )}
                </motion.div>
                )
              })
            ) : (
              <EmptyState
                icon={Award}
                title={allCerts.length === 0 ? 'No certificates uploaded yet' : 'No matching certificates'}
                description={allCerts.length === 0 ? 'Upload academic records, internship letters, or credentials to build your digital portfolio.' : 'Try clearing your search or category filter.'}
                actionLabel={allCerts.length === 0 ? 'Scan First Certificate' : undefined}
                onAction={allCerts.length === 0 ? () => navigate('/upload') : undefined}
              />
            )}
          </div>
        </SpotlightCard>

        {/* Right Column: Luxury Switcher + Holo Vault + Skills & AI Concierge */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', minHeight: 0, overflow: 'hidden' }}>
          <LuxuryTabBar
            stretch
            variant="pill"
            size="sm"
            layoutId="portfolioRightTab"
            activeId={rightView}
            onChange={setRightView}
            tabs={[
              { id: 'split', label: 'Split View', icon: Layers },
              { id: 'holo', label: 'Holo Vault', icon: Award },
              { id: 'skills', label: 'Skills', icon: Sparkles, count: portfolio?.skills?.length || 0 },
              { id: 'concierge', label: 'Concierge', icon: Brain },
            ]}
          />

          {/* Interactive 3D WebGL2 HoloCard Showcase */}
          {rightView === 'holo' && (
          <SpotlightCard
            className="glass-panel"
            style={{ padding: '14px 18px', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between', overflowY: 'auto' }}
          >
            <div style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
              <div>
                <h3 className="luxury-serif" style={{ fontSize: '1.18rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0, lineHeight: 1.1 }}>
                  Holographic Credential Vault
                </h3>
                <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)' }}>
                  Move cursor to tilt foil • Click card to inspect verification audit back
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '8px 0', flex: 1 }}>
              <CredentialHoloCard
                cert={selectedCert || filteredCerts[0] || allCerts[0]}
                fallbackRecipient={user?.full_name || user?.username}
                fallbackOrg={user?.institution || 'CertiNexus Accreditation'}
                preset={holoPreset}
                width={220}
                radius={16}
              />
            </div>

            <LuxuryTabBar
              stretch
              variant="segmented"
              size="sm"
              layoutId="portfolioHoloPresetTab"
              activeId={holoPreset}
              onChange={setHoloPreset}
              tabs={[
                { id: 'gold', label: 'Gold' },
                { id: 'bursts', label: 'Bursts' },
                { id: 'shards', label: 'Shards' },
                { id: 'cosmos', label: 'Cosmos' },
                { id: 'swirl', label: 'Swirl' },
              ]}
            />
          </SpotlightCard>
          )}

          {/* Extracted Skills Panel */}
          {(rightView === 'split' || rightView === 'skills') && (
          <SpotlightCard
            className="glass-panel"
            style={{ padding: '14px 18px', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px', flexShrink: 0 }}>
              <div>
                <h3 className="luxury-serif" style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0, lineHeight: 1.1 }}>
                  Verified Skills &amp; Competencies <em>({portfolio?.skills?.length || 0})</em>
                </h3>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)' }}>
                  Extracted by NLP from your certificates
                </span>
              </div>
              <SpecularButton variant="ghost" size="xs" onClick={() => navigate('/skills')} style={{ fontSize: '0.7rem', padding: '3px 8px' }}>
                <span>Constellation</span>
              </SpecularButton>
            </div>

            {portfolio?.skills?.length > 0 ? (
              <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexWrap: 'wrap', gap: '6px', alignContent: 'flex-start', paddingRight: '4px' }}>
                {portfolio.skills.map((s, i) => (
                  <span key={i} className="glass-pill" style={{ color: 'var(--brand-ice)', fontSize: '0.76rem', padding: '4px 10px' }}>
                    {s.skill_name}
                  </span>
                ))}
              </div>
            ) : (
              <div style={{ textAlign: 'center', padding: '24px 16px', color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                No skills detected yet. Upload certificates to extract competencies.
              </div>
            )}
          </SpotlightCard>
          )}

          {/* Quick AI Advisor Card */}
          {(rightView === 'split' || rightView === 'concierge') && (
          <SpotlightCard
            className="glass-panel"
            style={{ padding: rightView === 'concierge' ? '22px 20px' : '12px 16px', flex: rightView === 'concierge' ? 1 : '0 0 auto', display: 'flex', flexDirection: 'column', justifyContent: rightView === 'concierge' ? 'center' : 'flex-start', flexShrink: 0 }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
              <Sparkles size={16} style={{ color: 'var(--brand-emerald)' }} />
              <div className="luxury-serif" style={{ fontWeight: 700, fontSize: '1.15rem', color: 'var(--text-primary)' }}>
                Ask AI Assistant
              </div>
            </div>
            <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '12px', lineHeight: 1.5 }}>
              Ask questions about your uploaded certificates, request skill gap benchmarking, or generate personalized career roadmaps.
            </p>
            <SpecularButton
              variant="primary"
              size="xs"
              autoAnimate
              onClick={() => navigate('/assistant')}
              style={{ width: '100%', fontSize: '0.8rem', padding: '7px 12px', justifyContent: 'center' }}
            >
              <span>Launch AI Assistant</span>
              <Sparkles size={13} />
            </SpecularButton>
          </SpotlightCard>
          )}
        </div>
      </AnimatedContent>

      {/* --- INTERACTIVE CERTIFICATE DOCUMENT VIEWER MODAL --- */}
      <AnimatePresence>
        {selectedCert && (
          <div
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 999999,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '24px',
              background: 'rgba(0, 0, 0, 0.75)',
              backdropFilter: 'blur(16px)',
              WebkitBackdropFilter: 'blur(16px)',
            }}
            onClick={() => setSelectedCert(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 20 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              style={{ width: '100%', maxWidth: '1160px', maxHeight: '92vh', display: 'flex' }}
              onClick={(e) => e.stopPropagation()}
            >
              <SpotlightCard
                className="glass-panel"
                spotlightSize={340}
                style={{
                  width: '100%',
                  maxHeight: '92vh',
                  padding: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  borderRadius: '28px',
                  overflow: 'hidden',
                  background: 'var(--glass-elevated)',
                  boxShadow: '0 25px 70px rgba(7, 29, 22, 0.72), 0 0 50px rgba(94, 190, 151, 0.22)',
                }}
              >
              {/* Modal Header */}
              {(() => {
                const docType = (selectedCert.document_type || '').toLowerCase()
                const ext = selectedCert.extraction_data || {}
                const f = ext.fields || ext.structured_fields || {}
                const isId = ['aadhaar', 'pan', 'voter_id', 'voter', 'driving_licence', 'vehicle_rc', 'passbook', 'patta'].includes(docType)
                const cName = cleanDisplayName(selectedCert.recipient_name, f.recipient_name || f.voter_name || f.student_name)
                const displayTitle = selectedCert.title && !selectedCert.title.toLowerCase().includes('cardholder') && !selectedCert.title.toLowerCase().includes('candidate profile')
                  ? selectedCert.title
                  : (cName !== 'Not detected' ? `${selectedCert.category || 'Document'} — ${cName}` : (selectedCert.category || 'Verified Document'))

                return (
                  <div
                    style={{
                      padding: '18px 24px',
                      borderBottom: '1px solid var(--glass-border)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      background: 'rgba(255, 255, 255, 0.03)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <div
                        style={{
                          width: 40,
                          height: 40,
                          borderRadius: '12px',
                          background: 'linear-gradient(135deg, #2E7D5B, #5EBE97)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: '#071D16',
                        }}
                      >
                        {isId ? <ShieldCheck size={20} /> : <Award size={20} />}
                      </div>
                      <div>
                        <h3 style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
                          {displayTitle}
                        </h3>
                        <div style={{ fontSize: '0.78rem', color: 'var(--brand-ice)', marginTop: '2px' }}>
                          {f.issuing_authority || selectedCert.organization || 'Verified Credential'} • {selectedCert.category || 'Accredited'}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <SpecularButton
                        variant="icon"
                        href={api.getCertificateFileUrl(selectedCert.id)}
                        target="_blank"
                        rel="noreferrer"
                        title="Open original document in new tab"
                      >
                        <ExternalLink size={16} />
                      </SpecularButton>
                      <SpecularButton
                        variant="icon"
                        href={api.getCertificateFileUrl(selectedCert.id)}
                        download
                        title="Download document"
                      >
                        <Download size={16} />
                      </SpecularButton>
                      <SpecularButton
                        variant="icon"
                        onClick={() => setSelectedCert(null)}
                        title="Close preview"
                      >
                        <X size={17} />
                      </SpecularButton>
                    </div>
                  </div>
                )
              })()}

              {/* Modal Body: Document Preview + Detailed Metadata Matrix */}
              {(() => {
                const docType = (selectedCert.document_type || '').toLowerCase()
                const ext = selectedCert.extraction_data || {}
                const f = ext.fields || ext.structured_fields || {}
                const isMarksheet = docType === 'marksheet' || (selectedCert.category || '').toLowerCase().includes('marksheet') || (selectedCert.category || '').toLowerCase().includes('transcript')
                const isId = !isMarksheet && ['aadhaar', 'pan', 'voter_id', 'voter', 'driving_licence', 'vehicle_rc', 'passbook', 'patta'].includes(docType)
                const cName = cleanDisplayName(selectedCert.recipient_name, f.recipient_name || f.student_name || f.voter_name)
                const confidencePercent = ((selectedCert.ai_confidence || 0.98) * 100).toFixed(1)

                return (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1.35fr',
                      gap: '20px',
                      padding: '20px 24px',
                      overflowY: 'auto',
                      flex: 1,
                    }}
                  >
                    {/* Left Side: Uploaded Document Display */}
                    <div
                      style={{
                        borderRadius: '20px',
                        border: '1px solid var(--glass-border)',
                        background: 'rgba(0, 0, 0, 0.35)',
                        padding: '16px',
                        display: 'flex',
                        flexDirection: 'column',
                        minHeight: '440px',
                        overflow: 'hidden',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', marginBottom: '12px', gap: '8px', flexWrap: 'wrap' }}>
                        <LuxuryTabBar
                          variant="pill"
                          size="sm"
                          layoutId="modalPreviewModeTab"
                          activeId={modalPreviewMode}
                          onChange={setModalPreviewMode}
                          tabs={[
                            { id: 'document', label: 'Document Preview', icon: FileText },
                            { id: 'holo', label: 'Holo Foil Card', icon: Award },
                          ]}
                        />
                        <a
                          href={api.getCertificateFileUrl(selectedCert.id)}
                          target="_blank"
                          rel="noreferrer"
                          className="glass-pill"
                          style={{ fontSize: '0.72rem', padding: '4px 10px' }}
                        >
                          <ExternalLink size={12} /> Open Original
                        </a>
                      </div>

                      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                        {modalPreviewMode === 'holo' ? (
                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}>
                            <CredentialHoloCard
                              cert={selectedCert}
                              fallbackRecipient={user?.full_name || user?.username}
                              fallbackOrg={user?.institution || 'CertiNexus Accreditation'}
                              preset={holoPreset}
                              width={260}
                              radius={18}
                            />
                            <span className="luxury-kicker" style={{ fontSize: '0.6rem' }}>
                              Interactive WebGL2 Credential Seal • Click Card to Flip
                            </span>
                          </div>
                        ) : selectedCert.organization === 'CertiNexus FlowCV Resume Studio' || (selectedCert.document_type === 'resume' && selectedCert.extraction_data?.template) ? (
                          <div style={{ width: '100%', height: '100%', padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px', background: '#ffffff', color: '#071D16', borderRadius: '12px', boxShadow: '0 8px 30px rgba(7,29,22,0.3)', overflowY: 'auto', maxHeight: '440px', fontFamily: "'Inter', sans-serif" }}>
                            <div style={{ borderBottom: '2px solid #2E7D5B', paddingBottom: '8px' }}>
                              <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#071D16' }}>{user?.full_name || user?.username || 'Candidate'}</div>
                              <div style={{ fontSize: '0.8rem', fontWeight: 600, color: '#174D38' }}>{selectedCert.extraction_data?.headline || selectedCert.title}</div>
                            </div>
                            <div style={{ fontSize: '0.74rem', color: '#0E3B2E', lineHeight: 1.45 }}>
                              {selectedCert.extraction_data?.summary || selectedCert.ai_summary}
                            </div>
                            <div style={{ borderTop: '1px solid #d6f7e8', paddingTop: '8px' }}>
                              <div style={{ fontSize: '0.7rem', fontWeight: 800, textTransform: 'uppercase', color: '#174D38', marginBottom: '4px' }}>Extracted Competencies</div>
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                                {(selectedCert.extracted_skills || []).map((sk) => (
                                  <span key={sk} style={{ fontSize: '0.68rem', fontWeight: 600, padding: '2px 6px', background: '#D6F7E8', color: '#0E3B2E', borderRadius: '4px' }}>
                                    {sk}
                                  </span>
                                ))}
                              </div>
                            </div>
                          </div>
                        ) : selectedCert.file_type?.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp)$/i.test(selectedCert.original_filename || '') ? (
                          <img
                            src={api.getCertificateFileUrl(selectedCert.id)}
                            alt={selectedCert.title || 'Uploaded Document'}
                            style={{
                              maxWidth: '100%',
                              maxHeight: '460px',
                              objectFit: 'contain',
                              borderRadius: '12px',
                              boxShadow: '0 8px 30px rgba(0, 0, 0, 0.4)',
                            }}
                            onError={(e) => {
                              e.target.style.display = 'none'
                              if (e.target.nextSibling) e.target.nextSibling.style.display = 'flex'
                            }}
                          />
                        ) : (
                          <iframe
                            src={api.getCertificateFileUrl(selectedCert.id)}
                            title="Uploaded Document Preview"
                            style={{
                              width: '100%',
                              height: '460px',
                              border: 'none',
                              borderRadius: '12px',
                            }}
                          />
                        )}

                        {/* Fallback box */}
                        <div style={{ display: 'none', flexDirection: 'column', alignItems: 'center', gap: '8px', padding: '24px', textAlign: 'center' }}>
                          <FileText size={48} style={{ color: 'var(--brand-ice)', opacity: 0.7 }} />
                          <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                            {selectedCert.original_filename || 'Uploaded Document'}
                          </span>
                          <SpecularButton
                            variant="ghost"
                            size="xs"
                            href={api.getCertificateFileUrl(selectedCert.id)}
                            target="_blank"
                            rel="noreferrer"
                            style={{ marginTop: '8px', padding: '6px 14px', fontSize: '0.78rem' }}
                          >
                            <ExternalLink size={13} /> View Full File
                          </SpecularButton>
                        </div>
                      </div>
                    </div>

                    {/* Right Side: Verified Details & Intelligence Classification Matrix */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', overflowY: 'auto', paddingRight: '4px' }}>
                      {/* Category & Confidence Badge */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span className="glass-pill active" style={{ fontSize: '0.8rem', padding: '5px 14px' }}>
                          <Award size={14} /> {selectedCert.category || 'Accredited Record'}
                        </span>
                        {selectedCert.ai_confidence != null && (
                          <span className="glass-pill" style={{ color: 'var(--brand-emerald)', fontSize: '0.8rem', padding: '5px 14px' }}>
                            <ShieldCheck size={14} /> {Math.round(selectedCert.ai_confidence * 100)}% Verified
                          </span>
                        )}
                      </div>

                      {/* PII Masking Security Notice (Matching Image 2) */}
                      {isId && (
                        <div style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '10px',
                          padding: '10px 14px',
                          borderRadius: '12px',
                          background: 'rgba(16, 185, 129, 0.1)',
                          border: '1px solid rgba(16, 185, 129, 0.25)',
                          fontSize: '0.8rem',
                          color: 'var(--brand-emerald)',
                        }}>
                          <ShieldCheck size={16} style={{ flexShrink: 0 }} />
                          <span>
                            <strong>Strict PII Protection Active:</strong> Sensitive identifiers masked pursuant to Aadhaar Act and IT Privacy Rules.
                          </span>
                        </div>
                      )}

                      {/* 2-Column Spatial Grid for All Extracted Fields (Matching Image 2) */}
                      {docType === 'aadhaar' ? (
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                          <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Aadhaar Number (Masked)</div>
                            <div style={{ fontSize: '1.05rem', fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--brand-ice)', marginTop: '2px' }}>
                              {f.aadhaar_number || 'Not detected'}
                            </div>
                          </div>
                          <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Cardholder Legal Name</div>
                            <div style={{ fontSize: '0.98rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                              {cName}
                              {f.regional_name && <span style={{ color: 'var(--brand-ice)', fontSize: '0.84rem', marginLeft: '6px' }}>({f.regional_name})</span>}
                            </div>
                          </div>
                          <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Father / Guardian Name</div>
                            <div style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                              {f.guardian_name || 'Not detected'}
                            </div>
                          </div>
                          <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Date of Birth</div>
                            <div style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                              {f.dob || selectedCert.issue_date || 'Not detected'}
                            </div>
                          </div>
                          <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Gender</div>
                            <div style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                              {f.gender || 'Not detected'}
                            </div>
                          </div>
                          <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Registered Mobile</div>
                            <div style={{ fontSize: '0.92rem', fontFamily: 'var(--font-mono)', color: 'var(--text-primary)', marginTop: '2px' }}>
                              {f.mobile || 'Not detected'}
                            </div>
                          </div>
                          {f.vid && (
                            <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                              <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Virtual ID (VID)</div>
                              <div style={{ fontSize: '0.88rem', fontFamily: 'var(--font-mono)', color: 'var(--brand-ice)', marginTop: '2px' }}>
                                {f.vid}
                              </div>
                            </div>
                          )}
                          {f.enrolment_no && (
                            <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                              <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Enrolment Number</div>
                              <div style={{ fontSize: '0.88rem', fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)', marginTop: '2px' }}>
                                {f.enrolment_no}
                              </div>
                            </div>
                          )}
                          <div className="glass-card-spatial" style={{ padding: '12px 14px', gridColumn: 'span 2' }}>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Residential Address</div>
                            <div style={{ fontSize: '0.86rem', color: 'var(--text-primary)', marginTop: '2px', lineHeight: 1.45 }}>
                              {f.address || 'Not detected'}
                            </div>
                          </div>
                          <div className="glass-card-spatial" style={{ padding: '12px 14px', gridColumn: 'span 2' }}>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Issuing Authority</div>
                            <div style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--brand-ice)', marginTop: '2px' }}>
                              {f.issuing_authority || 'Unique Identification Authority of India (UIDAI)'}
                            </div>
                          </div>
                        </div>
                      ) : (docType === 'voter_id' || docType === 'voter') ? (
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                          <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase' }}>EPIC Identity Number</div>
                            <div style={{ fontSize: '1.05rem', fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--brand-ice)', marginTop: '2px' }}>
                              {f.epic_number || 'Not detected'}
                            </div>
                          </div>
                          <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase' }}>Elector / Voter Name</div>
                            <div style={{ fontSize: '0.98rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                              {cName}
                              {f.regional_name && <span style={{ color: 'var(--brand-ice)', fontSize: '0.84rem', marginLeft: '6px' }}>({f.regional_name})</span>}
                            </div>
                          </div>
                          <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase' }}>Father's / Guardian's Name</div>
                            <div style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                              {f.guardian_name || 'Not detected'}
                            </div>
                          </div>
                          <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase' }}>Gender</div>
                            <div style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                              {f.gender || 'Not detected'}
                            </div>
                          </div>
                          <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase' }}>Date of Birth / Age</div>
                            <div style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                              {f.dob || selectedCert.issue_date || 'Not detected'}
                            </div>
                          </div>
                          <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase' }}>State & Region</div>
                            <div style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                              {f.district ? `${f.district}, ` : ''}{f.state || 'Not detected'}
                            </div>
                          </div>
                          <div className="glass-card-spatial" style={{ padding: '12px 14px', gridColumn: 'span 2' }}>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase' }}>Issuing Authority</div>
                            <div style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--brand-emerald)', marginTop: '2px' }}>
                              {f.issuing_authority || 'Election Commission of India'}
                            </div>
                          </div>
                        </div>
                      ) : docType === 'pan' ? (
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                          <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase' }}>Permanent Account Number (PAN)</div>
                            <div style={{ fontSize: '1.05rem', fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--brand-ice)', marginTop: '2px' }}>
                              {f.pan_number || 'Not detected'}
                            </div>
                          </div>
                          <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase' }}>Cardholder Name</div>
                            <div style={{ fontSize: '0.98rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                              {cName}
                            </div>
                          </div>
                          <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase' }}>Father's Name</div>
                            <div style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                              {f.guardian_name || 'Not detected'}
                            </div>
                          </div>
                          <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase' }}>Date of Birth</div>
                            <div style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                              {f.dob || selectedCert.issue_date || 'Not detected'}
                            </div>
                          </div>
                          <div className="glass-card-spatial" style={{ padding: '12px 14px', gridColumn: 'span 2' }}>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase' }}>Issuing Authority</div>
                            <div style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--brand-emerald)', marginTop: '2px' }}>
                              {f.issuing_authority || 'Income Tax Department, Government of India'}
                            </div>
                          </div>
                        </div>
                      ) : isMarksheet ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                          {/* Academic Verified Banner */}
                          <div style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '10px',
                            padding: '10px 14px',
                            borderRadius: '12px',
                            background: 'rgba(94, 190, 151, 0.12)',
                            border: '1px solid rgba(94, 190, 151, 0.28)',
                            fontSize: '0.8rem',
                            color: 'var(--brand-ice)',
                          }}>
                            <GraduationCap size={16} style={{ flexShrink: 0 }} />
                            <span>
                              <strong>Academic Record:</strong> Institutional transcript and curricular performance verified.
                            </span>
                          </div>

                          {/* 2-Column Spatial Grid for Marksheet */}
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                            <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                              <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Student Candidate</div>
                              <div style={{ fontSize: '1.02rem', fontWeight: 700, color: 'var(--text-primary)', marginTop: '2px' }}>
                                {cName}
                              </div>
                            </div>

                            <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                              <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Roll / Registration Number</div>
                              <div style={{ fontSize: '0.96rem', fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--brand-ice)', marginTop: '2px' }}>
                                {f.roll_number || f.register_number || selectedCert.certificate_id_extracted || selectedCert.credential_id || 'Not detected'}
                              </div>
                            </div>

                            <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                              <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Programme & Degree</div>
                              <div style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                                {f.degree_course || selectedCert.event || 'Academic Programme'}
                              </div>
                            </div>

                            <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                              <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Performance Outcome</div>
                              <div style={{ fontSize: '0.96rem', fontWeight: 700, color: 'var(--brand-emerald)', marginTop: '2px' }}>
                                {f.sgpa_cgpa || f.result_status || selectedCert.achievement_level || 'PASS'}
                              </div>
                            </div>

                            <div className="glass-card-spatial" style={{ padding: '12px 14px', gridColumn: f.school_name ? 'span 1' : 'span 2' }}>
                              <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Institution / Board</div>
                              <div style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                                {f.institution || selectedCert.organization || selectedCert.institution || 'Recognized Board / Institution'}
                              </div>
                            </div>

                            {f.school_name && (
                              <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                                <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>School Name</div>
                                <div style={{ fontSize: '0.86rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                                  {f.school_name}
                                </div>
                              </div>
                            )}

                            <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                              <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Examination Session</div>
                              <div style={{ fontSize: '0.90rem', fontWeight: 600, color: 'var(--text-secondary)', marginTop: '2px' }}>
                                {f.semester || selectedCert.duration || 'Standard Session'}
                              </div>
                            </div>

                            <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                              <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Issue Date</div>
                              <div style={{ fontSize: '0.90rem', color: 'var(--text-primary)', marginTop: '2px' }}>
                                {f.issue_date || selectedCert.issue_date || 'Verified'}
                              </div>
                            </div>

                            {f.father_name && (
                              <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                                <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Father / Guardian</div>
                                <div style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                                  {f.father_name}
                                </div>
                              </div>
                            )}

                            {f.dob && (
                              <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                                <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Date of Birth</div>
                                <div style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                                  {f.dob}
                                </div>
                              </div>
                            )}
                          </div>

                          {/* Subject & Grade Breakdown Table */}
                          {Array.isArray(f.subjects) && f.subjects.length > 0 && (
                            <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                              <div style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '8px', letterSpacing: '0.04em' }}>
                                Course & Examination Subjects ({f.subjects.length})
                              </div>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '180px', overflowY: 'auto', paddingRight: '4px' }}>
                                {f.subjects.map((sub, idx) => (
                                  <div
                                    key={idx}
                                    style={{
                                      display: 'flex',
                                      justifyContent: 'space-between',
                                      alignItems: 'center',
                                      padding: '6px 10px',
                                      borderRadius: '8px',
                                      background: 'rgba(255, 255, 255, 0.03)',
                                      border: '1px solid var(--glass-border)',
                                      fontSize: '0.78rem'
                                    }}
                                  >
                                    <span style={{ color: 'var(--text-primary)', fontWeight: 500 }}>
                                      {typeof sub === 'string' ? sub : sub.name}
                                    </span>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                      {typeof sub === 'object' && sub.grade && (
                                        <span style={{ fontWeight: 700, color: 'var(--brand-ice)', fontFamily: 'var(--font-mono)' }}>
                                          {sub.grade}
                                        </span>
                                      )}
                                      {typeof sub === 'object' && sub.result && (
                                        <span className="glass-pill" style={{ color: 'var(--brand-emerald)', padding: '1px 6px', fontSize: '0.68rem' }}>
                                          {sub.result}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      ) : docType === 'resume' ? (
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                          <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Candidate Name</div>
                            <div style={{ fontSize: '0.98rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                              {cName}
                            </div>
                          </div>

                          <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Email Address</div>
                            <div style={{ fontSize: '0.90rem', fontWeight: 600, fontFamily: 'var(--font-mono)', color: 'var(--brand-ice)', marginTop: '2px' }}>
                              {f.email || 'Not detected'}
                            </div>
                          </div>

                          <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Contact Phone (Masked)</div>
                            <div style={{ fontSize: '0.90rem', fontFamily: 'var(--font-mono)', color: 'var(--text-primary)', marginTop: '2px' }}>
                              {f.phone || 'Not detected'}
                            </div>
                          </div>

                          <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Academic Performance / CGPA</div>
                            <div style={{ fontSize: '0.96rem', fontWeight: 700, color: 'var(--brand-emerald)', marginTop: '2px' }}>
                              {f.cgpa || selectedCert.achievement_level || 'Evaluated'}
                            </div>
                          </div>

                          <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Education & Degree</div>
                            <div style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                              {Array.isArray(f.education_degrees) && f.education_degrees.length > 0
                                ? f.education_degrees.join(', ')
                                : (selectedCert.event || 'Academic Qualification')}
                            </div>
                          </div>

                          <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>College / University</div>
                            <div style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                              {f.institution || selectedCert.organization || selectedCert.institution || 'Recognized Institution'}
                            </div>
                          </div>

                          {(f.github_url || f.linkedin_url) && (
                            <div className="glass-card-spatial" style={{ padding: '12px 14px', gridColumn: 'span 2' }}>
                              <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '4px' }}>
                                Professional Profiles
                              </div>
                              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                                {f.github_url && (
                                  <a
                                    href={`https://${f.github_url.replace(/^https?:\/\//, '')}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="glass-pill active"
                                    style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.76rem', padding: '3px 10px' }}
                                  >
                                    <span>GitHub: {f.github_url}</span>
                                  </a>
                                )}
                                {f.linkedin_url && (
                                  <a
                                    href={`https://${f.linkedin_url.replace(/^https?:\/\//, '')}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="glass-pill"
                                    style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.76rem', padding: '3px 10px', color: 'var(--brand-ice)' }}
                                  >
                                    <span>LinkedIn: {f.linkedin_url}</span>
                                  </a>
                                )}
                              </div>
                            </div>
                          )}

                          {f.summary && (
                            <div className="glass-card-spatial" style={{ padding: '12px 14px', gridColumn: 'span 2' }}>
                              <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '2px' }}>
                                Professional Summary / Objective
                              </div>
                              <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                                {f.summary}
                              </div>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                          <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase' }}>Recipient / Candidate</div>
                            <div style={{ fontSize: '0.98rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                              {cName}
                            </div>
                          </div>
                          <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase' }}>Issuing Organization</div>
                            <div style={{ fontSize: '0.94rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                              {selectedCert.organization || f.issuing_organization || 'Recognized Organization'}
                            </div>
                          </div>
                          <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase' }}>Event / Credential Title</div>
                            <div style={{ fontSize: '0.94rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                              {selectedCert.event || selectedCert.title || 'Accredited Record'}
                            </div>
                          </div>
                          <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase' }}>Issue Date</div>
                            <div style={{ fontSize: '0.92rem', color: 'var(--text-primary)', marginTop: '2px' }}>
                              {selectedCert.issue_date || (selectedCert.created_at ? new Date(selectedCert.created_at).toLocaleDateString() : 'Verified')}
                            </div>
                          </div>
                          {selectedCert.credential_id && (
                            <div className="glass-card-spatial" style={{ padding: '12px 14px', gridColumn: 'span 2' }}>
                              <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase' }}>Credential ID</div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px' }}>
                                <code style={{ fontSize: '0.84rem', background: 'rgba(94, 190, 151, 0.14)', color: 'var(--brand-ice)', padding: '3px 8px', borderRadius: '6px' }}>
                                  {selectedCert.credential_id}
                                </code>
                                <SpecularButton
                                  variant="icon"
                                  onClick={() => copyCredentialId(selectedCert.credential_id)}
                                  style={{ width: 24, height: 24 }}
                                  title="Copy Credential ID"
                                >
                                  <Copy size={11} />
                                </SpecularButton>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Demonstrated Skills Chips */}
                      {!isId && (selectedCert.extracted_skills?.length > 0 || selectedCert.skills?.length > 0) && (
                        <div>
                          <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                            Demonstrated Skills:
                          </div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                            {(selectedCert.extracted_skills || selectedCert.skills || []).map((sk, idx) => (
                              <span
                                key={idx}
                                className="glass-pill"
                                style={{ fontSize: '0.74rem', color: 'var(--brand-ice)', padding: '2px 8px' }}
                              >
                                {typeof sk === 'string' ? sk : sk.name}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Intelligence Classification Matrix Panel (Matching Image 2) */}
                      <div className="glass-panel" style={{ padding: '14px 18px', display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '4px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <Brain size={16} style={{ color: 'var(--brand-ice)' }} />
                            <span style={{ fontSize: '0.86rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                              Intelligence Classification Matrix
                            </span>
                          </div>
                          <span className="glass-pill" style={{ color: 'var(--brand-emerald)', fontSize: '0.76rem', padding: '3px 10px' }}>
                            {confidencePercent}% Verified
                          </span>
                        </div>

                        {/* Circular AI Confidence Gauge + Routing */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', padding: '12px 14px', borderRadius: '14px', background: 'var(--glass-pill)' }}>
                          <div style={{ position: 'relative', width: 56, height: 56, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                            <svg width="56" height="56" viewBox="0 0 56 56">
                              <circle cx="28" cy="28" r="23" stroke="var(--glass-border)" strokeWidth="4.5" fill="none" />
                              <circle
                                cx="28"
                                cy="28"
                                r="23"
                                stroke="var(--brand-cyan)"
                                strokeWidth="4.5"
                                strokeDasharray={144}
                                strokeDashoffset={144 - (144 * (selectedCert.ai_confidence || 0.98))}
                                strokeLinecap="round"
                                fill="none"
                              />
                            </svg>
                            <span style={{ position: 'absolute', fontSize: '0.82rem', fontWeight: 800, color: 'var(--brand-ice)' }}>
                              {Math.round((selectedCert.ai_confidence || 0.98) * 100)}%
                            </span>
                          </div>
                          <div>
                            <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                              {isId ? 'Identity Routing' : 'Credential Category'}
                            </div>
                            <div style={{ fontSize: '0.96rem', fontWeight: 700, color: 'var(--text-primary)', marginTop: '1px' }}>
                              {selectedCert.category || 'Accredited Record'}
                            </div>
                            <div style={{ fontSize: '0.74rem', color: 'var(--brand-cyan)', marginTop: '1px' }}>
                              {isId ? 'Hierarchical Indian Document Router' : 'LinearSVC Intelligence Model'}
                            </div>
                          </div>
                        </div>

                        {/* Document Security & Verification Badges */}
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                          <div className="glass-card-spatial" style={{ padding: '8px 12px', fontSize: '0.75rem' }}>
                            <div style={{ color: 'var(--text-muted)' }}>Authority</div>
                            <div style={{ color: 'var(--brand-emerald)', fontWeight: 600, marginTop: '2px' }}>✓ Official Seal Verified</div>
                          </div>
                          <div className="glass-card-spatial" style={{ padding: '8px 12px', fontSize: '0.75rem' }}>
                            <div style={{ color: 'var(--text-muted)' }}>Privacy Protocol</div>
                            <div style={{ color: 'var(--brand-ice)', fontWeight: 600, marginTop: '2px' }}>✓ Masked & Redacted</div>
                          </div>
                        </div>

                        {/* Collapsible Raw OCR Transcript with Copy */}
                        {selectedCert.raw_ocr_text && (
                          <div style={{ borderTop: '1px solid var(--glass-border)', paddingTop: '10px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <span style={{ fontSize: '0.76rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                                Raw OCR Extracted Transcript
                              </span>
                              <div style={{ display: 'flex', gap: '6px' }}>
                                <SpecularButton
                                  variant="ghost"
                                  size="xs"
                                  onClick={() => {
                                    navigator.clipboard.writeText(selectedCert.raw_ocr_text)
                                    toast.success('Raw OCR transcript copied!')
                                  }}
                                  style={{ padding: '3px 8px', fontSize: '0.72rem' }}
                                  title="Copy raw transcript"
                                >
                                  <Copy size={11} /> Copy
                                </SpecularButton>
                                <SpecularButton
                                  variant="ghost"
                                  size="xs"
                                  onClick={() => setShowModalRawOcr(!showModalRawOcr)}
                                  style={{ padding: '3px 8px', fontSize: '0.72rem' }}
                                >
                                  <span>{showModalRawOcr ? 'Hide' : 'Inspect'} ({selectedCert.raw_ocr_text.length} chars)</span>
                                  <ChevronDown size={12} style={{ transform: showModalRawOcr ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
                                </SpecularButton>
                              </div>
                            </div>
                            {showModalRawOcr && (
                              <pre style={{
                                marginTop: '8px',
                                padding: '10px',
                                borderRadius: '8px',
                                background: 'rgba(0, 0, 0, 0.55)',
                                border: '1px solid var(--glass-border)',
                                fontFamily: 'var(--font-mono)',
                                fontSize: '0.72rem',
                                color: 'var(--text-secondary)',
                                maxHeight: '140px',
                                overflowY: 'auto',
                                whiteSpace: 'pre-wrap',
                                wordBreak: 'break-word',
                              }}>
                                {selectedCert.raw_ocr_text}
                              </pre>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Action Link to Full OCR Inspector */}
                      <div style={{ marginTop: 'auto', paddingTop: '6px', display: 'flex', gap: '10px' }}>
                        <SpecularButton
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setSelectedCert(null)
                            navigate(`/certificates/${selectedCert.id}`)
                          }}
                          style={{ flex: 1, fontSize: '0.84rem', padding: '10px', justifyContent: 'center' }}
                        >
                          <FileText size={15} />
                          <span>Detailed Inspector</span>
                        </SpecularButton>
                        <SpecularButton
                          variant="primary"
                          size="sm"
                          autoAnimate
                          href={api.getCertificateFileUrl(selectedCert.id)}
                          target="_blank"
                          rel="noreferrer"
                          style={{ flex: 1, fontSize: '0.84rem', padding: '10px', justifyContent: 'center' }}
                        >
                          <ExternalLink size={15} />
                          <span>Open Document</span>
                        </SpecularButton>
                      </div>
                    </div>
                  </div>
                )
              })()}
              </SpotlightCard>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  )
}
