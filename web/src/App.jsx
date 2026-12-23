import { Suspense, lazy } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'react-hot-toast'
import { Toaster as SonnerToaster } from 'sonner'
import { AuthProvider, useAuth } from './lib/auth.jsx'
import { queryClient } from './lib/queryClient.js'
import { AgentWorkspaceProvider } from './components/chat/workspaceContext.jsx'
import { ThemeProvider, useTheme } from './context/ThemeContext.jsx'
import Landing from './pages/Landing.jsx'
import Login from './pages/Login.jsx'
import Register from './pages/Register.jsx'
import AppLayout from './components/layout/AppLayout.jsx'
import EmeraldBackground from './components/scene/EmeraldBackground.jsx'
import GlowCursor from './components/common/GlowCursor.jsx'
import { LoadingSkeleton } from './components/ui/StateViews.jsx'

const Dashboard = lazy(() => import('./pages/Dashboard.jsx'))
const CertificateUpload = lazy(() => import('./pages/CertificateUpload.jsx'))
const CertificateDetails = lazy(() => import('./pages/CertificateDetails.jsx'))
const Skills = lazy(() => import('./pages/Skills.jsx'))
const Analytics = lazy(() => import('./pages/Analytics.jsx'))
const Portfolio = lazy(() => import('./pages/Portfolio.jsx'))
const PublicPortfolio = lazy(() => import('./pages/PublicPortfolio.jsx'))
const ReportVerify = lazy(() => import('./pages/ReportVerify.jsx'))
const MLResearch = lazy(() => import('./pages/MLResearch.jsx'))
const ResumeBuilder = lazy(() => import('./pages/ResumeBuilder.jsx'))
const AIAssistant = lazy(() => import('./pages/AIAssistant.jsx'))
const SecurityCenter = lazy(() => import('./pages/SecurityCenter.jsx'))

function ThemeSyncedSonner() {
  const { resolvedTheme } = useTheme()
  return <SonnerToaster position="bottom-left" theme={resolvedTheme || 'light'} richColors />
}

function GlobalGlowCursor() {
  const { isDark } = useTheme()
  return (
    <div className="glow-cursor-layer" aria-hidden="true">
      <GlowCursor
        color={isDark ? '#5EBE97' : '#174D38'}
        secondaryColor="#2E7D5B"
        intensity={isDark ? 1.15 : 0.9}
        trailWidth={3}
        linger={1.4}
        glow={1.2}
        hotspot={0.8}
        followSpeed={0.6}
        clickBurst
        theme={isDark ? 'dark' : 'light'}
        quality="high"
      />
    </div>
  )
}

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth()
  if (loading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', position: 'relative', zIndex: 1 }}>
        <div style={{ width: 48, height: 48, borderRadius: '50%', border: '2px solid var(--brand-ice)', borderTopColor: 'transparent', animation: 'spin 1s linear infinite' }} />
      </div>
    )
  }
  if (!user) return <Navigate to="/login" replace />
  return children
}

function RoleGuard({ allowedRoles = [], children }) {
  const { user, hasRole } = useAuth()
  if (!user) return <Navigate to="/login" replace />
  if (allowedRoles.length > 0 && !hasRole(...allowedRoles)) {
    return (
      <div className="ei-card-solid" style={{ maxWidth: 520, margin: '80px auto', padding: '28px', textAlign: 'center' }}>
        <h2 style={{ margin: '0 0 8px' }}>Access Restricted</h2>
        <p style={{ margin: 0, color: 'var(--text-2)', fontSize: '0.88rem' }}>
          Your account role ({user.role || 'student'}) does not have permission to view this administrative workspace.
        </p>
      </div>
    )
  }
  return children
}

function AuthenticatedAppLayout() {
  const { user } = useAuth()
  return (
    <ProtectedRoute>
      <AgentWorkspaceProvider key={user?.id || 'anon'}>
        <AppLayout key={user?.id || 'anon'} />
      </AgentWorkspaceProvider>
    </ProtectedRoute>
  )
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <BrowserRouter>
          <AuthProvider>
            <div className="atmospheric-ambient" />
            <div className="spatial-grid-overlay" />
            <EmeraldBackground />
            <GlobalGlowCursor />
            <Suspense fallback={<div style={{ padding: '110px 24px 48px', maxWidth: 1280, margin: '0 auto' }}><LoadingSkeleton rows={4} /></div>}>
              <Routes>
                <Route path="/" element={<Landing />} />
                <Route path="/login" element={<Login />} />
                <Route path="/register" element={<Register />} />
                <Route path="/portfolio/:username" element={<PublicPortfolio />} />
                <Route path="/shared/:token" element={<PublicPortfolio />} />
                <Route path="/verify/:reportId" element={<ReportVerify />} />

                {/* Protected routes */}
                <Route element={<AuthenticatedAppLayout />}>
                  <Route path="/dashboard" element={<Dashboard />} />
                  <Route path="/upload" element={<CertificateUpload />} />
                  <Route path="/portfolio" element={<Portfolio />} />
                  <Route path="/certificates" element={<Navigate to="/portfolio" replace />} />
                  <Route path="/certificates/:id" element={<CertificateDetails />} />
                  <Route path="/skills" element={<Skills />} />
                  <Route path="/analytics" element={<Analytics />} />
                  <Route path="/resume" element={<ResumeBuilder />} />
                  <Route path="/assistant" element={<AIAssistant />} />
                  <Route path="/research" element={<MLResearch />} />
                  <Route path="/security" element={<SecurityCenter />} />
                  <Route
                    path="/admin/security"
                    element={
                      <RoleGuard allowedRoles={['institution_admin', 'platform_admin', 'admin']}>
                        <SecurityCenter />
                      </RoleGuard>
                    }
                  />
                </Route>
              </Routes>
            </Suspense>
            <Toaster
              position="bottom-right"
              toastOptions={{
                style: {
                  background: 'var(--glass-elevated)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--glass-border-light)',
                  backdropFilter: 'blur(20px)',
                  WebkitBackdropFilter: 'blur(20px)',
                  borderRadius: '16px',
                  boxShadow: 'var(--glass-shadow-lg)',
                },
              }}
            />
            <ThemeSyncedSonner />
          </AuthProvider>
        </BrowserRouter>
      </ThemeProvider>
    </QueryClientProvider>
  )
}
