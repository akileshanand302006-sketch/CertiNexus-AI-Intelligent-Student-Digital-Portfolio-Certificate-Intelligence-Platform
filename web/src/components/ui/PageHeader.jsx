import FadeContent from '../common/FadeContent.jsx'

/**
 * Reusable editorial PageHeader uniting kicker, display title, description, tabs & actions.
 */
export default function PageHeader({
  kicker,
  title,
  emphasis,
  subtitle,
  badge,
  tabs,
  actions,
  beacon = true,
  className = '',
  style,
}) {
  return (
    <header
      className={className}
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'flex-end',
        flexWrap: 'wrap',
        gap: '12px',
        marginBottom: '12px',
        flexShrink: 0,
        ...style,
      }}
    >
      <FadeContent trigger="mount" effect="focus" duration={0.45}>
        <div style={{ minWidth: 0 }}>
          {(kicker || badge) && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '3px', flexWrap: 'wrap' }}>
              {beacon && <span className="status-beacon green" />}
              {kicker && <span className="luxury-kicker">{kicker}</span>}
              {badge}
            </div>
          )}
          <h1
            className="spatial-hero-title"
            style={{
              fontSize: 'clamp(1.5rem, 2.2vw, 1.85rem)',
              margin: 0,
              lineHeight: 1.08,
            }}
          >
            {title}
            {emphasis ? (
              <>
                {' '}
                <em style={{ fontStyle: 'italic', color: 'var(--brand-ice)' }}>{emphasis}</em>
              </>
            ) : null}
          </h1>
          {subtitle && (
            <p
              style={{
                fontSize: '0.79rem',
                color: 'var(--text-tertiary)',
                margin: '3px 0 0',
                lineHeight: 1.45,
                maxWidth: '640px',
              }}
            >
              {subtitle}
            </p>
          )}
        </div>
      </FadeContent>

      {(tabs || actions) && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          {tabs}
          {actions}
        </div>
      )}
    </header>
  )
}
