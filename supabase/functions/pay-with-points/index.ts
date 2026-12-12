// Оноогоор бүрэн хөнгөлөгдсөн (төлөх дүн = 0) захиалгыг баталгаажуулна.
// confirm_payment-ийг клиентээс дуудах эрхийг хассан тул энэ нь сервер талаар дамжина.
// Deploy: supabase functions deploy pay-with-points
import { adminClient, cors, COMPLETED, json, PENDING, userClient } from '../_shared/botxon.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const uc = userClient(req)
    const { data: { user } } = await uc.auth.getUser()
    if (!user) return json({ error: 'Нэвтрээгүй байна' }, 401)

    const { order_id } = await req.json()
    const { data: order } = await uc.from('orders').select('*').eq('id', order_id).maybeSingle()
    if (!order) return json({ error: 'Захиалга олдсонгүй' }, 404)
    if (order.status === COMPLETED) return json({ order })
    if (order.status !== PENDING) return json({ error: 'Захиалга төлбөр хүлээж буй төлөвт биш байна' }, 409)
    if (Number(order.total) !== 0) return json({ error: 'Энэ захиалгыг оноогоор баталгаажуулах боломжгүй' }, 400)

    const admin = adminClient()
    const { error } = await admin.rpc('confirm_payment', { p_order_id: order.id, p_method: 'points' })
    const { data: after } = await admin.from('orders').select('*').eq('id', order.id).maybeSingle()
    if (after?.status !== COMPLETED) {
      console.error('pay-with-points', order.id, error)
      return json({ error: error?.message ?? 'Баталгаажуулж чадсангүй' }, 500)
    }
    return json({ order: after })
  } catch (e) {
    console.error('pay-with-points', e)
    return json({ error: String(e) }, 500)
  }
})
