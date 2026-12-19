-- Credential ciphertext stays on the server. Authenticated browser
-- sessions can still read non-secret WhatsApp settings for their own
-- account through RLS, but not the encrypted token columns.
--
-- Safe to re-run. Does not drop tables or rewrite existing rows.
-- Apply in the Supabase SQL Editor after deploying the matching
-- server reads, which load these columns with the service role.

REVOKE SELECT (access_token, verify_token, app_secret_binding)
  ON TABLE public.whatsapp_config
  FROM anon, authenticated;
