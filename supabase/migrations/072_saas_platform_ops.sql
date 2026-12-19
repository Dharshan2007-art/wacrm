-- ============================================================
-- 072_saas_platform_ops.sql
-- Additive Super Admin 2.0 ops layer: platform settings, billing
-- foundation, subscription history, security events, plan fields.
-- Idempotent. Does NOT drop/truncate existing data.
-- ============================================================

-- ------------------------------------------------------------
-- subscription_plans — extra editor fields
-- ------------------------------------------------------------
ALTER TABLE public.subscription_plans
  ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'USD';

ALTER TABLE public.subscription_plans
  ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0;

ALTER TABLE public.subscription_plans
  ADD COLUMN IF NOT EXISTS billing_interval TEXT NOT NULL DEFAULT 'both';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'subscription_plans_billing_interval_check'
  ) THEN
    ALTER TABLE public.subscription_plans
      ADD CONSTRAINT subscription_plans_billing_interval_check
      CHECK (billing_interval IN ('monthly', 'annual', 'both'));
  END IF;
END $$;

-- ------------------------------------------------------------
-- Platform settings (singleton-style key/value JSON)
-- Service-role write/read only — no tenant SELECT.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.platform_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.platform_settings TO service_role;

INSERT INTO public.platform_settings (key, value) VALUES
  ('general', '{"platform_name":"WACRM","default_locale":"en","timezone":"UTC"}'::jsonb),
  ('registration', '{"enabled":true,"default_trial_days":14}'::jsonb),
  ('subscription', '{"default_billing_cycle":"monthly","grace_period_days":3}'::jsonb),
  ('usage', '{"alert_threshold_percent":80}'::jsonb),
  ('notifications', '{"announcements_enabled":true}'::jsonb),
  ('maintenance', '{"enabled":false,"message":""}'::jsonb),
  ('billing', '{"provider":"none","status":"not_configured"}'::jsonb)
ON CONFLICT (key) DO NOTHING;

DROP TRIGGER IF EXISTS set_updated_at ON public.platform_settings;
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.platform_settings
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ------------------------------------------------------------
-- Subscription history (immutable-ish change log)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.subscription_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id UUID NOT NULL REFERENCES public.subscriptions(id) ON DELETE CASCADE,
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  actor_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  from_status TEXT,
  to_status TEXT,
  from_plan_id UUID REFERENCES public.subscription_plans(id) ON DELETE SET NULL,
  to_plan_id UUID REFERENCES public.subscription_plans(id) ON DELETE SET NULL,
  note TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_subscription_history_account
  ON public.subscription_history(account_id, created_at DESC);

ALTER TABLE public.subscription_history ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.subscription_history TO service_role;

-- ------------------------------------------------------------
-- Billing foundation (no fake payments)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.billing_customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL UNIQUE REFERENCES public.accounts(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'none',
  provider_customer_id TEXT,
  email TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.billing_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  subscription_id UUID REFERENCES public.subscriptions(id) ON DELETE SET NULL,
  provider TEXT NOT NULL DEFAULT 'none',
  provider_invoice_id TEXT,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'open', 'paid', 'void', 'uncollectible')),
  currency TEXT NOT NULL DEFAULT 'USD',
  amount_due NUMERIC(12, 2) NOT NULL DEFAULT 0,
  amount_paid NUMERIC(12, 2) NOT NULL DEFAULT 0,
  period_start TIMESTAMPTZ,
  period_end TIMESTAMPTZ,
  issued_at TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_billing_invoices_account
  ON public.billing_invoices(account_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.billing_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID REFERENCES public.accounts(id) ON DELETE SET NULL,
  provider TEXT NOT NULL DEFAULT 'none',
  event_type TEXT NOT NULL,
  provider_event_id TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_billing_events_created
  ON public.billing_events(created_at DESC);

ALTER TABLE public.billing_customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_events ENABLE ROW LEVEL SECURITY;

GRANT ALL ON public.billing_customers TO service_role;
GRANT ALL ON public.billing_invoices TO service_role;
GRANT ALL ON public.billing_events TO service_role;

-- Tenants may read their own invoices once a provider is connected.
DROP POLICY IF EXISTS billing_invoices_select ON public.billing_invoices;
CREATE POLICY billing_invoices_select
  ON public.billing_invoices FOR SELECT
  TO authenticated
  USING (public.is_account_member(account_id, 'admin'));

GRANT SELECT ON public.billing_invoices TO authenticated;

DROP TRIGGER IF EXISTS set_updated_at ON public.billing_customers;
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.billing_customers
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS set_updated_at ON public.billing_invoices;
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.billing_invoices
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ------------------------------------------------------------
-- Security events (failed authz, etc.) — service_role only
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.security_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info'
    CHECK (severity IN ('info', 'warning', 'critical')),
  target_account_id UUID REFERENCES public.accounts(id) ON DELETE SET NULL,
  path TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_security_events_created
  ON public.security_events(created_at DESC);

ALTER TABLE public.security_events ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.security_events TO service_role;

-- ------------------------------------------------------------
-- Platform announcements / notification records
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.platform_announcements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  audience TEXT NOT NULL DEFAULT 'all'
    CHECK (audience IN ('all', 'admins', 'operators')),
  starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ends_at TIMESTAMPTZ,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.platform_announcements ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.platform_announcements TO service_role;

DROP POLICY IF EXISTS platform_announcements_select ON public.platform_announcements;
CREATE POLICY platform_announcements_select
  ON public.platform_announcements FOR SELECT
  TO authenticated
  USING (
    starts_at <= NOW()
    AND (ends_at IS NULL OR ends_at > NOW())
  );

GRANT SELECT ON public.platform_announcements TO authenticated;
