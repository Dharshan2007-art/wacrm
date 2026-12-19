import type { SupabaseClient } from '@supabase/supabase-js'

export interface DashboardBroadcastStamp {
  recipientId: string
  status: 'sent' | 'failed'
  whatsappMessageId?: string | null
  error?: string | null
}

/**
 * Persist one dashboard-broadcast recipient immediately after Meta
 * accepts or rejects the send. The browser used to write
 * `whatsapp_message_id` after the HTTP response, so delivery webhooks
 * that arrived first were dropped and a closed tab left rows pending
 * for a duplicate resume.
 */
export async function stampDashboardBroadcastRecipient(
  db: SupabaseClient,
  args: {
    accountId: string
    broadcastId: string
    stamp: DashboardBroadcastStamp
  },
): Promise<void> {
  const { data: broadcast, error: broadcastError } = await db
    .from('broadcasts')
    .select('id')
    .eq('id', args.broadcastId)
    .eq('account_id', args.accountId)
    .maybeSingle()

  if (broadcastError || !broadcast) {
    console.error(
      '[broadcast] refusing to stamp recipient for a broadcast outside this account',
      broadcastError?.message ?? args.broadcastId,
    )
    return
  }

  const patch =
    args.stamp.status === 'sent'
      ? {
          status: 'sent',
          sent_at: new Date().toISOString(),
          whatsapp_message_id: args.stamp.whatsappMessageId ?? null,
          error_message: null,
        }
      : {
          status: 'failed',
          error_message: args.stamp.error ?? 'Unknown error',
        }

  const { error } = await db
    .from('broadcast_recipients')
    .update(patch)
    .eq('id', args.stamp.recipientId)
    .eq('broadcast_id', args.broadcastId)
    .eq('status', 'pending')

  if (error) {
    console.error('[broadcast] recipient stamp failed:', error.message)
  }
}
