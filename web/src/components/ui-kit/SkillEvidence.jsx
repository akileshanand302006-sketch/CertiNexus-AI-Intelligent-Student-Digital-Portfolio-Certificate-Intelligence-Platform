import React from 'react';
import * as Tooltip from '@radix-ui/react-tooltip';
import * as Popover from '@radix-ui/react-popover';
import { ExternalLink, FileCheck2, Sparkles } from 'lucide-react';
import { getCategoryMeta, getSkillIconComponent } from '../../lib/categoryMeta.js';
import { cn } from '../../lib/cn.js';

function SkillIconGlyph({ name, size = 14 }) {
  const result = getSkillIconComponent(name);
  const Icon = result?.Component || result || Sparkles;
  return React.createElement(Icon, {
    size,
    'aria-hidden': 'true',
    style: { flexShrink: 0 },
  });
}

export function SkillChip({
  skill,
  name,
  verified,
  sources = [],
  detections,
  onClick,
  compact = false,
  className = '',
}) {
  const label = skill?.name || name || '';
  const sourceList = skill?.sources || sources || [];
  const count = skill?.totalDetections ?? detections ?? sourceList.length;
  const isVerified = typeof verified === 'boolean'
    ? verified
    : typeof skill?.verified === 'boolean'
      ? skill.verified
      : sourceList.some((src) => src.document_type !== 'resume');

  const dotColor = isVerified ? 'var(--primary-hi)' : 'var(--warn)';
  const tooltipText = count > 0
    ? `${label} — ${isVerified ? 'Verified across credentials' : 'Mentioned in resume'} (${count} detection${count === 1 ? '' : 's'} across ${sourceList.length || 1} doc${(sourceList.length || 1) === 1 ? '' : 's'})`
    : `${label} — ${isVerified ? 'Verified skill' : 'Mentioned skill'}`;

  return (
    <Tooltip.Provider delayDuration={180}>
      <Tooltip.Root>
        <Tooltip.Trigger asChild>
          <button
            type="button"
            onClick={onClick}
            className={cn(className)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: compact ? '6px' : '7px',
              padding: compact ? '5px 10px' : '6px 12px',
              borderRadius: 'var(--radius-pill)',
              border: `1px solid ${isVerified ? 'color-mix(in srgb, var(--primary) 26%, var(--border))' : 'var(--border)'}`,
              background: isVerified
                ? 'color-mix(in srgb, var(--primary) 10%, var(--surface-2))'
                : 'var(--surface-2)',
              color: 'var(--text-1)',
              fontSize: compact ? '0.78rem' : '0.82rem',
              fontWeight: 500,
              cursor: onClick ? 'pointer' : 'default',
              transition: 'border-color 0.16s ease, transform 0.16s ease, background 0.16s ease',
              maxWidth: '100%',
            }}
          >
            <span
              style={{
                width: '7px',
                height: '7px',
                borderRadius: '999px',
                background: dotColor,
                boxShadow: `0 0 8px ${dotColor}`,
                flexShrink: 0,
              }}
            />
            <span style={{ color: isVerified ? 'var(--primary-hi)' : 'var(--text-2)', display: 'inline-flex' }}>
              <SkillIconGlyph name={label} size={compact ? 13 : 14} />
            </span>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
            {count > 1 && (
              <span
                className="tabular-nums"
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 600,
                  color: 'var(--text-3)',
                  paddingLeft: '2px',
                }}
              >
                ×{count}
              </span>
            )}
          </button>
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content className="uk-tooltip-content" sideOffset={6}>
            {tooltipText}
            <Tooltip.Arrow style={{ fill: 'var(--surface-2)' }} />
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
}

export function EvidenceStack({ sources = [], onSelectDocument, maxVisible = 3 }) {
  if (!sources || sources.length === 0) {
    return (
      <span style={{ fontSize: '0.75rem', color: 'var(--text-3)' }}>
        No linked documents yet
      </span>
    );
  }

  const visible = sources.slice(0, maxVisible);
  const overflowCount = Math.max(0, sources.length - maxVisible);

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
      {visible.map((src) => {
        const meta = getCategoryMeta(src.category, src.docType);
        const Icon = meta.icon;
        return (
          <button
            key={src.id || src.title}
            type="button"
            onClick={() => onSelectDocument?.(src)}
            title={`${src.title}${src.count > 1 ? ` (×${src.count})` : ''}`}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              padding: '3px 8px',
              borderRadius: '7px',
              border: '1px solid var(--border)',
              background: 'var(--surface-1)',
              color: 'var(--text-2)',
              fontSize: '0.72rem',
              cursor: onSelectDocument ? 'pointer' : 'default',
              maxWidth: '175px',
            }}
          >
            <Icon size={12} style={{ color: meta.color, flexShrink: 0 }} />
            <span
              style={{
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {src.title}
            </span>
            {src.count > 1 && (
              <span className="tabular-nums" style={{ color: 'var(--text-3)', fontWeight: 600 }}>
                ×{src.count}
              </span>
            )}
          </button>
        );
      })}

      {overflowCount > 0 && (
        <Popover.Root>
          <Popover.Trigger asChild>
            <button
              type="button"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                padding: '3px 8px',
                borderRadius: '7px',
                border: '1px solid var(--border-strong)',
                background: 'var(--surface-2)',
                color: 'var(--text-1)',
                fontSize: '0.72rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              +{overflowCount} more
            </button>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content className="uk-popover-content" sideOffset={8} align="start">
              <div style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-2)', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <FileCheck2 size={13} style={{ color: 'var(--primary-hi)' }} />
                All Source Evidence ({sources.length})
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '220px', overflowY: 'auto' }}>
                {sources.map((src) => {
                  const meta = getCategoryMeta(src.category, src.docType);
                  const Icon = meta.icon;
                  return (
                    <button
                      key={src.id || src.title}
                      type="button"
                      onClick={() => onSelectDocument?.(src)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        padding: '6px 8px',
                        borderRadius: '8px',
                        border: '1px solid var(--border)',
                        background: 'var(--surface-2)',
                        color: 'var(--text-1)',
                        fontSize: '0.76rem',
                        cursor: onSelectDocument ? 'pointer' : 'default',
                        textAlign: 'left',
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                        <Icon size={13} style={{ color: meta.color, flexShrink: 0 }} />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {src.title}
                        </span>
                      </span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', flexShrink: 0, color: 'var(--text-3)', fontSize: '0.7rem' }}>
                        {src.count > 1 && <span className="tabular-nums">×{src.count}</span>}
                        {onSelectDocument && <ExternalLink size={11} />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      )}
    </div>
  );
}
