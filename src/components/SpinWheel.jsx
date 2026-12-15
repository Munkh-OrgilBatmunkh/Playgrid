import { useEffect, useRef, useState } from 'react'

export const SEGMENTS = [
  { type: 'points', value: 10 },
  { type: 'points', value: 20 },
  { type: 'points', value: 50 },
  { type: 'points', value: 100 },
  { type: 'coupon', value: 5 },
  { type: 'coupon', value: 10 },
]
export const prizeLabel = (s) =>
  s.type === 'points' ? `${s.value} оноо` : `${s.value}% купон`

const C = 150
const R = 140
const point = (deg, r) => [
  C + r * Math.sin((deg * Math.PI) / 180),
  C - r * Math.cos((deg * Math.PI) / 180),
]

const MAX_SPEED = 1080
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3)
const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export default function SpinWheel({ onSpin, onDone, onError, disabled }) {
  const [busy, setBusy] = useState(false)
  const svgRef = useRef(null)
  const angle = useRef(0)
  const speed = useRef(0)
  const raf = useRef(0)
  const alive = useRef(true)

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      cancelAnimationFrame(raf.current)
    }
  }, [])

  const draw = (a) => {
    angle.current = a
    if (svgRef.current) svgRef.current.style.transform = `rotate(${a}deg)`
  }

  const freeSpin = () => {
    let last = performance.now()
    speed.current = 0
    const tick = (now) => {
      const dt = Math.min(now - last, 50)
      last = now
      speed.current = Math.min(MAX_SPEED, speed.current + dt * 1.2)
      draw(angle.current + (speed.current * dt) / 1000)
      raf.current = requestAnimationFrame(tick)
    }
    raf.current = requestAnimationFrame(tick)
  }

  const easeTo = (to, ms) =>
    new Promise((resolve) => {
      cancelAnimationFrame(raf.current)
      const from = angle.current
      const t0 = performance.now()
      const tick = (now) => {
        const t = Math.min(1, (now - t0) / ms)
        draw(from + (to - from) * easeOutCubic(t))
        if (t < 1 && alive.current) raf.current = requestAnimationFrame(tick)
        else resolve()
      }
      raf.current = requestAnimationFrame(tick)
    })

  async function spin() {
    if (busy || disabled) return
    setBusy(true)
    const motion = !prefersReducedMotion()
    if (motion) freeSpin()
    try {
      const prize = await onSpin()
      const found = SEGMENTS.findIndex(
        (s) => s.type === prize.type && s.value === prize.value,
      )
      const idx = found < 0 ? 0 : found
      const start = angle.current
      const delta = (((-idx * 60 - start) % 360) + 360) % 360
      const target = start + 360 * 3 + delta
      if (motion) {
        const ms =
          ((3 * (target - start)) / Math.max(speed.current, 600)) * 1000
        await easeTo(target, Math.min(5000, Math.max(2500, ms)))
      } else {
        draw(target)
      }
      if (!alive.current) return
      setBusy(false)
      onDone(prize)
    } catch (e) {
      cancelAnimationFrame(raf.current)
      if (motion && alive.current) await easeTo(angle.current + 120, 700)
      if (!alive.current) return
      setBusy(false)
      onError?.(e)
    }
  }

  return (
    <div className="wheel-wrap">
      <div className="wheel-pointer" aria-hidden="true" />
      <svg
        ref={svgRef}
        className="wheel"
        viewBox="0 0 300 300"
        style={
          busy
            ? { filter: 'drop-shadow(0 0 12px rgba(200,243,29,.6))' }
            : undefined
        }
        role="img"
        aria-label="Азын хүрд"
      >
        {SEGMENTS.map((s, i) => {
          const [x1, y1] = point(i * 60 - 30, R)
          const [x2, y2] = point(i * 60 + 30, R)
          const [tx, ty] = point(i * 60, 92)
          return (
            <g key={i}>
              <path
                d={`M${C},${C} L${x1},${y1} A${R},${R} 0 0 1 ${x2},${y2} Z`}
                fill={i % 2 ? '#ffffff' : '#c8f31d'}
                stroke="#111"
                strokeWidth="2"
              />
              <text
                x={tx}
                y={ty}
                transform={`rotate(${i * 60} ${tx} ${ty})`}
                textAnchor="middle"
                dominantBaseline="middle"
                fontSize="14"
                fontWeight="800"
                fill="#111"
              >
                {prizeLabel(s)}
              </text>
            </g>
          )
        })}
        <circle cx={C} cy={C} r="16" fill="#111" />
      </svg>
      <button
        className="btn btn-lime btn-block"
        onClick={spin}
        disabled={busy || disabled}
      >
        {busy
          ? 'Эргэж байна…'
          : disabled
            ? 'Маргааш дахин эргүүлнэ'
            : 'Хүрд эргүүлэх'}
      </button>
    </div>
  )
}
