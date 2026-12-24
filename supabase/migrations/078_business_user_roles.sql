-- ============================================================
-- 078_business_user_roles.sql
-- Additive, idempotent migration supporting the 6 business user roles:
--   admin, user1, user2, user3, user4, user5
-- Preserves profiles.account_role (account_role_enum) for all existing
-- Supabase RLS policies and is_account_member() functions.
-- ============================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS business_role TEXT;

-- Backfill existing profiles safely without overwriting explicit values
UPDATE public.profiles
SET business_role = CASE
  WHEN account_role IN ('owner', 'admin') THEN 'admin'
  ELSE 'user1'
END
WHERE business_role IS NULL;

ALTER TABLE public.profiles
  ALTER COLUMN business_role SET DEFAULT 'user1';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'profiles_business_role_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_business_role_check
      CHECK (business_role IN ('admin', 'user1', 'user2', 'user3', 'user4', 'user5'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_profiles_business_role
  ON public.profiles(account_id, business_role);

-- Allow all 6 business roles in permission_policies.role
DO $$
DECLARE
  v_conname TEXT;
BEGIN
  SELECT conname INTO v_conname
  FROM pg_constraint
  WHERE conrelid = 'public.permission_policies'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%role%';

  IF v_conname IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.permission_policies DROP CONSTRAINT %I', v_conname);
  END IF;

  ALTER TABLE public.permission_policies
    ADD CONSTRAINT permission_policies_role_check
    CHECK (role IN ('admin', 'user1', 'user2', 'user3', 'user4', 'user5', 'operator', 'agent', 'viewer'));
END $$;
