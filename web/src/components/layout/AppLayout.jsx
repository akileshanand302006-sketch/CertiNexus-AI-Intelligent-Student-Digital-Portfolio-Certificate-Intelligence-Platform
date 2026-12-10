/**
 * CertiNexus AI — Ultra-Premium iOS Liquid Glass App Layout
 * Floating Navigation Island + 3D Cinematic Background Environment
 */

import { Outlet, useLocation } from 'react-router-dom'
import FloatingNavbar from './FloatingNavbar.jsx'
import MobileDock from './MobileDock.jsx'
import AIChatbot from '../chat/AIChatbot.jsx'
import ErrorBoundary from '../common/ErrorBoundary.jsx'
import FadeContent from '../common/FadeContent.jsx'
import { usePointerDepth } from '../../hooks/usePointerDepth.js'

export default function AppLayout() {
  const location = useLocation()

  // Track cursor position for liquid specular highlights
  usePointerDepth()

  return (
    <div className="certinexus-app-container" style={{ height: '100vh', maxHeight: '100vh', overflow: 'hidden', position: 'relative', zIndex: 1, display: 'flex', flexDirection: 'column' }}>
      {/* Floating Top Liquid Glass Navigation Island */}
      <FloatingNavbar />

      {/* Main Page Content Layer */}
      <main className="app-main-content">
        <ErrorBoundary key={location.pathname}>
          <FadeContent
            key={`fade-${location.pathname}`}
            trigger="mount"
            effect="fade"
            duration={0.45}
            style={{ flex: 1, minHeight: 0, height: '100%', display: 'flex', flexDirection: 'column' }}
          >
            <Outlet />
          </FadeContent>
        </ErrorBoundary>
      </main>

      {/* Intelligent AI Chatbot Assistant (suppressed on dedicated AI Assistant tab) */}
      {location.pathname !== '/assistant' && <AIChatbot />}

      {/* Mobile Glass Bottom Dock */}
      <MobileDock />
    </div>
  )
}
