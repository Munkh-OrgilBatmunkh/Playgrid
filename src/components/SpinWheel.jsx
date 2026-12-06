import { useEffect, useRef, useState } from 'react'

// Хүрдийн хэсгүүд — өгөгдлийн сан дахь spin_wheel() функцийн шагналуудтай ижил байх ёстой.
export const SEGMENTS = [
  { type: 'points', value: 10 },
  { type: 'points', value: 20 },
  { type: 'points', value: 50 },
  { type: 'points', value: 100 },
  { type: 'coupon', value: 5 },
  { type: 'coupon', value: 10 },
]
export const prizeLabel = (s) => (s.type === 'points' ? `${s.value} оноо` : `${s.value}% купон`)

const C = 150
const R = 140
const point = (deg, r) => [C + r * Math.sin((deg * Math.PI) / 180), C - r * Math.cos((deg * Math.PI) / 180)]

// Шагналыг СЕРВЕР сонгоно (onSpin), хүрд зөвхөн тэр хэсэг дээр зогсож харуулдаг.
export default function SpinWheel({ onSpin, onDone, onError, disabled }) {
  const [angle, setAngle] = useState(0)
  const [busy, setBusy] = useState(false)
  const timer = useRef(null)
  useEffect(() => () => clearTimeout(timer.current), [])

  async function spin() {
    if (busy || disabled) return
    setBusy(true)
    try {
      const prize = await onSpin()
      const found = SEGMENTS.findIndex((s) => s.type === prize.type && s.value === prize.value)
      const idx = found < 0 ? 0 : found
      // i-р хэсгийн төв дээд талд (заагч) зогсохоор эргүүлнэ
      const extra = (((-idx * 60 - angle) % 360) + 360) % 360
      setAngle(angle + 360 * 5 + extra)
      timer.current = setTimeout(() => { setBusy(false); onDone(prize) }, 4200)
    } catch (e) {
      setBusy(false)
      onError?.(e)
    }
  }

  return (
    <div className="wheel-wrap">
      <div className="wheel-pointer" aria-hidden="true" />
      <svg className="wheel" viewBox="0 0 300 300" style={{ transform: `rotate(${angle}deg)`, transition: busy ? 'transform 4s cubic-bezier(.17,.67,.12,1)' : 'none' }} role="img" aria-label="Азын хүрд">
        {SEGMENTS.map((s, i) => {
          const [x1, y1] = point(i * 60 - 30, R)
          const [x2, y2] = point(i * 60 + 30, R)
          const [tx, ty] = point(i * 60, 92)
          return (
            <g key={i}>
              <path d={`M${C},${C} L${x1},${y1} A${R},${R} 0 0 1 ${x2},${y2} Z`} fill={i % 2 ? '#ffffff' : '#c8f31d'} stroke="#111" strokeWidth="2" />
              <text x={tx} y={ty} transform={`rotate(${i * 60} ${tx} ${ty})`} textAnchor="middle" dominantBaseline="middle" fontSize="14" fontWeight="800" fill="#111">{prizeLabel(s)}</text>
            </g>
          )
        })}
        <circle cx={C} cy={C} r="16" fill="#111" />
      </svg>
      <button className="btn btn-lime btn-block" onClick={spin} disabled={busy || disabled}>
        {busy ? 'Эргэж байна…' : disabled ? 'Маргааш дахин эргүүлнэ' : '🎰 Хүрд эргүүлэх'}
      </button>
    </div>
  )
}
