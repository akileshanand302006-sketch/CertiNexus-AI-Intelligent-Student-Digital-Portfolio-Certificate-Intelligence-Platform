import { memo, useEffect, useState } from 'react'
import { useTheme } from '../../context/ThemeContext.jsx'
import { usePointerDepth } from '../../hooks/usePointerDepth.js'
import AeroShards from './AeroShards.jsx'
import AeroShardsFallback from './AeroShardsFallback.jsx'

/**
 * CertiNexus AI — Midnight Emerald AeroShards Background
 * Uses the exact React Bits <AeroShards /> component and usage configuration
 * styled to the Midnight Emerald palette (#071D16, #0E3B2E, #174D38, #2E7D5B, #5EBE97, #D6F7E8),
 * with a StrictMode-safe mount guard and an automatic Canvas2D fallback when WebGPU is unavailable.
 */
function EmeraldBackgroundComponent() {
  const { isDark } = useTheme()
  usePointerDepth()

  const [ready, setReady] = useState(false)
  const [useFallback, setUseFallback] = useState(
    () => typeof navigator === 'undefined' || !('gpu' in navigator)
  )

  useEffect(() => {
    const id = requestAnimationFrame(() => setReady(true))
    return () => cancelAnimationFrame(id)
  }, [])

  const backdropStyle = isDark
    ? {
        background:
          'radial-gradient(ellipse 85% 60% at 50% -10%, rgba(94, 190, 151, 0.24) 0%, transparent 65%), ' +
          'radial-gradient(circle 720px at 88% 28%, rgba(213, 183, 121, 0.10) 0%, transparent 62%), ' +
          'radial-gradient(circle 680px at 12% 82%, rgba(46, 125, 91, 0.36) 0%, transparent 68%), ' +
          'linear-gradient(160deg, #0E3B2E 0%, #174D38 52%, #0E3B2E 100%)',
      }
    : {
        background:
          'radial-gradient(ellipse 85% 60% at 50% -10%, rgba(94, 190, 151, 0.24) 0%, transparent 65%), ' +
          'radial-gradient(circle 680px at 88% 22%, rgba(213, 183, 121, 0.14) 0%, transparent 64%), ' +
          'radial-gradient(circle 640px at 14% 84%, rgba(169, 201, 216, 0.18) 0%, transparent 65%), ' +
          'linear-gradient(160deg, #DCECE0 0%, #E5F1E8 52%, #EAF4EC 100%)',
      }

  const shardColor = isDark ? '#5EBE97' : '#2E7D5B'
  const accentColor = isDark ? '#D5B779' : '#5EBE97'

  return (
    <div
      className="certinexus-emerald-environment"
      data-renderer={useFallback ? 'canvas2d' : 'webgpu'}
      aria-hidden="true"
      style={{
        position: 'fixed',
        inset: 0,
        width: '100%',
        height: '100%',
        zIndex: 0,
        pointerEvents: 'none',
        overflow: 'hidden',
        ...backdropStyle,
      }}
    >
      {ready && !useFallback && (
        <AeroShards
          shardColor={shardColor}
          accentColor={accentColor}
          backgroundColor="transparent"
          placement="full"
          material="glass"
          markers="plus"
          count={1300}
          depthOfField={0.75}
          vignette={0.3}
          mouseInteraction
          pulseOnClick
          holdToGather
          lightMode={!isDark}
          shardSize={1}
          spread={1}
          twist={1}
          billow={1}
          speed={1}
          scale={1}
          glow={0.35}
          grain={0.06}
          intro
          mouseStrength={0.6}
          parallax={0.5}
          paused={false}
          onError={(err) => {
            console.warn('[CertiNexus AeroShards] WebGPU unavailable, switching to Canvas2D renderer:', err?.message || err)
            setUseFallback(true)
          }}
        />
      )}
      {ready && useFallback && (
        <AeroShardsFallback
          shardColor={shardColor}
          accentColor={accentColor}
          lightMode={!isDark}
          count={420}
          speed={1}
          markers="plus"
          mouseInteraction
          pulseOnClick
          holdToGather
          parallax={0.5}
        />
      )}
    </div>
  )
}

export default memo(EmeraldBackgroundComponent)
