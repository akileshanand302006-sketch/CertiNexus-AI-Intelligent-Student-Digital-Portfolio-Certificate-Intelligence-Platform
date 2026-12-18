import React, { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useParams, useNavigate } from 'react-router-dom'
import {
  Award,
  Sparkles,
  MapPin,
  Calendar,
  ShieldCheck,
  ArrowLeft,
  Copy,
  Check,
  Layers,
  LayoutGrid,
  GraduationCap,
  Search,
  Globe,
  Lock,
} from 'lucide-react'
import toast from 'react-hot-toast'
import api from '../lib/api.js'
import { useAuth } from '../lib/auth.jsx'
import { useTheme } from '../context/ThemeContext.jsx'
import { cleanDocumentTitle } from '../hooks/useSkillStats.js'
import { getCategoryMeta, categorizeSkillName, SKILL_CATEGORY_META } from '../lib/categoryMeta.js'
import GlassSurface from '../components/common/GlassSurface.jsx'
import BorderGlow from '../components/common/BorderGlow.jsx'
import SpotlightCard from '../components/common/SpotlightCard.jsx'
import SpecularButton from '../components/common/SpecularButton.jsx'
import AnimatedContent from '../components/common/AnimatedContent.jsx'
import FadeContent from '../components/common/FadeContent.jsx'
import CredentialHoloCard from '../components/portfolio/CredentialHoloCard.jsx'
import { CategoryBadge } from '../components/ui-kit/CategoryBadge.jsx'
import StatCard from '../components/ui-kit/StatCard.jsx'

export default function PublicPortfolio() {
  const { username, token } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { user: currentUser } = useAuth() ?? {}
  const { isDark } = useTheme() ?? { isDark: false }
  const isSharedToken = Boolean(token)

  const [viewMode, setViewMode] = useState('grid')
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedCategory, setSelectedCategory] = useState('All')
  const [copiedLink, setCopiedLink] = useState(false)
  const [enablingPublic, setEnablingPublic] = useState(false)

  const { data: portfolio, isLoading, error } = useQuery({
    queryKey: isSharedToken ? ['shared-portfolio', token] : ['public-portfolio', username],
    queryFn: () => (isSharedToken ? api.getSharedPortfolio(token) : api.getPublicPortfolio(username)),
    retry: 1,
  })

  const isOwnerViewing = Boolean(
    !isSharedToken
      && currentUser?.username
      && username
      && currentUser.username.toLowerCase() === username.toLowerCase()
  )

  const certificates = useMemo(() => portfolio?.certificates || [], [portfolio])

  const normalizedSkills = useMemo(() => {
    const raw = portfolio?.skills || []
    const graphSkills = portfolio?.skill_graph?.skills || []
    const baseList = raw.length > 0 ? raw : graphSkills.map((g) => ({ skill_name: g.skill, category: g.category }))
    const seen = new Set()
    const out = []
    for (const item of baseList) {
      const name = typeof item === 'string' ? item : (item?.skill_name || item?.name || '')
      const clean = String(name).trim()
      if (!clean || seen.has(clean.toLowerCase())) continue
      seen.add(clean.toLowerCase())
      out.push({
        skill_name: clean,
        category: (typeof item === 'object' && item?.category) || categorizeSkillName(clean),
      })
    }
    return out
  }, [portfolio])

  const groupedSkills = useMemo(() => {
    const groups = {}
    for (const s of normalizedSkills) {
      const cat = s.category || 'Concept'
      if (!groups[cat]) groups[cat] = []
      groups[cat].push(s)
    }
    return groups
  }, [normalizedSkills])

  const categoryCounts = useMemo(() => {
    const counts = { All: certificates.length }
    for (const cert of certificates) {
      const label = getCategoryMeta(cert.category, cert.document_type).label
      counts[label] = (counts[label] || 0) + 1
    }
    return counts
  }, [certificates])

  const filteredCertificates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return certificates.filter((cert) => {
      const meta = getCategoryMeta(cert.category, cert.document_type)
      if (selectedCategory !== 'All' && meta.label !== selectedCategory) return false
      if (!q) return true
      const title = cleanDocumentTitle(cert).toLowerCase()
      const org = (cert.organization || '').toLowerCase()
      const cat = (cert.category || '').toLowerCase()
      const skillsText = Array.isArray(cert.extracted_skills) ? cert.extracted_skills.join(' ').toLowerCase() : ''
      return title.includes(q) || org.includes(q) || cat.includes(q) || skillsText.includes(q)
    })
  }, [certificates, selectedCategory, searchQuery])

  const academicRecordsCount = useMemo(
    () =>
      certificates.filter((c) => {
        const hay = `${c.category || ''} ${c.document_type || ''}`.toLowerCase()
        return hay.includes('marksheet') || hay.includes('transcript') || hay.includes('degree') || hay.includes('academic')
      }).length,
    [certificates]
  )

  const handleCopyShowcaseLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopiedLink(true)
      toast.success('Showcase URL copied to clipboard')
      setTimeout(() => setCopiedLink(false), 1800)
    } catch {
      toast.error('Could not copy URL')
    }
  }

  const handleEnablePublicAndReload = async () => {
    setEnablingPublic(true)
    try {
      await api.updatePortfolio({ portfolio_public: true, is_public: true })
      toast.success('Portfolio is now Public — loading showcase')
      await queryClient.invalidateQueries({ queryKey: ['portfolio'] })
      await queryClient.invalidateQueries({ queryKey: ['public-portfolio', username] })
    } catch (err) {
      toast.error(err.message || 'Could not enable public portfolio')
    } finally {
      setEnablingPublic(false)
    }
  }

  if (isLoading) {
    return (
      <div
        className="cn-theme-scope"
        style={{
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px',
          alignItems: 'center',
          justifyContent: 'center',
          position: 'relative',
          zIndex: 1,
        }}
      >
        <div
          style={{
            width: 44,
            height: 44,
            borderRadius: '50%',
            border: '3px solid rgba(94, 190, 151, 0.25)',
            borderTopColor: 'var(--brand-mint, #5EBE97)',
            animation: 'spin 0.8s linear infinite',
          }}
        />
        <span style={{ fontSize: '0.88rem', color: 'var(--text-2)', fontWeight: 500 }}>
          Loading accredited portfolio showcase...
        </span>
      </div>
    )
  }

  if (error || !portfolio) {
    return (
      <div
        className="cn-theme-scope"
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          position: 'relative',
          zIndex: 1,
          padding: '24px',
        }}
      >
        <BorderGlow borderRadius={28} glowColor="155 58% 58%" backgroundColor="transparent">
          <SpotlightCard
            theme={isDark ? 'dark' : 'light'}
            className="glass-panel"
            style={{ padding: '44px 36px', textAlign: 'center', maxWidth: 500, borderRadius: 28 }}
          >
            <div
              style={{
                width: 60,
                height: 60,
                borderRadius: 18,
                margin: '0 auto 18px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'rgba(213, 183, 121, 0.16)',
                color: '#D5B779',
                border: '1px solid rgba(213, 183, 121, 0.32)',
              }}
            >
              {isOwnerViewing ? <Lock size={28} /> : <ShieldCheck size={28} />}
            </div>

            <h2
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: '1.45rem',
                fontWeight: 700,
                color: 'var(--text-1)',
                marginBottom: '10px',
              }}
            >
              {isOwnerViewing ? 'Your Portfolio is Currently Private' : 'Portfolio Not Available'}
            </h2>
            <p style={{ color: 'var(--text-2)', fontSize: '0.92rem', lineHeight: 1.55, marginBottom: '26px' }}>
              {isSharedToken
                ? 'This scoped recruiter link has expired, been revoked, or does not exist.'
                : isOwnerViewing
                  ? 'Public visibility is turned off for your account. Enable Public Showcase below to preview and share your verified credentials.'
                  : 'This portfolio is set to private by the student or does not exist.'}
            </p>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', justifyContent: 'center' }}>
              {isOwnerViewing && (
                <SpecularButton
                  size="md"
                  tint="#5EBE97"
                  tintOpacity={0.22}
                  textColor={isDark ? '#F5FBF8' : '#071D16'}
                  lineColor="#5EBE97"
                  disabled={enablingPublic}
                  onClick={handleEnablePublicAndReload}
                >
                  <Globe size={15} />
                  <span>{enablingPublic ? 'Publishing...' : 'Make Portfolio Public & View'}</span>
                </SpecularButton>
              )}
              <SpecularButton
                size="md"
                tint="#ffffff"
                tintOpacity={0.08}
                onClick={() => navigate(currentUser ? '/portfolio' : '/')}
              >
                <ArrowLeft size={15} />
                <span>{currentUser ? 'Back to Portfolio Workspace' : 'Return to CertiNexus AI'}</span>
              </SpecularButton>
            </div>
          </SpotlightCard>
        </BorderGlow>
      </div>
    )
  }

  const {
    user = {},
    portfolio_completeness = 0,
    privacy_notice,
    share_title,
  } = portfolio

  const initials = (user.full_name || user.username || 'U')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase()

  return (
    <div style={{ minHeight: '100vh', overflowX: 'hidden', position: 'relative', zIndex: 1 }}>
      {/* Lightweight Public Showcase Top Banner */}
      <header
        className="floating-nav-island"
        style={{
          padding: 0,
          background: 'transparent',
          border: 'none',
          boxShadow: 'none',
          backdropFilter: 'none',
          WebkitBackdropFilter: 'none',
        }}
      >
        <GlassSurface
          width="100%"
          height="auto"
          borderRadius={9999}
          borderWidth={0.07}
          brightness={50}
          opacity={0.93}
          blur={11}
          displace={0.5}
          backgroundOpacity={0.14}
          saturation={1.2}
          distortionScale={-180}
          redOffset={0}
          greenOffset={10}
          blueOffset={20}
          refraction
          renderer="auto"
          className="glass-surface--nav"
          style={{ padding: '6px 14px', width: '100%' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: '12px' }}>
            <div className="nav-brand-island" onClick={() => navigate(currentUser ? '/portfolio' : '/')}>
              <div className="nav-brand-logo">C</div>
              <div className="nav-brand-text">
                <span>CertiNexus</span>
                <span className="nav-brand-badge">{isSharedToken ? 'SCOPED LINK' : 'PUBLIC SHOWCASE'}</span>
              </div>
              <span className="status-beacon green" title="Verified Credential Record" />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <SpecularButton
                size="sm"
                tint="#ffffff"
                tintOpacity={0.08}
                onClick={handleCopyShowcaseLink}
                style={{ padding: '6px 14px', fontSize: '0.8rem' }}
              >
                {copiedLink ? <Check size={14} /> : <Copy size={14} />}
                <span>{copiedLink ? 'Copied URL' : 'Copy Link'}</span>
              </SpecularButton>

              <SpecularButton
                size="sm"
                tint="#5EBE97"
                tintOpacity={0.18}
                onClick={() => navigate(currentUser ? '/portfolio' : '/login')}
                style={{ padding: '6px 14px', fontSize: '0.8rem' }}
              >
                <ArrowLeft size={14} />
                <span>{currentUser ? 'Portfolio Workspace' : 'Sign In'}</span>
              </SpecularButton>
            </div>
          </div>
        </GlassSurface>
      </header>

      {/* Main Container */}
      <div
        className="cn-theme-scope"
        style={{
          maxWidth: 1080,
          margin: '0 auto',
          paddingTop: '106px',
          paddingBottom: '72px',
          paddingLeft: '24px',
          paddingRight: '24px',
          position: 'relative',
          zIndex: 10,
          display: 'flex',
          flexDirection: 'column',
          gap: '24px',
        }}
      >
        {/* Hero Profile Banner */}
        <FadeContent trigger="mount" effect="focus" duration={0.65}>
          <BorderGlow
            borderRadius={28}
            glowColor="155 58% 58%"
            colors={['#5EBE97', '#D5B779', '#2E7D5B']}
            backgroundColor="transparent"
          >
            <SpotlightCard
              theme={isDark ? 'dark' : 'light'}
              spotlightColor="#5EBE97"
              intensity={0.14}
              className="glass-panel"
              style={{ padding: '34px 32px', borderRadius: 28 }}
            >
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '24px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '20px', flex: '1 1 380px', minWidth: 0 }}>
                  <div
                    style={{
                      width: 82,
                      height: 82,
                      borderRadius: '24px',
                      flexShrink: 0,
                      background: 'linear-gradient(135deg, #0E3B2E 0%, #2E7D5B 55%, #5EBE97 100%)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '1.85rem',
                      fontWeight: 800,
                      fontFamily: 'var(--font-display)',
                      color: '#F8F7F0',
                      boxShadow: '0 10px 30px rgba(46, 125, 91, 0.35), inset 0 1px 1px rgba(255,255,255,0.28)',
                      border: '1px solid rgba(213, 183, 121, 0.45)',
                    }}
                  >
                    {initials}
                  </div>

                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          padding: '4px 10px',
                          borderRadius: 999,
                          fontSize: '11px',
                          fontWeight: 700,
                          letterSpacing: '0.07em',
                          textTransform: 'uppercase',
                          background: 'rgba(94, 190, 151, 0.16)',
                          color: isDark ? '#5EBE97' : '#174D38',
                          border: '1px solid rgba(94, 190, 151, 0.35)',
                        }}
                      >
                        <ShieldCheck size={12} />
                        {isSharedToken ? 'Verified Recruiter View' : 'Accredited Student Showcase'}
                      </span>
                      {user.username && (
                        <span style={{ fontSize: '12px', color: 'var(--text-3)', fontWeight: 500 }}>
                          @{user.username}
                        </span>
                      )}
                    </div>

                    <h1
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontSize: 'clamp(1.6rem, 2.8vw, 2.25rem)',
                        fontWeight: 800,
                        color: 'var(--text-1)',
                        lineHeight: 1.15,
                        marginBottom: '6px',
                      }}
                    >
                      {user.full_name || user.username}
                    </h1>

                    {share_title && (
                      <div style={{ fontSize: '0.94rem', fontWeight: 600, color: '#D5B779', marginBottom: '6px' }}>
                        {share_title}
                      </div>
                    )}

                    {user.institution && (
                      <div
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          fontSize: '0.9rem',
                          color: 'var(--text-2)',
                          fontWeight: 500,
                        }}
                      >
                        <MapPin size={14} style={{ color: '#5EBE97', flexShrink: 0 }} />
                        <span>{user.institution}</span>
                      </div>
                    )}

                    {user.bio && (
                      <p
                        style={{
                          color: 'var(--text-2)',
                          marginTop: '10px',
                          maxWidth: '640px',
                          fontSize: '0.9rem',
                          lineHeight: 1.55,
                        }}
                      >
                        {user.bio}
                      </p>
                    )}
                  </div>
                </div>

                {/* Right Completeness Ring Badge */}
                <div
                  style={{
                    padding: '16px 20px',
                    borderRadius: 20,
                    background: isDark ? 'rgba(7, 29, 22, 0.55)' : 'rgba(255, 255, 255, 0.6)',
                    border: '1px solid var(--border-subtle)',
                    minWidth: 185,
                    textAlign: 'left',
                  }}
                >
                  <div style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--text-3)' }}>
                    Evidence Completeness
                  </div>
                  <div
                    className="tabular-nums"
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontSize: '2rem',
                      fontWeight: 800,
                      color: isDark ? '#5EBE97' : '#0E3B2E',
                      lineHeight: 1.15,
                      marginTop: '4px',
                    }}
                  >
                    {portfolio_completeness}%
                  </div>
                  <div style={{ fontSize: '11.5px', color: 'var(--text-3)', marginTop: '4px' }}>
                    {privacy_notice || 'Private ID documents automatically excluded'}
                  </div>
                </div>
              </div>
            </SpotlightCard>
          </BorderGlow>
        </FadeContent>

        {/* Telemetry KPI Strip */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: '14px',
          }}
        >
          <StatCard
            label="Accredited Credentials"
            value={certificates.length}
            helper="Verified public documents"
            icon={Award}
            iconColor="#5EBE97"
            iconBg="rgba(94, 190, 151, 0.14)"
          />
          <StatCard
            label="Demonstrated Skills"
            value={normalizedSkills.length}
            helper="Extracted from evidence"
            icon={Sparkles}
            iconColor="#D5B779"
            iconBg="rgba(213, 183, 121, 0.16)"
          />
          <StatCard
            label="Academic Records"
            value={academicRecordsCount}
            helper="Marksheets & transcripts"
            icon={GraduationCap}
            iconColor="#477EAA"
            iconBg="rgba(71, 126, 170, 0.15)"
          />
          <StatCard
            label="Profile Readiness"
            value={portfolio_completeness}
            unit="%"
            progress={portfolio_completeness}
            helper="Verified showcase coverage"
            icon={ShieldCheck}
            iconColor="#2E7D5B"
            iconBg="rgba(46, 125, 91, 0.14)"
          />
        </div>

        {/* Demonstrated Competencies */}
        {normalizedSkills.length > 0 && (
          <AnimatedContent trigger="mount" distance={20} duration={0.55} delay={0.08}>
            <SpotlightCard
              theme={isDark ? 'dark' : 'light'}
              spotlightColor="#D5B779"
              intensity={0.11}
              className="glass-panel"
              style={{ padding: '28px', borderRadius: 24 }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', marginBottom: '18px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 10,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: 'rgba(213, 183, 121, 0.16)',
                      color: '#D5B779',
                    }}
                  >
                    <Sparkles size={17} />
                  </div>
                  <div>
                    <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-1)', margin: 0 }}>
                      Demonstrated Competencies ({normalizedSkills.length})
                    </h2>
                    <div style={{ fontSize: '12px', color: 'var(--text-3)' }}>
                      Normalized technical &amp; academic skills linked to uploaded certificates
                    </div>
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {Object.entries(groupedSkills).map(([cat, list]) => {
                  const meta = SKILL_CATEGORY_META[cat] || { color: '#5EBE97', label: cat }
                  return (
                    <div key={cat}>
                      <div
                        style={{
                          fontSize: '11px',
                          fontWeight: 700,
                          textTransform: 'uppercase',
                          letterSpacing: '0.07em',
                          color: meta.color || 'var(--text-3)',
                          marginBottom: '8px',
                        }}
                      >
                        {meta.label || cat} ({list.length})
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                        {list.map((s) => (
                          <span
                            key={s.skill_name}
                            className="glass-pill active"
                            style={{
                              fontSize: '0.82rem',
                              padding: '5px 12px',
                              borderColor: `color-mix(in srgb, ${meta.color || '#5EBE97'} 35%, transparent)`,
                            }}
                          >
                            <span
                              style={{
                                width: 6,
                                height: 6,
                                borderRadius: '50%',
                                background: meta.color || '#5EBE97',
                                display: 'inline-block',
                              }}
                            />
                            {s.skill_name}
                          </span>
                        ))}
                      </div>
                    </div>
                  )
                })}
              </div>
            </SpotlightCard>
          </AnimatedContent>
        )}

        {/* Accredited Credentials Section */}
        <AnimatedContent trigger="mount" distance={24} duration={0.6} delay={0.14}>
          <SpotlightCard
            theme={isDark ? 'dark' : 'light'}
            spotlightColor="#5EBE97"
            intensity={0.12}
            className="glass-panel"
            style={{ padding: '28px', borderRadius: 24 }}
          >
            {/* Header + View Switcher */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '14px',
                marginBottom: '18px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 10,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: 'rgba(94, 190, 151, 0.16)',
                    color: '#5EBE97',
                  }}
                >
                  <Award size={17} />
                </div>
                <div>
                  <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-1)', margin: 0 }}>
                    Accredited Credentials ({filteredCertificates.length})
                  </h2>
                  <div style={{ fontSize: '12px', color: 'var(--text-3)' }}>
                    Verified certificates, academic transcripts, and portfolio artifacts
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  className={`glass-pill ${viewMode === 'grid' ? 'active' : ''}`}
                  style={{ cursor: 'pointer', fontSize: '12.5px' }}
                >
                  <LayoutGrid size={13} />
                  Grid View
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('holo')}
                  className={`glass-pill ${viewMode === 'holo' ? 'active' : ''}`}
                  style={{ cursor: 'pointer', fontSize: '12.5px' }}
                >
                  <Layers size={13} />
                  Holo Deck
                </button>
              </div>
            </div>

            {/* Search & Category Filter */}
            {certificates.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '20px' }}>
                <div style={{ position: 'relative', maxWidth: 420 }}>
                  <Search
                    size={15}
                    style={{
                      position: 'absolute',
                      left: 12,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: 'var(--text-3)',
                      pointerEvents: 'none',
                    }}
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter credentials, issuers, or skills..."
                    style={{
                      width: '100%',
                      padding: '9px 14px 9px 36px',
                      borderRadius: 12,
                      border: '1px solid var(--border-subtle)',
                      background: isDark ? 'rgba(7, 29, 22, 0.5)' : 'rgba(255, 255, 255, 0.72)',
                      color: 'var(--text-1)',
                      fontSize: '0.86rem',
                      outline: 'none',
                    }}
                  />
                </div>

                {Object.keys(categoryCounts).length > 2 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                    {Object.entries(categoryCounts).map(([catLabel, count]) => (
                      <button
                        key={catLabel}
                        type="button"
                        onClick={() => setSelectedCategory(catLabel)}
                        className={`glass-pill ${selectedCategory === catLabel ? 'active' : ''}`}
                        style={{ cursor: 'pointer', fontSize: '12px' }}
                      >
                        {catLabel} ({count})
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {filteredCertificates.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '36px 16px', color: 'var(--text-3)', fontSize: '0.9rem' }}>
                {certificates.length === 0
                  ? 'No public credentials have been published yet.'
                  : 'No credentials match your current filter.'}
              </div>
            ) : viewMode === 'holo' ? (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))',
                  gap: '24px',
                  justifyItems: 'center',
                  paddingTop: '6px',
                }}
              >
                {filteredCertificates.map((cert, i) => (
                  <CredentialHoloCard
                    key={cert.id || i}
                    cert={cert}
                    fallbackTitle={cleanDocumentTitle(cert)}
                    fallbackOrg={cert.organization || 'Verified Institution'}
                    fallbackRecipient={user.full_name || user.username || 'Scholar'}
                    fallbackCategory={getCategoryMeta(cert.category, cert.document_type).label}
                    width={255}
                    radius={16}
                  />
                ))}
              </div>
            ) : (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
                  gap: '16px',
                }}
              >
                {filteredCertificates.map((cert, i) => {
                  const meta = getCategoryMeta(cert.category, cert.document_type)
                  const rawConf = typeof cert.confidence === 'number'
                    ? (cert.confidence <= 1 ? Math.round(cert.confidence * 100) : Math.round(cert.confidence))
                    : null
                  const certSkills = Array.isArray(cert.extracted_skills) ? cert.extracted_skills.slice(0, 4) : []
                  const dateLabel = cert.issue_date || cert.date || (cert.created_at ? String(cert.created_at).slice(0, 10) : null)

                  return (
                    <SpotlightCard
                      key={cert.id || i}
                      theme={isDark ? 'dark' : 'light'}
                      spotlightColor={meta.color || '#5EBE97'}
                      intensity={0.14}
                      className="glass-card-spatial"
                      style={{
                        padding: '20px',
                        borderRadius: 18,
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        gap: '12px',
                      }}
                    >
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
                          <CategoryBadge category={cert.category} docType={cert.document_type} />
                          {rawConf !== null && (
                            <span
                              className="tabular-nums"
                              style={{
                                fontSize: '11.5px',
                                fontWeight: 700,
                                color: rawConf >= 75 ? '#5EBE97' : '#D5B779',
                              }}
                            >
                              {rawConf}% AI conf
                            </span>
                          )}
                        </div>

                        <h3
                          style={{
                            fontFamily: 'var(--font-display)',
                            fontSize: '1rem',
                            fontWeight: 700,
                            color: 'var(--text-1)',
                            lineHeight: 1.3,
                            marginBottom: '6px',
                          }}
                        >
                          {cleanDocumentTitle(cert)}
                        </h3>

                        <p style={{ fontSize: '0.82rem', color: 'var(--text-2)', margin: 0 }}>
                          {cert.organization || 'Verified Institution'}
                        </p>

                        {dateLabel && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11.5px', color: 'var(--text-3)', marginTop: '6px' }}>
                            <Calendar size={12} />
                            <span>{dateLabel}</span>
                          </div>
                        )}
                      </div>

                      {certSkills.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', paddingTop: '8px', borderTop: '1px solid var(--border-subtle)' }}>
                          {certSkills.map((sk, idx) => (
                            <span
                              key={idx}
                              style={{
                                fontSize: '11px',
                                fontWeight: 600,
                                padding: '2px 8px',
                                borderRadius: 999,
                                background: isDark ? 'rgba(94, 190, 151, 0.12)' : 'rgba(14, 59, 46, 0.08)',
                                color: 'var(--text-2)',
                              }}
                            >
                              {typeof sk === 'string' ? sk : (sk.skill_name || '')}
                            </span>
                          ))}
                        </div>
                      )}
                    </SpotlightCard>
                  )
                })}
              </div>
            )}
          </SpotlightCard>
        </AnimatedContent>
      </div>
    </div>
  )
}
