-- ============================================================
-- 077_bulk_messaging_hardening.sql
-- Additive, idempotent migration for:
--   1. Contact consent / opt-out / suppression tracking
--   2. Broadcast recipient retry & dead-letter tracking + skipped/cancelled statuses
--   3. Broadcast pause/cancel timestamps
-- Preserves all existing records and RLS policies.
-- ============================================================

-- 1. Contact consent & suppression fields
ALTER TABLE public.contacts
  ADD COLUMN IF NOT EXISTS consent_status TEXT NOT NULL DEFAULT 'opted_in',
  ADD COLUMN IF NOT EXISTS opted_out_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS suppression_reason TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'contacts_consent_status_check'
  ) THEN
    ALTER TABLE public.contacts
      ADD CONSTRAINT contacts_consent_status_check
      CHECK (consent_status IN ('opted_in', 'opted_out', 'unknown'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_contacts_account_consent
  ON public.contacts(account_id, consent_status);

-- 2. Broadcast pause / cancel timestamps
ALTER TABLE public.broadcasts
  ADD COLUMN IF NOT EXISTS paused_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_broadcasts_status_scheduled
  ON public.broadcasts(status, scheduled_at);

-- 3. Broadcast recipient retry & dead-letter columns
ALTER TABLE public.broadcast_recipients
  ADD COLUMN IF NOT EXISTS retry_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS next_retry_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS dead_lettered BOOLEAN NOT NULL DEFAULT false;

-- Allow skipped / cancelled statuses alongside existing ones if a check constraint exists
DO $$
DECLARE
  v_conname TEXT;
BEGIN
  SELECT conname INTO v_conname
  FROM pg_constraint
  WHERE conrelid = 'public.broadcast_recipients'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%status%';

  IF v_conname IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.broadcast_recipients DROP CONSTRAINT %I', v_conname);
  END IF;

  ALTER TABLE public.broadcast_recipients
    ADD CONSTRAINT broadcast_recipients_status_check
    CHECK (status IN ('pending', 'queued', 'processing', 'sent', 'delivered', 'read', 'failed', 'skipped', 'cancelled'));
END $$;
