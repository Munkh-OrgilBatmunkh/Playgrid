// Botxon QPay gateway + захиалга баталгаажуулах нийтлэг код (бүх Edge Function-д ашиглагдана).
// Нууц түлхүүрүүд ЗӨВХӨН Supabase secrets-д байна:
//   supabase secrets set BOTXON_GATEWAY_URL=https://botxon.chat BOTXON_GATEWAY_KEY=gw_live_... BOTXON_WEBHOOK_SECRET=whsec_...
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
}
export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  })

// orders.status утгууд: 'pending' | 'completed' | 'cancelled'
export const PENDING = 'pending'
export const COMPLETED = 'completed'

// ---------- Supabase клиентүүд ----------
const SUPABASE_URL = () => Deno.env.get('SUPABASE_URL')!

/** Дуудсан хэрэглэгчийн эрхээр (RLS үйлчилнэ) */
export const userClient = (req: Request) =>
  createClient(SUPABASE_URL(), Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: {
      headers: { Authorization: req.headers.get('Authorization') ?? '' },
    },
    auth: { persistSession: false },
  })

/** service role — зөвхөн сервер талд, RLS-г тойрно */
export const adminClient = () =>
  createClient(SUPABASE_URL(), Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })
type Admin = ReturnType<typeof adminClient>

// ---------- Botxon gateway ----------
export class BotxonError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

export type Invoice = {
  id: string
  status: 'paid' | 'pending' | 'failed'
  amount: number
  orderRef?: string | null
  paidAt?: string | null
}

export type CreatedInvoice = {
  id: string
  qrText: string | null
  qrImage: string | null
  shortUrl: string | null
  urls: { name: string; logo?: string; link: string }[]
  amount: number
  orderRef?: string | null
}

async function gateway<T>(
  path: string,
  init: RequestInit = {},
  timeoutMs = 6000,
): Promise<T> {
  const key = Deno.env.get('BOTXON_GATEWAY_KEY')
  if (!key) throw new BotxonError(500, 'BOTXON_GATEWAY_KEY тохируулаагүй байна')
  const base = (
    Deno.env.get('BOTXON_GATEWAY_URL') ?? 'https://botxon.chat'
  ).replace(/\/+$/, '')
  const res = await fetch(`${base}/api/gateway/v1${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!res.ok)
    throw new BotxonError(res.status, await res.text().catch(() => ''))
  return res.json() as Promise<T>
}

export const createInvoice = (p: {
  amount: number
  description?: string
  orderRef: string
  customerName?: string
}) =>
  gateway<CreatedInvoice>(
    '/invoices',
    { method: 'POST', body: JSON.stringify(p) },
    15000,
  )

export const getInvoice = (id: string) =>
  gateway<Invoice>(`/invoices/${encodeURIComponent(id)}`)

/** Botxon-ийн алдааг хэрэглэгчид харуулах монгол текст болгоно (+ оношлох богино код) */
export function friendlyBotxonError(e: unknown): {
  status: number
  message: string
} {
  if (e instanceof BotxonError) {
    console.error(`Botxon error: HTTP ${e.status} — ${e.message}`)
    if (e.status === 429)
      return {
        status: 429,
        message: 'Хэт олон хүсэлт илгээлээ. Түр хүлээгээд дахин оролдоно уу.',
      }
    if (e.status === 502)
      return {
        status: 502,
        message: 'QPay нэхэмжлэл үүсгэж чадсангүй. Дахин оролдоно уу.',
      }
    const code = e.message.includes('тохируулаагүй')
      ? 'secret-missing'
      : `botxon-${e.status}`
    return {
      status: 500,
      message: `Төлбөрийн систем түр ажиллахгүй байна. Дахин оролдоно уу. (код: ${code})`,
    }
  }
  const name = e instanceof Error ? e.name : 'unknown'
  console.error('Unexpected error:', e)
  return {
    status: 500,
    message: `Төлбөрийн систем түр ажиллахгүй байна. Дахин оролдоно уу. (код: ${name})`,
  }
}

// ---------- Webhook гарын үсэг ----------
export async function verifySignature(
  raw: string,
  header: string,
): Promise<boolean> {
  const secret = Deno.env.get('BOTXON_WEBHOOK_SECRET')
  if (!secret) return false
  const enc = new TextEncoder()
  const k = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const sig = new Uint8Array(
    await crypto.subtle.sign('HMAC', k, enc.encode(raw)),
  )
  const expected =
    'sha256=' + [...sig].map((b) => b.toString(16).padStart(2, '0')).join('')
  if (header.length !== expected.length) return false
  let diff = 0 // тогтмол хугацаатай харьцуулалт
  for (let i = 0; i < expected.length; i++)
    diff |= header.charCodeAt(i) ^ expected.charCodeAt(i)
  return diff === 0
}

// ---------- Захиалгыг баталгаажуулах ----------
export type Settle =
  | { state: 'paid'; order: Record<string, unknown> }
  | { state: 'pending' }
  | { state: 'rejected'; reason: string }
  | { state: 'error'; reason: string }

/**
 * Botxon-оос авсан (GET /invoices/{id}) нэхэмжлэл төлөгдсөн бол захиалгыг completed болгоно.
 * Webhook болон polling хоёулаа үүнийг дуудна — давхар дуудагдсан ч аюулгүй (idempotent).
 */
export async function settleOrder(
  admin: Admin,
  orderId: string,
  invoice: Invoice,
): Promise<Settle> {
  const read = () =>
    admin.from('orders').select('*').eq('id', orderId).maybeSingle()

  const { data: order } = await read()
  if (!order) return { state: 'rejected', reason: 'order not found' }
  if (order.status === COMPLETED) return { state: 'paid', order }
  if (invoice.status !== 'paid') return { state: 'pending' }

  // Тулгалт: нэхэмжлэл яг энэ захиалгынх, дүн нь таарч байх ёстой (дутуу төлбөрөөс сэргийлнэ)
  if (String(invoice.orderRef ?? '') !== String(order.id))
    return {
      state: 'rejected',
      reason: `orderRef mismatch (${invoice.orderRef} vs ${order.id})`,
    }
  if (Number(invoice.amount) !== Number(order.total))
    return {
      state: 'rejected',
      reason: `amount mismatch (paid ${invoice.amount}, order ${order.total})`,
    }
  if (order.status !== PENDING)
    return {
      state: 'rejected',
      reason: `invoice ${invoice.id} is PAID but order is '${order.status}' — manual refund/fulfil needed`,
    }

  const { error } = await admin.rpc('confirm_payment', {
    p_order_id: order.id,
    p_method: 'qpay',
  })
  // webhook, polling хоёр зэрэг орвол нэг нь алдаа авч болно — эцсийн төлвөөр шийднэ
  const { data: after } = await read()
  if (after?.status === COMPLETED) return { state: 'paid', order: after }
  return {
    state: 'error',
    reason: error?.message ?? 'confirm_payment did not complete the order',
  }
}
