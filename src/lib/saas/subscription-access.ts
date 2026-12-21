import type { SupabaseClient } from "@supabase/supabase-js";
import { ForbiddenError } from "@/lib/auth/account";
import type { PermissionKey } from "./permissions";

export interface UserSlotStats {
  maxUsers: number | null;
  occupiedSlots: number;
  availableSlots: number | null;
  hasSlotAvailable: boolean;
  subscriptionStatus: string | null;
  planName: string | null;
}

/**
 * Maps a permission key to the corresponding feature toggle key in
 * `subscription_plans.features` JSONB.
 */
export function permissionToPlanFeature(permission: PermissionKey): string | null {
  const prefix = permission.split(".")[0];
  switch (prefix) {
    case "dashboard":
    case "reports":
      return "reports";
    case "contacts":
      return "contacts";
    case "conversations":
    case "messages":
      return "inbox";
    case "campaigns":
      return "broadcasts";
    case "automations":
      return "automations";
    case "flows":
      return "flows";
    case "ai":
      return "ai_agents";
    case "templates":
      return "templates";
    case "settings":
    case "team":
      return null;
    default:
      return null;
  }
}

/**
 * Computes occupied vs. maximum user slots for a business/tenant.
 * Only active members (`is_active = true`) occupy a user slot.
 */
export async function getBusinessUserSlotStats(
  admin: SupabaseClient,
  accountId: string,
): Promise<UserSlotStats> {
  const [{ count: activeCount }, { data: sub }] = await Promise.all([
    admin
      .from("profiles")
      .select("user_id", { count: "exact", head: true })
      .eq("account_id", accountId)
      .eq("is_active", true),
    admin
      .from("subscriptions")
      .select("status, subscription_plans(name, limits)")
      .eq("account_id", accountId)
      .maybeSingle(),
  ]);

  const occupiedSlots = activeCount ?? 0;
  const rawPlan = sub?.subscription_plans as unknown;
  const planObj = (Array.isArray(rawPlan) ? rawPlan[0] : rawPlan) as
    | { name?: string; limits?: Record<string, unknown> }
    | null
    | undefined;
  const limits = (planObj?.limits ?? {}) as Record<string, unknown>;
  const rawMax = limits.max_users ?? limits.max_agents ?? limits.users;
  const maxUsers =
    typeof rawMax === "number" && Number.isFinite(rawMax) && rawMax > 0
      ? rawMax
      : null;

  const availableSlots =
    maxUsers !== null ? Math.max(0, maxUsers - occupiedSlots) : null;

  return {
    maxUsers,
    occupiedSlots,
    availableSlots,
    hasSlotAvailable: maxUsers === null ? true : occupiedSlots < maxUsers,
    subscriptionStatus: (sub?.status as string | undefined) ?? null,
    planName: planObj?.name ?? null,
  };
}

/**
 * Enforces subscription status, scheduled access rules, and plan feature
 * entitlements on the backend. Super Admin bypasses tenant subscription gates.
 */
export async function enforceSubscriptionEntitlement(
  supabase: SupabaseClient,
  accountId: string,
  permission: PermissionKey,
  isSuperAdmin: boolean,
): Promise<void> {
  if (isSuperAdmin) return;

  const { data: sub, error: subErr } = await supabase
    .from("subscriptions")
    .select("status, current_period_end, trial_end, subscription_plans(features)")
    .eq("account_id", accountId)
    .maybeSingle();

  // If no subscription table/row exists yet on legacy accounts, don't break existing workspaces
  if (subErr || !sub) return;

  const status = String(sub.status ?? "");
  if (status === "suspended" || status === "cancelled" || status === "expired") {
    throw new ForbiddenError(
      `Business subscription is ${status}. Contact the platform administrator.`,
    );
  }

  // An access scheduling rule must never override an expired subscription period
  const periodEndRaw =
    status === "trialing" ? (sub.trial_end ?? sub.current_period_end) : sub.current_period_end;
  if (typeof periodEndRaw === "string" && periodEndRaw) {
    const periodEndMs = new Date(periodEndRaw).getTime();
    if (Number.isFinite(periodEndMs) && periodEndMs < Date.now()) {
      throw new ForbiddenError(
        "Business subscription has expired. Renew the subscription to restore access.",
      );
    }
  }

  // Enforce scheduled access rules if active rules are configured for this tenant
  const { data: activeRules, error: rulesErr } = await supabase
    .from("subscription_access_rules")
    .select("starts_at, ends_at")
    .eq("account_id", accountId)
    .eq("status", "active");

  if (!rulesErr && Array.isArray(activeRules) && activeRules.length > 0) {
    const nowMs = Date.now();
    const withinWindow = activeRules.some((rule) => {
      const startMs = new Date(rule.starts_at).getTime();
      const endMs = new Date(rule.ends_at).getTime();
      return (
        Number.isFinite(startMs) &&
        Number.isFinite(endMs) &&
        nowMs >= startMs &&
        nowMs <= endMs
      );
    });
    if (!withinWindow) {
      throw new ForbiddenError(
        "Access is outside the scheduled subscription access window.",
      );
    }
  }

  // Enforce plan-level feature availability (intersection of subscription & user permission)
  const featureKey = permissionToPlanFeature(permission);
  if (featureKey) {
    const rawPlan = sub.subscription_plans as unknown;
    const planObj = (Array.isArray(rawPlan) ? rawPlan[0] : rawPlan) as
      | { features?: Record<string, unknown> }
      | null
      | undefined;
    const features = (planObj?.features ?? {}) as Record<string, unknown>;
    if (features[featureKey] === false) {
      throw new ForbiddenError(
        `Your current subscription plan does not include ${featureKey}.`,
      );
    }
  }
}
