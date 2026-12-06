import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import SpinWheel, { prizeLabel } from '../components/SpinWheel'
import { EmptyState, PageLoader } from '../components/ui/States'

// Шагнал: өдрийн хүрд · купоны хэтэвч · амжилтууд
export default function Rewards() {
  const { refreshProfile } = useAuth()
  const toast = useToast()
  const [spun, setSpun] = useState(null) // өнөөдөр эргүүлсэн эсэх
  const [coupons, setCoupons] = useState(null)
  const [achievements, setAchievements] = useState(null)
  const [earned, setEarned] = useState(new Map())
  const [code, setCode] = useState('')
  const [saving, setSaving] = useState(false)
  const today = new Date().toLocaleDateString('sv-SE', {
    timeZone: 'Asia/Ulaanbaatar',
  })

  const load = useCallback(async () => {
    const [s, c, a, e] = await Promise.all([
      supabase.from('daily_spins').select('id').eq('spin_date', today).limit(1),
      supabase
        .from('user_coupons')
        .select(
          'id, source, used_at, saved_at, coupons(code, discount_percent, expires_at, is_active)',
        )
        .order('saved_at', { ascending: false }),
      supabase.from('achievements').select('*').order('sort_order'),
      supabase.from('user_achievements').select('achievement_id, earned_at'),
    ])
    setSpun((s.data || []).length > 0)
    setCoupons(c.data || [])
    setAchievements(a.data || [])
    setEarned(
      new Map((e.data || []).map((x) => [x.achievement_id, x.earned_at])),
    )
  }, [today])

  useEffect(() => {
    load()
  }, [load])

  async function spin() {
    const { data, error } = await supabase.rpc('spin_wheel')
    if (error) throw error
    return data
  }

  async function done(prize) {
    toast.success(`🎉 Та ${prizeLabel(prize)} хождоо!`)
    await Promise.all([load(), refreshProfile()])
  }

  async function saveCoupon(e) {
    e.preventDefault()
    if (!code.trim()) return
    setSaving(true)
    const { data, error } = await supabase.rpc('save_coupon', { p_code: code })
    setSaving(false)
    if (error) return toast.error(error.message)
    toast.success(
      `Купон хадгалагдлаа: ${data.code} (−${data.discount_percent}%)`,
    )
    setCode('')
    load()
  }

  const status = (u) => {
    if (u.used_at) return ['Ашигласан', 'off']
    if (
      !u.coupons?.is_active ||
      (u.coupons.expires_at && new Date(u.coupons.expires_at) < new Date())
    )
      return ['Хугацаа дууссан', 'bad']
    return ['Хүчинтэй', 'ok']
  }

  return (
    <main className="container">
      <div className="page-title">
        <small className="muted">Шагнал</small>
        <h1>Өдрийн хүрд, купон, амжилт</h1>
      </div>

      <div className="rewards-grid">
        <section className="panel">
          <h3>🎰 Өдрийн хүрд</h3>
          <p className="muted">
            Өдөрт нэг удаа үнэгүй эргүүлж, оноо эсвэл купон хожоорой.
          </p>
          {spun === null ? (
            <PageLoader />
          ) : (
            <SpinWheel
              onSpin={spin}
              onDone={done}
              onError={(e) => toast.error(e.message)}
              disabled={spun}
            />
          )}
        </section>

        <section className="panel">
          <h3>🏷️ Миний купонууд</h3>
          <form className="coupon-form" onSubmit={saveCoupon}>
            <input
              className="input"
              placeholder="Купон код (ж: WELCOME10)"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              maxLength={24}
              aria-label="Купон код"
            />
            <button className="btn btn-lime" disabled={saving || !code.trim()}>
              {saving ? 'Хадгалж байна…' : 'Хадгалах'}
            </button>
          </form>
          <small className="muted">
            Хадгалсан купоноо цэнэглэх үед сонгож ашиглана. Нэг купоныг нэг удаа
            ашиглана.
          </small>
          {coupons === null ? (
            <PageLoader />
          ) : coupons.length ? (
            coupons.map((u) => {
              const [label, kind] = status(u)
              return (
                <div className="row" key={u.id}>
                  <div>
                    <b>{u.coupons?.code}</b>{' '}
                    <span className="badge-s feat">
                      −{u.coupons?.discount_percent}%
                    </span>
                    <small className="muted block">
                      {u.source === 'wheel'
                        ? 'Хүрднээс хожсон'
                        : 'Код оруулсан'}
                      {u.coupons?.expires_at
                        ? ` · ${new Date(u.coupons.expires_at).toLocaleDateString('mn-MN')} хүртэл`
                        : ''}
                    </small>
                  </div>
                  <div className="right">
                    <span className={`badge-s ${kind}`}>{label}</span>
                    <button
                      className="link"
                      onClick={() =>
                        navigator.clipboard
                          ?.writeText(u.coupons?.code)
                          .then(() => toast.info('Хуулагдлаа'))
                      }
                    >
                      Хуулах
                    </button>
                  </div>
                </div>
              )
            })
          ) : (
            <EmptyState
              title="Купон байхгүй"
              text="Код оруулах эсвэл хүрд эргүүлж купон аваарай."
            />
          )}
        </section>
      </div>

      <section className="panel ach-panel">
        <h3>
          🏆 Амжилтууд{' '}
          {achievements && (
            <span className="muted">
              · {earned.size}/{achievements.length}
            </span>
          )}
        </h3>
        {achievements === null ? (
          <PageLoader />
        ) : (
          <div className="ach-grid">
            {achievements.map((a) => (
              <div
                key={a.id}
                className={earned.has(a.id) ? 'ach on' : 'ach'}
                title={a.description}
              >
                <div className="ach-icon">{a.icon}</div>
                <b>{a.name}</b>
                <small className="muted">{a.description}</small>
                {earned.has(a.id) && (
                  <small className="lime-text">
                    ✓ {new Date(earned.get(a.id)).toLocaleDateString('mn-MN')}
                  </small>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  )
}
