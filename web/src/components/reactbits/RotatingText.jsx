import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'

export default function RotatingText({
  texts = [],
  interval,
  intervalMs = 2600,
  className = '',
  style,
}) {
  const durationMs = interval ?? intervalMs
  const [index, setIndex] = useState(0)
  const reduce = typeof window !== 'undefined' && (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)

  useEffect(() => {
    if (reduce || texts.length <= 1) return undefined
    const timer = setInterval(() => {
      setIndex((i) => (i + 1) % texts.length)
    }, durationMs)
    return () => clearInterval(timer)
  }, [texts.length, durationMs, reduce])

  const current = texts[index] || ''
  if (reduce) {
    return <span className={className} style={style}>{current}</span>
  }

  return (
    <span className={className} style={{ display: 'inline-flex', position: 'relative', verticalAlign: 'bottom', overflow: 'hidden', ...style }}>
      <AnimatePresence mode="wait">
        <motion.span
          key={current}
          initial={{ y: 12, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -12, opacity: 0 }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          style={{ display: 'inline-block' }}
        >
          {current}
        </motion.span>
      </AnimatePresence>
    </span>
  )
}
