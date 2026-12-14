import { useCallback, useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { callFunction } from '../lib/functions'
import { money } from '../lib/format'

const POLL_MS = 3000
const IS_MOBILE =
  typeof navigator !== 'undefined' &&
  /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)

// Нэг захиалгад нэг л нэхэмжлэл үүсгэхийн тулд (React StrictMode-д эффект 2 удаа ажилладаг)
// ижил хүсэлтийг хуваалцана.
const inflight = new Map()
function requestInvoice(orderId) {
  if (!inflight.has(orderId)) {
    const p = callFunction('qpay-create-invoice', { order_id: orderId }).catch(
      (e) => {
        inflight.delete(orderId)
        throw e
      },
    )
    inflight.set(orderId, p)
  }
  return inflight.get(orderId)
}

// Botxon qrImage нь «data:image/png;base64,...» байх ёстой. Угтвар нь хасагдсан (зөвхөн base64)
// ирсэн тохиолдолд нөхөж, ашиглах боломжгүй утгыг хоосон болгоно.
function normalizeQrImage(v) {
  if (typeof v !== 'string') return ''
  const s = v.trim()
  if (!s) return ''
  if (/^(data:image\/|https?:\/\/)/i.test(s)) return s
  if (/^[A-Za-z0-9+/=\s]+$/.test(s) && s.length > 100)
    return `data:image/png;base64,${s.replace(/\s+/g, '')}`
  return ''
}

export default function PaymentStep({ order, onPaid, onBack }) {
  const [invoice, setInvoice] = useState(null)
  const [qrFallback, setQrFallback] = useState('')
  const [imgBroken, setImgBroken] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [checking, setChecking] = useState(false)
  const [attempt, setAttempt] = useState(0)

  const onPaidRef = useRef(onPaid)
  const checkingRef = useRef(false)
  const doneRef = useRef(false)
  useEffect(() => {
    onPaidRef.current = onPaid
  })

  // 1) QPay нэхэмжлэл үүсгэх (Botxon, сервер талаар)
  useEffect(() => {
    let active = true
    requestInvoice(order.id)
      .then((d) => active && setInvoice(d))
      .catch((e) => active && setError(e.message))
    return () => {
      active = false
    }
  }, [order.id, attempt])

  // QR-г үргэлж qrText-ээс өөрсдөө зурна (Botxon-ий docs: «өөрөө QR зурж болно»).
  // Botxon-ий qrImage нь null эсвэл эвдэрхий байж болдог тул зөвхөн нөөц болгон ашиглана.
  useEffect(() => {
    if (!invoice?.qrText) return undefined
    let active = true
    QRCode.toDataURL(invoice.qrText, {
      width: 440, // 2x — retina дэлгэц дээр тод харагдана (CSS-ээр 220px болгоно)
      margin: 1,
      errorCorrectionLevel: 'M',
    })
      .then((url) => active && setQrFallback(url))
      .catch(() => active && setQrFallback(''))
    return () => {
      active = false
    }
  }, [invoice])

  // 2) Төлбөр төлөгдсөн эсэхийг шалгах (сервер Botxon-оос асууж баталгаажуулна)
  const check = useCallback(async () => {
    if (checkingRef.current || doneRef.current) return 'busy'
    checkingRef.current = true
    try {
      const res = await callFunction('qpay-check-invoice', {
        order_id: order.id,
      })
      if (res.status === 'paid') {
        doneRef.current = true
        onPaidRef.current(res.order)
      } else if (res.status === 'cancelled') {
        setError('Захиалга цуцлагдсан байна.')
      } else if (res.status === 'failed') {
        setError('Төлбөр амжилтгүй боллоо. Буцаад дахин оролдоно уу.')
      } else if (res.status === 'error') {
        setError(res.message)
      }
      return res.status
    } catch {
      return 'network' // түр алдаа — дараагийн шалгалтаар дахин оролдоно
    } finally {
      checkingRef.current = false
    }
  }, [order.id])

  useEffect(() => {
    if (!invoice) return undefined
    const tick = () => {
      if (!document.hidden) check()
    }
    const t = setInterval(tick, POLL_MS)
    // Банкны аппаас буцаж ирмэгц шууд шалгана
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [invoice, check])

  async function checkNow() {
    setNotice('')
    setChecking(true)
    const status = await check()
    setChecking(false)
    if (status === 'pending') setNotice('Төлбөр хараахан орж ирээгүй байна.')
    if (status === 'network')
      setNotice('Холбогдож чадсангүй. Дахин оролдоно уу.')
  }

  function retry() {
    inflight.delete(order.id)
    setError('')
    setInvoice(null)
    setQrFallback('')
    setImgBroken(false)
    setAttempt((n) => n + 1)
  }

  // Эхлээд өөрсдийн зурсан QR, байхгүй бол Botxon-ий qrImage (эвдэрхий бол ашиглахгүй)
  const qrSrc =
    qrFallback || (imgBroken ? '' : normalizeQrImage(invoice?.qrImage))
  const banks = invoice?.urls?.filter((u) => u.link) ?? []

  return (
    <>
      <button className="link back" onClick={onBack}>
        ← Буцах
      </button>
      <h2>Төлбөр төлөх</h2>
      <div className="pay-amount">
        <span className="muted">{order.product_title}</span>
        <b>{money(order.total)}</b>
      </div>

      <div className="qr">
        {qrSrc ? (
          <img
            src={qrSrc}
            alt="QPay төлбөрийн QR код"
            onError={() => setImgBroken(true)}
          />
        ) : (
          !error && <div className="qr-ph" />
        )}

        {invoice && !error && (
          <>
            <p className="muted center">
              Банкны аппаараа QR кодыг уншуулж төлнө үү. Төлбөр ормогц энэ цонх
              автоматаар шинэчлэгдэнэ.
            </p>
            <div className="pay-wait">
              <span className="pay-dot" /> Төлбөр хүлээж байна…
            </div>
            <button
              className="btn btn-lime btn-block"
              disabled={checking}
              onClick={checkNow}
            >
              {checking ? 'Шалгаж байна…' : 'Төлбөр шалгах'}
            </button>
            {notice && <small className="muted">{notice}</small>}
          </>
        )}
      </div>

      {IS_MOBILE && banks.length > 0 && (
        <>
          <h4>Банкны аппаар нээх</h4>
          <div className="banks">
            {banks.map((b) => (
              <a key={b.name} className="bank-btn" href={b.link}>
                {b.logo && <img src={b.logo} alt="" />}
                <span>{b.name}</span>
              </a>
            ))}
          </div>
        </>
      )}

      {error && (
        <>
          <p className="error">{error}</p>
          {!invoice && (
            <button className="btn btn-lime btn-block" onClick={retry}>
              Дахин оролдох
            </button>
          )}
        </>
      )}
    </>
  )
}
