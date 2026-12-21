# Auth Emails & Resend Custom SMTP Guide

WACRM uses **Supabase Auth** for sign-up confirmation, password recovery, and admin-invited users, backed by **Resend Custom SMTP** in production.

> **Why Custom SMTP is required:** Supabase's built-in default mailer is capped at a very low project-wide rate (~2–4 emails/hour) and triggers `"email rate limit exceeded"` (`over_email_send_rate_limit`) during normal password-reset usage. Configuring Resend Custom SMTP removes that bottleneck.

---

## 1. Canonical Production URL & Vercel Configuration

- **Canonical public production URL:** `https://wacrm-glvr.vercel.app`
- **Do not use:** `https://wacrm-glvr-mddharshan05-6052.vercel.app` (team-scoped Vercel deployment alias that can trigger Vercel Deployment Protection login screens instead of opening `/auth/callback`).

In **Vercel → Project Settings → Environment Variables** (Production):
- Set `NEXT_PUBLIC_SITE_URL=https://wacrm-glvr.vercel.app`

In code, `src/lib/auth/email-config.ts` (`getCanonicalAuthOrigin` & `buildAuthCallbackRedirectUrl`) automatically canonicalizes the team-scoped alias to `https://wacrm-glvr.vercel.app`, ignores leftover `localhost` env values when served on a public domain, and rejects open-redirect targets via `safeNextPath`.

---

## 2. Resend Account, Domain Verification & API Key

1. Sign in to [Resend](https://resend.com/profile).
2. Go to **Domains → Add Domain** and enter your sending domain (e.g., `mail.yourdomain.com`).
3. Add the DNS records Resend provides at your DNS provider:
   - **SPF (`TXT` record)** — authorizes Resend to send on behalf of your domain.
   - **DKIM (`TXT` / `CNAME` records)** — cryptographically signs outbound emails.
   - **MX / Return-Path** (if shown by Resend for bounce handling).
4. Wait until Resend shows **Verified** for the domain.
5. Go to **API Keys → Create API Key**:
   - Name: `wacrm-supabase-smtp`
   - Permission: **Sending access** (scoped to your verified domain if desired)
   - Copy the `re_...` key immediately. **Never commit this key to Git or put it in `NEXT_PUBLIC_*` env vars.**

---

## 3. Supabase Custom SMTP Settings

In **Supabase Dashboard → Project Settings → Authentication → SMTP Settings**:

1. Enable **Custom SMTP**.
2. Enter the official Resend SMTP settings:
   - **Sender email:** your verified sender address (e.g. `no-reply@mail.yourdomain.com`)
   - **Sender name:** `WACRM`
   - **Host:** `smtp.resend.com`
   - **Port number:** `465` (SSL/TLS)
   - **Username:** `resend`
   - **Password:** `<your Resend API key>`
3. Save changes.

---

## 4. Supabase URL Configuration

In **Supabase Dashboard → Authentication → URL Configuration**:

1. **Site URL:** `https://wacrm-glvr.vercel.app`
2. **Redirect URLs:** add:
   ```text
   https://wacrm-glvr.vercel.app/**
   http://localhost:3000/**
   ```
   The `/**` wildcard is required so `/auth/callback?next=/reset-password` and `/auth/callback?next=/dashboard` are accepted.

---

## 5. WACRM Branded Email Templates

Responsive, device-independent (`token_hash`) HTML templates are stored in:
- `docs/email-templates/reset-password.html` (**Reset Password** — subject: `Reset your WACRM password`)
- `docs/email-templates/confirm-signup.html` (**Confirm Signup** — subject: `Confirm your WACRM email`)
- `docs/email-templates/invite-user.html` (**Invite User** — subject: `You're invited to WACRM`)

Copy each template's HTML into **Supabase Dashboard → Authentication → Email Templates**.
All templates use `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=...` so links work even if opened in a different browser/device from the one that requested them.

---

## 6. Architecture & Future Upgrades

- **Separation of concerns:** Auth emails go exclusively through Supabase Auth + Custom SMTP (`src/lib/auth/email-config.ts`, `/auth/callback`, `/reset-password`). WhatsApp Cloud API delivery (`src/lib/whatsapp/send-message.ts`) has zero dependency on Resend.
- **Upgrading Resend plan:** Upgrading from Resend Free (100 emails/day, 3,000/month) to Pro requires zero code changes — only updating your Resend plan in the Resend dashboard (or rotating the SMTP API key in Supabase).
- **Delivery states:** Client submission acceptance (`resetPasswordForEmail` / `signUp` returning no error) means Supabase accepted the request; actual inbox delivery/bounces are tracked in the Resend dashboard logs/webhooks.
