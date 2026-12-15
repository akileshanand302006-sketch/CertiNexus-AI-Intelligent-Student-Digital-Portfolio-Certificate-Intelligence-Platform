/**
 * CertiNexus AI — Single-Screen Cinematic Experience & Liquid Glass System
 * Seamless single-page tab switcher without vertical scrolling
 */

import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useNavigate } from 'react-router-dom'
import {
  LayoutDashboard, Upload, Sparkles, BarChart3,
  User, FileText, Bot, ArrowRight, Play, Sun, Moon,
  ChevronRight, ChevronLeft, Award, ShieldCheck, Zap
} from 'lucide-react'
import { usePointerDepth } from '../hooks/usePointerDepth.js'
import { useTheme } from '../context/ThemeContext.jsx'
import { useAuth } from '../lib/auth.jsx'
import GlassSurface from '../components/common/GlassSurface.jsx'
import SpotlightCard from '../components/common/SpotlightCard.jsx'
import SpecularButton from '../components/common/SpecularButton.jsx'
import AnimatedContent from '../components/common/AnimatedContent.jsx'
import FadeContent from '../components/common/FadeContent.jsx'
import GooeyNav from '../components/layout/GooeyNav.jsx'
import CredentialHoloCard, { inferHoloPreset } from '../components/portfolio/CredentialHoloCard.jsx'

export const landingTabs = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    icon: LayoutDashboard,
    badge: 'Spatial Workspace',
    title: 'Intelligent Student Workspace',
    description: 'Transform verified credentials and achievements into structured, searchable intelligence with live metrics and skill synthesis.',
    action: 'Enter Dashboard',
    route: '/dashboard',
    scene: 0,
  },
  {
    id: 'upload',
    label: 'Upload',
    icon: Upload,
    badge: 'Scanning Chamber',
    title: 'Document Processing & Auto-Extraction',
    description: 'Drag & drop certificates directly into a translucent scanning chamber with real-time text detection, organization recognition, and entity extraction.',
    action: 'Upload Certificate',
    route: '/upload',
    scene: 2,
  },
  {
    id: 'portfolio',
    label: 'Portfolio',
    icon: User,
    badge: 'Digital Credential Web',
    title: 'Verified Digital Portfolio & Document Viewer',
    description: 'Interactive digital portfolio with instant document preview, verified achievement badges, competency profiles, and shareable public links.',
    action: 'Preview Portfolio',
    route: '/portfolio',
    scene: 3,
  },
  {
    id: 'skills',
    label: 'Skills',
    icon: Sparkles,
    badge: 'Competency Graph',
    title: 'Skill Intelligence Constellation',
    description: 'Extracted competencies form glowing glass chips mapping academic achievements into verified industry and software skills.',
    action: 'Explore Skills',
    route: '/skills',
    scene: 5,
  },
  {
    id: 'analytics',
    label: 'Analytics',
    icon: BarChart3,
    badge: 'Achievement Analytics',
    title: 'Visual Analytics & Readiness Index',
    description: 'Comprehensive visual breakdowns of your achievements across categories, skill growth timelines, and academic readiness indices.',
    action: 'View Analytics',
    route: '/analytics',
    scene: 4,
  },
  {
    id: 'resume',
    label: 'Resume',
    icon: FileText,
    badge: 'ATS-Optimized Engine',
    title: 'Automated Resume Synthesis',
    description: 'Generate formatted, ATS-compliant resumes directly from verified certificate achievements, course milestones, and extracted skills.',
    action: 'Build Resume',
    route: '/resume',
    scene: 5,
  },
  {
    id: 'assistant',
    label: 'AI Assistant',
    icon: Bot,
    badge: 'Intelligent Advisor',
    title: 'Certificate & Career AI Assistant',
    description: 'Ask questions about your uploaded certificates, query verified skills and dates, detect career skill gaps, and receive personalized certification suggestions.',
    action: 'Launch Assistant',
    route: '/assistant',
    scene: 5,
  },
]

export default function Landing() {
  usePointerDepth()
  const { user } = useAuth()
  const { isDark, toggleTheme } = useTheme()
  const navigate = useNavigate()
  const [activeTabIdx, setActiveTabIdx] = useState(0)

  const currentTab = landingTabs[activeTabIdx] || landingTabs[0]
  const gooeyTabMap = [0, 1, 2, 3, 4, 6]
  const landingGooeyItems = gooeyTabMap.map((tabIdx) => {
    const tab = landingTabs[tabIdx]
    return {
      label: tab.id === 'assistant' ? 'AI Chat' : tab.label,
      href: `#${tab.id}`,
    }
  })
  const gooeyActiveIdx = gooeyTabMap.indexOf(activeTabIdx)

  const nextTab = () => {
    setActiveTabIdx((prev) => (prev + 1) % landingTabs.length)
  }

  const prevTab = () => {
    setActiveTabIdx((prev) => (prev - 1 + landingTabs.length) % landingTabs.length)
  }

  return (
    <div style={{ height: '100vh', width: '100vw', overflow: 'hidden', position: 'relative', zIndex: 1 }}>
      {/* Floating Top Liquid Glass Navigation Island */}
      <header
        className="floating-nav-island"
        style={{ padding: 0, background: 'transparent', border: 'none', boxShadow: 'none', backdropFilter: 'none', WebkitBackdropFilter: 'none' }}
        role="navigation"
        aria-label="Main Navigation"
      >
        <GlassSurface
          width="fit-content"
          height="auto"
          borderRadius={9999}
          borderWidth={0.07}
          brightness={50}
          opacity={0.93}
          blur={12}
          displace={0.5}
          backgroundOpacity={0.18}
          saturation={1.25}
          distortionScale={-180}
          redOffset={0}
          greenOffset={10}
          blueOffset={20}
          refraction
          renderer="auto"
          className="glass-surface--nav glass-surface--nav-compact"
          style={{ padding: '5px 8px 5px 16px', maxWidth: '100%' }}
        >
        <div className="nav-brand-compact" onClick={() => navigate('/')} role="button" tabIndex={0}>
          <span className="nav-brand-bracket">&lt;</span>
          <span className="nav-brand-name">CertiNexus</span>
          <span className="nav-brand-bracket">/&gt;</span>
        </div>

        {/* Compact Frameless WebGL2 GooeyNav Inside GlassSurface */}
        <div className="gooey-nav-center-slot gooey-nav-center-slot--landing">
          <GooeyNav
            items={landingGooeyItems}
            activeIndex={gooeyActiveIdx}
            onChange={(idx, _item, event) => {
              event?.preventDefault()
              setActiveTabIdx(gooeyTabMap[idx] ?? 0)
            }}
            theme={isDark ? 'dark' : 'light'}
            size="sm"
            frame={false}
            particleCount={15}
            spread={56}
            animationTime={600}
            timeVariance={300}
            gooeyness={0.5}
            wobble={0.5}
            hoverEffect
            color={isDark ? '#5EBE97' : '#174D38'}
            activeTextColor={isDark ? '#071D16' : '#D6F7E8'}
            hoverColor={isDark ? 'rgba(94, 190, 151, 0.14)' : 'rgba(23, 77, 56, 0.08)'}
            colors={isDark ? ['#5EBE97', '#D6F7E8', '#2E7D5B'] : ['#174D38', '#2E7D5B', '#5EBE97']}
            ariaLabel="Landing Feature Tabs"
            className="gooey-nav--emerald"
          />
        </div>

        {/* Actions: Raised Resume CTA + Theme Toggle + Sign In / Register */}
        <div className="nav-actions-island">
          <button
            type="button"
            onClick={() => setActiveTabIdx(5)}
            className={`nav-resume-pill ${activeTabIdx === 5 ? 'is-active' : ''}`}
            title="Preview Resume Studio"
          >
            <FileText size={13} />
            <span>Resume</span>
          </button>

          <SpecularButton
            variant="icon"
            onClick={toggleTheme}
            style={{ width: 32, height: 32 }}
            title={`Switch to ${isDark ? 'Emerald Daylight' : 'Midnight Emerald'} mode`}
            aria-label="Toggle theme"
          >
            {isDark ? <Moon size={14} /> : <Sun size={14} style={{ color: '#2E7D5B' }} />}
          </SpecularButton>
          {user ? (
            <SpecularButton
              variant="primary"
              size="xs"
              onClick={() => navigate('/dashboard')}
              style={{ padding: '7px 14px', fontSize: '0.8rem', height: 34 }}
            >
              Dashboard
            </SpecularButton>
          ) : (
            <>
              <SpecularButton
                variant="ghost"
                size="xs"
                onClick={() => navigate('/login')}
                style={{ padding: '7px 12px', fontSize: '0.78rem', height: 34 }}
              >
                Sign In
              </SpecularButton>
              <SpecularButton
                variant="primary"
                size="xs"
                onClick={() => navigate('/register')}
                style={{ padding: '7px 14px', fontSize: '0.78rem', height: 34 }}
              >
                Get Started
              </SpecularButton>
            </>
          )}
        </div>
        </GlassSurface>
      </header>

      {/* Floating Spatial Information Sheet (Single-Screen Centered Bottom) */}
      <div className="cn-theme-scope" style={{
        position: 'fixed',
        bottom: 32,
        left: '50%',
        transform: 'translateX(-50%)',
        width: 'calc(100% - 48px)',
        maxWidth: '860px',
        zIndex: 20,
      }}>
        <AnimatePresence mode="wait">
          <motion.div
            key={currentTab.id}
            initial={{ opacity: 0, y: 18, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -14, scale: 0.98 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          >
            <SpotlightCard
              className="glass-panel glass-specular-glow"
              style={{ padding: '24px 30px', borderRadius: '30px' }}
              spotlightSize={320}
              intensity={0.2}
              borderAnimated
            >
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: '26px', alignItems: 'center' }}>
              <div style={{ minWidth: 0 }}>
                {/* Top Pill Bar */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px', gap: '8px', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span className="glass-pill active" style={{ fontSize: '0.72rem', padding: '5px 12px' }}>
                      <span className="status-beacon" style={{ width: 6, height: 6 }} />
                      {currentTab.badge}
                    </span>
                    <span className="glass-pill" style={{ fontSize: '0.72rem', padding: '5px 12px', textTransform: 'uppercase' }}>
                      {currentTab.label} ({activeTabIdx + 1} / {landingTabs.length})
                    </span>
                  </div>

                  {/* Quick Skip to App */}
                  <SpecularButton
                    variant="ghost"
                    size="xs"
                    onClick={() => navigate('/dashboard')}
                    style={{
                      fontSize: '0.76rem',
                      padding: '5px 12px',
                      gap: '4px',
                    }}
                  >
                    Enter App <ChevronRight size={14} />
                  </SpecularButton>
                </div>

                {/* Section Title & Description */}
                <FadeContent key={`fade-${currentTab.id}`} trigger="mount" effect="mist" duration={0.65}>
                <h1 className="spatial-hero-title" style={{
                  fontSize: 'clamp(1.6rem, 2.7vw, 2.2rem)',
                  fontWeight: 700,
                  lineHeight: 1.12,
                  marginBottom: '10px',
                }}>
                  {currentTab.title}
                </h1>

                <p style={{
                  color: 'var(--text-secondary)',
                  fontSize: '0.94rem',
                  lineHeight: 1.55,
                  maxWidth: '560px',
                  marginBottom: '18px',
                }}>
                  {currentTab.description}
                </p>
                </FadeContent>

                {/* Interactive Action Controls */}
                <AnimatedContent
                  key={`actions-${currentTab.id}`}
                  trigger="mount"
                  distance={16}
                  duration={0.45}
                  stagger={0.05}
                  style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}
                >
                  <SpecularButton
                    variant="primary"
                    size="md"
                    autoAnimate
                    onClick={() => navigate(currentTab.route)}
                    style={{ padding: '10px 22px' }}
                  >
                    <span>{currentTab.action}</span>
                    <ArrowRight size={16} />
                  </SpecularButton>

                  <SpecularButton
                    variant="ghost"
                    size="sm"
                    onClick={prevTab}
                    style={{ padding: '10px 14px' }}
                    title="Previous Tab"
                  >
                    <ChevronLeft size={16} />
                  </SpecularButton>

                  <SpecularButton
                    variant="ghost"
                    size="sm"
                    onClick={nextTab}
                    style={{ padding: '10px 18px', gap: '6px' }}
                    title="Next Tab"
                  >
                    <span>Next Tab</span>
                    <ChevronRight size={16} />
                  </SpecularButton>

                  {/* Tab Progress Indicator */}
                  <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    {landingTabs.map((t, idx) => (
                      <div
                        key={t.id}
                        onClick={() => setActiveTabIdx(idx)}
                        style={{
                          width: activeTabIdx === idx ? 24 : 8,
                          height: 6,
                          borderRadius: 3,
                          background: activeTabIdx === idx ? 'var(--primary)' : 'color-mix(in srgb, var(--text-3) 35%, transparent)',
                          cursor: 'pointer',
                          transition: 'all 0.25s ease',
                        }}
                        title={t.label}
                      />
                    ))}
                  </div>
                </AnimatedContent>
              </div>

              {/* Interactive WebGL2 HoloCard Specimen */}
              <div className="landing-holo-specimen" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
                <CredentialHoloCard
                  key={`landing-holo-${currentTab.id}`}
                  fallbackTitle={currentTab.title}
                  fallbackOrg="CertiNexus Intelligence 2.0"
                  fallbackRecipient={user?.full_name || 'Scholar Credential Specimen'}
                  fallbackCategory={currentTab.badge}
                  fallbackSkills={['Docling OCR', 'DeBERTa ML', 'FastAPI', 'Portfolio']}
                  preset={inferHoloPreset(currentTab.badge, currentTab.id)}
                  width={180}
                  radius={16}
                />
                <span className="luxury-kicker" style={{ fontSize: '0.58rem', opacity: 0.85 }}>
                  Interactive Foil • Click to Flip
                </span>
              </div>
            </div>
            </SpotlightCard>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  )
}
