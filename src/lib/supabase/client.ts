import { createBrowserClient } from '@supabase/ssr'
import type { SupabaseClient } from '@supabase/supabase-js'

// Singleton instance — one client shared across the whole browser session.
// Creating multiple clients causes auth-lock contention ("Lock was released
// because another request stole it") and intermittent fetch failures.
let browserClient: SupabaseClient | undefined

export function createClient() {
  if (browserClient) return browserClient

  browserClient = createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  )

  return browserClient
}

/**
 * Drop the singleton so the next `createClient()` re-reads auth cookies.
 *
 * Needed after SIGNED_OUT / a poisoned in-memory session: middleware may
 * have rotated cookies on a recent response while this module-level
 * client still holds a consumed refresh token. Soft navigations keep the
 * singleton alive across remounts, so a stale client will keep reporting
 * `session === null` and fight the middleware in a refresh loop.
 */
export function resetBrowserClient() {
  browserClient = undefined
}
