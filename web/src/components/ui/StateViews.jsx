import { AlertTriangle, Inbox, RefreshCw } from 'lucide-react'
import GlassSurface from '../common/GlassSurface.jsx'
import SpecularButton from '../common/SpecularButton.jsx'

export function LoadingSkeleton({ cards = 4, rows = 4 }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', width: '100%' }}>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.min(cards, 5)}, minmax(0, 1fr))`, gap: '10px' }}>
        {Array.from({ length: cards }).map((_, i) => (
          <div key={i} className="ui-skeleton" style={{ height: '84px', border: '1px solid var(--glass-border)' }} />
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1.35fr 1fr', gap: '12px' }}>
        <div className="ui-skeleton" style={{ height: `${Math.max(180, rows * 48)}px`, border: '1px solid var(--glass-border)' }} />
        <div className="ui-skeleton" style={{ height: `${Math.max(180, rows * 48)}px`, border: '1px solid var(--glass-border)' }} />
      </div>
    </div>
  )
}

export function EmptyState({
  icon: Icon = Inbox,
  title = 'No records available',
  description = 'Upload a document to populate this section with structured intelligence.',
  actionLabel,
  onAction,
}) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        padding: '32px 20px',
        gap: '8px',
        color: 'var(--text-tertiary)',
      }}
    >
      <div
        style={{
          width: 44,
          height: 44,
          borderRadius: '12px',
          background: 'var(--glass-pill)',
          border: '1px solid var(--glass-border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'var(--brand-emerald)',
        }}
      >
        <Icon size={20} />
      </div>
      <div style={{ fontSize: '0.92rem', fontWeight: 700, color: 'var(--text-primary)' }}>{title}</div>
      <p style={{ fontSize: '0.78rem', color: 'var(--text-tertiary)', maxWidth: '340px', margin: 0, lineHeight: 1.45 }}>
        {description}
      </p>
      {actionLabel && onAction && (
        <SpecularButton variant="primary" size="xs" onClick={onAction} style={{ marginTop: '6px', padding: '6px 14px' }}>
          {actionLabel}
        </SpecularButton>
      )}
    </div>
  )
}

export function ErrorState({
  title = 'Unable to load workspace data',
  message = 'An unexpected error occurred while communicating with the backend service.',
  onRetry,
}) {
  return (
    <GlassSurface
      width="100%"
      height="auto"
      borderRadius={20}
      blur={12}
      opacity={0.93}
      displace={0.35}
      backgroundOpacity={0.14}
      saturation={1.15}
      refraction={false}
      className="glass-surface--panel"
      style={{ maxWidth: '480px', margin: '32px auto' }}
    >
      <div
        style={{
          padding: '28px 24px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
          gap: '10px',
          width: '100%',
        }}
      >
        <div
          style={{
            width: 42,
            height: 42,
            borderRadius: '12px',
            background: 'rgba(244, 63, 94, 0.12)',
            border: '1px solid rgba(244, 63, 94, 0.28)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--brand-rose)',
          }}
        >
          <AlertTriangle size={20} />
        </div>
        <div style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-primary)' }}>{title}</div>
        <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.5 }}>{message}</p>
        {onRetry && (
          <SpecularButton variant="ghost" size="xs" onClick={onRetry} style={{ gap: '6px', padding: '6px 14px' }}>
            <RefreshCw size={13} /> Retry
          </SpecularButton>
        )}
      </div>
    </GlassSurface>
  )
}
