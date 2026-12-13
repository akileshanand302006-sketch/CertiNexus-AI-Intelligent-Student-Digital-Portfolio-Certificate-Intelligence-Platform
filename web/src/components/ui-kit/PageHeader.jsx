import React from 'react';
import BlurText from '../reactbits/BlurText.jsx';
import { ShinyText } from '../reactbits/ShinyGradientText.jsx';

export default function PageHeader({
  eyebrow,
  eyebrowIcon: EyebrowIcon,
  title,
  subtitle,
  actions,
  stats,
  style,
}) {
  return (
    <header
      className="ei-page-header"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
        ...style,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: '16px',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ minWidth: 0, flex: '1 1 360px' }}>
          {eyebrow && (
            <div className="ei-eyebrow" style={{ marginBottom: '8px' }}>
              {EyebrowIcon && (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: '20px',
                    height: '20px',
                    borderRadius: '6px',
                    background: 'color-mix(in srgb, var(--primary) 16%, transparent)',
                    color: 'var(--primary-hi)',
                    flexShrink: 0,
                  }}
                >
                  <EyebrowIcon size={12} />
                </span>
              )}
              <ShinyText text={eyebrow} speed={4.2} />
            </div>
          )}

          <div style={{ overflow: 'visible' }}>
            <BlurText
              as="h1"
              text={title}
              delay={35}
              style={{
                fontSize: 'clamp(1.55rem, 2.5vw, 2.05rem)',
                fontWeight: 700,
                letterSpacing: '-0.025em',
                lineHeight: 1.15,
                color: 'var(--text-1)',
              }}
            />
          </div>

          {subtitle && (
            <p
              style={{
                marginTop: '6px',
                fontSize: '0.92rem',
                color: 'var(--text-2)',
                maxWidth: '68ch',
                lineHeight: 1.55,
              }}
            >
              {subtitle}
            </p>
          )}
        </div>

        {actions && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              flexWrap: 'wrap',
              flexShrink: 0,
            }}
          >
            {actions}
          </div>
        )}
      </div>

      {stats && <div>{stats}</div>}
    </header>
  );
}
