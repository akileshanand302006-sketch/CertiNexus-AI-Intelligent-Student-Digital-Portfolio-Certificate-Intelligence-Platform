import GlassSurface from '../common/GlassSurface.jsx'
import SpotlightCard from '../common/SpotlightCard.jsx'
import BorderGlow from '../common/BorderGlow.jsx'
import { useTheme } from '../../context/ThemeContext.jsx'
import { cn } from '../../lib/cn.js'
import './ui-kit.css'

/**
 * Unified SectionCard combining ReactBits <BorderGlow /> + <SpotlightCard /> + <GlassSurface />.
 * Guarantees heading titles never clip on leading characters and works seamlessly in Dark & Light modes.
 */
export default function SectionCard({
  title,
  subtitle,
  icon: Icon,
  iconColor = 'var(--primary-hi)',
  iconBg = 'rgba(16, 185, 129, 0.12)',
  actions,
  children,
  variant = 'glass',
  refraction,
  spotlight = true,
  className = '',
  bodyStyle,
  style,
}) {
  const { isDark } = useTheme() ?? { isDark: true }
  const variantClass =
    variant === 'glass'
      ? 'ei-card-glass'
      : variant === 'highlight'
        ? 'ei-card-highlight'
        : 'ei-card-solid'

  const useRefraction = typeof refraction === 'boolean' ? refraction : variant === 'highlight'

  const glassContent = (
    <GlassSurface
      width="100%"
      height="auto"
      borderRadius={20}
      borderWidth={0.05}
      blur={11}
      opacity={0.93}
      displace={0.35}
      backgroundOpacity={variant === 'highlight' ? 0.16 : 0.1}
      saturation={1.18}
      distortionScale={-150}
      refraction={useRefraction}
      className={cn('glass-surface--panel', variantClass)}
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'stretch',
        justifyContent: 'flex-start',
        border: 'none',
        boxShadow: 'none',
      }}
    >
      <section
        style={{
          padding: '20px 22px',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px',
          width: '100%',
          flex: 1,
          overflow: 'visible',
        }}
      >
        {(title || actions) && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              flexWrap: 'wrap',
              overflow: 'visible',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, overflow: 'visible' }}>
              {Icon && (
                <div className="uk-icon-chip" style={{ background: iconBg, color: iconColor }}>
                  <Icon size={19} strokeWidth={1.75} />
                </div>
              )}
              <div style={{ minWidth: 0, overflow: 'visible' }}>
                {title && (
                  <h2
                    style={{
                      fontFamily: 'var(--font-heading)',
                      fontSize: '18px',
                      fontWeight: 600,
                      lineHeight: 1.25,
                      margin: 0,
                      color: 'var(--text-1)',
                      overflow: 'visible',
                    }}
                  >
                    {title}
                  </h2>
                )}
                {subtitle && (
                  <p style={{ fontSize: '12.5px', color: 'var(--text-2)', margin: '2px 0 0', lineHeight: 1.4 }}>
                    {subtitle}
                  </p>
                )}
              </div>
            </div>

            {actions && <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>{actions}</div>}
          </div>
        )}

        <div style={{ flex: 1, minHeight: 0, ...bodyStyle }}>{children}</div>
      </section>
    </GlassSurface>
  )

  if (variant === 'highlight') {
    return (
      <BorderGlow
        className={className}
        borderRadius={20}
        glowRadius={30}
        glowIntensity={isDark ? 0.95 : 0.65}
        edgeSensitivity={26}
        coneSpread={25}
        animated
        backgroundColor={isDark ? '#0A1411' : '#ECFBF3'}
        glowColor={isDark ? '155 64 52' : '156 54 34'}
        colors={isDark ? ['#34D399', '#10B981', '#22D3EE'] : ['#059669', '#10B981', '#0891B2']}
        fillOpacity={isDark ? 0.36 : 0.2}
        style={style}
      >
        {glassContent}
      </BorderGlow>
    )
  }

  if (spotlight) {
    return (
      <SpotlightCard
        className={className}
        shape="beam"
        intensity={0.14}
        spotlightSize={260}
        softness={0.75}
        borderGlow={0.62}
        proximity={85}
        smoothing={0.28}
        flare
        spotlightColor={isDark ? '#34D399' : '#059669'}
        style={{
          padding: 0,
          borderRadius: 20,
          ...style,
        }}
      >
        {glassContent}
      </SpotlightCard>
    )
  }

  return (
    <div className={className} style={style}>
      {glassContent}
    </div>
  )
}
