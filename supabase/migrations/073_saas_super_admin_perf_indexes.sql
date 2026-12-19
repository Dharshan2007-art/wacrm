-- ============================================================
-- 073_saas_super_admin_perf_indexes.sql
-- Additive indexes for Super Admin list/filter performance.
-- Idempotent. Does NOT drop/truncate data or weaken RLS.
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_accounts_status_created
  ON public.accounts (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_accounts_name_ilike
  ON public.accounts (name);

CREATE INDEX IF NOT EXISTS idx_profiles_account_role_created
  ON public.profiles (account_role, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_profiles_is_active
  ON public.profiles (is_active)
  WHERE is_active IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_audit_logs_action_created
  ON public.audit_logs (action, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_target_account_created
  ON public.audit_logs (target_account_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_subscriptions_plan_id
  ON public.subscriptions (plan_id);

CREATE INDEX IF NOT EXISTS idx_subscriptions_status
  ON public.subscriptions (status);
