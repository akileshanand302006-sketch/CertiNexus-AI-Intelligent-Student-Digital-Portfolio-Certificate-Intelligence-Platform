import { getCategoryMeta } from '../../lib/categoryMeta.js'
import './ui-kit.css'

export function CategoryIcon({ category = '', documentType = '', size = 18, chipSize = 36 }) {
  const meta = getCategoryMeta(category, documentType)
  const Icon = meta.icon
  return (
    <div
      className="uk-icon-chip"
      style={{
        width: chipSize,
        height: chipSize,
        background: meta.tintBg,
        color: meta.color,
        borderColor: `color-mix(in srgb, ${meta.color} 22%, transparent)`,
      }}
    >
      <Icon size={size} strokeWidth={1.75} />
    </div>
  )
}

export function CategoryBadge({ category = '', documentType = '', label }) {
  const meta = getCategoryMeta(category, documentType)
  const Icon = meta.icon
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '5px',
        padding: '3px 9px',
        borderRadius: '9999px',
        background: meta.tintBg,
        border: `1px solid ${meta.color}33`,
        color: meta.color,
        fontSize: '11.5px',
        fontWeight: 600,
        whiteSpace: 'nowrap',
      }}
    >
      <Icon size={12} strokeWidth={1.85} />
      <span>{label || meta.displayName}</span>
    </span>
  )
}
