import { useEffect, useState } from 'react'

const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789#%'

/**
 * Signature AI OCR reveal: decodes extracted string into place once on mount/value change.
 */
export default function DecryptedText({ text = '', speed, speedMs = 24, className = '', style }) {
  const tickMs = speed ?? speedMs
  const target = String(text ?? '')
  const [display, setDisplay] = useState(target)

  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    if (reduce || !target || target.length > 90) {
      setDisplay(target)
      return undefined
    }

    let step = 0
    const totalSteps = Math.min(14, Math.max(6, Math.ceil(target.length / 2)))
    const timer = setInterval(() => {
      step += 1
      const progress = step / totalSteps
      const revealedCount = Math.floor(progress * target.length)
      const next = target
        .split('')
        .map((ch, idx) => {
          if (idx < revealedCount || ch === ' ' || ch === '.' || ch === '-' || ch === '/') return ch
          return GLYPHS[Math.floor(Math.random() * GLYPHS.length)]
        })
        .join('')
      setDisplay(next)
      if (step >= totalSteps) {
        clearInterval(timer)
        setDisplay(target)
      }
    }, tickMs)

    return () => clearInterval(timer)
  }, [target, tickMs])

  return (
    <span className={className} style={style}>
      {display}
    </span>
  )
}
