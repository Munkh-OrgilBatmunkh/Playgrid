import {
  adminClient,
  type CreatedInvoice,
  createInvoice,
  getInvoice,
  json,
  matchesAmount,
  PENDING,
  settleOrder,
} from '../_shared/botxon.ts'

type Display = Omit<CreatedInvoice, 'id' | 'orderRef'>
type Order = {
  id: string | number
  total: number | string
  payment_ref?: string | null
  qpay_invoice_id?: string | null
  qpay_invoice?: Display | null
}

// Keep the bank memo short and plain. Botxon still gets the full order ID.
function bankMemo(order: Order) {
  const ref = String(order.payment_ref || order.id).replace(/[^a-zA-Z0-9]/g, '')
  return ref ? `PLAYGRID ${ref.slice(-12).toUpperCase()}` : 'PLAYGRID'
}

export async function issueInvoice(order: Order) {
  const amount = Number(order.total)
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    return json({ error: 'Төлөх дүн буруу байна.' }, 400)
  }

  const orderRef = String(order.id)
  const savedId = order.qpay_invoice_id
  const mismatch = () =>
    json({ error: 'Нэхэмжлэл захиалгатай таарахгүй байна.' }, 502)
  if (savedId) {
    const inv = await getInvoice(savedId)
    if (
      inv?.id !== savedId ||
      inv.orderRef !== orderRef ||
      !matchesAmount(inv.amount, amount)
    ) {
      return mismatch()
    }
    if (inv.status === 'failed') {
      return json({ status: 'failed', invoiceId: inv.id })
    }
    if (inv.status === 'paid') {
      const result = await settleOrder(adminClient(), orderRef, inv)
      if (result.state === 'paid')
        return json({ status: 'paid', order: result.order })
      console.error('qpay-create-invoice settle', orderRef, inv.id, result)
      return json(
        {
          error:
            'Төлбөр хүлээн авсан. Дахин төлөхгүйгээр тусламжид хандана уу. ' +
            inv.id,
        },
        409,
      )
    }
    const display = order.qpay_invoice
    if (
      inv.status !== 'pending' ||
      !display ||
      !matchesAmount(display.amount, amount) ||
      !hasQr(display)
    ) {
      return json(
        { error: 'Нэхэмжлэлийг дахин харуулах боломжгүй байна.' },
        409,
      )
    }
    return json({ ...display, invoiceId: inv.id })
  }

  const inv = await createInvoice({
    amount,
    description: bankMemo(order),
    orderRef,
  })
  if (
    !inv?.id ||
    inv.orderRef !== orderRef ||
    !matchesAmount(inv.amount, amount)
  ) {
    return mismatch()
  }
  if (!hasQr(inv)) {
    return json({ error: 'QPay QR код ирсэнгүй. Дахин оролдоно уу.' }, 502)
  }

  const display: Display = {
    qrText: inv.qrText,
    qrImage: inv.qrImage,
    shortUrl: inv.shortUrl,
    urls: Array.isArray(inv.urls) ? inv.urls : [],
    amount,
  }

  // Only expose the invoice that polling will find for this pending order.
  const { data, error } = await adminClient()
    .from('orders')
    .update({ qpay_invoice_id: inv.id, qpay_invoice: display })
    .eq('id', order.id)
    .eq('status', PENDING)
    .eq('total', amount)
    .is('qpay_invoice_id', null)
    .select('qpay_invoice_id')
    .maybeSingle()
  if (error) throw error
  if (data?.qpay_invoice_id !== inv.id) {
    return json({ error: 'Захиалга өөрчлөгдсөн байна. Дахин шалгана уу.' }, 409)
  }

  return json({ invoiceId: inv.id, ...display })
}

function hasQr(display: Display) {
  return [display.qrText, display.qrImage].some(
    (value) => typeof value === 'string' && value.trim().length > 0,
  )
}
