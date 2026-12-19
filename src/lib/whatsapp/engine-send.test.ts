import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

const applyPendingMessageStatuses = vi.hoisted(() => vi.fn(async () => []))
vi.mock('@/lib/whatsapp/message-status-sync', () => ({
  applyPendingMessageStatuses,
}))

import { persistBotMessage } from './engine-send'

describe('persistBotMessage', () => {
  it('applies status webhooks that arrived before the bot row was inserted', async () => {
    const db = {
      from(table: string) {
        const chain: Record<string, unknown> = {
          insert: async () => ({ error: null }),
          update: () => chain,
          eq: () => chain,
          then: (resolve: (value: { error: null }) => unknown) =>
            resolve({ error: null }),
        }
        void table
        return chain
      },
    } as unknown as SupabaseClient

    await persistBotMessage(db, {
      accountId: 'acct-1',
      conversationId: 'cv-1',
      row: { message_id: 'wamid.bot', status: 'sent' },
      lastMessageText: 'hello',
    })

    expect(applyPendingMessageStatuses).toHaveBeenCalledWith(db, 'acct-1', 'wamid.bot')
  })
})
