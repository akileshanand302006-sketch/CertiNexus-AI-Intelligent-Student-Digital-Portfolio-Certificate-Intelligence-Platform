import { motion } from 'framer-motion'
import GlassSurface from './GlassSurface.jsx'
import './LuxuryTabBar.css'

/**
 * CertiNexus AI — Production-Grade Architectural Tab System
 * Supports 3 crisp hierarchy variants without sluggish nested WebGL surfaces:
 * - 'pill': Frosted recessed glass trough with solid luminous emerald active capsule
 * - 'editorial': Clean hairline rail with animated emerald bottom underline & tabular counters
 * - 'segmented': Compact studio inspector toggle rail for dense toolbars
 */
export default function LuxuryTabBar({
  tabs = [],
  activeId,
  onChange,
  layoutId = 'luxuryTabActive',
  variant = 'pill',
  size = 'sm',
  stretch = false,
  className = '',
  style,
}) {
  if (!tabs.length) return null

  return (
    <GlassSurface
      width={stretch ? '100%' : 'fit-content'}
      height="auto"
      borderRadius={variant === 'editorial' ? 14 : 9999}
      blur={10}
      opacity={0.93}
      displace={0.35}
      backgroundOpacity={0.12}
      saturation={1.16}
      distortionScale={-140}
      refraction={false}
      className={`glass-surface--tabs glass-surface--tabbar${stretch ? ' uk-seg-tabs--stretch' : ''}${className ? ` ${className}` : ''}`}
      style={style}
    >
      <div
        className={`luxury-tabs luxury-tabs--${variant} luxury-tabs--${size}${stretch ? ' luxury-tabs--stretch' : ''}`}
        style={{ background: 'transparent', border: 'none', boxShadow: 'none', padding: 0, width: '100%' }}
        role="tablist"
      >
        <div className="luxury-tabs__track">
          {tabs.map((tab) => {
            const isActive = tab.id === activeId
            const Icon = tab.icon

            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onChange?.(tab.id)}
                className={`luxury-tabs__item${isActive ? ' is-active' : ''}`}
                title={tab.title || tab.label}
              >
                {isActive && (
                  <motion.span
                    layoutId={layoutId}
                    className="luxury-tabs__indicator"
                    transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    aria-hidden="true"
                  />
                )}

                <span className="luxury-tabs__inner">
                  {Icon && (
                    <span className="luxury-tabs__icon">
                      <Icon size={size === 'md' ? 14 : 13} />
                    </span>
                  )}
                  <span className="luxury-tabs__label">{tab.label}</span>
                  {tab.count !== undefined && tab.count !== null && (
                    <span className="luxury-tabs__count">{tab.count}</span>
                  )}
                </span>
              </button>
            )
          })}
        </div>
      </div>
    </GlassSurface>
  )
}
