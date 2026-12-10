import { useEffect, useRef } from 'react'
import './AeroShards.css'

const TAU = Math.PI * 2
const DEPTHS = [2.7, 3.9, 5.6, 8.1, 11.6]
const SHARE = [0.24, 0.22, 0.2, 0.18, 0.16]
const FADE = [1.0, 0.82, 0.56, 0.36, 0.22]
const FULL_SLOPES = [
  [0.24, -0.74],
  [-0.68, 0.06],
  [0.56, -0.08],
  [-0.22, 0.6],
  [0.74, 0.26],
]
const RING_SECONDS = 2.4

function seededRandom(seed) {
  let s = seed | 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function hexToRgb(hex, fallback) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex || '')
  if (!m) return fallback
  return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)]
}

function buildShardPolygons(count) {
  const rand = seededRandom(1337)
  const items = []
  let idx = 0
  for (let level = 0; level < DEPTHS.length; level += 1) {
    const targetCount = level === DEPTHS.length - 1
      ? count - items.length
      : Math.round(count * SHARE[level])
    for (let i = 0; i < targetCount; i += 1) {
      const sides = rand() > 0.35 ? 4 : 3
      const angleBase = rand() * TAU
      const verts = []
      for (let v = 0; v < sides; v += 1) {
        const a = angleBase + (v / sides) * TAU + (rand() - 0.5) * 0.45
        const r = 0.65 + rand() * 0.55
        verts.push([Math.cos(a) * r, Math.sin(a) * r * (0.58 + rand() * 0.48)])
      }
      items.push({
        id: idx++,
        level,
        s: rand(),
        radial: (rand() - 0.5) * 2.0,
        lift: (rand() - 0.5) * 0.7,
        size: (0.45 + rand() * 0.85) * (1 + level * 0.16),
        spinRate: (rand() - 0.5) * 1.1,
        phase: rand() * TAU,
        tint: rand(),
        verts,
        ox: 0,
        oy: 0,
        vx: 0,
        vy: 0,
        tilt: 0,
        tiltV: 0,
        flash: 0,
        joined: false,
        slotAngle: rand() * TAU,
        slotR: 0.08 + rand() * 0.24,
        slotDir: rand() > 0.5 ? 1 : -1,
      })
    }
  }
  return items
}

function ribbonPos(level, s) {
  const slope = FULL_SLOPES[level]
  const u = -1.22 + 2.44 * s
  const v =
    slope[0] +
    (slope[1] - slope[0]) * s +
    0.11 * Math.sin(s * TAU * 0.72 + level * 2.1) +
    0.05 * Math.sin(s * TAU * 1.85 + level)
  return [u, v]
}

/**
 * Interactive 60fps Canvas2D AeroShards renderer tuned for browsers where WebGPU
 * (navigator.gpu / adapter) is unavailable or disabled. Matches the Midnight Emerald
 * glass shard ribbons, + markers, cursor parting, click ring pulses, and hold-to-gather swirl.
 */
export default function AeroShardsFallback({
  shardColor = '#2E7D5B',
  accentColor = '#5EBE97',
  lightMode = false,
  count = 420,
  speed = 1,
  markers = 'plus',
  mouseInteraction = true,
  pulseOnClick = true,
  holdToGather = true,
  parallax = 0.5,
  className = '',
  style,
}) {
  const containerRef = useRef(null)
  const propsRef = useRef({
    shardColor,
    accentColor,
    lightMode,
    count,
    speed,
    markers,
    mouseInteraction,
    pulseOnClick,
    holdToGather,
    parallax,
  })

  useEffect(() => {
    propsRef.current = {
      shardColor,
      accentColor,
      lightMode,
      count,
      speed,
      markers,
      mouseInteraction,
      pulseOnClick,
      holdToGather,
      parallax,
    }
  })

  useEffect(() => {
    const container = containerRef.current
    if (!container) return undefined

    const canvas = document.createElement('canvas')
    canvas.className = 'aero-shards-canvas'
    container.appendChild(canvas)
    const ctx = canvas.getContext('2d', { alpha: true })
    if (!ctx) {
      canvas.remove()
      return undefined
    }

    const prefersReduced = () =>
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)

    const shards = buildShardPolygons(Math.min(Math.max(count, 180), 650))
    const markerGrid = []
    const mRand = seededRandom(7731)
    for (let level = 0; level < 4; level += 1) {
      const mCount = 10 + level * 4
      for (let i = 0; i < mCount; i += 1) {
        markerGrid.push({
          level,
          u: (mRand() - 0.5) * 1.85,
          v: (mRand() - 0.5) * 1.75,
          blinkSeed: mRand(),
          phase: mRand() * TAU,
        })
      }
    }

    const state = {
      width: 1280,
      height: 720,
      dpr: 1,
      clock: 0,
      last: 0,
      pointer: [0.5, 0.5],
      inside: false,
      presence: 0,
      camX: 0,
      camY: 0,
      pressAt: -1,
      pressPoint: null,
      holding: false,
      hold: 0,
      rings: [],
    }

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const w = container.clientWidth || window.innerWidth || 1280
      const h = container.clientHeight || window.innerHeight || 720
      state.width = w
      state.height = h
      state.dpr = dpr
      canvas.width = Math.max(1, Math.round(w * dpr))
      canvas.height = Math.max(1, Math.round(h * dpr))
    }
    resize()

    const ro = new ResizeObserver(resize)
    ro.observe(container)

    const localPoint = (e) => {
      const rect = container.getBoundingClientRect()
      const w = Math.max(rect.width, 1)
      const h = Math.max(rect.height, 1)
      return {
        point: [(e.clientX - rect.left) / w, (e.clientY - rect.top) / h],
        inside:
          e.clientX >= rect.left &&
          e.clientX <= rect.right &&
          e.clientY >= rect.top &&
          e.clientY <= rect.bottom,
      }
    }

    const onMove = (e) => {
      const hit = localPoint(e)
      state.inside = hit.inside
      if (hit.inside) state.pointer = hit.point
    }
    const onLeave = () => {
      state.inside = false
    }
    const onDown = (e) => {
      const p = propsRef.current
      if (e.button !== 0 || prefersReduced() || !p.mouseInteraction) return
      if (
        e.target instanceof Element &&
        e.target.closest('a, button, input, textarea, select, label, [role="button"]')
      ) {
        return
      }
      const hit = localPoint(e)
      if (!hit.inside) return
      state.pointer = hit.point
      state.pressAt = state.clock
      state.pressPoint = hit.point
    }
    const onUp = () => {
      const p = propsRef.current
      if (state.pressAt < 0) return
      if (!state.holding && p.pulseOnClick && state.pressPoint) {
        state.rings.push({
          x: state.pressPoint[0] * state.width,
          y: state.pressPoint[1] * state.height,
          age: 0,
        })
        if (state.rings.length > 4) state.rings.shift()
      }
      if (state.holding) {
        for (const s of shards) {
          if (s.joined) s.tiltV += 5 * s.slotDir
        }
      }
      state.pressAt = -1
      state.holding = false
    }

    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    document.documentElement.addEventListener('pointerleave', onLeave)

    let raf = 0
    const tick = (now) => {
      raf = requestAnimationFrame(tick)
      if (document.hidden) {
        state.last = now
        return
      }

      const p = propsRef.current
      const dt = state.last ? Math.min((now - state.last) / 1000, 0.05) : 0.016
      state.last = now
      const reduced = prefersReduced()
      state.clock += dt

      const baseRgb = hexToRgb(p.shardColor, [46, 125, 91])
      const accentRgb = hexToRgb(p.accentColor, [94, 190, 151])
      const rimRgb = p.lightMode ? [23, 77, 56] : [214, 247, 232]

      const engaged = p.mouseInteraction && state.inside && !reduced
      state.presence += ((engaged ? 1 : 0) - state.presence) * (1 - Math.exp(-dt / 0.2))

      const targetCamX = engaged ? (state.pointer[0] - 0.5) * -36 * p.parallax : 0
      const targetCamY = engaged ? (state.pointer[1] - 0.5) * -22 * p.parallax : 0
      state.camX += (targetCamX - state.camX) * (1 - Math.exp(-dt / 0.18))
      state.camY += (targetCamY - state.camY) * (1 - Math.exp(-dt / 0.18))

      if (
        state.pressAt >= 0 &&
        state.pressPoint &&
        p.holdToGather &&
        !reduced &&
        state.clock - state.pressAt > 0.18
      ) {
        if (!state.holding) {
          state.holding = true
          const px = state.pointer[0] * state.width
          const py = state.pointer[1] * state.height
          const reach = Math.min(state.width, state.height) * 0.28
          for (const s of shards) {
            if (s.level <= 2) {
              const [ru, rv] = ribbonPos(s.level, s.s)
              const sx = (ru * 0.5 + 0.5) * state.width + s.ox
              const sy = (rv * 0.5 + 0.5) * state.height + s.oy
              if (Math.hypot(sx - px, sy - py) < reach) s.joined = true
            }
          }
        }
        state.hold = Math.min(1, state.hold + dt / 0.45)
      } else if (state.hold > 0) {
        state.hold = Math.max(0, state.hold - dt / 0.3)
        if (state.hold === 0) {
          for (const s of shards) s.joined = false
        }
      }

      for (const r of state.rings) r.age += dt
      state.rings = state.rings.filter((r) => r.age < RING_SECONDS)

      const w = state.width
      const h = state.height
      const minDim = Math.min(w, h)
      const ptrX = state.pointer[0] * w
      const ptrY = state.pointer[1] * h

      ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)

      // Draw far-to-near levels so depth layering feels genuinely volumetric
      for (let level = DEPTHS.length - 1; level >= 0; level -= 1) {
        const depthFade = FADE[level]
        const depthScale = 1 / (1 + level * 0.28)
        const baseRadius = Math.max(10, minDim * 0.022 * depthScale)
        const levelCamX = state.camX * (1 + (4 - level) * 0.22)
        const levelCamY = state.camY * (1 + (4 - level) * 0.22)

        // Survey markers at each depth
        if (p.markers !== 'none') {
          let nearestMarker = null
          let nearestDist = 90
          for (const m of markerGrid) {
            if (m.level !== level) continue
            const mx = (m.u * 0.5 + 0.5) * w + levelCamX * 0.65
            const my = (m.v * 0.5 + 0.5) * h + levelCamY * 0.65
            if (level <= 2 && engaged) {
              const d = Math.hypot(mx - ptrX, my - ptrY)
              if (d < nearestDist) {
                nearestDist = d
                nearestMarker = { mx, my }
              }
            }
            const blink =
              m.blinkSeed < 0.25
                ? 0.4 + 0.6 * Math.sin(state.clock * 2.2 + m.phase)
                : 0.45
            const mAlpha = depthFade * (p.lightMode ? 0.36 : 0.42) * blink
            ctx.save()
            ctx.strokeStyle = `rgba(${accentRgb[0]}, ${accentRgb[1]}, ${accentRgb[2]}, ${mAlpha.toFixed(3)})`
            ctx.fillStyle = `rgba(${accentRgb[0]}, ${accentRgb[1]}, ${accentRgb[2]}, ${mAlpha.toFixed(3)})`
            ctx.lineWidth = 1.15
            if (p.markers === 'dots') {
              ctx.beginPath()
              ctx.arc(mx, my, 1.8 * depthScale + 0.8, 0, TAU)
              ctx.fill()
            } else {
              const arm = 4.2 * depthScale + 2
              ctx.beginPath()
              ctx.moveTo(mx - arm, my)
              ctx.lineTo(mx + arm, my)
              ctx.moveTo(mx, my - arm)
              ctx.lineTo(mx, my + arm)
              ctx.stroke()
            }
            ctx.restore()
          }

          if (nearestMarker) {
            const bSize = 9
            ctx.save()
            ctx.strokeStyle = `rgba(${rimRgb[0]}, ${rimRgb[1]}, ${rimRgb[2]}, ${(0.65 * state.presence).toFixed(3)})`
            ctx.lineWidth = 1.25
            const { mx, my } = nearestMarker
            ctx.beginPath()
            ctx.moveTo(mx - bSize, my - 4)
            ctx.lineTo(mx - bSize, my - bSize)
            ctx.lineTo(mx - 4, my - bSize)
            ctx.moveTo(mx + 4, my - bSize)
            ctx.lineTo(mx + bSize, my - bSize)
            ctx.lineTo(mx + bSize, my - 4)
            ctx.moveTo(mx - bSize, my + 4)
            ctx.lineTo(mx - bSize, my + bSize)
            ctx.lineTo(mx - 4, my + bSize)
            ctx.moveTo(mx + 4, my + bSize)
            ctx.lineTo(mx + bSize, my + bSize)
            ctx.lineTo(mx + bSize, my + 4)
            ctx.stroke()
            ctx.restore()
          }
        }

        // Flowing glass shards at this depth
        for (const s of shards) {
          if (s.level !== level) continue

          if (!reduced) {
            s.s = (s.s + dt * p.speed * (0.018 / (1 + level * 0.3))) % 1
          }

          const introAge = Math.max(0, state.clock)
          const revealWindow = level * 0.16 + s.s * 1.1
          const introAlpha = Math.min(1, Math.max(0, (introAge - revealWindow * 0.45) * 2.2))
          if (introAlpha <= 0.01) continue

          const [ru, rv] = ribbonPos(level, s.s)
          const slope = FULL_SLOPES[level]
          const ang = Math.atan2(slope[1] - slope[0], 2.44)
          const perpX = -Math.sin(ang)
          const perpY = Math.cos(ang)

          const spreadPx = minDim * (0.09 + level * 0.028)
          const billow = Math.sin(s.s * TAU * 2.2 + state.clock * p.speed * 0.7 + s.phase) * minDim * 0.016
          const homeX = (ru * 0.5 + 0.5) * w + perpX * s.radial * spreadPx + levelCamX
          const homeY = (rv * 0.5 + 0.5) * h + perpY * s.radial * spreadPx + billow + levelCamY

          let fx = 0
          let fy = 0
          let tiltTarget = 0

          const px = homeX + s.ox
          const py = homeY + s.oy

          // Cursor parting
          if (state.presence > 0.01) {
            const dx = px - ptrX
            const dy = py - ptrY
            const dist = Math.hypot(dx, dy)
            const reach = minDim * 0.18
            if (dist > 1 && dist < reach) {
              const force = Math.exp(-(dist * dist) / (reach * reach * 0.35)) * state.presence
              fx += (dx / dist) * force * 420 * depthScale
              fy += (dy / dist) * force * 420 * depthScale
              tiltTarget += force * 0.85
            }
          }

          // Hold-to-gather swirl
          if (state.hold > 0.01 && s.joined) {
            const orbit = s.slotAngle + state.clock * 2.2 * s.slotDir
            const gx = ptrX + Math.cos(orbit) * (s.slotR * minDim)
            const gy = ptrY + Math.sin(orbit) * (s.slotR * minDim * 0.72)
            fx += (gx - px) * 16 * state.hold
            fy += (gy - py) * 16 * state.hold
            tiltTarget += 0.5 * Math.sin(orbit)
          }

          // Click pulse ring wave
          s.flash = Math.max(0, s.flash - dt * 2.2)
          for (const r of state.rings) {
            const ringRadius = Math.max(0, r.age - level * 0.07) * Math.max(w, h) * 0.85
            const dx = px - r.x
            const dy = py - r.y
            const d = Math.hypot(dx, dy)
            const band = Math.exp(-((d - ringRadius) * (d - ringRadius)) / 2600) * (1 - r.age / RING_SECONDS)
            if (band > 0.02) {
              s.flash = Math.max(s.flash, band)
              const push = (band * 260) / Math.max(d, 20)
              fx += dx * push
              fy += dy * push
              tiltTarget += band * 1.1
            }
          }

          const stiffness = 14 * (1 - state.hold * 0.85)
          s.vx += (fx - stiffness * s.ox - 6.5 * s.vx) * dt
          s.vy += (fy - stiffness * s.oy - 6.5 * s.vy) * dt
          s.ox += s.vx * dt
          s.oy += s.vy * dt
          s.tiltV += (45 * (tiltTarget - s.tilt) - 10 * s.tiltV) * dt
          s.tilt += s.tiltV * dt

          const drawX = homeX + s.ox
          const drawY = homeY + s.oy
          if (drawX < -80 || drawX > w + 80 || drawY < -80 || drawY > h + 80) continue

          const rot = ang + s.tilt + Math.sin(state.clock * 0.55 + s.phase) * 0.35 + s.s * s.spinRate
          const squash = 0.48 + 0.52 * Math.abs(Math.cos(state.clock * 0.45 * p.speed + s.phase))
          const rSize = baseRadius * s.size

          ctx.save()
          ctx.translate(drawX, drawY)
          ctx.rotate(rot)
          ctx.scale(1, squash)

          ctx.beginPath()
          for (let v = 0; v < s.verts.length; v += 1) {
            const vx = s.verts[v][0] * rSize
            const vy = s.verts[v][1] * rSize
            if (v === 0) ctx.moveTo(vx, vy)
            else ctx.lineTo(vx, vy)
          }
          ctx.closePath()

          const t = s.tint
          const mr = Math.round(baseRgb[0] * (1 - t) + accentRgb[0] * t)
          const mg = Math.round(baseRgb[1] * (1 - t) + accentRgb[1] * t)
          const mb = Math.round(baseRgb[2] * (1 - t) + accentRgb[2] * t)
          const fillAlpha = (p.lightMode ? 0.22 : 0.34) * depthFade * introAlpha + s.flash * 0.32
          const rimAlpha = Math.min(
            0.95,
            ((p.lightMode ? 0.38 : 0.58) * depthFade + (1 - squash) * 0.28 + s.flash * 0.6) * introAlpha
          )

          const grad = ctx.createLinearGradient(-rSize, -rSize, rSize, rSize)
          grad.addColorStop(0, `rgba(${rimRgb[0]}, ${rimRgb[1]}, ${rimRgb[2]}, ${(fillAlpha * 0.95).toFixed(3)})`)
          grad.addColorStop(0.45, `rgba(${mr}, ${mg}, ${mb}, ${fillAlpha.toFixed(3)})`)
          grad.addColorStop(1, `rgba(${accentRgb[0]}, ${accentRgb[1]}, ${accentRgb[2]}, ${(fillAlpha * 0.5).toFixed(3)})`)

          ctx.fillStyle = grad
          ctx.fill()

          ctx.lineWidth = Math.max(0.75, 1.35 * depthScale)
          ctx.strokeStyle = `rgba(${rimRgb[0]}, ${rimRgb[1]}, ${rimRgb[2]}, ${rimAlpha.toFixed(3)})`
          ctx.stroke()
          ctx.restore()
        }
      }
    }

    raf = requestAnimationFrame(tick)

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      document.documentElement.removeEventListener('pointerleave', onLeave)
      canvas.remove()
    }
  }, [count])

  return <div ref={containerRef} className={['aero-shards', className].filter(Boolean).join(' ')} style={style} />
}
