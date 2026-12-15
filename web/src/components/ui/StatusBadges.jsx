import { CheckCircle2, Clock, AlertCircle } from 'lucide-react'

/**
 * Honest verification/processing status badge backed by real stored status.
 */
export function StatusBadge({ status, verified, size = 'sm' }) {
  const s = String(status || '').toLowerCase()
  const isVerified = verified === true || ['verified', 'confirmed', 'completed'].includes(s)
  const isProcessing = ['uploaded', 'queued', 'processing', 'ocr_processing', 'extracting', 'classifying', 'analyzing'].includes(s)
  const isReview = s === 'review_required' || s === 'needs_review' || s === 'pending'

  const label = verified === true || s === 'verified' || s === 'confirmed'
    ? 'Verified'
    : s === 'completed'
      ? 'Processed'
      : isProcessing
        ? 'AI Processing...'
        : isReview
          ? 'Needs Review'
          : s === 'failed'
            ? 'Failed'
            : 'Indexed'

  const color = isVerified
    ? 'var(--success)'
    : isProcessing
      ? 'var(--ai)'
      : isReview
        ? 'var(--warn)'
        : s === 'failed'
          ? 'var(--danger)'
          : 'var(--text-secondary)'

  const bg = isVerified
    ? 'var(--success-soft)'
    : isProcessing
      ? 'var(--ai-soft)'
      : isReview
        ? 'var(--warn-soft)'
        : s === 'failed'
          ? 'var(--danger-soft)'
          : 'var(--surface-soft)'

  const Icon = isVerified ? CheckCircle2 : isReview ? AlertCircle : Clock

  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
        padding: size === 'xs' ? '2px 7px' : '3px 9px',
        borderRadius: '999px',
        background: bg,
        border: `1px solid color-mix(in srgb, ${color} 26%, transparent)`,
        color,
        fontSize: size === 'xs' ? '0.64rem' : '0.7rem',
        fontWeight: 600,
        whiteSpace: 'nowrap',
      }}
    >
      <Icon size={size === 'xs' ? 10 : 11} />
      <span>{label}</span>
    </span>
  )
}

export function ConfidenceBadge({ confidence }) {
  if (confidence == null || Number.isNaN(Number(confidence))) return null
  const val = Number(confidence)
  const pct = val <= 1 ? Math.round(val * 100) : Math.round(val)
  const color = pct >= 85 ? 'var(--brand-emerald)' : pct >= 65 ? 'var(--brand-amber)' : 'var(--text-tertiary)'

  return (
    <span
      style={{
        fontFamily: 'var(--font-mono)',
        fontSize: '0.66rem',
        fontWeight: 600,
        padding: '2px 7px',
        borderRadius: '999px',
        background: 'var(--glass-pill)',
        border: '1px solid var(--glass-border)',
        color,
        whiteSpace: 'nowrap',
      }}
      title="Pipeline extraction confidence"
    >
      {pct}% conf
    </span>
  )
}
