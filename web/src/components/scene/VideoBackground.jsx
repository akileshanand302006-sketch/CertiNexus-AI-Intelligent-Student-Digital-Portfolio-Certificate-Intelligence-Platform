import { useEffect, useRef, useState, memo } from 'react'
import { useTheme } from '../../context/ThemeContext.jsx'

/**
 * CertiNexus AI — Production Video Background
 * Renders the cinematic student-workstation footage with seamless looping,
 * graceful fallback, prefers-reduced-motion support, and adaptive theme overlays.
 */
function VideoBackgroundComponent() {
  const { isDark } = useTheme()
  const videoRef = useRef(null)
  const [isVideoLoaded, setIsVideoLoaded] = useState(false)
  const [hasPlaybackError, setHasPlaybackError] = useState(false)
  const [isFading, setIsFading] = useState(false)
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false)

  // 1. Reduced motion preference listener
  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    setPrefersReducedMotion(mediaQuery.matches)

    const handler = (e) => setPrefersReducedMotion(e.matches)
    mediaQuery.addEventListener('change', handler)
    return () => mediaQuery.removeEventListener('change', handler)
  }, [])

  // 2. Page Visibility handling (pause when tab hidden to save CPU/GPU/battery)
  useEffect(() => {
    const handleVisibilityChange = () => {
      const video = videoRef.current
      if (!video) return

      if (document.hidden) {
        video.pause()
      } else if (!prefersReducedMotion && !hasPlaybackError) {
        video.play().catch(() => {
          // Autoplay policy or interrupt caught gracefully
        })
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange)
  }, [prefersReducedMotion, hasPlaybackError])

  // 3. Autoplay & initialization
  useEffect(() => {
    const video = videoRef.current
    if (!video) return

    if (prefersReducedMotion) {
      video.pause()
      return
    }

    let isSubscribed = true

    const playPromise = video.play()
    if (playPromise !== undefined) {
      playPromise
        .then(() => {
          if (isSubscribed) {
            setIsVideoLoaded(true)
            setHasPlaybackError(false)
          }
        })
        .catch((err) => {
          console.warn('[CertiNexus Video] Autoplay blocked or interrupted:', err)
          if (isSubscribed) {
            // Fallback gracefully to poster mode
            setHasPlaybackError(true)
          }
        })
    }

    return () => {
      isSubscribed = false
    }
  }, [prefersReducedMotion])

  // 4. Seamless loop with subtle edge cross-dissolve to eliminate jump cuts
  const handleTimeUpdate = () => {
    const video = videoRef.current
    if (!video || prefersReducedMotion) return

    const duration = video.duration
    const currentTime = video.currentTime

    // Start subtle fade-to-dark 0.4s before 10.0s clip end
    if (duration > 0 && currentTime >= duration - 0.42 && !isFading) {
      setIsFading(true)
    }
  }

  const handleEnded = () => {
    const video = videoRef.current
    if (!video) return

    video.currentTime = 0
    if (!prefersReducedMotion) {
      video.play().catch(() => {})
    }
    // Fade back in smoothly once looped
    setTimeout(() => {
      setIsFading(false)
    }, 80)
  }

  return (
    <div
      className="certinexus-video-environment"
      aria-hidden="true"
      style={{
        position: 'fixed',
        inset: 0,
        width: '100vw',
        height: '100vh',
        overflow: 'hidden',
        pointerEvents: 'none',
        zIndex: 0,
        backgroundColor: isDark ? '#080d1b' : '#f1f5f9',
      }}
    >
      {/* Fallback & Loading Poster Frame */}
      <img
        src="/videos/certinexus-workspace-poster.jpg"
        alt=""
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          objectPosition: 'center',
          opacity: isVideoLoaded && !hasPlaybackError && !prefersReducedMotion ? (isFading ? 0.85 : 0) : 1,
          transition: 'opacity 0.45s ease-in-out',
          zIndex: 1,
        }}
      />

      {/* Main HTML5 Video Canvas */}
      {!prefersReducedMotion && (
        <video
          ref={videoRef}
          src="/videos/certinexus-workspace.mp4"
          poster="/videos/certinexus-workspace-poster.jpg"
          autoPlay
          muted
          playsInline
          loop={false}
          preload="auto"
          onTimeUpdate={handleTimeUpdate}
          onEnded={handleEnded}
          onError={() => setHasPlaybackError(true)}
          onCanPlayThrough={() => setIsVideoLoaded(true)}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            objectPosition: 'center',
            opacity: isFading ? 0.35 : 1,
            transition: 'opacity 0.4s cubic-bezier(0.4, 0, 0.2, 1)',
            zIndex: 0,
          }}
        />
      )}

      {/* Layer 1: Top Navigation Vignette & Legibility Wash */}
      <div
        className="video-overlay-vignette"
        style={{
          position: 'absolute',
          inset: 0,
          zIndex: 2,
          background: isDark
            ? `radial-gradient(ellipse 120% 85% at 50% 35%, rgba(8, 13, 27, 0.15) 0%, rgba(8, 13, 27, 0.55) 70%, rgba(8, 13, 27, 0.92) 100%)`
            : `radial-gradient(ellipse 120% 85% at 50% 35%, rgba(241, 245, 249, 0.65) 0%, rgba(226, 232, 240, 0.82) 75%, rgba(241, 245, 249, 0.95) 100%)`,
        }}
      />

      {/* Layer 2: Directional Atmospheric Tint (Harmonized with Deep Indigo & Cyan Radiance) */}
      <div
        className="video-overlay-atmosphere"
        style={{
          position: 'absolute',
          inset: 0,
          zIndex: 3,
          background: isDark
            ? `linear-gradient(180deg, rgba(8, 13, 27, 0.82) 0%, rgba(17, 21, 45, 0.38) 180px, rgba(17, 21, 45, 0.48) calc(100% - 200px), rgba(8, 13, 27, 0.94) 100%)`
            : `linear-gradient(180deg, rgba(241, 245, 249, 0.88) 0%, rgba(241, 245, 249, 0.72) 180px, rgba(226, 232, 240, 0.78) calc(100% - 200px), rgba(241, 245, 249, 0.94) 100%)`,
        }}
      />

      {/* Layer 3: Subtle Blueprint Spatial Grid Linework */}
      <div
        className="video-spatial-grid"
        style={{
          position: 'absolute',
          inset: 0,
          zIndex: 4,
          backgroundImage: `
            linear-gradient(to right, ${isDark ? 'rgba(34, 211, 238, 0.05)' : 'rgba(67, 56, 202, 0.04)'} 1px, transparent 1px),
            linear-gradient(to bottom, ${isDark ? 'rgba(34, 211, 238, 0.05)' : 'rgba(67, 56, 202, 0.04)'} 1px, transparent 1px)
          `,
          backgroundSize: '64px 64px',
          opacity: isDark ? 0.45 : 0.25,
          maskImage: 'radial-gradient(circle at 50% 45%, black 25%, transparent 80%)',
          WebkitMaskImage: 'radial-gradient(circle at 50% 45%, black 25%, transparent 80%)',
        }}
      />
    </div>
  )
}

export default memo(VideoBackgroundComponent)
