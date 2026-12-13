/**
 * CertiNexus AI — Ultra-Premium iOS Liquid Glass App Layout
 * Floating Navigation Island + 3D Cinematic Background Environment
 */

import { useEffect, useRef } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import FloatingNavbar from './FloatingNavbar.jsx'
import MobileDock from './MobileDock.jsx'
import AIChatbot from '../chat/AIChatbot.jsx'
import ErrorBoundary from '../common/ErrorBoundary.jsx'
import FadeContent from '../common/FadeContent.jsx'
import { usePointerDepth } from '../../hooks/usePointerDepth.js'
import '../../styles/emerald-content.css'

export default function AppLayout() {
  const location = useLocation()
  const mainRef = useRef(null)

  // Track cursor position for liquid specular highlights
  usePointerDepth()

  // Reset persistent <main> scrollTop cleanly on every route navigation
  useEffect(() => {
    if (mainRef.current) {
      mainRef.current.scrollTop = 0
    }
  }, [location.pathname])

  return (
    <div className="certinexus-app-container" style={{ height: '100vh', maxHeight: '100vh', overflow: 'hidden', position: 'relative', zIndex: 1, display: 'flex', flexDirection: 'column' }}>
      {/* Floating Top Liquid Glass Navigation Island */}
      <FloatingNavbar />

      {/* Main Page Content Layer */}
      <main ref={mainRef} className="app-main-content app-content">
        <ErrorBoundary key={location.pathname}>
          <FadeContent
            key={`fade-${location.pathname}`}
            trigger="mount"
            effect="fade"
            duration={0.35}
            style={{ width: '100%' }}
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
