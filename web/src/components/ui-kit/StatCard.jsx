import GlassSurface from '../common/GlassSurface.jsx'
import SpotlightCard from '../common/SpotlightCard.jsx'
import CountUp from '../ui/CountUp.jsx'
import './ui-kit.css'

/**
 * KPI StatCard combining optional SpotlightCard cursor glow, CountUp, icon chip & helper text.
 */
export default function StatCard({
  label,
  value = 0,
  unit = '',
  helper,
  icon: Icon,
  iconColor = 'var(--primary)',
  iconBg = 'var(--surface-soft)',
  progress,
  spotlight = true,
  active = false,
  onClick,
  style,
}) {
  const inner = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', height: '100%', justifyContent: 'space-between' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
        <span style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text-2)' }}>{label}</span>
        {Icon && (
          <div className="uk-icon-chip" style={{ width: 32, height: 32, background: iconBg, color: iconColor }}>
            <Icon size={16} strokeWidth={1.75} />
          </div>
        )}
      </div>

      <div>
        <div
          className="tabular-nums"
          style={{
            fontFamily: 'var(--font-heading)',
            fontSize: '28px',
            fontWeight: 700,
            lineHeight: 1.1,
            color: 'var(--text-1)',
          }}
        >
          {typeof value === 'number' ? <CountUp to={value} suffix={unit} /> : `${value}${unit}`}
        </div>
        {helper && (
          <div style={{ fontSize: '12px', color: 'var(--text-3)', marginTop: '4px', lineHeight: 1.35 }}>
            {helper}
          </div>
        )}
      </div>

      {progress != null && (
        <div style={{ height: 4, borderRadius: 999, background: 'color-mix(in srgb, var(--text-3) 20%, transparent)', overflow: 'hidden' }}>
          <div
            style={{
              width: `${Math.min(100, Math.max(0, Number(progress)))}%`,
              height: '100%',
              background: iconColor,
              borderRadius: 999,
              transition: 'width 400ms var(--ease-out)',
            }}
          />
        </div>
      )}
    </div>
  )

  const commonStyle = {
    padding: '16px 18px',
    cursor: onClick ? 'pointer' : 'default',
    borderColor: active ? 'var(--border-strong)' : undefined,
    background: active ? 'var(--surface-2)' : undefined,
    ...style,
  }

  const glassCard = (
    <GlassSurface
      width="100%"
      height="auto"
      borderRadius={18}
      borderWidth={0.05}
      blur={10}
      opacity={0.93}
      displace={0.35}
      backgroundOpacity={active ? 0.16 : 0.1}
      saturation={1.18}
      distortionScale={-140}
      refraction={false}
      className="glass-surface--panel"
      style={{ border: 'none', boxShadow: 'none' }}
    >
      <div style={{ padding: '16px 18px', width: '100%' }}>
        {inner}
      </div>
    </GlassSurface>
  )

  if (spotlight) {
    return (
      <SpotlightCard
        className="ei-card-solid"
        shape="beam"
        spotlightSize={220}
        softness={0.75}
        intensity={0.18}
        borderGlow={0.68}
        proximity={90}
        smoothing={0.28}
        flare
        ambient={active}
        onClick={onClick}
        style={{
          padding: 0,
          borderRadius: 18,
          cursor: commonStyle.cursor,
          borderColor: commonStyle.borderColor,
          background: commonStyle.background,
          ...style,
        }}
      >
        {glassCard}
      </SpotlightCard>
    )
  }

  return (
    <div className="ei-card-solid" onClick={onClick} style={{ ...commonStyle, padding: 0, overflow: 'hidden' }}>
      {glassCard}
    </div>
  )
}
