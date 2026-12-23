/**
 * CertiNexus AI — Browser Supabase Client (Publishable Anon Key Only)
 *
 * Powers:
 * - Supabase Auth OAuth 2.0 / PKCE (Google OAuth & additional configured providers)
 * - Scoped Supabase Realtime subscriptions (`user_notifications`, `certificates`, `ai_messages`)
 *
 * SECURITY: Never embeds or reads service_role secrets in browser code.
 */

import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || ''
const SUPABASE_PUBLISHABLE_KEY =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY || ''

let _browserClient = null

export function isSupabaseClientConfigured() {
  return Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY)
}

export function getSupabaseBrowserClient() {
  if (!isSupabaseClientConfigured()) return null
  if (!_browserClient) {
    _browserClient = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        flowType: 'pkce',
        detectSessionInUrl: true,
        persistSession: false, // Primary session lives in server HttpOnly cookies
      },
    })
  }
  return _browserClient
}

export async function startGoogleOAuthLogin() {
  const sb = getSupabaseBrowserClient()
  if (!sb) {
    throw new Error('Google OAuth requires VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in web/.env')
  }
  const redirectTo = `${window.location.origin}/login?oauth=supabase`
  const { data, error } = await sb.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
      queryParams: { access_type: 'offline', prompt: 'consent' },
    },
  })
  if (error) throw error
  return data
}

/**
 * Subscribe cleanly to user-scoped Postgres Realtime updates (`user_notifications` + `certificates`).
 * Always returns an unsubscribe function invoked on unmount or account switch.
 */
export function subscribeUserRealtime(userId, { onNotification, onCertificateChange } = {}) {
  const sb = getSupabaseBrowserClient()
  if (!sb || !userId) return () => {}

  const channelName = `user-workspace:${userId}`
  const channel = sb
    .channel(channelName)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'user_notifications',
        filter: `user_id=eq.${userId}`,
      },
      (payload) => onNotification?.(payload?.new)
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'certificates',
        filter: `user_id=eq.${userId}`,
      },
      (payload) => onCertificateChange?.(payload?.new)
    )
    .subscribe()

  return () => {
    try {
      channel.unsubscribe()
      sb.removeChannel(channel)
    } catch {
      // ignore teardown errors
    }
  }
}
