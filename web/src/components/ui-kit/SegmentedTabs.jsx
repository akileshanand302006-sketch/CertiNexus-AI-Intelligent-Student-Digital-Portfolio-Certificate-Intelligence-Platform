import * as Tabs from '@radix-ui/react-tabs'
import { motion } from 'framer-motion'
import GlassSurface from '../common/GlassSurface.jsx'
import { cn } from '../../lib/cn.js'
import './ui-kit.css'

/**
 * Keyboard-accessible SegmentedTabs wrapped in ReactBits <GlassSurface />
 * with sliding Framer Motion layoutId pill.
 */
export default function SegmentedTabs({
  tabs = [],
  value,
  onChange,
  layoutId = 'segmentedTabPill',
  stretch = false,
  className = '',
  style,
}) {
  if (!tabs.length) return null

  return (
    <Tabs.Root value={String(value)} onValueChange={(next) => onChange?.(next)} style={{ maxWidth: '100%' }}>
      <GlassSurface
        width={stretch ? '100%' : 'fit-content'}
        height="auto"
        borderRadius={9999}
        blur={10}
        opacity={0.93}
        displace={0.35}
        backgroundOpacity={0.12}
        saturation={1.15}
        distortionScale={-140}
        refraction={false}
        className={cn('glass-surface--tabs', stretch && 'uk-seg-tabs--stretch', className)}
        style={{
          ...style,
        }}
      >
        <Tabs.List
          className={cn('uk-seg-tabs', stretch && 'uk-seg-tabs--stretch')}
          style={{
            background: 'transparent',
            border: 'none',
            boxShadow: 'none',
            padding: 0,
            width: '100%',
          }}
          aria-label="View options"
        >
          <div className="uk-seg-tabs__scroll">
            {tabs.map((tab) => {
              const tabVal = String(tab.id)
              const isActive = tabVal === String(value)
              const Icon = tab.icon
              return (
                <Tabs.Trigger
                  key={tabVal}
                  value={tabVal}
                  className={cn('uk-seg-tabs__trigger', isActive && 'is-active')}
                  title={tab.title || tab.label}
                >
                  {isActive && (
                    <motion.span
                      layoutId={layoutId}
                      className="uk-seg-tabs__pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                      aria-hidden="true"
                    />
                  )}
                  <span className="uk-seg-tabs__inner">
                    {Icon && <Icon size={14} strokeWidth={1.75} />}
                    <span>{tab.label}</span>
                    {tab.count !== undefined && tab.count !== null && (
                      <span className="uk-seg-tabs__count">{tab.count}</span>
                    )}
                  </span>
                </Tabs.Trigger>
              )
            })}
          </div>
        </Tabs.List>
      </GlassSurface>
    </Tabs.Root>
  )
}
