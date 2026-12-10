import CountUp from './CountUp.jsx'

/**
 * Crisp editorial KPI metric card using neutral glass and controlled emerald accent.
 */
export default function MetricStripCard({
  label,
  value = 0,
  suffix = '',
  prefix = '',
  sublabel,
  badge,
  icon: Icon,
  accentColor = 'var(--brand-emerald)',
  animateNumber = true,
  onClick,
  style,
}) {
  return (
    <div
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onClick()
              }
            }
          : undefined
      }
      className="ui-editorial-surface"
      style={{
        padding: '12px 14px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        gap: '6px',
        cursor: onClick ? 'pointer' : 'default',
        transition: 'transform 0.2s var(--ease-liquid), border-color 0.2s ease',
        ...style,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
        <span style={{ fontSize: '0.73rem', fontWeight: 600, color: 'var(--text-secondary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {label}
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
          {badge && (
            <span
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '0.62rem',
                fontWeight: 600,
                padding: '2px 7px',
                borderRadius: '999px',
                background: 'var(--glass-pill)',
                border: '1px solid var(--glass-border)',
                color: 'var(--text-tertiary)',
              }}
            >
              {badge}
            </span>
          )}
          {Icon && (
            <div
              style={{
                width: 26,
                height: 26,
                borderRadius: '8px',
                background: 'var(--glass-pill)',
                border: '1px solid var(--glass-border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: accentColor,
              }}
            >
              <Icon size={14} />
            </div>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '8px' }}>
        <div
          style={{
            fontFamily: 'var(--font-display)',
            fontSize: '1.65rem',
            fontWeight: 700,
            lineHeight: 1.05,
            color: 'var(--text-primary)',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {animateNumber && typeof value === 'number' ? (
            <CountUp to={value} prefix={prefix} suffix={suffix} />
          ) : (
            `${prefix}${value}${suffix}`
          )}
        </div>
        {sublabel && (
          <span
            style={{
              fontSize: '0.69rem',
              color: 'var(--text-tertiary)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {sublabel}
          </span>
        )}
      </div>
    </div>
  )
}
