/**
 * CertiNexus AI — Sweeping Diagonal Curtain Auth Portal
 * Supports seamless animated Sign In <-> Create Account transition with accessible inert states.
 */

import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Compass,
  Eye,
  EyeOff,
  LogIn,
  Moon,
  Sparkles,
  Sun,
  UserPlus,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuth } from '../../lib/auth.jsx'
import { useTheme } from '../../context/ThemeContext.jsx'
import GlassSurface from '../common/GlassSurface.jsx'
import InstitutionSelect from '../common/InstitutionSelect.jsx'
import './AuthPortal.css'

export default function AuthPortal({ initialMode = 'signin' }) {
  const [mode, setMode] = useState(initialMode)
  const [curtain, setCurtain] = useState(initialMode)
  const [leaving, setLeaving] = useState(false)

  // Sign In form state
  const [loginEmail, setLoginEmail] = useState('')
  const [loginPassword, setLoginPassword] = useState('')
  const [showLoginPw, setShowLoginPw] = useState(false)
  const [loginLoading, setLoginLoading] = useState(false)
  const [loginError, setLoginError] = useState('')

  // Sign Up form state
  const [regForm, setRegForm] = useState({
    full_name: '',
    username: '',
    email: '',
    institution: '',
    password: '',
  })
  const [showRegPw, setShowRegPw] = useState(false)
  const [regLoading, setRegLoading] = useState(false)
  const [regError, setRegError] = useState('')

  const lockRef = useRef(false)
  const timersRef = useRef([])
  const inPaneRef = useRef(null)
  const upPaneRef = useRef(null)
  const cInRef = useRef(null)
  const cUpRef = useRef(null)

  const navigate = useNavigate()
  const { login, register } = useAuth()
  const { isDark, toggleTheme } = useTheme()

  // Sync inert state safely onto hidden panes & prompts
  useEffect(() => {
    const isSignin = mode === 'signin'
    if (inPaneRef.current) inPaneRef.current.inert = !isSignin
    if (cInRef.current) cInRef.current.inert = !isSignin
    if (upPaneRef.current) upPaneRef.current.inert = isSignin
    if (cUpRef.current) cUpRef.current.inert = isSignin
  }, [mode])

  useEffect(() => {
    setMode(initialMode)
    setCurtain(initialMode)
    setLeaving(false)
  }, [initialMode])

  useEffect(() => () => {
    timersRef.current.forEach(clearTimeout)
    timersRef.current = []
  }, [])

  const switchMode = (next) => {
    if (lockRef.current || next === mode) return
    setLoginError('')
    setRegError('')

    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduced) {
      setCurtain(next)
      setMode(next)
      window.history.replaceState(null, '', next === 'signup' ? '/register' : '/login')
      return
    }

    lockRef.current = true
    setLeaving(true)
    setCurtain(next)

    const t1 = setTimeout(() => {
      setMode(next)
      setLeaving(false)
      window.history.replaceState(null, '', next === 'signup' ? '/register' : '/login')
    }, 240)

    const t2 = setTimeout(() => {
      lockRef.current = false
    }, 600)

    timersRef.current.push(t1, t2)
  }

  const handleLoginSubmit = async (e) => {
    e.preventDefault()
    setLoginLoading(true)
    setLoginError('')
    try {
      await login(loginEmail, loginPassword)
      navigate('/dashboard')
    } catch (err) {
      const msg = err.message || 'Login failed'
      setLoginError(msg)
      toast.error(msg)
    } finally {
      setLoginLoading(false)
    }
  }

  const handleRegisterSubmit = async (e) => {
    e.preventDefault()
    if (!regForm.username.trim()) {
      setRegError('Please choose a username.')
      toast.error('Please choose a username.')
      return
    }
    setRegLoading(true)
    setRegError('')
    try {
      await register(regForm)
      toast.success('Account created successfully!')
      navigate('/dashboard')
    } catch (err) {
      const msg = err.message || 'Registration failed'
      setRegError(msg)
      toast.error(msg)
    } finally {
      setRegLoading(false)
    }
  }

  const TopControls = () => (
    <div className="cn-topbar">
      <button type="button" className="cn-brand-chip" onClick={() => navigate('/')}>
        <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#5EBE97', boxShadow: '0 0 8px #5EBE97' }} />
        <span>CertiNexus AI</span>
      </button>

      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <button
          type="button"
          className="cn-icon-btn"
          onClick={toggleTheme}
          title={`Switch to ${isDark ? 'Emerald Daylight' : 'Midnight Emerald'} mode`}
          aria-label="Toggle theme"
        >
          {isDark ? <Moon size={15} /> : <Sun size={15} />}
        </button>
      </div>
    </div>
  )

  return (
    <div className="cn-auth-stage">
      <div className="cn-auth-shell">
        <GlassSurface
          width="100%"
          height="auto"
          borderRadius={22}
          borderWidth={0.07}
          brightness={50}
          opacity={0.93}
          blur={12}
          displace={0.45}
          backgroundOpacity={isDark ? 0.16 : 0.34}
          saturation={1.22}
          distortionScale={-160}
          redOffset={0}
          greenOffset={10}
          blueOffset={20}
          refraction
          renderer="auto"
          className="glass-surface--auth"
          style={{ width: '100%' }}
        >
        <div
          id="portal"
          className="cn-portal"
          data-mode={mode}
          data-curtain={curtain}
        >
          {/* LEFT PANE: Sign In Form */}
          <div
            ref={inPaneRef}
            className={`cn-pane cn-pane--in ${leaving && mode === 'signin' ? 'cn-is-leaving' : ''}`}
          >
            <TopControls />

            <h1 className="cn-title">Welcome back</h1>
            <p className="cn-sub">Sign in to access your AI credential vault & digital portfolio.</p>

            {loginError && (
              <div className="cn-error" role="alert">
                <AlertCircle size={15} style={{ flexShrink: 0 }} />
                <span>{loginError}</span>
              </div>
            )}

            <form className="cn-form" onSubmit={handleLoginSubmit}>
              <div>
                <label className="cn-label" htmlFor="cn-login-email">Email or Username</label>
                <input
                  id="cn-login-email"
                  type="text"
                  required
                  className="cn-input"
                  placeholder="you@university.edu"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                />
              </div>

              <div>
                <label className="cn-label" htmlFor="cn-login-pw">Password</label>
                <div className="cn-pw-wrap">
                  <input
                    id="cn-login-pw"
                    type={showLoginPw ? 'text' : 'password'}
                    required
                    className="cn-input"
                    placeholder="••••••••••••"
                    style={{ paddingRight: '40px' }}
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="cn-pw-toggle"
                    onClick={() => setShowLoginPw((v) => !v)}
                    aria-label={showLoginPw ? 'Hide password' : 'Show password'}
                  >
                    {showLoginPw ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              <button type="submit" className="cn-btn" disabled={loginLoading}>
                {loginLoading ? (
                  <span style={{ width: 17, height: 17, borderRadius: '50%', border: '2px solid currentColor', borderTopColor: 'transparent', animation: 'spin 1s linear infinite' }} />
                ) : (
                  <>
                    <LogIn size={16} />
                    <span>Sign In</span>
                  </>
                )}
              </button>
            </form>

            <div className="cn-foot">
              <button type="button" className="cn-link" onClick={() => navigate('/')}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                  <Compass size={14} /> Studio Tour
                </span>
              </button>
              <span className="cn-mobile-switch" style={{ gap: '6px', alignItems: 'center' }}>
                New scholar?
                <button type="button" className="cn-link" onClick={() => switchMode('signup')}>
                  Create Account
                </button>
              </span>
            </div>
          </div>

          {/* RIGHT PANE: Create Account Form */}
          <div
            ref={upPaneRef}
            className={`cn-pane cn-pane--up ${leaving && mode === 'signup' ? 'cn-is-leaving' : ''}`}
          >
            <TopControls />

            <h1 className="cn-title">Create Account</h1>
            <p className="cn-sub">Initialize your AI-verified student portfolio in seconds.</p>

            {regError && (
              <div className="cn-error" role="alert">
                <AlertCircle size={15} style={{ flexShrink: 0 }} />
                <span>{regError}</span>
              </div>
            )}

            <form className="cn-form" onSubmit={handleRegisterSubmit}>
              <div className="cn-row-2">
                <div>
                  <label className="cn-label" htmlFor="cn-reg-name">Full Name</label>
                  <input
                    id="cn-reg-name"
                    type="text"
                    required
                    className="cn-input"
                    placeholder="Alex Mercer"
                    value={regForm.full_name}
                    onChange={(e) => setRegForm({ ...regForm, full_name: e.target.value })}
                  />
                </div>
                <div>
                  <label className="cn-label" htmlFor="cn-reg-user">Username</label>
                  <input
                    id="cn-reg-user"
                    type="text"
                    required
                    className="cn-input"
                    placeholder="alexmercer"
                    value={regForm.username}
                    onChange={(e) => setRegForm({ ...regForm, username: e.target.value })}
                  />
                </div>
              </div>

              <div>
                <label className="cn-label" htmlFor="cn-reg-email">Email Address</label>
                <input
                  id="cn-reg-email"
                  type="email"
                  required
                  className="cn-input"
                  placeholder="alex@university.edu"
                  value={regForm.email}
                  onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                />
              </div>

              <div>
                <label className="cn-label">College / University</label>
                <InstitutionSelect
                  value={regForm.institution}
                  onChange={(inst) => setRegForm({ ...regForm, institution: inst })}
                  placeholder="Select Indian College or University..."
                />
              </div>

              <div>
                <label className="cn-label" htmlFor="cn-reg-pw">Password</label>
                <div className="cn-pw-wrap">
                  <input
                    id="cn-reg-pw"
                    type={showRegPw ? 'text' : 'password'}
                    required
                    className="cn-input"
                    placeholder="At least 6 characters"
                    style={{ paddingRight: '40px' }}
                    value={regForm.password}
                    onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
                  />
                  <button
                    type="button"
                    className="cn-pw-toggle"
                    onClick={() => setShowRegPw((v) => !v)}
                    aria-label={showRegPw ? 'Hide password' : 'Show password'}
                  >
                    {showRegPw ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              <button type="submit" className="cn-btn" disabled={regLoading}>
                {regLoading ? (
                  <span style={{ width: 17, height: 17, borderRadius: '50%', border: '2px solid currentColor', borderTopColor: 'transparent', animation: 'spin 1s linear infinite' }} />
                ) : (
                  <>
                    <UserPlus size={16} />
                    <span>Create Account</span>
                  </>
                )}
              </button>
            </form>

            <div className="cn-foot">
              <span className="cn-mobile-switch" style={{ gap: '6px', alignItems: 'center' }}>
                Already registered?
                <button type="button" className="cn-link" onClick={() => switchMode('signin')}>
                  Sign In
                </button>
              </span>
            </div>
          </div>

          {/* SWEEPING DIAGONAL SKEWED CURTAIN */}
          <div className="cn-curtain" aria-hidden="true" />

          {/* CURTAIN PROMPT WHEN IN SIGNIN MODE (sits on right side of curtain) */}
          <div
            ref={cInRef}
            className={`cn-cp cn-cp--in ${leaving && mode === 'signin' ? 'cn-is-leaving' : ''}`}
          >
            <div className="cn-cbadge">
              <Sparkles size={13} />
              <span>CertiNexus Document AI</span>
            </div>
            <h2 className="cn-ctitle">New to CertiNexus?</h2>
            <p className="cn-ccopy">
              Upload certificates, marksheets, and resumes. Our OCR + ML pipeline automatically structures your verified achievements and skills.
            </p>
            <div className="cn-cstats">
              <span className="cn-cstat-pill">Deep OCR</span>
              <span className="cn-cstat-pill">24-Class ML</span>
              <span className="cn-cstat-pill">ATS Resume Studio</span>
            </div>
            <button type="button" className="cn-cbtn" onClick={() => switchMode('signup')}>
              <span>Create Account</span>
              <ArrowRight size={15} />
            </button>
          </div>

          {/* CURTAIN PROMPT WHEN IN SIGNUP MODE (sits on left side of curtain) */}
          <div
            ref={cUpRef}
            className={`cn-cp cn-cp--up ${leaving && mode === 'signup' ? 'cn-is-leaving' : ''}`}
          >
            <div className="cn-cbadge">
              <Sparkles size={13} />
              <span>Student Vault Access</span>
            </div>
            <h2 className="cn-ctitle">Welcome back</h2>
            <p className="cn-ccopy">
              Sign in with your account details to continue managing verified credentials, academic analytics, and shareable portfolio links.
            </p>
            <div className="cn-cstats">
              <span className="cn-cstat-pill">Supabase Auth</span>
              <span className="cn-cstat-pill">RLS Protected</span>
              <span className="cn-cstat-pill">Holo Seals</span>
            </div>
            <button type="button" className="cn-cbtn" onClick={() => switchMode('signin')}>
              <ArrowLeft size={15} />
              <span>Sign In</span>
            </button>
          </div>
        </div>
        </GlassSurface>
      </div>
    </div>
  )
}
