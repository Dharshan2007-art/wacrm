-- ============================================================
-- 071_saas_platform_core.sql
-- Additive SaaS layer: account status, operator permissions,
-- subscription plans, subscriptions, usage records, audit logs.
-- Idempotent. Does NOT drop or truncate existing data.
-- ============================================================

-- ------------------------------------------------------------
-- accounts.status — suspend without deleting tenant data
-- ------------------------------------------------------------
ALTER TABLE public.accounts
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'accounts_status_check'
  ) THEN
    ALTER TABLE public.accounts
      ADD CONSTRAINT accounts_status_check
      CHECK (status IN ('active', 'suspended'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_accounts_status ON public.accounts(status);

-- Operator activate / deactivate without deleting the auth user
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;

CREATE INDEX IF NOT EXISTS idx_profiles_account_active
  ON public.profiles(account_id, is_active);

-- ------------------------------------------------------------
-- Permission catalogue (platform-wide definitions)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.permission_definitions (
  permission_key TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.permission_definitions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS permission_definitions_select ON public.permission_definitions;
CREATE POLICY permission_definitions_select
  ON public.permission_definitions FOR SELECT
  TO authenticated
  USING (true);

-- Seed catalogue (ON CONFLICT keeps existing copy)
INSERT INTO public.permission_definitions (permission_key, name, description, category) VALUES
  ('contacts.view', 'View contacts', 'List and open contact records', 'contacts'),
  ('contacts.create', 'Create contacts', 'Add new contacts', 'contacts'),
  ('contacts.edit', 'Edit contacts', 'Update contact details', 'contacts'),
  ('contacts.delete', 'Delete contacts', 'Remove contacts', 'contacts'),
  ('contacts.export', 'Export contacts', 'Export contact lists', 'contacts'),
  ('conversations.view', 'View conversations', 'Open the inbox and threads', 'conversations'),
  ('conversations.assign', 'Assign conversations', 'Assign conversations to teammates', 'conversations'),
  ('conversations.close', 'Close conversations', 'Close or reopen conversations', 'conversations'),
  ('conversations.delete', 'Delete conversations', 'Delete conversation threads', 'conversations'),
  ('messages.view', 'View messages', 'Read message history', 'messages'),
  ('messages.send', 'Send messages', 'Send WhatsApp messages', 'messages'),
  ('messages.delete', 'Delete messages', 'Delete messages where supported', 'messages'),
  ('deals.view', 'View deals', 'View pipeline deals', 'deals'),
  ('deals.create', 'Create deals', 'Create new deals', 'deals'),
  ('deals.edit', 'Edit deals', 'Update deals and stages', 'deals'),
  ('deals.delete', 'Delete deals', 'Remove deals', 'deals'),
  ('campaigns.view', 'View campaigns', 'View broadcasts', 'campaigns'),
  ('campaigns.create', 'Create campaigns', 'Create broadcasts', 'campaigns'),
  ('campaigns.manage', 'Manage campaigns', 'Edit, pause, or delete broadcasts', 'campaigns'),
  ('automations.view', 'View automations', 'View automation workflows', 'automations'),
  ('automations.create', 'Create automations', 'Create automation workflows', 'automations'),
  ('automations.manage', 'Manage automations', 'Edit or delete automations', 'automations'),
  ('reports.view', 'View reports', 'View dashboard reports', 'reports'),
  ('reports.export', 'Export reports', 'Export report data', 'reports'),
  ('team.view', 'View team', 'See teammates on the account', 'team')
ON CONFLICT (permission_key) DO NOTHING;

-- ------------------------------------------------------------
-- Per-member operator permission grants (account-scoped)
-- Admins/owners implicitly have all capabilities; this table
-- only stores grants for agent/viewer (operator) members.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.member_permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  permission_key TEXT NOT NULL REFERENCES public.permission_definitions(permission_key) ON DELETE CASCADE,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  granted_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  UNIQUE (account_id, user_id, permission_key)
);

CREATE INDEX IF NOT EXISTS idx_member_permissions_member
  ON public.member_permissions(account_id, user_id);

ALTER TABLE public.member_permissions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS member_permissions_select ON public.member_permissions;
CREATE POLICY member_permissions_select
  ON public.member_permissions FOR SELECT
  TO authenticated
  USING (
    auth.uid() = user_id
    OR public.is_account_member(account_id, 'admin')
  );

DROP POLICY IF EXISTS member_permissions_insert ON public.member_permissions;
CREATE POLICY member_permissions_insert
  ON public.member_permissions FOR INSERT
  TO authenticated
  WITH CHECK (public.is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS member_permissions_update ON public.member_permissions;
CREATE POLICY member_permissions_update
  ON public.member_permissions FOR UPDATE
  TO authenticated
  USING (public.is_account_member(account_id, 'admin'))
  WITH CHECK (public.is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS member_permissions_delete ON public.member_permissions;
CREATE POLICY member_permissions_delete
  ON public.member_permissions FOR DELETE
  TO authenticated
  USING (public.is_account_member(account_id, 'admin'));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.member_permissions TO authenticated;
GRANT ALL ON public.member_permissions TO service_role;
GRANT SELECT ON public.permission_definitions TO authenticated, service_role;

-- ------------------------------------------------------------
-- Subscription plans + subscriptions
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.subscription_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  monthly_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
  annual_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
  trial_days INTEGER NOT NULL DEFAULT 0 CHECK (trial_days >= 0),
  limits JSONB NOT NULL DEFAULT '{}'::jsonb,
  features JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  plan_id UUID NOT NULL REFERENCES public.subscription_plans(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'trialing'
    CHECK (status IN ('trialing', 'active', 'past_due', 'suspended', 'cancelled', 'expired')),
  billing_cycle TEXT NOT NULL DEFAULT 'monthly'
    CHECK (billing_cycle IN ('monthly', 'annual')),
  trial_start TIMESTAMPTZ,
  trial_end TIMESTAMPTZ,
  current_period_start TIMESTAMPTZ,
  current_period_end TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (account_id)
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_status ON public.subscriptions(status);
CREATE INDEX IF NOT EXISTS idx_subscriptions_plan ON public.subscriptions(plan_id);

ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

-- Tenants may read active plan catalogue and their own subscription.
DROP POLICY IF EXISTS subscription_plans_select ON public.subscription_plans;
CREATE POLICY subscription_plans_select
  ON public.subscription_plans FOR SELECT
  TO authenticated
  USING (is_active = true);

DROP POLICY IF EXISTS subscriptions_select ON public.subscriptions;
CREATE POLICY subscriptions_select
  ON public.subscriptions FOR SELECT
  TO authenticated
  USING (public.is_account_member(account_id));

-- Mutations go through service-role Super Admin APIs only.
GRANT SELECT ON public.subscription_plans TO authenticated;
GRANT SELECT ON public.subscriptions TO authenticated;
GRANT ALL ON public.subscription_plans TO service_role;
GRANT ALL ON public.subscriptions TO service_role;

-- Default plans (safe placeholders — prices are editable by Super Admin)
INSERT INTO public.subscription_plans (name, description, monthly_price, annual_price, trial_days, limits, features)
SELECT v.name, v.description, v.monthly_price, v.annual_price, v.trial_days, v.limits::jsonb, v.features::jsonb
FROM (VALUES
  (
    'Starter',
    'For small teams getting started with WhatsApp CRM',
    0::numeric, 0::numeric, 14,
    '{"operators":3,"whatsapp_accounts":1,"contacts":1000,"monthly_messages":2000,"campaigns":5,"automations":5,"storage_mb":500}',
    '{"inbox":true,"pipelines":true,"broadcasts":true,"automations":false,"ai":false}'
  ),
  (
    'Professional',
    'For growing teams that need automations and higher limits',
    0::numeric, 0::numeric, 14,
    '{"operators":10,"whatsapp_accounts":3,"contacts":10000,"monthly_messages":20000,"campaigns":50,"automations":50,"storage_mb":5000}',
    '{"inbox":true,"pipelines":true,"broadcasts":true,"automations":true,"ai":true}'
  ),
  (
    'Enterprise',
    'For larger organisations with custom needs',
    0::numeric, 0::numeric, 30,
    '{"operators":100,"whatsapp_accounts":20,"contacts":100000,"monthly_messages":200000,"campaigns":500,"automations":500,"storage_mb":50000}',
    '{"inbox":true,"pipelines":true,"broadcasts":true,"automations":true,"ai":true,"priority_support":true}'
  )
) AS v(name, description, monthly_price, annual_price, trial_days, limits, features)
WHERE NOT EXISTS (
  SELECT 1 FROM public.subscription_plans sp WHERE sp.name = v.name
);

-- ------------------------------------------------------------
-- Usage records (period snapshots / counters)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.usage_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  metric TEXT NOT NULL,
  quantity NUMERIC(18, 2) NOT NULL DEFAULT 0,
  period_start TIMESTAMPTZ NOT NULL,
  period_end TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (account_id, metric, period_start, period_end)
);

CREATE INDEX IF NOT EXISTS idx_usage_records_account_period
  ON public.usage_records(account_id, period_start DESC);

ALTER TABLE public.usage_records ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS usage_records_select ON public.usage_records;
CREATE POLICY usage_records_select
  ON public.usage_records FOR SELECT
  TO authenticated
  USING (public.is_account_member(account_id, 'admin'));

GRANT SELECT ON public.usage_records TO authenticated;
GRANT ALL ON public.usage_records TO service_role;

-- ------------------------------------------------------------
-- Platform audit logs (service-role write; no tenant SELECT)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_account_id UUID REFERENCES public.accounts(id) ON DELETE SET NULL,
  target_account_id UUID REFERENCES public.accounts(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  resource_type TEXT,
  resource_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_target ON public.audit_logs(target_account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON public.audit_logs(actor_user_id, created_at DESC);

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
-- No policies for authenticated — only service_role (Super Admin APIs) can read/write.
GRANT ALL ON public.audit_logs TO service_role;

-- updated_at triggers
DROP TRIGGER IF EXISTS set_updated_at ON public.subscription_plans;
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.subscription_plans
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS set_updated_at ON public.subscriptions;
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
