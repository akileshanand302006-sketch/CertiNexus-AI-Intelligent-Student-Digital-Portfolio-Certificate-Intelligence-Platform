/**
 * CertiNexus AI — Premium Split-Card GlassSurface Login
 * Template-matched Midnight Emerald GlassSurface layout with SpecularButton & GSAP transitions
 */

import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { useAuth } from '../lib/auth.jsx'
import { useTheme } from '../context/ThemeContext.jsx'
import { Eye, EyeOff, LogIn, AlertCircle, Moon, Sun, Sparkles, Compass, X } from 'lucide-react'
import toast from 'react-hot-toast'
import GlassSurface from '../components/common/GlassSurface.jsx'
import SpecularButton from '../components/common/SpecularButton.jsx'
import AnimatedContent from '../components/common/AnimatedContent.jsx'
import FadeContent from '../components/common/FadeContent.jsx'
import AuthShowcasePanel from '../components/auth/AuthShowcasePanel.jsx'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const navigate = useNavigate()
  const { login } = useAuth()
  const { isDark, toggleTheme } = useTheme()

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      await login(email, password)
      navigate('/dashboard')
    } catch (err) {
      const msg = err.message || 'Login failed'
      setError(msg)
      toast.error(msg)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px 18px',
        position: 'relative',
        zIndex: 1,
        overflowY: 'auto',
      }}
    >
      <AnimatedContent trigger="mount" distance={26} duration={0.6} className="auth-split-shell">
        <GlassSurface
          width="100%"
          height="auto"
          borderRadius={32}
          borderWidth={0.07}
          brightness={50}
          opacity={0.93}
          blur={12}
          displace={0.45}
          backgroundOpacity={isDark ? 0.22 : 0.42}
          saturation={1.25}
          distortionScale={-180}
          redOffset={0}
          greenOffset={10}
          blueOffset={20}
          refraction
          renderer="auto"
          className="glass-surface--auth"
          style={{ width: '100%' }}
        >
          <div className="auth-split-grid">
            {/* Subtle Ambient Emerald Luminescence inside Form Area */}
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                inset: 0,
                borderRadius: '32px',
                pointerEvents: 'none',
                background: isDark
                  ? 'radial-gradient(circle 340px at 14% 88%, rgba(94, 190, 151, 0.16), transparent 70%)'
                  : 'radial-gradient(circle 340px at 14% 88%, rgba(94, 190, 151, 0.28), transparent 70%)',
              }}
            />

            {/* LEFT COLUMN: Brand Header Pill + Centered Form + Footer */}
            <div className="auth-form-pane">
              {/* Top Pill Logo & Controls */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
                <SpecularButton
                  variant="ghost"
                  size="xs"
                  radius={999}
                  onClick={() => navigate('/')}
                  style={{ padding: '7px 14px', fontSize: '0.8rem', gap: '8px' }}
                >
                  <span style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--brand-ice)', boxShadow: 'var(--beacon-glow)' }} />
                  <span>CertiNexus</span>
                </SpecularButton>

                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <SpecularButton
                    variant="icon"
                    onClick={toggleTheme}
                    title={`Switch to ${isDark ? 'Emerald Daylight' : 'Midnight Emerald'} mode`}
                    aria-label="Toggle theme"
                  >
                    {isDark ? <Moon size={15} /> : <Sun size={15} style={{ color: '#2E7D5B' }} />}
                  </SpecularButton>

                  <SpecularButton
                    variant="icon"
                    className="auth-mobile-close"
                    onClick={() => navigate('/')}
                    aria-label="Close login"
                  >
                    <X size={15} />
                  </SpecularButton>
                </div>
              </div>

              {/* Centered Form Content */}
              <div style={{ width: '100%', maxWidth: '340px', margin: '0 auto' }}>
                <FadeContent trigger="mount" effect="focus" duration={0.65}>
                  <div style={{ textAlign: 'center', marginBottom: '24px' }}>
                    <h1
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontWeight: 700,
                        fontSize: '1.7rem',
                        letterSpacing: '-0.02em',
                        color: 'var(--text-primary)',
                        margin: '0 0 6px',
                      }}
                    >
                      Welcome back
                    </h1>
                    <p style={{ color: 'var(--text-secondary)', fontSize: '0.86rem', margin: 0 }}>
                      Sign in to access your intelligent credential vault
                    </p>
                  </div>
                </FadeContent>

                {error && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '10px 16px',
                      borderRadius: '999px',
                      background: 'rgba(244, 63, 94, 0.14)',
                      border: '1px solid rgba(244, 63, 94, 0.3)',
                      color: 'var(--brand-rose)',
                      fontSize: '0.82rem',
                      marginBottom: '16px',
                    }}
                  >
                    <AlertCircle size={15} style={{ flexShrink: 0 }} />
                    <span>{error}</span>
                  </div>
                )}

                <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-tertiary)', marginBottom: '6px', paddingLeft: '12px' }}>
                      Email or Username
                    </label>
                    <input
                      type="text"
                      required
                      className="glass-input-spatial"
                      placeholder="you@university.edu"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-tertiary)', marginBottom: '6px', paddingLeft: '12px' }}>
                      Password
                    </label>
                    <div style={{ position: 'relative' }}>
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        className="glass-input-spatial"
                        placeholder="••••••••••••"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        style={{ paddingRight: '46px' }}
                      />
                      <SpecularButton
                        variant="icon"
                        onClick={() => setShowPassword(!showPassword)}
                        style={{
                          position: 'absolute',
                          right: '8px',
                          top: '50%',
                          transform: 'translateY(-50%)',
                          width: 28,
                          height: 28,
                        }}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                      </SpecularButton>
                    </div>
                  </div>

                  <SpecularButton
                    type="submit"
                    variant="primary"
                    size="md"
                    autoAnimate
                    disabled={loading}
                    style={{ width: '100%', marginTop: '6px', padding: '13px 20px', fontSize: '0.92rem' }}
                  >
                    {loading ? (
                      <div style={{ width: 18, height: 18, borderRadius: '50%', border: '2px solid currentColor', borderTopColor: 'transparent', animation: 'spin 1s linear infinite' }} />
                    ) : (
                      <>
                        <LogIn size={16} />
                        <span>Sign In</span>
                      </>
                    )}
                  </SpecularButton>
                </form>

                {/* Two Compact Pill Actions Below Submit (Template Row) */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginTop: '12px' }}>
                  <SpecularButton
                    variant="ghost"
                    size="xs"
                    radius={999}
                    onClick={() => navigate('/')}
                    style={{ padding: '10px 12px', fontSize: '0.78rem', gap: '6px' }}
                  >
                    <Compass size={14} style={{ color: 'var(--brand-ice)' }} />
                    <span>Studio Tour</span>
                  </SpecularButton>

                  <SpecularButton
                    variant="ghost"
                    size="xs"
                    radius={999}
                    onClick={() => navigate('/register')}
                    style={{ padding: '10px 12px', fontSize: '0.78rem', gap: '6px' }}
                  >
                    <Sparkles size={14} style={{ color: 'var(--brand-emerald)' }} />
                    <span>New Student</span>
                  </SpecularButton>
                </div>
              </div>

              {/* Bottom Links Bar (Matching Template Footer) */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                  marginTop: '28px',
                  paddingTop: '10px',
                  fontSize: '0.76rem',
                  color: 'var(--text-tertiary)',
                }}
              >
                <span>
                  Don&apos;t have an account?{' '}
                  <Link to="/register" style={{ color: 'var(--brand-ice)', fontWeight: 600, textDecoration: 'underline' }}>
                    Sign up
                  </Link>
                </span>
                <Link to="/" style={{ color: 'var(--text-tertiary)', textDecoration: 'underline' }}>
                  Platform Home
                </Link>
              </div>
            </div>

            {/* RIGHT COLUMN: Rich Midnight Emerald Showcase Panel with Floating GlassSurface Widgets */}
            <AuthShowcasePanel mode="login" onClose={() => navigate('/')} />
          </div>
        </GlassSurface>
      </AnimatedContent>
    </div>
  )
}
