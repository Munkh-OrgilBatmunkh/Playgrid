import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useToast } from '../../context/ToastContext'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import { PageLoader } from '../../components/ui/States'

const hm = (t) => String(t).slice(0, 5)

// Хямдрал: Happy Hour болон купон кодын CRUD
export default function Promotions() {
  const toast = useToast()
  const [games, setGames] = useState([])
  const [hhs, setHhs] = useState(null)
  const [cps, setCps] = useState(null)
  const [target, setTarget] = useState(null) // { kind: 'hh' | 'cp', row }
  const [busy, setBusy] = useState(false)

  const [hh, setHh] = useState({
    name: '',
    discount_percent: '',
    start_time: '18:00',
    end_time: '20:00',
    game_id: '',
  })
  const [hhErr, setHhErr] = useState({})
  const [cp, setCp] = useState({ code: '', discount_percent: '', expires: '' })
  const [cpErr, setCpErr] = useState({})

  const load = async () => {
    const [g, h, c] = await Promise.all([
      supabase.from('games').select('id,title').order('title'),
      supabase
        .from('happy_hours')
        .select('*, games(title)')
        .order('created_at', { ascending: false }),
      supabase
        .from('coupons')
        .select('*')
        .order('created_at', { ascending: false }),
    ])
    setGames(g.data || [])
    setHhs(h.data || [])
    setCps(c.data || [])
  }
  useEffect(() => {
    load()
  }, [])

  async function addHh(e) {
    e.preventDefault()
    const er = {}
    if (hh.name.trim().length < 2 || hh.name.trim().length > 40)
      er.name = 'Нэр 2–40 тэмдэгт'
    const p = Number(hh.discount_percent)
    if (!Number.isInteger(p) || p < 1 || p > 90)
      er.discount_percent = 'Хувь 1–90 бүхэл тоо'
    if (!hh.start_time || !hh.end_time || hh.start_time === hh.end_time)
      er.time = 'Эхлэх, дуусах цаг өөр байх ёстой'
    setHhErr(er)
    if (Object.keys(er).length) return
    setBusy(true)
    const { error } = await supabase.from('happy_hours').insert({
      name: hh.name.trim(),
      discount_percent: p,
      start_time: hh.start_time,
      end_time: hh.end_time,
      game_id: hh.game_id ? Number(hh.game_id) : null,
    })
    setBusy(false)
    if (error) return toast.error(error.message)
    toast.success('Happy Hour нэмэгдлээ')
    setHh({ ...hh, name: '', discount_percent: '' })
    load()
  }

  async function addCp(e) {
    e.preventDefault()
    const code = cp.code.trim().toUpperCase()
    const er = {}
    if (!/^[A-Z0-9_-]{3,24}$/.test(code))
      er.code = 'Код 3–24 тэмдэгт (A–Z, 0–9, _ -)'
    const p = Number(cp.discount_percent)
    if (!Number.isInteger(p) || p < 1 || p > 90)
      er.discount_percent = 'Хувь 1–90 бүхэл тоо'
    setCpErr(er)
    if (Object.keys(er).length) return
    setBusy(true)
    const { error } = await supabase.from('coupons').insert({
      code,
      discount_percent: p,
      expires_at: cp.expires ? `${cp.expires}T23:59:59+08:00` : null,
    })
    setBusy(false)
    if (error)
      return toast.error(
        error.code === '23505' ? 'Энэ код аль хэдийн байна' : error.message,
      )
    toast.success('Купон нэмэгдлээ')
    setCp({ code: '', discount_percent: '', expires: '' })
    load()
  }

  async function toggle(table, row) {
    const { error } = await supabase
      .from(table)
      .update({ is_active: !row.is_active })
      .eq('id', row.id)
    if (error) return toast.error(error.message)
    load()
  }

  async function remove() {
    setBusy(true)
    const table = target.kind === 'hh' ? 'happy_hours' : 'coupons'
    const { error } = await supabase
      .from(table)
      .delete()
      .eq('id', target.row.id)
    setBusy(false)
    if (error) return toast.error(error.message)
    toast.success('Устгагдлаа')
    setTarget(null)
    load()
  }

  const err = (m) => m && <small className="error">{m}</small>

  return (
    <>
      <h1 className="h1-sm">Хямдрал</h1>

      <div className="panel promo-panel">
        <h3>🔥 Happy Hour</h3>
        <p className="muted">
          Тогтоосон цагт (Улаанбаатарын цаг) тоглоомын үнэ автоматаар хямдарна.
          Эхлэх цаг &gt; дуусах цаг бол шөнө дундыг давна.
        </p>
        {hhs === null ? (
          <PageLoader />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Нэр</th>
                  <th>Хямдрал</th>
                  <th>Цаг</th>
                  <th>Хамрах</th>
                  <th>Төлөв</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {hhs.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <b>{r.name}</b>
                    </td>
                    <td>−{r.discount_percent}%</td>
                    <td>
                      {hm(r.start_time)}–{hm(r.end_time)}
                    </td>
                    <td>{r.games?.title || 'Бүх тоглоом'}</td>
                    <td>
                      <button
                        className={r.is_active ? 'badge-s ok' : 'badge-s off'}
                        onClick={() => toggle('happy_hours', r)}
                      >
                        {r.is_active ? 'Идэвхтэй' : 'Унтраасан'}
                      </button>
                    </td>
                    <td className="right-cell">
                      <button
                        className="btn btn-danger-o btn-sm"
                        onClick={() => setTarget({ kind: 'hh', row: r })}
                      >
                        Устгах
                      </button>
                    </td>
                  </tr>
                ))}
                {!hhs.length && (
                  <tr>
                    <td colSpan="6" className="muted">
                      Happy Hour байхгүй.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
        <form className="promo-form" onSubmit={addHh} noValidate>
          <div>
            <input
              className="input"
              placeholder="Нэр (ж: Оройн хямдрал)"
              value={hh.name}
              onChange={(e) => setHh({ ...hh, name: e.target.value })}
            />
            {err(hhErr.name)}
          </div>
          <div>
            <input
              className="input"
              type="number"
              min="1"
              max="90"
              placeholder="Хувь %"
              value={hh.discount_percent}
              onChange={(e) =>
                setHh({ ...hh, discount_percent: e.target.value })
              }
            />
            {err(hhErr.discount_percent)}
          </div>
          <div>
            <input
              className="input"
              type="time"
              value={hh.start_time}
              onChange={(e) => setHh({ ...hh, start_time: e.target.value })}
              aria-label="Эхлэх цаг"
            />
          </div>
          <div>
            <input
              className="input"
              type="time"
              value={hh.end_time}
              onChange={(e) => setHh({ ...hh, end_time: e.target.value })}
              aria-label="Дуусах цаг"
            />
            {err(hhErr.time)}
          </div>
          <select
            className="input"
            value={hh.game_id}
            onChange={(e) => setHh({ ...hh, game_id: e.target.value })}
            aria-label="Тоглоом"
          >
            <option value="">Бүх тоглоом</option>
            {games.map((g) => (
              <option key={g.id} value={g.id}>
                {g.title}
              </option>
            ))}
          </select>
          <button className="btn btn-lime" disabled={busy}>
            + Нэмэх
          </button>
        </form>
      </div>

      <div className="panel promo-panel">
        <h3>🏷️ Купон код</h3>
        <p className="muted">
          Хэрэглэгч кодыг «Шагнал» хуудсанд хадгалж, цэнэглэх үедээ ашиглана.
          Нэг хэрэглэгч нэг купоныг нэг удаа ашиглана.
        </p>
        {cps === null ? (
          <PageLoader />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Код</th>
                  <th>Хямдрал</th>
                  <th>Дуусах</th>
                  <th>Төлөв</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {cps.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <b>{r.code}</b>
                    </td>
                    <td>−{r.discount_percent}%</td>
                    <td>
                      {r.expires_at
                        ? new Date(r.expires_at).toLocaleDateString('mn-MN')
                        : '—'}
                    </td>
                    <td>
                      <button
                        className={r.is_active ? 'badge-s ok' : 'badge-s off'}
                        onClick={() => toggle('coupons', r)}
                      >
                        {r.is_active ? 'Идэвхтэй' : 'Унтраасан'}
                      </button>
                    </td>
                    <td className="right-cell">
                      <button
                        className="btn btn-danger-o btn-sm"
                        onClick={() => setTarget({ kind: 'cp', row: r })}
                      >
                        Устгах
                      </button>
                    </td>
                  </tr>
                ))}
                {!cps.length && (
                  <tr>
                    <td colSpan="5" className="muted">
                      Купон байхгүй.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
        <form className="promo-form promo-form-cp" onSubmit={addCp} noValidate>
          <div>
            <input
              className="input mono"
              placeholder="КОД (ж: PLAY20)"
              value={cp.code}
              onChange={(e) =>
                setCp({ ...cp, code: e.target.value.toUpperCase() })
              }
              maxLength={24}
            />
            {err(cpErr.code)}
          </div>
          <div>
            <input
              className="input"
              type="number"
              min="1"
              max="90"
              placeholder="Хувь %"
              value={cp.discount_percent}
              onChange={(e) =>
                setCp({ ...cp, discount_percent: e.target.value })
              }
            />
            {err(cpErr.discount_percent)}
          </div>
          <div>
            <input
              className="input"
              type="date"
              value={cp.expires}
              onChange={(e) => setCp({ ...cp, expires: e.target.value })}
              aria-label="Дуусах огноо (заавал биш)"
            />
          </div>
          <button className="btn btn-lime" disabled={busy}>
            + Нэмэх
          </button>
        </form>
      </div>

      <ConfirmDialog
        open={Boolean(target)}
        busy={busy}
        title="Устгах уу?"
        message={
          target?.kind === 'hh'
            ? `«${target?.row.name}» Happy Hour-ийг устгана.`
            : `«${target?.row.code}» купоныг устгана. Хэрэглэгчдийн хэтэвчнээс мөн алга болно.`
        }
        onConfirm={remove}
        onCancel={() => setTarget(null)}
      />
    </>
  )
}
