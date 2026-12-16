/**
 * CertiNexus AI — Verified Public Portfolio Showcase
 * External View with Atmospheric Liquid Glass & Cryptographic Attestation
 */

import { useQuery } from '@tanstack/react-query'
import { useParams, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Award, Sparkles, MapPin, Calendar, ShieldCheck, ExternalLink, ArrowLeft } from 'lucide-react'
import api from '../lib/api.js'
import GlassSurface from '../components/common/GlassSurface.jsx'
import SpotlightCard from '../components/common/SpotlightCard.jsx'
import SpecularButton from '../components/common/SpecularButton.jsx'
import AnimatedContent from '../components/common/AnimatedContent.jsx'
import FadeContent from '../components/common/FadeContent.jsx'

export default function PublicPortfolio() {
  const { username, token } = useParams()
  const navigate = useNavigate()
  const isSharedToken = Boolean(token)
  const { data: portfolio, isLoading, error } = useQuery({
    queryKey: isSharedToken ? ['shared-portfolio', token] : ['public-portfolio', username],
    queryFn: () => (isSharedToken ? api.getSharedPortfolio(token) : api.getPublicPortfolio(username)),
  })

  if (isLoading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative', zIndex: 1 }}>
        <div style={{ width: 48, height: 48, borderRadius: '50%', border: '2px solid var(--brand-ice)', borderTopColor: 'transparent', animation: 'spin 1s linear infinite' }} />
      </div>
    )
  }

  if (error || !portfolio) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative', zIndex: 1, padding: '24px' }}>
        <SpotlightCard className="glass-panel" style={{ padding: '48px 36px', textAlign: 'center', maxWidth: 480 }}>
          <ShieldCheck size={48} style={{ color: 'var(--brand-ice)', margin: '0 auto 16px' }} />
          <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.4rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '8px' }}>
            Portfolio Not Available
          </h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginBottom: '24px' }}>
            {isSharedToken
              ? 'This scoped recruiter link has expired, been revoked, or does not exist.'
              : 'This portfolio is set to private by the student or does not exist.'}
          </p>
          <SpecularButton variant="primary" size="md" onClick={() => navigate('/')}>
            Return to CertiNexus AI
          </SpecularButton>
        </SpotlightCard>
      </div>
    )
  }

  const {
    user,
    certificates = [],
    skills: rawSkills = [],
    skill_graph,
    portfolio_completeness = 0,
    privacy_notice,
    share_title,
  } = portfolio
  const skills = rawSkills.length > 0
    ? rawSkills
    : (skill_graph?.skills || []).map((s) => s.skill)

  return (
    <div style={{ height: '100vh', overflowY: 'auto', overflowX: 'hidden', position: 'relative', zIndex: 1 }}>
      {/* Top Banner Island */}
      <header
        className="floating-nav-island"
        style={{ padding: 0, background: 'transparent', border: 'none', boxShadow: 'none', backdropFilter: 'none', WebkitBackdropFilter: 'none' }}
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
          style={{ padding: '5px 14px', width: '100%' }}
        >
        <div className="nav-brand-island" onClick={() => navigate('/')}>
          <div className="nav-brand-logo">C</div>
          <div className="nav-brand-text">
            <span>CertiNexus</span>
            <span className="nav-brand-badge">VERIFIED</span>
          </div>
          <span className="status-beacon green" title="Verified Credential Record" />
        </div>

        <SpecularButton variant="ghost" size="sm" onClick={() => navigate('/login')} style={{ padding: '6px 16px', fontSize: '0.84rem' }}>
          Sign In to Platform
        </SpecularButton>
        </GlassSurface>
      </header>

      {/* Main Container */}
      <div className="cn-theme-scope" style={{ maxWidth: 960, margin: '0 auto', paddingTop: '110px', paddingBottom: '60px', paddingLeft: '24px', paddingRight: '24px', position: 'relative', zIndex: 10 }}>
        {/* Profile Island */}
        <FadeContent trigger="mount" effect="focus" duration={0.75}>
          <SpotlightCard
            className="glass-panel"
            style={{ padding: '40px', textAlign: 'center', marginBottom: '28px', borderRadius: '32px' }}
          >
          <div
            style={{
              width: 88,
              height: 88,
              borderRadius: '50%',
              margin: '0 auto 20px',
              background: 'linear-gradient(135deg, var(--brand-primary), var(--brand-cyan))',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '2.2rem',
              fontWeight: 800,
              color: '#ffffff',
              boxShadow: '0 0 30px rgba(94, 190, 151, 0.35)',
            }}
          >
            {(user.full_name || user.username || 'U')[0].toUpperCase()}
          </div>

          <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '2rem', fontWeight: 800, color: 'var(--text-primary)', marginBottom: '6px' }}>
            {user.full_name || user.username}
          </h1>
          {share_title && (
            <div style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--brand-ice)', marginBottom: '6px' }}>
              {share_title}
            </div>
          )}
          {privacy_notice && (
            <div style={{ fontSize: '0.74rem', color: 'var(--text-tertiary)', marginBottom: '10px' }}>
              {privacy_notice}
            </div>
          )}

          {user.institution && (
            <p style={{ color: 'var(--brand-ice)', fontSize: '0.95rem', fontWeight: 500, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
              <MapPin size={15} />
              <span>{user.institution}</span>
            </p>
          )}

          {user.bio && (
            <p style={{ color: 'var(--text-secondary)', marginTop: '12px', maxWidth: '520px', margin: '12px auto 0', fontSize: '0.92rem' }}>
              {user.bio}
            </p>
          )}

          {/* Attestation Stats */}
          <div style={{ display: 'flex', gap: '28px', justifyContent: 'center', marginTop: '28px' }}>
            <div>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.8rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                {certificates.length}
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Verified Certs
              </div>
            </div>

            <div style={{ width: 1, height: 40, background: 'var(--glass-border)' }} />

            <div>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.8rem', fontWeight: 800, color: 'var(--brand-primary-light)' }}>
                {skills.length}
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Extracted Skills
              </div>
            </div>

            <div style={{ width: 1, height: 40, background: 'var(--glass-border)' }} />

            <div>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.8rem', fontWeight: 800, color: 'var(--brand-emerald)' }}>
                {portfolio_completeness}%
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Completeness
              </div>
            </div>
          </div>
          </SpotlightCard>
        </FadeContent>

        {/* Skills Section */}
        {skills.length > 0 && (
          <AnimatedContent trigger="mount" distance={22} duration={0.6} delay={0.1}>
            <SpotlightCard className="glass-panel" style={{ padding: '32px', marginBottom: '28px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
              <Sparkles size={18} style={{ color: 'var(--brand-ice)' }} />
              <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.2rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                Demonstrated Competencies
              </h2>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {skills.map((s, i) => (
                <span key={i} className="glass-pill active" style={{ fontSize: '0.85rem' }}>
                  {s.skill_name}
                </span>
              ))}
            </div>
            </SpotlightCard>
          </AnimatedContent>
        )}

        {/* Certificates Section */}
        {certificates.length > 0 && (
          <AnimatedContent trigger="mount" distance={26} duration={0.65} delay={0.18}>
            <SpotlightCard className="glass-panel" style={{ padding: '32px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '20px' }}>
              <Award size={18} style={{ color: 'var(--brand-ice)' }} />
              <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.2rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                Accredited Credentials ({certificates.length})
              </h2>
            </div>

            <AnimatedContent trigger="mount" distance={18} duration={0.5} stagger={0.06} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '16px' }}>
              {certificates.map((cert, i) => (
                <SpotlightCard key={i} className="glass-card-spatial" style={{ padding: '18px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                    <span className="glass-pill active" style={{ fontSize: '0.72rem', padding: '3px 8px' }}>
                      {cert.category || 'Accredited'}
                    </span>
                  </div>
                  <h3 style={{ fontSize: '0.96rem', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '4px' }}>
                    {cert.title || 'Certificate of Completion'}
                  </h3>
                  <p style={{ fontSize: '0.78rem', color: 'var(--text-tertiary)' }}>
                    {cert.organization || 'Verified Institution'}
                  </p>
                </SpotlightCard>
              ))}
            </AnimatedContent>
            </SpotlightCard>
          </AnimatedContent>
        )}
      </div>
    </div>
  )
}
