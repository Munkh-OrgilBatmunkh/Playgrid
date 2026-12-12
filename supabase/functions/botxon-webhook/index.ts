// Botxon webhook: төлбөр төлөгдмөгц Botxon энд POST хийнэ (нэг л удаа, дахин оролдохгүй!).
// Нийтэд нээлттэй тул JWT шалгалтгүй deploy хийнэ — гарын үсгээр хамгаална:
//   supabase functions deploy botxon-webhook --no-verify-jwt
// Webhook URL (Botxon-д өгөх): https://<project-ref>.supabase.co/functions/v1/botxon-webhook
import { adminClient, getInvoice, json, settleOrder, verifySignature } from '../_shared/botxon.ts'

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('method not allowed', { status: 405 })

  // Гарын үсгийг raw body дээр, JSON.parse-аас ӨМНӨ шалгана
  const raw = await req.text()
  const ok = await verifySignature(raw, req.headers.get('x-botxon-signature') ?? '')
  if (!ok) return new Response('bad signature', { status: 401 })

  let evt: { event?: string; invoiceId?: string; orderRef?: string }
  try {
    evt = JSON.parse(raw)
  } catch {
    return new Response('bad json', { status: 400 })
  }
  if (evt.event !== 'invoice.paid' || !evt.invoiceId || !evt.orderRef)
    return json({ ok: true, ignored: true })

  // 8 секундын дотор 2xx хариулах ёстой. Webhook зөвхөн мэдэгдэл — эцсийн үнэнийг GET-ээр шалгана.
  try {
    const invoice = await getInvoice(evt.invoiceId)
    const res = await settleOrder(adminClient(), evt.orderRef, invoice)
    if (res.state === 'paid' || res.state === 'pending') console.log('webhook', evt.orderRef, res.state)
    else console.error('webhook settle problem', evt.orderRef, evt.invoiceId, res)
  } catch (e) {
    // Алдсан ч 200 буцаана (Botxon дахин оролдохгүй) — клиент талын polling нөөцөлнө
    console.error('webhook error', evt.orderRef, evt.invoiceId, e)
  }
  return json({ ok: true })
})
