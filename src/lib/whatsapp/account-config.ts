import { createAdminClient } from '@/lib/supabase/admin'

/**
 * Load one account's WhatsApp config with the service role.
 *
 * Browser sessions must not SELECT credential columns. Callers still
 * authenticate the user and pass the account id they already resolved
 * server-side, so this stays tenant-scoped.
 */
export async function loadWhatsAppConfigForAccount(accountId: string) {
  return createAdminClient()
    .from('whatsapp_config')
    .select('*')
    .eq('account_id', accountId)
    .maybeSingle()
}
