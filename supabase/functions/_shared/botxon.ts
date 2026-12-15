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

export const PENDING = 'pending'
export const COMPLETED = 'completed'

const SUPABASE_URL = () => Deno.env.get('SUPABASE_URL')!

export const userClient = (req: Request) =>
  createClient(SUPABASE_URL(), Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: {
      headers: { Authorization: req.headers.get('Authorization') ?? '' },
    },
    auth: { persistSession: false },
  })

export const adminClient = () =>
  createClient(SUPABASE_URL(), Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })
type Admin = ReturnType<typeof adminClient>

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
  amount: number | string
  orderRef?: string | null
  paidAt?: string | null
}

export function matchesAmount(value: unknown, total: number) {
  return (
    (typeof value === 'number' || typeof value === 'string') &&
    /^\d+(?:\.0+)?$/.test(String(value)) &&
    Number.isSafeInteger(total) &&
    total > 0 &&
    Number(value) === total
  )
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

export type Settle =
  | { state: 'paid'; order: Record<string, unknown> }
  | { state: 'pending' }
  | { state: 'paid_cancelled'; reason: string }
  | { state: 'rejected'; reason: string }
  | { state: 'error'; reason: string }

export async function settleOrder(
  admin: Admin,
  orderId: string,
  invoice: Invoice,
): Promise<Settle> {
  const read = () =>
    admin.from('orders').select('*').eq('id', orderId).maybeSingle()

  const { data: order, error: readError } = await read()
  if (readError) return { state: 'error', reason: readError.message }
  if (!order) return { state: 'rejected', reason: 'order not found' }
  if (invoice.status !== 'paid') return { state: 'pending' }

  if (!invoice.id || invoice.id !== order.qpay_invoice_id)
    return { state: 'rejected', reason: 'stored invoice ID mismatch' }
  if (String(invoice.orderRef ?? '') !== String(order.id))
    return {
      state: 'rejected',
      reason: `orderRef mismatch (${invoice.orderRef} vs ${order.id})`,
    }
  const amount = Number(order.total)
  if (!matchesAmount(invoice.amount, amount))
    return {
      state: 'rejected',
      reason: `amount mismatch (paid ${invoice.amount}, order ${order.total})`,
    }
  if (order.status === COMPLETED) return { state: 'paid', order }
  const cancelled = {
    state: 'paid_cancelled' as const,
    reason:
      'Verified payment on cancelled order. Check fulfilment and refunds.',
  }
  if (order.status === 'cancelled') return cancelled
  if (order.status !== PENDING)
    return {
      state: 'rejected',
      reason: `invoice ${invoice.id} is PAID but order is '${order.status}' — manual refund/fulfil needed`,
    }

  const { error } = await admin.rpc('confirm_qpay_invoice', {
    p_order_id: order.id,
    p_invoice_id: invoice.id,
    p_amount: amount,
  })
  const { data: after, error: afterError } = await read()
  if (afterError) return { state: 'error', reason: afterError.message }
  if (after?.qpay_invoice_id !== invoice.id || Number(after.total) !== amount)
    return { state: 'rejected', reason: 'order changed during confirmation' }
  if (after?.status === COMPLETED) return { state: 'paid', order: after }
  if (after?.status === 'cancelled') return cancelled
  return {
    state: 'error',
    reason: error?.message ?? 'confirm_qpay_invoice did not complete the order',
  }
}
