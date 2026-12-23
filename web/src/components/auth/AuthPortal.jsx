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
  CheckCircle2,
  Compass,
  Eye,
  EyeOff,
  KeyRound,
  LogIn,
  Mail,
  Moon,
  Sparkles,
  Sun,
  UserPlus,
} from 'lucide-react'
import toast from 'react-hot-toast'
import api from '../../lib/api.js'
import { useAuth } from '../../lib/auth.jsx'
import { useTheme } from '../../context/ThemeContext.jsx'
import {
  getSupabaseBrowserClient,
  isSupabaseClientConfigured,
  startGoogleOAuthLogin,
} from '../../lib/supabase.js'
import GlassSurface from '../common/GlassSurface.jsx'
import InstitutionSelect from '../common/InstitutionSelect.jsx'
import './AuthPortal.css'

export default function AuthPortal({ initialMode = 'signin' }) {
  const [mode, setMode] = useState(initialMode)
  const [curtain, setCurtain] = useState(initialMode)
  const [leaving, setLeaving] = useState(false)

  // Sign In form state
  const [authView, setAuthView] = useState('signin') // 'signin' | 'forgot' | 'reset'
  const [loginEmail, setLoginEmail] = useState('')
  const [loginPassword, setLoginPassword] = useState('')
  const [showLoginPw, setShowLoginPw] = useState(false)
  const [loginLoading, setLoginLoading] = useState(false)
  const [loginError, setLoginError] = useState('')

  // Recovery / Password Reset state
  const [resetEmail, setResetEmail] = useState('')
  const [resetOtp, setResetOtp] = useState('')
  const [resetAccessToken, setResetAccessToken] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [showNewPw, setShowNewPw] = useState(false)
  const [recoveryLoading, setRecoveryLoading] = useState(false)
  const [recoveryError, setRecoveryError] = useState('')
  const [recoveryInfo, setRecoveryInfo] = useState('')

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
  const { login, register, resetPassword, oauthExchange } = useAuth()
  const { isDark, toggleTheme } = useTheme()
  const [oauthLoading, setOauthLoading] = useState(false)

  // Handle Supabase recovery callback links (#access_token=...&type=recovery) & Google OAuth (?oauth=supabase)
  useEffect(() => {
    const searchParams = new URLSearchParams(window.location.search || '')
    if (searchParams.get('oauth') === 'supabase' && isSupabaseClientConfigured()) {
      setOauthLoading(true)
      const sb = getSupabaseBrowserClient()
      sb?.auth
        .getSession()
        .then(async ({ data, error }) => {
          if (error) throw error
          const token = data?.session?.access_token
          if (!token) throw new Error('Google sign-in did not return an active session token.')
          await oauthExchange(token)
          toast.success('Signed in securely with Google!')
          navigate('/dashboard')
        })
        .catch((err) => {
          const msg = err?.message || 'Google sign-in could not be verified.'
          setLoginError(msg)
          toast.error(msg)
        })
        .finally(() => {
          setOauthLoading(false)
          window.history.replaceState(null, '', window.location.pathname)
        })
      return
    }

    const hash = window.location.hash || ''
    if (hash.includes('access_token=')) {
      const params = new URLSearchParams(hash.replace(/^#/, ''))
      const token = params.get('access_token')
      const type = params.get('type')
      if (token && (!type || type === 'recovery')) {
        setResetAccessToken(token)
        setMode('signin')
        setCurtain('signin')
        setAuthView('reset')
        setRecoveryInfo('Recovery link verified. Choose a new password to unlock your account.')
        window.history.replaceState(null, '', window.location.pathname)
      }
    }
  }, [])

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
    setRecoveryError('')
    if (next === 'signin') setAuthView('signin')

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
    if (regForm.username.trim().length < 3) {
      setRegError('Username must be at least 3 characters.')
      toast.error('Username must be at least 3 characters.')
      return
    }
    if (regForm.password.length < 6) {
      setRegError('Password must be at least 6 characters.')
      toast.error('Password must be at least 6 characters.')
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

  const handleForgotSubmit = async (e) => {
    e.preventDefault()
    if (!resetEmail.trim()) return
    setRecoveryLoading(true)
    setRecoveryError('')
    setRecoveryInfo('')
    try {
      const res = await api.forgotPassword(resetEmail.trim(), `${window.location.origin}/login`)
      setRecoveryInfo(
        res.message || 'Recovery instructions and verification code sent. Check your inbox (or spam folder).'
      )
      setAuthView('reset')
    } catch (err) {
      const msg = err.message || 'Could not send recovery email'
      setRecoveryError(msg)
      toast.error(msg)
    } finally {
      setRecoveryLoading(false)
    }
  }

  const handleResetSubmit = async (e) => {
    e.preventDefault()
    if (newPassword.length < 6) {
      setRecoveryError('New password must be at least 6 characters.')
      return
    }
    if (!resetAccessToken && !resetOtp.trim()) {
      setRecoveryError('Enter the 6-digit code from your email or open the recovery link sent to your inbox.')
      return
    }
    setRecoveryLoading(true)
    setRecoveryError('')
    try {
      await resetPassword({
        email: resetEmail.trim() || undefined,
        otp_code: resetOtp.trim() || undefined,
        access_token: resetAccessToken || undefined,
        new_password: newPassword,
      })
      toast.success('Password updated — signed in!')
      navigate('/dashboard')
    } catch (err) {
      const msg = err.message || 'Could not verify recovery code'
      setRecoveryError(msg)
      toast.error(msg)
    } finally {
      setRecoveryLoading(false)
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
          {/* LEFT PANE: Sign In / Password Recovery Form */}
          <div
            ref={inPaneRef}
            className={`cn-pane cn-pane--in ${leaving && mode === 'signin' ? 'cn-is-leaving' : ''}`}
          >
            <TopControls />

            {authView === 'signin' && (
              <>
                <h1 className="cn-title">Welcome back</h1>
                <p className="cn-sub">Sign in with your registered email or username to access your portfolio.</p>

                {loginError && (
                  <div className="cn-error" role="alert" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: '6px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <AlertCircle size={15} style={{ flexShrink: 0 }} />
                      <span>{loginError}</span>
                    </div>
                    <button
                      type="button"
                      className="cn-link"
                      style={{ fontSize: '0.78rem', padding: 0 }}
                      onClick={() => {
                        setResetEmail(loginEmail)
                        setRecoveryError('')
                        setRecoveryInfo('')
                        setAuthView('forgot')
                      }}
                    >
                      Forgot your password? Recover via email →
                    </button>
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
                      placeholder="you@university.edu or username"
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                    />
                  </div>

                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '5px' }}>
                      <label className="cn-label" htmlFor="cn-login-pw" style={{ marginBottom: 0 }}>Password</label>
                      <button
                        type="button"
                        className="cn-link"
                        style={{ fontSize: '0.76rem' }}
                        onClick={() => {
                          setResetEmail(loginEmail)
                          setRecoveryError('')
                          setRecoveryInfo('')
                          setAuthView('forgot')
                        }}
                      >
                        Forgot password?
                      </button>
                    </div>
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

                <div style={{ marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <button
                    type="button"
                    className="cn-btn"
                    style={{
                      background: 'transparent',
                      color: isDark ? '#D6F7E8' : '#174D38',
                      border: '1px solid rgba(94, 190, 151, 0.35)',
                    }}
                    disabled={oauthLoading}
                    onClick={async () => {
                      if (!isSupabaseClientConfigured()) {
                        toast.error('Google OAuth requires VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in web/.env')
                        return
                      }
                      setOauthLoading(true)
                      try {
                        await startGoogleOAuthLogin()
                      } catch (err) {
                        setOauthLoading(false)
                        toast.error(err?.message || 'Google OAuth redirect failed')
                      }
                    }}
                  >
                    <span>{oauthLoading ? 'Connecting Google OAuth…' : 'Continue with Google (OAuth 2.0)'}</span>
                  </button>
                </div>
              </>
            )}

            {authView === 'forgot' && (
              <>
                <h1 className="cn-title">Reset Password</h1>
                <p className="cn-sub">Enter your registered email or username to receive a Supabase recovery link &amp; code.</p>

                {recoveryError && (
                  <div className="cn-error" role="alert">
                    <AlertCircle size={15} style={{ flexShrink: 0 }} />
                    <span>{recoveryError}</span>
                  </div>
                )}

                <form className="cn-form" onSubmit={handleForgotSubmit}>
                  <div>
                    <label className="cn-label" htmlFor="cn-reset-email">Registered Email or Username</label>
                    <input
                      id="cn-reset-email"
                      type="text"
                      required
                      className="cn-input"
                      placeholder="you@university.edu"
                      value={resetEmail}
                      onChange={(e) => setResetEmail(e.target.value)}
                    />
                  </div>

                  <button type="submit" className="cn-btn" disabled={recoveryLoading}>
                    {recoveryLoading ? (
                      <span style={{ width: 17, height: 17, borderRadius: '50%', border: '2px solid currentColor', borderTopColor: 'transparent', animation: 'spin 1s linear infinite' }} />
                    ) : (
                      <>
                        <Mail size={16} />
                        <span>Send Recovery Code</span>
                      </>
                    )}
                  </button>
                </form>

                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '12px' }}>
                  <button type="button" className="cn-link" onClick={() => setAuthView('signin')}>
                    ← Back to Sign In
                  </button>
                  <button type="button" className="cn-link" onClick={() => setAuthView('reset')}>
                    Already have a code?
                  </button>
                </div>
              </>
            )}

            {authView === 'reset' && (
              <>
                <h1 className="cn-title">Set New Password</h1>
                <p className="cn-sub">Verify your email recovery code (or email link) and choose a new password.</p>

                {recoveryInfo && (
                  <div
                    role="status"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '10px 12px',
                      marginBottom: '10px',
                      borderRadius: '10px',
                      fontSize: '0.82rem',
                      background: 'rgba(94, 190, 151, 0.14)',
                      border: '1px solid rgba(94, 190, 151, 0.32)',
                      color: isDark ? '#D6F7E8' : '#174D38',
                    }}
                  >
                    <CheckCircle2 size={15} style={{ flexShrink: 0 }} />
                    <span>{recoveryInfo}</span>
                  </div>
                )}

                {recoveryError && (
                  <div className="cn-error" role="alert">
                    <AlertCircle size={15} style={{ flexShrink: 0 }} />
                    <span>{recoveryError}</span>
                  </div>
                )}

                <form className="cn-form" onSubmit={handleResetSubmit}>
                  {!resetAccessToken && (
                    <>
                      <div>
                        <label className="cn-label" htmlFor="cn-reset-email-confirm">Email or Username</label>
                        <input
                          id="cn-reset-email-confirm"
                          type="text"
                          required
                          className="cn-input"
                          placeholder="you@university.edu"
                          value={resetEmail}
                          onChange={(e) => setResetEmail(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="cn-label" htmlFor="cn-reset-otp">6-Digit Recovery Code</label>
                        <input
                          id="cn-reset-otp"
                          type="text"
                          required
                          className="cn-input"
                          placeholder="Enter code from email"
                          value={resetOtp}
                          onChange={(e) => setResetOtp(e.target.value)}
                        />
                      </div>
                    </>
                  )}

                  <div>
                    <label className="cn-label" htmlFor="cn-new-pw">New Password</label>
                    <div className="cn-pw-wrap">
                      <input
                        id="cn-new-pw"
                        type={showNewPw ? 'text' : 'password'}
                        required
                        minLength={6}
                        className="cn-input"
                        placeholder="At least 6 characters"
                        style={{ paddingRight: '40px' }}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                      />
                      <button
                        type="button"
                        className="cn-pw-toggle"
                        onClick={() => setShowNewPw((v) => !v)}
                        aria-label={showNewPw ? 'Hide password' : 'Show password'}
                      >
                        {showNewPw ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                  </div>

                  <button type="submit" className="cn-btn" disabled={recoveryLoading}>
                    {recoveryLoading ? (
                      <span style={{ width: 17, height: 17, borderRadius: '50%', border: '2px solid currentColor', borderTopColor: 'transparent', animation: 'spin 1s linear infinite' }} />
                    ) : (
                      <>
                        <KeyRound size={16} />
                        <span>Update Password &amp; Sign In</span>
                      </>
                    )}
                  </button>
                </form>

                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '12px' }}>
                  <button type="button" className="cn-link" onClick={() => setAuthView('signin')}>
                    ← Back to Sign In
                  </button>
                  {!resetAccessToken && (
                    <button type="button" className="cn-link" onClick={() => setAuthView('forgot')}>
                      Resend code
                    </button>
                  )}
                </div>
              </>
            )}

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
              <div className="cn-error" role="alert" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: '6px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <AlertCircle size={15} style={{ flexShrink: 0 }} />
                  <span>{regError}</span>
                </div>
                {(regError.toLowerCase().includes('already') || regError.toLowerCase().includes('taken')) && (
                  <div style={{ display: 'flex', gap: '12px' }}>
                    <button
                      type="button"
                      className="cn-link"
                      style={{ fontSize: '0.78rem', padding: 0 }}
                      onClick={() => {
                        setLoginEmail(regForm.email || regForm.username)
                        switchMode('signin')
                      }}
                    >
                      Sign In instead →
                    </button>
                    <button
                      type="button"
                      className="cn-link"
                      style={{ fontSize: '0.78rem', padding: 0 }}
                      onClick={() => {
                        setResetEmail(regForm.email || regForm.username)
                        switchMode('signin')
                        setAuthView('forgot')
                      }}
                    >
                      Forgot password?
                    </button>
                  </div>
                )}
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
