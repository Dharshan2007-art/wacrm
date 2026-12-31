# External Cron Setup for WACRM on Vercel Hobby (`cron-job.org`)

## Why Vercel Cron Was Removed

Vercel **Hobby** plans only allow cron jobs that run **once per day** or less frequently.  
Because `vercel.json` previously contained a 5-minute schedule (`*/5 * * * *`) for `/api/whatsapp/broadcast/cron`, Vercel rejected production deployments on Hobby.

Removing the `crons` entry from `vercel.json` unblocks Vercel Hobby deployments while keeping `/api/whatsapp/broadcast/cron` intact for an external scheduler.

> **Important:** Removing the Vercel cron entry alone does **not** run scheduled campaigns automatically. You must configure an external scheduler (such as **cron-job.org**) to call `/api/whatsapp/broadcast/cron` every 5 minutes.

---

## Step 1 — Configure `CRON_SECRET` in Vercel

1. Open **Vercel Dashboard → `wacrm-glvr` → Settings → Environment Variables**.
2. Add a strong random secret (for example generated via `openssl rand -hex 32`) for **Production**:
   - **Name:** `CRON_SECRET`
   - **Value:** `<your-generated-random-secret>`
3. Redeploy `wacrm-glvr` (or push to `master`) so the Production runtime picks up `CRON_SECRET`.

*(Never commit `CRON_SECRET` to Git or place it in `NEXT_PUBLIC_*` variables.)*

---

## Step 2 — Create a Free `cron-job.org` Account & Job

1. Sign up or log in at [https://cron-job.org](https://cron-job.org).
2. Click **Create Cronjob**.
3. Configure the general settings:
   - **Title:** `WACRM Broadcast Queue Drain`
   - **URL:** `https://wacrm-glvr.vercel.app/api/whatsapp/broadcast/cron`
   - **Execution schedule:** **Every 5 minutes** (`*/5 * * * *`)
   - **Request method:** `GET`
4. Open the **Advanced** tab and add the authentication header:
   - **Header Key:** `Authorization`
   - **Header Value:** `Bearer <your-CRON_SECRET-value>`
   *(Alternatively, you may use `x-cron-secret: <your-CRON_SECRET-value>`.)*
5. Set **Request timeout** to `30` seconds (or higher if supported) and click **Create**.

---

## Step 3 — Test & Verify

### Manual `curl` test

```bash
curl -i \
  -H "Authorization: Bearer <your-CRON_SECRET-value>" \
  https://wacrm-glvr.vercel.app/api/whatsapp/broadcast/cron
```

Expected response (`200 OK`):

```json
{ "ok": true, "candidates": 0, "processed": 0 }
```

Calling the endpoint without the header or with an invalid token must return:

```json
{ "error": "Unauthorized" }
```

with HTTP status `401`.

---

## Step 4 — Check Vercel Runtime Logs & Troubleshoot

1. Open **Vercel Dashboard → `wacrm-glvr` → Logs** and filter by `/api/whatsapp/broadcast/cron`.
2. **Troubleshooting:**
   - **`401 Unauthorized`:** `CRON_SECRET` is missing in Vercel Production env vars, the app was not redeployed after adding it, or the `Authorization: Bearer ...` header in `cron-job.org` has a typo/extra whitespace.
   - **`500` / database error:** Confirm `SUPABASE_SERVICE_ROLE_KEY` and `NEXT_PUBLIC_SUPABASE_URL` are set in `wacrm-glvr` Production env vars and migrations `076`, `077`, and `078` are applied.
   - **Duplicate sends concern:** `/api/whatsapp/broadcast/cron` uses atomic `claimBroadcastDelivery` locks (`delivery_locked_at`) so overlapping runs never double-send the same campaign.
