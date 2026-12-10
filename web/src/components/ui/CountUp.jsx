import { useEffect, useRef } from 'react'

/**
 * Animated numerical counter (ReactBits CountUp pattern) supporting suffix & reduced motion.
 */
export default function CountUp({
  to = 0,
  from = 0,
  duration = 1100,
  suffix = '',
  prefix = '',
  className = '',
  style,
}) {
  const ref = useRef(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const target = Number(to) || 0
    const startVal = Number(from) || 0
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    if (reduce || duration <= 0) {
      el.textContent = `${prefix}${Math.round(target)}${suffix}`
      return
    }

    let raf = 0
    const t0 = performance.now()
    const step = (now) => {
      const p = Math.min((now - t0) / duration, 1)
      const eased = p === 1 ? 1 : 1 - Math.pow(2, -10 * p)
      const val = Math.round(startVal + (target - startVal) * eased)
      el.textContent = `${prefix}${val}${suffix}`
      if (p < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [to, from, duration, prefix, suffix])

  return (
    <span ref={ref} className={className} style={style}>
      {`${prefix}${Math.round(Number(to) || 0)}${suffix}`}
    </span>
  )
}
