/**
 * Local-only helper: if WACRM_SUPER_ADMIN_USER_ID is missing and the
 * Supabase project has exactly ONE auth user, write that user's id into
 * .env.local. Never prints the UUID. Never overwrites an existing value.
 *
 * Usage: node scripts/link-super-admin-local.mjs
 */
import fs from "node:fs";
import path from "node:path";

const envPath = path.resolve(".env.local");
if (!fs.existsSync(envPath)) {
  console.error("FAIL: .env.local not found");
  process.exit(1);
}

function parseEnv(text) {
  const out = {};
  for (const line of text.split(/\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    let key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

const raw = fs.readFileSync(envPath, "utf8");
const env = parseEnv(raw);

if (env.WACRM_SUPER_ADMIN_USER_ID?.trim()) {
  console.log("SKIP: WACRM_SUPER_ADMIN_USER_ID already set");
  process.exit(0);
}

const url = env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) {
  console.error("FAIL: need NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local");
  process.exit(1);
}

const res = await fetch(`${url.replace(/\/$/, "")}/auth/v1/admin/users?page=1&per_page=3`, {
  headers: {
    Authorization: `Bearer ${serviceKey}`,
    apikey: serviceKey,
  },
});

if (!res.ok) {
  console.error(`FAIL: auth admin users lookup returned ${res.status}`);
  process.exit(1);
}

const body = await res.json();
const users = body.users ?? body;
if (!Array.isArray(users)) {
  console.error("FAIL: unexpected auth admin response shape");
  process.exit(1);
}

if (users.length === 0) {
  console.error("FAIL: no auth users found — sign up once, then re-run");
  process.exit(1);
}

if (users.length !== 1) {
  console.error(
    `FAIL: found ${users.length} auth users — set WACRM_SUPER_ADMIN_USER_ID manually to your Auth UID (Supabase → Authentication → Users)`,
  );
  process.exit(1);
}

const uid = users[0]?.id;
const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
if (!uid || !uuid.test(uid)) {
  console.error("FAIL: sole auth user has no valid id");
  process.exit(1);
}

const addition = `\n# Platform Super Admin (server-only — never NEXT_PUBLIC_)\nWACRM_SUPER_ADMIN_USER_ID=${uid}\n`;
fs.appendFileSync(envPath, addition, "utf8");
console.log("OK: wrote WACRM_SUPER_ADMIN_USER_ID for the sole auth user");
console.log("ACTION: restart npm run dev");
