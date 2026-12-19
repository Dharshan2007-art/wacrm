import { createAdminClient } from "@/lib/supabase/admin";

export type PlatformSettingsKey =
  | "general"
  | "registration"
  | "subscription"
  | "usage"
  | "notifications"
  | "maintenance"
  | "billing";

export type PlatformSettingsMap = Record<PlatformSettingsKey, Record<string, unknown>>;

const DEFAULTS: PlatformSettingsMap = {
  general: {
    platform_name: "WACRM",
    default_locale: "en",
    timezone: "UTC",
  },
  registration: {
    enabled: true,
    default_trial_days: 14,
  },
  subscription: {
    default_billing_cycle: "monthly",
    grace_period_days: 3,
  },
  usage: {
    alert_threshold_percent: 80,
  },
  notifications: {
    announcements_enabled: true,
  },
  maintenance: {
    enabled: false,
    message: "",
  },
  billing: {
    provider: "none",
    status: "not_configured",
  },
};

export async function getAllPlatformSettings(): Promise<PlatformSettingsMap> {
  const admin = createAdminClient();
  const { data, error } = await admin.from("platform_settings").select("key, value");
  if (error) {
    // Migration 072 may not be applied yet — return safe defaults.
    console.warn("[platform-settings] load failed:", error.message);
    return structuredClone(DEFAULTS);
  }
  const out: PlatformSettingsMap = { ...DEFAULTS };
  for (const row of data ?? []) {
    const key = row.key as PlatformSettingsKey;
    if (key in DEFAULTS && row.value && typeof row.value === "object") {
      out[key] = {
        ...DEFAULTS[key],
        ...(row.value as Record<string, unknown>),
      };
    }
  }
  return out;
}

export async function updatePlatformSetting(
  key: PlatformSettingsKey,
  value: Record<string, unknown>,
  updatedBy: string,
): Promise<Record<string, unknown>> {
  const admin = createAdminClient();
  const merged = { ...DEFAULTS[key], ...value };
  const { data, error } = await admin
    .from("platform_settings")
    .upsert(
      {
        key,
        value: merged,
        updated_by: updatedBy,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "key" },
    )
    .select("value")
    .single();
  if (error) throw new Error(error.message);
  return (data?.value as Record<string, unknown>) ?? merged;
}
