import { supabase } from './supabase'

// Edge Function дуудаад, серверийн буцаасан { error } мессежийг Error болгон шиднэ.
export async function callFunction(name, body) {
  const { data, error } = await supabase.functions.invoke(name, { body })
  if (error) {
    let message = error.message
    try {
      const j = await error.context?.json?.()
      if (j?.error) message = j.error
    } catch {
      /* JSON биш хариу — анхны мессежийг үлдээнэ */
    }
    throw new Error(message)
  }
  return data
}
