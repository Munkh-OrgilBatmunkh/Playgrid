import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { money } from '../lib/format'
import { getTier } from '../lib/loyalty'
import { isEmail } from '../lib/validators'
import PaymentStep from './PaymentStep'
import PaymentBadges from './PaymentBadges'
import { ErrorState } from './ui/States'

export default function TopUpModal({ game, onClose }) {
  const { user, profile, refreshProfile } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const [products, setProducts] = useState(null) // null = ачаалж байна
  const [loadError, setLoadError] = useState('')
  const [step, setStep] = useState('select') // select → pay → done
  const [productId, setProductId] = useState(null)
  const [account, setAccount] = useState('')
  const [touched, setTouched] = useState(false)
  const [usePoints, setUsePoints] = useState(false)
  const [gift, setGift] = useState(false)
  const [giftEmail, setGiftEmail] = useState('')
  const [giftMsg, setGiftMsg] = useState('')
  const [hh, setHh] = useState([]) // одоо идэвхтэй Happy Hour-ууд
  const [coupons, setCoupons] = useState([]) // миний хадгалсан, ашиглаагүй купонууд
  const [couponId, setCouponId] = useState('')
  const [order, setOrder] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [receipt, setReceipt] = useState('sending') // sending | sent | failed

  useEffect(() => {
    let active = true
    supabase
      .from('products')
      .select('*')
      .eq('game_id', game.id)
      .eq('is_active', true)
      .order('price')
      .then(({ data, error }) => {
        if (!active) return
        if (error) return setLoadError(error.message)
        setProducts(data)
        setProductId(data[0]?.id ?? null)
      })
    supabase.rpc('active_happy_hours').then(({ data }) => {
      if (active) setHh(data || [])
    })
    return () => {
      active = false
    }
  }, [game.id])

  useEffect(() => {
    if (!user) return undefined
    let active = true
    supabase
      .from('user_coupons')
      .select('id, coupons(code, discount_percent, expires_at, is_active)')
      .is('used_at', null)
      .then(({ data }) => {
        if (!active) return
        const now = new Date()
        setCoupons(
          (data || []).filter(
            (u) =>
              u.coupons?.is_active &&
              (!u.coupons.expires_at || new Date(u.coupons.expires_at) > now),
          ),
        )
      })
    return () => {
      active = false
    }
  }, [user])

  const needsId = Boolean(game.id_pattern)
  const idOk = !needsId || new RegExp(game.id_pattern).test(account.trim())
  const giftOk = !gift || isEmail(giftEmail)
  const product = products?.find((p) => p.id === productId)

  // Үнийн тооцоо (сервер дахин тооцдог — энэ нь зөвхөн харуулах зориулалттай)
  const hhPct = Math.max(
    0,
    ...hh
      .filter((h) => h.game_id == null || h.game_id === game.id)
      .map((h) => h.discount_percent),
  )
  const promo = product ? Math.floor((product.price * hhPct) / 100) : 0
  const afterPromo = product ? product.price - promo : 0
  const coupon = coupons.find((c) => String(c.id) === couponId)
  const couponAmt = coupon
    ? Math.floor((afterPromo * coupon.coupons.discount_percent) / 100)
    : 0
  const afterAll = afterPromo - couponAmt
  const available = profile?.points ?? 0
  const pointsToUse = usePoints && product ? Math.min(available, afterAll) : 0
  const total = afterAll - pointsToUse
  const mult = getTier(profile?.lifetime_points).current.mult
  const willEarn = Math.floor((total / 100) * mult)

  function close() {
    if (step === 'pay' && order)
      supabase.rpc('cancel_order', { p_order_id: order.id }) // төлөөгүй захиалгыг цуцална
    onClose()
  }

  async function createOrder() {
    setTouched(true)
    if (!idOk || !giftOk) return
    setError('')
    setBusy(true)
    const { data, error } = await supabase.rpc('create_order', {
      p_product_id: productId,
      p_game_account: account,
      p_use_points: pointsToUse,
      p_gift_email: gift ? giftEmail.trim() : null,
      p_gift_message: gift ? giftMsg.trim() || null : null,
      p_user_coupon_id: couponId ? Number(couponId) : null,
    })
    if (error) {
      setBusy(false)
      return setError(error.message)
    }
    setOrder(data)
    if (data.total === 0) {
      const res = await supabase.rpc('confirm_payment', {
        p_order_id: data.id,
        p_method: 'points',
      })
      setBusy(false)
      if (res.error) return setError(res.error.message)
      return paid(res.data)
    }
    setBusy(false)
    setStep('pay')
  }

  async function sendReceipt(orderId) {
    setReceipt('sending')
    const { error } = await supabase.functions.invoke('send-receipt', {
      body: { order_id: orderId },
    })
    setReceipt(error ? 'failed' : 'sent')
  }

  function paid(finalOrder) {
    setOrder(finalOrder)
    setStep('done')
    refreshProfile()
    toast.success('Төлбөр амжилттай төлөгдлөө')
    sendReceipt(finalOrder.id)
    // Шинээр авсан амжилт байвал мэдэгдэнэ
    supabase
      .from('user_achievements')
      .select('achievements(name, icon)')
      .gte('earned_at', new Date(Date.now() - 20000).toISOString())
      .then(({ data }) =>
        (data || []).forEach(
          (a) =>
            a.achievements &&
            toast.success(
              `${a.achievements.icon} Шинэ амжилт: ${a.achievements.name}`,
            ),
        ),
      )
  }

  async function backToSelect() {
    if (order) await supabase.rpc('cancel_order', { p_order_id: order.id })
    setOrder(null)
    setStep('select')
  }

  return (
    <div className="overlay" onClick={step === 'pay' ? undefined : close}>
      <div
        className="modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <button className="modal-x" onClick={close} aria-label="Хаах">
          ×
        </button>

        {step === 'done' && order && (
          <div className="success">
            <div className="tick">✓</div>
            <h2>Төлбөр амжилттай</h2>
            <p className="muted">{order.product_title}</p>
            <small className="muted">
              {needsId ? 'Захиалгын код' : 'Таны купон код'}
            </small>
            <div className="code">{order.delivery_code}</div>
            <p className="muted">
              +{order.points_earned} оноо таны данс руу нэмэгдлээ.
            </p>
            <p className={receipt === 'failed' ? 'error' : 'muted'}>
              {receipt === 'sending' &&
                `Баримтыг ${user?.email} руу илгээж байна…`}
              {receipt === 'sent' &&
                `✓ Баримт ${user?.email} хаягаар илгээгдлээ`}
              {receipt === 'failed' && 'И-мэйл илгээж чадсангүй. '}
              {receipt === 'failed' && (
                <button className="link" onClick={() => sendReceipt(order.id)}>
                  Дахин оролдох
                </button>
              )}
            </p>
            {order.is_gift && receipt === 'sent' && (
              <p className="muted">
                🎁 Бэлгийн мэдэгдэл {order.gift_to_email} хаягаар илгээгдлээ
              </p>
            )}
            <button className="btn btn-lime" onClick={onClose}>
              Хаах
            </button>
          </div>
        )}

        {step === 'pay' && order && (
          <PaymentStep order={order} onPaid={paid} onBack={backToSelect} />
        )}

        {step === 'select' && (
          <>
            <h2>{game.title}</h2>
            <p className="muted">{game.description}</p>
            {hhPct > 0 && (
              <div className="hh-mini">
                🔥 Happy Hour: −{hhPct}% хямдрал идэвхтэй
              </div>
            )}

            {loadError && <ErrorState message={loadError} />}
            {!loadError && products === null && (
              <div className="state">
                <div className="spinner" />
              </div>
            )}
            {products && !products.length && (
              <p className="muted">Одоогоор багц нэмэгдээгүй байна.</p>
            )}

            {products?.length > 0 && (
              <>
                <h4>1. Багц сонгох</h4>
                <div className="packs">
                  {products.map((p) => (
                    <button
                      key={p.id}
                      className={p.id === productId ? 'pack on' : 'pack'}
                      onClick={() => setProductId(p.id)}
                    >
                      <b>{p.title}</b>
                      {hhPct > 0 ? (
                        <span>
                          <s>{money(p.price)}</s>{' '}
                          <b className="lime-text">
                            {money(
                              p.price - Math.floor((p.price * hhPct) / 100),
                            )}
                          </b>
                        </span>
                      ) : (
                        <span>{money(p.price)}</span>
                      )}
                    </button>
                  ))}
                </div>

                {needsId && (
                  <>
                    <h4>
                      2. {gift ? 'Найзын ' : ''}
                      {game.id_label}
                    </h4>
                    <input
                      className="input"
                      placeholder={`Жишээ: ${game.id_placeholder}`}
                      value={account}
                      onChange={(e) => setAccount(e.target.value)}
                      onBlur={() => setTouched(true)}
                      aria-invalid={touched && !idOk}
                    />
                    {touched && !idOk ? (
                      <small className="error">
                        {game.id_label} буруу форматтай байна. Жишээ:{' '}
                        {game.id_placeholder}
                      </small>
                    ) : (
                      <small className="muted">{game.id_hint}</small>
                    )}
                  </>
                )}

                {user ? (
                  <>
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={gift}
                        onChange={(e) => setGift(e.target.checked)}
                      />
                      🎁 Найздаа бэлэглэх
                    </label>
                    {gift && (
                      <div className="gift-box">
                        <input
                          className="input"
                          type="email"
                          placeholder="Найзын и-мэйл"
                          value={giftEmail}
                          onChange={(e) => setGiftEmail(e.target.value)}
                          aria-invalid={touched && !giftOk}
                        />
                        {touched && !giftOk && (
                          <small className="error">
                            Найзын и-мэйл хаяг буруу байна
                          </small>
                        )}
                        <textarea
                          className="input"
                          rows="2"
                          maxLength={200}
                          placeholder="Зурвас (заавал биш, 200 тэмдэгт хүртэл)"
                          value={giftMsg}
                          onChange={(e) => setGiftMsg(e.target.value)}
                        />
                        <small className="muted">
                          {needsId
                            ? 'Цэнэглэлт дээр оруулсан ID-д орно, найзад и-мэйлээр мэдэгдэнэ.'
                            : 'Купон кодыг найзад и-мэйлээр илгээнэ.'}
                        </small>
                      </div>
                    )}

                    {coupons.length > 0 && (
                      <>
                        <label className="lbl" htmlFor="coupon">
                          🏷️ Купон ашиглах
                        </label>
                        <select
                          id="coupon"
                          className="input"
                          value={couponId}
                          onChange={(e) => setCouponId(e.target.value)}
                        >
                          <option value="">Купон ашиглахгүй</option>
                          {coupons.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.coupons.code} · −{c.coupons.discount_percent}%
                            </option>
                          ))}
                        </select>
                      </>
                    )}

                    <label className="check">
                      <input
                        type="checkbox"
                        checked={usePoints}
                        onChange={(e) => setUsePoints(e.target.checked)}
                        disabled={!available}
                      />
                      Оноо ашиглах (боломжит: {available} оноо ={' '}
                      {money(available)})
                    </label>
                    <div className="summary">
                      <div>
                        <span>Үнэ</span>
                        <b>{money(product?.price)}</b>
                      </div>
                      {promo > 0 && (
                        <div>
                          <span>Happy Hour (−{hhPct}%)</span>
                          <b>−{money(promo)}</b>
                        </div>
                      )}
                      {couponAmt > 0 && (
                        <div>
                          <span>Купон ({coupon.coupons.code})</span>
                          <b>−{money(couponAmt)}</b>
                        </div>
                      )}
                      {pointsToUse > 0 && (
                        <div>
                          <span>Оноогоор хөнгөлсөн</span>
                          <b>−{money(pointsToUse)}</b>
                        </div>
                      )}
                      <div className="sum-total">
                        <span>Төлөх дүн</span>
                        <b>{money(total)}</b>
                      </div>
                      <div>
                        <span>Авах оноо ({mult}x)</span>
                        <b className="lime-text">+{willEarn}</b>
                      </div>
                    </div>
                    {error && <p className="error">{error}</p>}
                    <div className="pay-hint">
                      <PaymentBadges size="sm" />
                    </div>
                    <button
                      className="btn btn-lime btn-block"
                      disabled={busy || (needsId && !account.trim())}
                      onClick={createOrder}
                    >
                      {busy
                        ? 'Түр хүлээнэ үү…'
                        : total === 0
                          ? 'Оноогоор авах'
                          : gift
                            ? '🎁 Бэлэглэх — төлбөр төлөх →'
                            : 'Төлбөр төлөх →'}
                    </button>
                  </>
                ) : (
                  <div className="login-hint">
                    <p>Худалдан авахын тулд нэвтэрнэ үү.</p>
                    <button
                      className="btn btn-lime btn-block"
                      onClick={() => navigate('/login')}
                    >
                      Нэвтрэх / Бүртгүүлэх
                    </button>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>
    </div>
  )
}
