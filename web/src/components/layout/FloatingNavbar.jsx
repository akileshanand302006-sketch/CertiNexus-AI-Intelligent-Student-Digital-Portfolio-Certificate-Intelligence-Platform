import { useState, useRef, useEffect } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import {
  LayoutDashboard, Upload, Sparkles, BarChart3,
  User, Bot, FileText, Moon, Sun, LogOut, ChevronDown
} from 'lucide-react'
import { useAuth } from '../../lib/auth.jsx'
import { useTheme } from '../../context/ThemeContext.jsx'
import GlassSurface from '../common/GlassSurface.jsx'
import SpotlightCard from '../common/SpotlightCard.jsx'
import SpecularButton from '../common/SpecularButton.jsx'
import GooeyNav from './GooeyNav.jsx'

export const navItems = [
  { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
  { to: '/upload', icon: Upload, label: 'Upload' },
  { to: '/portfolio', icon: User, label: 'Portfolio' },
  { to: '/skills', icon: Sparkles, label: 'Skills' },
  { to: '/analytics', icon: BarChart3, label: 'Analytics' },
  { to: '/assistant', icon: Bot, label: 'AI Chat' },
]

export default function FloatingNavbar() {
  const { user, logout } = useAuth()
  const { isDark, toggleTheme } = useTheme()
  const navigate = useNavigate()
  const location = useLocation()
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const menuRef = useRef(null)

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setUserMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const isResumeActive = location.pathname === '/resume' || location.pathname.startsWith('/resume')
  const activeIndex = isResumeActive
    ? -1
    : navItems.findIndex(
        ({ to }) => location.pathname === to || (to !== '/dashboard' && location.pathname.startsWith(to))
      )

  const gooeyItems = navItems.map(({ to, label }) => ({
    label,
    href: to,
  }))

  const displayName = (user?.full_name || user?.username || 'Scholar').split(' ').slice(0, 2).join(' ')

  return (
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
        {/* Minimalist Signature Code-Bracket Brand */}
        <div
          className="nav-brand-compact"
          onClick={() => navigate('/dashboard')}
          role="button"
          tabIndex={0}
        >
          <span className="nav-brand-bracket">&lt;</span>
          <span className="nav-brand-name">CertiNexus</span>
          <span className="nav-brand-bracket">/&gt;</span>
        </div>

        {/* Frameless WebGL2 GooeyNav Flowing Directly Inside GlassSurface */}
        <div className="gooey-nav-center-slot">
          <GooeyNav
            items={gooeyItems}
            activeIndex={activeIndex}
            onChange={(_idx, item, event) => {
              if (!event?.metaKey && !event?.ctrlKey && !event?.shiftKey && !event?.altKey) {
                event?.preventDefault()
                if (item?.href) navigate(item.href)
              }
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
            ariaLabel="Primary Pages"
            className="gooey-nav--emerald"
          />
        </div>

        {/* Compact Right Group: Raised Resume CTA + Theme Circle + Profile Capsule */}
        <div className="nav-actions-island" ref={menuRef}>
          <button
            type="button"
            onClick={() => navigate('/resume')}
            className={`nav-resume-pill ${isResumeActive ? 'is-active' : ''}`}
            title="Executive Resume Studio"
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
            <AnimatePresence mode="wait" initial={false}>
              {isDark ? (
                <motion.div
                  key="moon"
                  initial={{ rotate: -45, opacity: 0 }}
                  animate={{ rotate: 0, opacity: 1 }}
                  exit={{ rotate: 45, opacity: 0 }}
                  transition={{ duration: 0.2 }}
                >
                  <Moon size={14} />
                </motion.div>
              ) : (
                <motion.div
                  key="sun"
                  initial={{ rotate: -45, opacity: 0 }}
                  animate={{ rotate: 0, opacity: 1 }}
                  exit={{ rotate: 45, opacity: 0 }}
                  transition={{ duration: 0.2 }}
                >
                  <Sun size={14} style={{ color: '#2E7D5B' }} />
                </motion.div>
              )}
            </AnimatePresence>
          </SpecularButton>

          {/* Compact User Profile Capsule */}
          <div style={{ position: 'relative', flexShrink: 0 }}>
            <div
              className="user-capsule-compact"
              onClick={() => setUserMenuOpen(!userMenuOpen)}
              role="button"
              tabIndex={0}
            >
              <div className="avatar-circle-wrap">
                <div className="avatar-circle">
                  {(user?.full_name || user?.username || 'U')[0].toUpperCase()}
                </div>
                <span className="avatar-online-dot" />
              </div>
              <div className="user-capsule-meta">
                <span className="user-capsule-name">{displayName}</span>
                <span className="user-capsule-status">• Online</span>
              </div>
              <ChevronDown size={12} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
            </div>

            <AnimatePresence>
              {userMenuOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 10, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 8, scale: 0.95 }}
                  transition={{ duration: 0.18 }}
                  style={{ position: 'absolute', top: 'calc(100% + 10px)', right: 0, zIndex: 60 }}
                >
                  <SpotlightCard
                    className="glass-dropdown"
                    style={{ position: 'relative', top: 0, right: 0, padding: '8px', borderRadius: '16px' }}
                    spotlightSize={160}
                    intensity={0.2}
                  >
                    <div style={{ padding: '8px 12px', borderBottom: '1px solid var(--glass-border)' }}>
                      <div style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                        {user?.full_name || user?.username}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textOverflow: 'ellipsis', overflow: 'hidden' }}>
                        {user?.email}
                      </div>
                    </div>

                    <div style={{ padding: '4px 0', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <SpecularButton
                        variant="ghost"
                        size="xs"
                        radius={10}
                        onClick={() => { setUserMenuOpen(false); navigate('/portfolio'); }}
                        style={{ width: '100%', justifyContent: 'flex-start', padding: '10px 14px' }}
                      >
                        <User size={15} />
                        <span>My Digital Portfolio</span>
                      </SpecularButton>
                      <SpecularButton
                        variant="ghost"
                        size="xs"
                        radius={10}
                        onClick={() => { setUserMenuOpen(false); navigate('/upload'); }}
                        style={{ width: '100%', justifyContent: 'flex-start', padding: '10px 14px' }}
                      >
                        <Upload size={15} />
                        <span>Scan New Certificate</span>
                      </SpecularButton>
                      <SpecularButton
                        variant="danger"
                        size="xs"
                        radius={10}
                        onClick={() => { setUserMenuOpen(false); logout(); }}
                        style={{ width: '100%', justifyContent: 'flex-start', padding: '10px 14px' }}
                      >
                        <LogOut size={15} />
                        <span>Sign Out</span>
                      </SpecularButton>
                    </div>
                  </SpotlightCard>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </GlassSurface>
    </header>
  )
}
