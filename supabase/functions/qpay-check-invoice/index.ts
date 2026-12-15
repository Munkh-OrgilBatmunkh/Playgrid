// Polling: төлбөр төлөгдсөн эсэхийг Botxon-оос шалгаж, төлөгдсөн бол захиалгыг баталгаажуулна.
// Webhook алдагдсан ч энэ нь нөөц болно. Deploy: supabase functions deploy qpay-check-invoice
import {
  adminClient,
  cors,
  COMPLETED,
  friendlyBotxonError,
  getInvoice,
  json,
  settleOrder,
  userClient,
} from '../_shared/botxon.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const uc = userClient(req)
    const {
      data: { user },
    } = await uc.auth.getUser()
    if (!user) return json({ error: 'Нэвтрээгүй байна' }, 401)

    const { order_id, invoice_id } = await req.json()
    const { data: order } = await uc
      .from('orders')
      .select('*')
      .eq('id', order_id)
      .maybeSingle()
    if (!order) return json({ error: 'Захиалга олдсонгүй' }, 404)

    if (order.status === COMPLETED) return json({ status: 'paid', order })
    if (order.status === 'cancelled') return json({ status: 'cancelled' })
    // Нэхэмжлэлийн id-г DB-ээс авна. DB-д хадгалагдаагүй бол (migration ажиллаагүй гэх мэт) клиентийн
    // өгсөн id-г ашиглана — аюулгүй: settleOrder нь нэхэмжлэлийн orderRef болон дүнг захиалгатай тулгана.
    const invoiceId =
      order.qpay_invoice_id ??
      (typeof invoice_id === 'string' ? invoice_id : null)
    if (!invoiceId) return json({ status: 'pending' })

    const invoice = await getInvoice(invoiceId)
    if (invoice.status === 'failed') return json({ status: 'failed' })

    const res = await settleOrder(adminClient(), order.id, invoice)
    if (res.state === 'paid') return json({ status: 'paid', order: res.order })
    if (res.state === 'pending') return json({ status: 'pending' })

    console.error('qpay-check-invoice settle', order.id, res)
    return json({
      status: 'error',
      message:
        'Төлбөр хүлээн авсан боловч баталгаажуулж чадсангүй. Захиалгын дугаараа хадгалаад тусламжид хандана уу: ' +
        order.payment_ref,
    })
  } catch (e) {
    console.error('qpay-check-invoice', e)
    const f = friendlyBotxonError(e)
    return json({ error: f.message }, f.status)
  }
})
