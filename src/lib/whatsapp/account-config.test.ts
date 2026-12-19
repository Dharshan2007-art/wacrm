import { describe, expect, it, vi } from 'vitest'

const maybeSingle = vi.fn(async () => ({ data: { id: 'cfg-1' }, error: null }))
const eq = vi.fn(() => ({ maybeSingle }))
const select = vi.fn(() => ({ eq }))
const from = vi.fn(() => ({ select }))

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ from }),
}))

import { loadWhatsAppConfigForAccount } from './account-config'

describe('loadWhatsAppConfigForAccount', () => {
  it('loads only the requested account through the service role', async () => {
    const result = await loadWhatsAppConfigForAccount('acct-1')
    expect(from).toHaveBeenCalledWith('whatsapp_config')
    expect(eq).toHaveBeenCalledWith('account_id', 'acct-1')
    expect(result.data).toEqual({ id: 'cfg-1' })
  })
})
