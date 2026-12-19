# WACRM Super Admin configuration

## Roles (exactly three)

| SaaS role | How it is determined |
|-----------|----------------------|
| **Super Admin** | Authenticated user id equals `WACRM_SUPER_ADMIN_USER_ID` (server env only) |
| **Admin** | `profiles.account_role` is `owner` or `admin` |
| **Operator** | `profiles.account_role` is `agent` or `viewer`, plus `member_permissions` |

Tenant Admins cannot become Super Admin by editing a profile field.

## Set the Super Admin UUID

1. Sign in as the platform owner and open `/super-admin`.
2. If the env var is missing, the app shows a setup screen with a copyable line for **your** Auth UID.
3. Paste that line into `.env.local` (do not commit secrets):

```bash
WACRM_SUPER_ADMIN_USER_ID=<your-supabase-auth-uuid>
```

4. Restart the Next.js server (`npm run dev` or your process manager).
5. Open `/super-admin` again while signed in as the same user.

Alternatively: Supabase → **Authentication** → **Users** → copy User UID.

- Missing/invalid env: `/super-admin` shows setup instructions; `/api/super-admin/*` stays fail-closed.
- Configured but wrong user: redirected to `/dashboard`.

## Apply database migration 071

Additive only — does not drop or truncate data.

**Preferred:** paste the contents of `supabase/migrations/071_saas_platform_core.sql` into the Supabase SQL Editor and run it once.

Do **not** run `supabase db push` blindly against a live project whose history may diverge.

## Suspension behaviour

- Setting `accounts.status = 'suspended'` blocks normal business API operations for that tenant.
- Auth users are **not** deleted.
- Contacts, conversations, and messages are preserved.
