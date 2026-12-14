// Захиалгын QPay нэхэмжлэл үүсгэнэ (Botxon). Дүнг ЗӨВХӨН DB-ийн захиалгаас авна — клиентээс итгэхгүй.
// Deploy: supabase functions deploy qpay-create-invoice
import {
  adminClient,
  cors,
  createInvoice,
  friendlyBotxonError,
  json,
  PENDING,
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

    const { order_id } = await req.json()
    // RLS: зөвхөн өөрийн захиалгыг уншина
    const { data: order } = await uc
      .from('orders')
      .select('*')
      .eq('id', order_id)
      .maybeSingle()
    if (!order) return json({ error: 'Захиалга олдсонгүй' }, 404)
    if (order.status !== PENDING)
      return json(
        { error: 'Энэ захиалга төлбөр хүлээж буй төлөвт биш байна' },
        409,
      )

    const amount = Math.round(Number(order.total))
    if (!(amount > 0)) return json({ error: 'Төлөх дүн 0 байна' }, 400)

    // Өмнө үүсгэсэн нэхэмжлэл байвал дахин үүсгэхгүй (modal дахин нээгдсэн, refresh гэх мэт)
    if (order.qpay_invoice_id && order.qpay_invoice)
      return json({ invoiceId: order.qpay_invoice_id, ...order.qpay_invoice })

    const inv = await createInvoice({
      amount,
      description: `PLAYGRID — ${order.product_title ?? 'Захиалга'}`.slice(
        0,
        120,
      ),
      orderRef: String(order.id),
    })

    const display = {
      qrText: inv.qrText,
      qrImage: inv.qrImage,
      shortUrl: inv.shortUrl,
      urls: inv.urls ?? [],
      amount: inv.amount,
    }
    await adminClient()
      .from('orders')
      .update({ qpay_invoice_id: inv.id, qpay_invoice: display })
      .eq('id', order.id)
      .is('qpay_invoice_id', null)

    return json({ invoiceId: inv.id, ...display })
  } catch (e) {
    console.error('qpay-create-invoice', e)
    const f = friendlyBotxonError(e)
    return json({ error: f.message }, f.status)
  }
})
