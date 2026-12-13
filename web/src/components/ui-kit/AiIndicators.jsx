import React from 'react';
import { Check, Loader2, AlertCircle, Clock } from 'lucide-react';

export function ConfidenceMeter({ confidence, label, showPercent = true }) {
  if (confidence === null || confidence === undefined || Number.isNaN(Number(confidence))) {
    return null;
  }

  const normalized = Number(confidence) <= 1 ? Number(confidence) * 100 : Number(confidence);
  const clamped = Math.max(0, Math.min(100, Math.round(normalized)));
  const color = clamped >= 85
    ? 'var(--primary-hi)'
    : clamped >= 60
      ? 'var(--warn)'
      : 'var(--danger)';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', minWidth: '88px' }}>
      {(label || showPercent) && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', fontSize: '0.72rem' }}>
          {label && <span style={{ color: 'var(--text-2)' }}>{label}</span>}
          {showPercent && (
            <span className="tabular-nums" style={{ fontWeight: 700, color }}>
              {clamped}%
            </span>
          )}
        </div>
      )}
      <div
        style={{
          height: '5px',
          width: '100%',
          borderRadius: '999px',
          background: 'color-mix(in srgb, var(--text-3) 20%, transparent)',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            height: '100%',
            width: `${clamped}%`,
            borderRadius: '999px',
            background: color,
            transition: 'width 0.35s var(--ease-out)',
          }}
        />
      </div>
    </div>
  );
}

export function PipelineStepper({ steps = [], orientation = 'horizontal' }) {
  const isVertical = orientation === 'vertical';

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: isVertical ? '1fr' : `repeat(${Math.max(1, steps.length)}, minmax(0, 1fr))`,
        gap: '10px',
      }}
    >
      {steps.map((step, index) => {
        const status = step.status || 'pending';
        const isDone = status === 'done';
        const isActive = status === 'active';
        const isError = status === 'error';

        const accent = isError
          ? 'var(--danger)'
          : isDone || isActive
            ? 'var(--primary-hi)'
            : 'var(--text-3)';

        return (
          <div
            key={step.key || step.label || index}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              padding: '10px 12px',
              borderRadius: 'var(--radius-sm)',
              border: `1px solid ${isActive ? 'color-mix(in srgb, var(--primary) 42%, var(--border))' : 'var(--border)'}`,
              background: isActive
                ? 'color-mix(in srgb, var(--primary) 10%, var(--surface-2))'
                : 'var(--surface-2)',
            }}
          >
            <div
              style={{
                width: '26px',
                height: '26px',
                borderRadius: '8px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                background: `color-mix(in srgb, ${accent} 16%, transparent)`,
                color: accent,
              }}
            >
              {isDone && <Check size={14} />}
              {isActive && <Loader2 size={14} className="animate-spin" />}
              {isError && <AlertCircle size={14} />}
              {status === 'pending' && <Clock size={13} />}
            </div>

            <div style={{ minWidth: 0, flex: 1 }}>
              <div
                style={{
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  color: status === 'pending' ? 'var(--text-2)' : 'var(--text-1)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {step.label}
              </div>
              {step.detail && (
                <div
                  style={{
                    fontSize: '0.7rem',
                    color: 'var(--text-3)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {step.detail}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
