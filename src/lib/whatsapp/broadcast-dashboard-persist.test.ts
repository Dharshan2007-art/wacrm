import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { stampDashboardBroadcastRecipient } from './broadcast-dashboard-persist'

function dbFor(opts: {
  broadcast: { id: string } | null
  updates: Record<string, unknown>[]
}): SupabaseClient {
  return {
    from(table: string) {
      const chain: Record<string, unknown> = {
        select: () => chain,
        eq: () => chain,
        maybeSingle: async () => ({
          data: table === 'broadcasts' ? opts.broadcast : null,
          error: null,
        }),
        update: (patch: Record<string, unknown>) => {
          opts.updates.push(patch)
          return chain
        },
        then: (resolve: (value: { error: null }) => unknown) =>
          resolve({ error: null }),
      }
      return chain
    },
  } as unknown as SupabaseClient
}

describe('stampDashboardBroadcastRecipient', () => {
  it('writes the Meta message id while the recipient is still pending', async () => {
    const updates: Record<string, unknown>[] = []
    await stampDashboardBroadcastRecipient(dbFor({ broadcast: { id: 'bc-1' }, updates }), {
      accountId: 'acct-1',
      broadcastId: 'bc-1',
      stamp: {
        recipientId: 'r-1',
        status: 'sent',
        whatsappMessageId: 'wamid.1',
      },
    })
    expect(updates[0]).toMatchObject({
      status: 'sent',
      whatsapp_message_id: 'wamid.1',
    })
  })

  it('does not stamp a broadcast that belongs to another account', async () => {
    const updates: Record<string, unknown>[] = []
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    await stampDashboardBroadcastRecipient(dbFor({ broadcast: null, updates }), {
      accountId: 'acct-1',
      broadcastId: 'bc-other',
      stamp: { recipientId: 'r-1', status: 'sent', whatsappMessageId: 'wamid.1' },
    })
    expect(updates).toHaveLength(0)
    error.mockRestore()
  })
})
