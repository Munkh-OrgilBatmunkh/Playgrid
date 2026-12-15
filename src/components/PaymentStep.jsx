import { useCallback, useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { callFunction } from '../lib/functions'
import { money } from '../lib/format'

const POLL_MS = 3000
const FAILED =
  'Төлбөр амжилтгүй боллоо. Дахин захиалахаасаа өмнө данснаас мөнгө хасагдсан эсэхийг шалгана уу.'
const IS_MOBILE =
  typeof navigator !== 'undefined' &&
  /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)

const inflight = new Map()
function requestInvoice(orderId) {
  if (!inflight.has(orderId)) {
    const p = callFunction('qpay-create-invoice', {
      order_id: orderId,
    }).finally(() => inflight.delete(orderId))
    inflight.set(orderId, p)
  }
  return inflight.get(orderId)
}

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
    return () => {
      onPaidRef.current = null
    }
  }, [onPaid])

  useEffect(() => {
    let active = true
    requestInvoice(order.id)
      .then((d) => {
        if (!active) return
        if (d.status === 'paid') return onPaidRef.current?.(d.order)
        if (d.status === 'failed') setError(FAILED)
        setInvoice(d)
      })
      .catch((e) => active && setError(e.message))
    return () => {
      active = false
    }
  }, [order.id, attempt])

  const qrImage = imgBroken ? '' : normalizeQrImage(invoice?.qrImage)
  useEffect(() => {
    if (qrImage || !invoice?.qrText) return undefined
    let active = true
    QRCode.toDataURL(invoice.qrText, {
      width: 440,
      margin: 4,
      errorCorrectionLevel: 'M',
    })
      .then((url) => active && setQrFallback(url))
      .catch(() => active && setQrFallback(null))
    return () => {
      active = false
    }
  }, [invoice, qrImage])

  const check = useCallback(async () => {
    if (checkingRef.current || doneRef.current) return 'busy'
    checkingRef.current = true
    try {
      const res = await callFunction('qpay-check-invoice', {
        order_id: order.id,
      })
      if (res.status === 'paid') {
        doneRef.current = true
        onPaidRef.current?.(res.order)
      } else if (res.status === 'cancelled') {
        setError('Захиалга цуцлагдсан байна.')
      } else if (res.status === 'failed') {
        setError(FAILED)
      } else if (res.status === 'error') {
        setError(res.message)
      }
      return res.status
    } catch {
      return 'network'
    } finally {
      checkingRef.current = false
    }
  }, [order.id])

  useEffect(() => {
    if (!invoice || error) return undefined
    const tick = () => {
      if (!document.hidden) check()
    }
    const t = setInterval(tick, POLL_MS)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [invoice, error, check])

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
    setError('')
    setInvoice(null)
    setQrFallback('')
    setImgBroken(false)
    setAttempt((n) => n + 1)
  }

  const qrSrc = qrImage || qrFallback
  const qrUnavailable =
    invoice && !qrSrc && (!invoice.qrText || qrFallback === null)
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
        {!error && qrSrc && (
          <img
            src={qrSrc}
            alt="QPay төлбөрийн QR код"
            onError={() => {
              if (qrImage) setImgBroken(true)
              else setQrFallback(null)
            }}
          />
        )}
        {!error && !qrSrc && !qrUnavailable && <div className="qr-ph" />}

        {order.payment_ref && (
          <small className="muted center">
            Захиалга: <strong>{order.payment_ref}</strong> · Цонхыг хаасны дараа
            профайлаасаа төлбөрөө шалгаж болно.
          </small>
        )}
        {invoice && !error && (
          <>
            <p className="muted center">
              {qrUnavailable
                ? 'QR код харуулах боломжгүй байна.'
                : 'Банкны аппаараа QR кодыг уншуулж төлнө үү. Төлбөр ормогц энэ цонх автоматаар шинэчлэгдэнэ.'}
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

      {!error && IS_MOBILE && banks.length > 0 && (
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
          {invoice ? (
            <>
              <button
                className="btn btn-ghost btn-block"
                disabled={checking}
                onClick={checkNow}
              >
                {checking ? 'Шалгаж байна…' : 'Төлбөр дахин шалгах'}
              </button>
              {notice && <small role="status">{notice}</small>}
            </>
          ) : (
            <button className="btn btn-lime btn-block" onClick={retry}>
              Дахин оролдох
            </button>
          )}
        </>
      )}
    </>
  )
}
