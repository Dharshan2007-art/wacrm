/**
 * Platform Super Admin — fail-closed identity check.
 * Authority comes ONLY from WACRM_SUPER_ADMIN_USER_ID (server env).
 * Never trust client-supplied roles or profile fields.
 */

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type SuperAdminConfig =
  | { configured: true; userId: string }
  | { configured: false; reason: "missing" | "invalid" };

/** Normalize raw env values (quotes, BOM, surrounding whitespace). */
export function normalizeSuperAdminEnvValue(
  raw: string | null | undefined,
): string {
  if (!raw) return "";
  let value = raw.replace(/^\uFEFF/, "").trim();
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1).trim();
  }
  return value;
}

export function getSuperAdminConfig(): SuperAdminConfig {
  const raw = normalizeSuperAdminEnvValue(
    process.env.WACRM_SUPER_ADMIN_USER_ID,
  );
  if (!raw) return { configured: false, reason: "missing" };
  if (!UUID_RE.test(raw)) return { configured: false, reason: "invalid" };
  return { configured: true, userId: raw.toLowerCase() };
}

/** True only when env is a valid UUID and equals the authenticated user id. */
export function isSuperAdminUserId(userId: string | null | undefined): boolean {
  if (!userId) return false;
  const config = getSuperAdminConfig();
  if (!config.configured) return false;
  // Auth UUIDs are case-insensitive; normalize both sides.
  return config.userId === userId.trim().toLowerCase();
}

export function assertSuperAdminConfigured(): string {
  const config = getSuperAdminConfig();
  if (!config.configured) {
    throw new Error(
      config.reason === "invalid"
        ? "WACRM_SUPER_ADMIN_USER_ID is invalid (expected a Supabase Auth UUID)."
        : "WACRM_SUPER_ADMIN_USER_ID is not configured. Set it to the platform owner's Auth UUID and restart the server.",
    );
  }
  return config.userId;
}
