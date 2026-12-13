import { motion } from 'framer-motion'

/**
 * ReactBits-inspired BlurText for one-time page H1 entrance.
 * Avoids overflow clipping so the leading glyph never clips.
 */
export default function BlurText({ as: Tag = 'span', text = '', className = '', style, delay = 0 }) {
  const words = String(text).split(/\s+/).filter(Boolean)
  const reduce = typeof window !== 'undefined' && (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)

  if (reduce) {
    return (
      <Tag className={className} style={{ display: 'inline-block', overflow: 'visible', margin: 0, ...style }}>
        {text}
      </Tag>
    )
  }

  return (
    <Tag className={className} style={{ display: 'inline-flex', flexWrap: 'wrap', gap: '0.26em', overflow: 'visible', margin: 0, ...style }}>
      {words.map((word, idx) => (
        <motion.span
          key={`${word}-${idx}`}
          initial={{ opacity: 0, filter: 'blur(8px)', y: 6 }}
          animate={{ opacity: 1, filter: 'blur(0px)', y: 0 }}
          transition={{ duration: 0.42, delay: delay + idx * 0.045, ease: [0.22, 1, 0.36, 1] }}
          style={{ display: 'inline-block' }}
        >
          {word}
        </motion.span>
      ))}
    </Tag>
  )
}
