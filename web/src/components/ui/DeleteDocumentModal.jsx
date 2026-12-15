import React, { useState } from 'react'
import { AlertTriangle, Loader2, Sparkles, Trash2, X } from 'lucide-react'

const overlayStyle = {
  position: 'fixed',
  inset: 0,
  zIndex: 100500,
  background: 'rgba(14, 59, 46, 0.56)',
  backdropFilter: 'blur(8px)',
  WebkitBackdropFilter: 'blur(8px)',
  display: 'grid',
  placeItems: 'center',
  padding: '16px',
}

const cardStyle = {
  width: '100%',
  maxWidth: '470px',
  background: 'var(--surface-1, #F8F7F0)',
  color: 'var(--text-1, #263A30)',
  border: '1px solid var(--border-strong, rgba(46, 125, 91, 0.34))',
  borderRadius: '20px',
  padding: '22px',
  boxShadow: '0 24px 64px -16px rgba(14, 59, 46, 0.42)',
  display: 'flex',
  flexDirection: 'column',
  gap: '14px',
}

/**
 * Confirmation popup displayed when deleting any scanned file, asking the user
 * whether to also remove all extracted skills, achievements, and RAG data linked to it.
 */
export function DeleteDocumentModal({
  open,
  title = 'this document',
  loading = false,
  onClose,
  onConfirm,
}) {
  const [removeRelatedData, setRemoveRelatedData] = useState(true)

  if (!open) return null

  return (
    <div style={overlayStyle} onClick={() => !loading && onClose?.()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-doc-title"
        style={cardStyle}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '10px',
                background: 'var(--danger-soft, #F8E7DF)',
                color: 'var(--danger, #C65C55)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Trash2 size={18} />
            </span>
            <div>
              <h3 id="delete-doc-title" style={{ margin: 0, fontSize: '1.02rem', fontWeight: 700, color: 'var(--text-1)' }}>
                Remove Scanned File?
              </h3>
              <p style={{ margin: '2px 0 0', fontSize: '0.76rem', color: 'var(--text-2)' }}>
                {title}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            aria-label="Close modal"
            style={{
              width: '30px',
              height: '30px',
              borderRadius: '8px',
              border: '1px solid var(--border)',
              background: 'var(--surface-2)',
              color: 'var(--text-2)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <X size={15} />
          </button>
        </div>

        <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-2)', lineHeight: 1.5 }}>
          Do you also want to remove all extracted skills, achievements, fields, and AI index records related to this scanned file?
        </p>

        <label
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: '10px',
            padding: '11px 12px',
            borderRadius: '12px',
            border: `1px solid ${removeRelatedData ? 'color-mix(in srgb, var(--danger) 42%, var(--border))' : 'var(--border)'}`,
            background: removeRelatedData ? 'var(--danger-soft, #F8E7DF)' : 'var(--surface-2, #FFFFFF)',
            cursor: 'pointer',
          }}
        >
          <input
            type="checkbox"
            checked={removeRelatedData}
            onChange={(e) => setRemoveRelatedData(e.target.checked)}
            style={{ marginTop: '2px', accentColor: 'var(--danger, #C65C55)', cursor: 'pointer' }}
          />
          <span style={{ fontSize: '0.8rem', lineHeight: 1.45, color: 'var(--text-1)' }}>
            <strong>Also remove all extracted data related to this file</strong>
            <span style={{ display: 'block', fontSize: '0.73rem', color: 'var(--text-2)', marginTop: '2px' }}>
              Unchecks only deletes the file record while keeping extracted skills on your profile.
            </span>
          </span>
        </label>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', flexWrap: 'wrap', marginTop: '4px' }}>
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            className="ei-btn-ghost"
            style={{ height: '36px' }}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => onConfirm?.(removeRelatedData)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '7px',
              height: '36px',
              padding: '0 14px',
              borderRadius: '10px',
              border: '1px solid color-mix(in srgb, var(--danger) 40%, transparent)',
              background: 'var(--danger, #C65C55)',
              color: '#FFFFFF',
              fontSize: '0.82rem',
              fontWeight: 600,
              cursor: loading ? 'wait' : 'pointer',
            }}
          >
            {loading ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
            <span>{removeRelatedData ? 'Delete File & All Data' : 'Delete File Only'}</span>
          </button>
        </div>
      </div>
    </div>
  )
}

/**
 * Reusable confirmation popup for deleting individual skills or clearing empty/orphaned data.
 */
export function ConfirmPopupModal({
  open,
  title = 'Confirm Action',
  description = '',
  confirmLabel = 'Confirm',
  tone = 'danger',
  loading = false,
  onClose,
  onConfirm,
}) {
  if (!open) return null

  const isDanger = tone === 'danger'

  return (
    <div style={overlayStyle} onClick={() => !loading && onClose?.()}>
      <div
        role="dialog"
        aria-modal="true"
        style={cardStyle}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span
              style={{
                width: '34px',
                height: '34px',
                borderRadius: '10px',
                background: isDanger ? 'var(--danger-soft, #F8E7DF)' : 'var(--champagne-soft, #F4EBD6)',
                color: isDanger ? 'var(--danger, #C65C55)' : 'var(--warn, #C48A36)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {isDanger ? <AlertTriangle size={17} /> : <Sparkles size={17} />}
            </span>
            <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: 'var(--text-1)' }}>{title}</h3>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            aria-label="Close"
            style={{
              width: '28px',
              height: '28px',
              borderRadius: '8px',
              border: '1px solid var(--border)',
              background: 'var(--surface-2)',
              color: 'var(--text-2)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <X size={14} />
          </button>
        </div>

        <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-2)', lineHeight: 1.5 }}>{description}</p>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '4px' }}>
          <button type="button" disabled={loading} onClick={onClose} className="ei-btn-ghost" style={{ height: '35px' }}>
            Cancel
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              height: '35px',
              padding: '0 14px',
              borderRadius: '10px',
              border: 'none',
              background: isDanger ? 'var(--danger, #C65C55)' : 'var(--primary, #2E7D5B)',
              color: '#FFFFFF',
              fontSize: '0.82rem',
              fontWeight: 600,
              cursor: loading ? 'wait' : 'pointer',
            }}
          >
            {loading ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
            <span>{confirmLabel}</span>
          </button>
        </div>
      </div>
    </div>
  )
}
