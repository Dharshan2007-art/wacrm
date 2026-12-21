-- ============================================================
-- 076_saas_policies_and_access_rules.sql
-- Additive, idempotent migration for:
--   1. profiles.mobile_number & profiles.location
--   2. Exact Feature Permission definitions
--   3. Persistent permission_policies table (Policy Summary)
--   4. Historical subscription_access_rules table (Active & Removed)
-- Preserves all existing records and RLS protections.
-- ============================================================

-- 1. Optional user metadata columns on profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS mobile_number TEXT,
  ADD COLUMN IF NOT EXISTS location TEXT;

-- 2. Extend permission_definitions with exact feature-category actions
INSERT INTO public.permission_definitions (permission_key, name, description, category) VALUES
  ('dashboard.view', 'View dashboard', 'View main workspace dashboard', 'dashboard'),
  ('dashboard.advanced', 'Advanced dashboard', 'View advanced analytics and KPIs', 'dashboard'),
  ('contacts.import', 'Import contacts', 'Bulk import contacts from CSV', 'contacts'),
  ('conversations.reply', 'Reply to conversations', 'Send replies in conversations', 'conversations'),
  ('campaigns.edit', 'Edit broadcasts', 'Modify broadcast campaigns', 'campaigns'),
  ('campaigns.delete', 'Delete broadcasts', 'Remove broadcast campaigns', 'campaigns'),
  ('campaigns.send', 'Send broadcasts', 'Launch and send broadcast campaigns', 'campaigns'),
  ('automations.edit', 'Edit automations', 'Modify automation rules', 'automations'),
  ('automations.delete', 'Delete automations', 'Remove automation rules', 'automations'),
  ('automations.execute', 'Execute automations', 'Run and trigger automations', 'automations'),
  ('flows.view', 'View flows', 'View conversation flows', 'flows'),
  ('flows.create', 'Create flows', 'Create conversation flows', 'flows'),
  ('flows.edit', 'Edit flows', 'Modify conversation flows', 'flows'),
  ('flows.delete', 'Delete flows', 'Remove conversation flows', 'flows'),
  ('flows.publish', 'Publish flows', 'Activate and publish flows', 'flows'),
  ('ai.view', 'View AI Agents', 'View AI assistant and knowledge base', 'ai'),
  ('ai.manage', 'Manage AI Agents', 'Configure AI providers, behaviour, and knowledge', 'ai'),
  ('ai.execute', 'Execute AI Agents', 'Run AI drafts, playground, and auto-replies', 'ai'),
  ('templates.view', 'View templates', 'View WhatsApp message templates', 'templates'),
  ('templates.create', 'Create templates', 'Create WhatsApp message templates', 'templates'),
  ('templates.edit', 'Edit templates', 'Edit WhatsApp message templates', 'templates'),
  ('templates.delete', 'Delete templates', 'Delete WhatsApp message templates', 'templates'),
  ('templates.submit', 'Submit templates', 'Submit templates for Meta approval', 'templates'),
  ('settings.view', 'View settings', 'View workspace settings', 'settings'),
  ('settings.edit', 'Edit settings', 'Update workspace settings', 'settings')
ON CONFLICT (permission_key) DO NOTHING;

-- 3. Persistent Permission Policies (powers Policy Summary)
CREATE TABLE IF NOT EXISTS public.permission_policies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('admin', 'operator', 'agent', 'viewer')),
  permissions TEXT[] NOT NULL DEFAULT '{}'::text[],
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (account_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_permission_policies_account
  ON public.permission_policies(account_id, status);
CREATE INDEX IF NOT EXISTS idx_permission_policies_user
  ON public.permission_policies(user_id);

ALTER TABLE public.permission_policies ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS permission_policies_select ON public.permission_policies;
CREATE POLICY permission_policies_select
  ON public.permission_policies FOR SELECT
  TO authenticated
  USING (
    auth.uid() = user_id
    OR public.is_account_member(account_id, 'admin')
  );

DROP POLICY IF EXISTS permission_policies_write ON public.permission_policies;
CREATE POLICY permission_policies_write
  ON public.permission_policies FOR ALL
  TO authenticated
  USING (public.is_account_member(account_id, 'admin'))
  WITH CHECK (public.is_account_member(account_id, 'admin'));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.permission_policies TO authenticated;
GRANT ALL ON public.permission_policies TO service_role;

-- 4. Subscription Access Scheduling Rules (Active & Removed history)
CREATE TABLE IF NOT EXISTS public.subscription_access_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id UUID REFERENCES public.subscriptions(id) ON DELETE CASCADE,
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  start_date DATE NOT NULL,
  start_time TIME NOT NULL,
  end_date DATE NOT NULL,
  end_time TIME NOT NULL,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  quick_range TEXT NOT NULL DEFAULT 'custom',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled', 'expired')),
  cancelled_at TIMESTAMPTZ,
  cancelled_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT subscription_access_rules_window_check CHECK (ends_at > starts_at)
);

CREATE INDEX IF NOT EXISTS idx_subscription_access_rules_account_status
  ON public.subscription_access_rules(account_id, status, starts_at, ends_at);

ALTER TABLE public.subscription_access_rules ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS subscription_access_rules_select ON public.subscription_access_rules;
CREATE POLICY subscription_access_rules_select
  ON public.subscription_access_rules FOR SELECT
  TO authenticated
  USING (public.is_account_member(account_id, 'admin'));

GRANT SELECT ON public.subscription_access_rules TO authenticated;
GRANT ALL ON public.subscription_access_rules TO service_role;
