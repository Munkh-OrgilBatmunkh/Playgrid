import {
  COMPLETED,
  cors,
  friendlyBotxonError,
  json,
  PENDING,
  userClient,
} from '../_shared/botxon.ts'
import { issueInvoice } from './invoice.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const uc = userClient(req)
    const {
      data: { user },
    } = await uc.auth.getUser()
    if (!user) return json({ error: 'Нэвтрээгүй байна' }, 401)

    const { order_id } = await req.json()
    const { data: order, error } = await uc
      .from('orders')
      .select('*')
      .eq('user_id', user.id)
      .eq('id', order_id)
      .maybeSingle()
    if (error) throw error
    if (!order) return json({ error: 'Захиалга олдсонгүй' }, 404)
    if (order.status === COMPLETED) return json({ status: 'paid', order })
    if (order.status !== PENDING)
      return json(
        { error: 'Энэ захиалга төлбөр хүлээж буй төлөвт биш байна' },
        409,
      )

    return await issueInvoice(order)
  } catch (e) {
    console.error('qpay-create-invoice', e)
    const f = friendlyBotxonError(e)
    return json({ error: f.message }, f.status)
  }
})
