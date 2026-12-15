import {
  adminClient,
  COMPLETED,
  getInvoice,
  settleOrder,
} from '../_shared/botxon.ts'

type Order = {
  id: string | number
  status: string
  payment_ref: string
  qpay_invoice_id: string | null
}

// The initial order was read under the caller's RLS policies. A previously
// cancelled order may still have a real payment at Botxon.
export async function checkPayment(order: Order) {
  if (order.status === COMPLETED) return { status: 'paid', order }
  const cancelled = order.status === 'cancelled'
  if (!order.qpay_invoice_id) {
    return { status: cancelled ? 'cancelled' : 'pending' }
  }

  const invoice = await getInvoice(order.qpay_invoice_id)
  if (invoice.status === 'pending' || invoice.status === 'failed') {
    return { status: cancelled ? 'cancelled' : invoice.status }
  }
  if (invoice.status !== 'paid')
    throw new Error('Unexpected Botxon payment status')

  const result = await settleOrder(adminClient(), String(order.id), invoice)
  if (result.state === 'paid') return { status: 'paid', order: result.order }

  console.error(
    'qpay-check-invoice settle',
    order.id,
    order.payment_ref,
    result,
  )
  const ref = order.payment_ref || String(order.id)
  if (result.state === 'paid_cancelled') {
    return {
      status: 'error',
      code: 'paid_cancelled',
      message: `Төлбөр орсон боловч захиалга цуцлагдсан байна. Дахин төлөхгүйгээр тусламжид хандана уу. Захиалга: ${ref}`,
    }
  }
  return {
    status: 'error',
    code: result.state === 'error' ? 'confirmation_failed' : 'payment_mismatch',
    message: `Төлбөрийг захиалгатай тулгаж чадсангүй. Дахин төлөхгүйгээр тусламжид хандана уу. Захиалга: ${ref}`,
  }
}
