import { useEffect, useState } from 'react'
import { supabase, isConfigured } from '../lib/supabase'

// Одоо идэвхтэй Happy Hour байвал нүүр хуудасны дээр харуулна. Цагийг сервер (Улаанбаатар) шалгана.
export default function HappyHourBanner() {
  const [list, setList] = useState([])

  useEffect(() => {
    if (!isConfigured) return undefined
    let on = true
    const load = () =>
      supabase.rpc('active_happy_hours').then(({ data }) => {
        if (on) setList(data || [])
      })
    load()
    const t = setInterval(load, 60000) // минут тутамд шинэчилнэ
    return () => {
      on = false
      clearInterval(t)
    }
  }, [])

  if (!list.length) return null
  return (
    <div className="hh-banner" role="status">
      {list.slice(0, 2).map((h) => (
        <div key={h.id} className="hh-item">
          <span className="hh-pct">−{h.discount_percent}%</span>
          <span>
            <b>Happy Hour</b> ·{' '}
            {h.game_title ? `${h.game_title}-д` : 'бүх тоглоомд'} ·{' '}
            {String(h.end_time).slice(0, 5)} хүртэл
          </span>
        </div>
      ))}
    </div>
  )
}
