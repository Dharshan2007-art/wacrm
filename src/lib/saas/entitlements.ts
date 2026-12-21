/**
 * Subscription entitlements + usage checks (server-side).
 */

import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type PlanLimits = {
  operators: number;
  whatsapp_accounts: number;
  contacts: number;
  monthly_messages: number;
  campaigns: number;
  automations: number;
  storage_mb: number;
};

export type PlanFeatures = Record<string, boolean>;

export type AccountEntitlements = {
  accountId: string;
  accountStatus: "active" | "suspended" | string;
  subscriptionStatus: string | null;
  planId: string | null;
  planName: string | null;
  limits: PlanLimits;
  features: PlanFeatures;
  billingCycle: string | null;
  trialEnd: string | null;
  currentPeriodEnd: string | null;
};

export type AccountUsage = {
  operators: number;
  whatsapp_accounts: number;
  contacts: number;
  monthly_messages: number;
  campaigns: number;
  automations: number;
  storage_mb: number;
};

const UNLIMITED = Number.MAX_SAFE_INTEGER;

const DEFAULT_LIMITS: PlanLimits = {
  operators: UNLIMITED,
  whatsapp_accounts: UNLIMITED,
  contacts: UNLIMITED,
  monthly_messages: UNLIMITED,
  campaigns: UNLIMITED,
  automations: UNLIMITED,
  storage_mb: UNLIMITED,
};

function parseLimits(raw: unknown): PlanLimits {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const num = (key: keyof PlanLimits, fallback: number) => {
    const v = obj[key];
    if (typeof v === "number" && Number.isFinite(v) && (v >= 0 || v === -1)) return v;
    return fallback;
  };
  return {
    operators: num("operators", DEFAULT_LIMITS.operators),
    whatsapp_accounts: num("whatsapp_accounts", DEFAULT_LIMITS.whatsapp_accounts),
    contacts: num("contacts", DEFAULT_LIMITS.contacts),
    monthly_messages: num("monthly_messages", DEFAULT_LIMITS.monthly_messages),
    campaigns: num("campaigns", DEFAULT_LIMITS.campaigns),
    automations: num("automations", DEFAULT_LIMITS.automations),
    storage_mb: num("storage_mb", DEFAULT_LIMITS.storage_mb),
  };
}

function parseFeatures(raw: unknown): PlanFeatures {
  if (!raw || typeof raw !== "object") return {};
  const out: PlanFeatures = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === "boolean") out[k] = v;
  }
  return out;
}

function monthWindow(now = new Date()): { start: Date; end: Date } {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return { start, end };
}

export async function getAccountEntitlements(
  accountId: string,
): Promise<AccountEntitlements> {
  const admin = createAdminClient();

  const [{ data: account }, { data: sub }] = await Promise.all([
    admin.from("accounts").select("id, status").eq("id", accountId).maybeSingle(),
    admin
      .from("subscriptions")
      .select(
        "id, status, billing_cycle, trial_end, current_period_end, plan_id, subscription_plans(id, name, limits, features)",
      )
      .eq("account_id", accountId)
      .maybeSingle(),
  ]);

  const planRaw = sub?.subscription_plans;
  const plan = Array.isArray(planRaw) ? planRaw[0] : planRaw;

  return {
    accountId,
    accountStatus: (account?.status as string) ?? "active",
    subscriptionStatus: (sub?.status as string) ?? null,
    planId: (plan?.id as string) ?? (sub?.plan_id as string) ?? null,
    planName: (plan?.name as string) ?? null,
    limits: plan ? parseLimits(plan.limits) : { ...DEFAULT_LIMITS },
    features: plan ? parseFeatures(plan.features) : {},
    billingCycle: (sub?.billing_cycle as string) ?? null,
    trialEnd: (sub?.trial_end as string) ?? null,
    currentPeriodEnd: (sub?.current_period_end as string) ?? null,
  };
}

export async function getAccountUsage(accountId: string): Promise<AccountUsage> {
  const admin = createAdminClient();
  const { start, end } = monthWindow();

  const [
    operatorsRes,
    waRes,
    contactsRes,
    messagesRes,
    campaignsRes,
    automationsRes,
  ] = await Promise.all([
    admin
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("account_id", accountId)
      .in("account_role", ["agent", "viewer"])
      .neq("is_active", false),
    admin
      .from("whatsapp_config")
      .select("id", { count: "exact", head: true })
      .eq("account_id", accountId),
    admin
      .from("contacts")
      .select("id", { count: "exact", head: true })
      .eq("account_id", accountId),
    admin
      .from("messages")
      .select("id, conversations!inner(account_id)", { count: "exact", head: true })
      .eq("conversations.account_id", accountId)
      .in("sender_type", ["agent", "bot"])
      .gte("created_at", start.toISOString())
      .lt("created_at", end.toISOString()),
    admin
      .from("broadcasts")
      .select("id", { count: "exact", head: true })
      .eq("account_id", accountId),
    admin
      .from("automations")
      .select("id", { count: "exact", head: true })
      .eq("account_id", accountId),
  ]);

  return {
    operators: operatorsRes.count ?? 0,
    whatsapp_accounts: waRes.count ?? 0,
    contacts: contactsRes.count ?? 0,
    monthly_messages: messagesRes.count ?? 0,
    campaigns: campaignsRes.count ?? 0,
    automations: automationsRes.count ?? 0,
    storage_mb: 0,
  };
}

export type LimitCheckResult =
  | { allowed: true }
  | { allowed: false; reason: string; metric: keyof PlanLimits; limit: number; usage: number };

function blockedByAccountOrSub(ent: AccountEntitlements): LimitCheckResult | null {
  if (ent.accountStatus === "suspended") {
    return {
      allowed: false,
      reason: "This business is suspended. Contact the platform administrator.",
      metric: "operators",
      limit: 0,
      usage: 0,
    };
  }
  if (ent.subscriptionStatus === "suspended" || ent.subscriptionStatus === "cancelled" || ent.subscriptionStatus === "expired") {
    return {
      allowed: false,
      reason: `Subscription is ${ent.subscriptionStatus}. Upgrade or reactivate to continue.`,
      metric: "operators",
      limit: 0,
      usage: 0,
    };
  }
  return null;
}

async function checkMetric(
  accountId: string,
  metric: keyof PlanLimits,
  label: string,
): Promise<LimitCheckResult> {
  try {
    const [ent, usage] = await Promise.all([
      getAccountEntitlements(accountId),
      getAccountUsage(accountId),
    ]);
    const blocked = blockedByAccountOrSub(ent);
    if (blocked) return blocked;

    // No assigned plan → do not invent limits (preserve pre-SaaS behaviour).
    if (!ent.planId) return { allowed: true };

    const limit = ent.limits[metric];
    const current = usage[metric];
    if (limit === -1 || limit >= Number.MAX_SAFE_INTEGER) {
      return { allowed: true };
    }
    if (current >= limit) {
      return {
        allowed: false,
        reason: `${label} limit reached (${current}/${limit}). Upgrade your plan to continue.`,
        metric,
        limit,
        usage: current,
      };
    }
    return { allowed: true };
  } catch (err) {
    // Migration 071 not applied yet, or admin client misconfigured in tests —
    // fail open so existing CRM flows keep working.
    console.warn("[entitlements] check failed open:", err);
    return { allowed: true };
  }
}

export async function canAddOperator(accountId: string): Promise<LimitCheckResult> {
  return checkMetric(accountId, "operators", "Operator");
}

export async function canAddWhatsAppAccount(accountId: string): Promise<LimitCheckResult> {
  return checkMetric(accountId, "whatsapp_accounts", "WhatsApp account");
}

export async function canCreateCampaign(accountId: string): Promise<LimitCheckResult> {
  return checkMetric(accountId, "campaigns", "Campaign");
}

export async function canCreateAutomation(accountId: string): Promise<LimitCheckResult> {
  return checkMetric(accountId, "automations", "Automation");
}

export async function canCreateContact(accountId: string): Promise<LimitCheckResult> {
  return checkMetric(accountId, "contacts", "Contact");
}

export async function canSendMessage(accountId: string): Promise<LimitCheckResult> {
  return checkMetric(accountId, "monthly_messages", "Monthly message");
}

export async function canUseFeature(
  accountId: string,
  featureKey: string,
): Promise<{ allowed: boolean; reason?: string }> {
  const ent = await getAccountEntitlements(accountId);
  const blocked = blockedByAccountOrSub(ent);
  if (blocked && !blocked.allowed) {
    return { allowed: false, reason: blocked.reason };
  }
  if (Object.keys(ent.features).length === 0) return { allowed: true };
  if (ent.features[featureKey] === false) {
    return { allowed: false, reason: `Feature "${featureKey}" is not included in your plan.` };
  }
  return { allowed: true };
}

/** Soft check using user-scoped client when admin client is unnecessary. */
export async function getOwnSubscriptionSummary(accountId: string) {
  const supabase = await createClient();
  const { data: sub } = await supabase
    .from("subscriptions")
    .select(
      "id, status, billing_cycle, trial_start, trial_end, current_period_start, current_period_end, plan_id, subscription_plans(id, name, description, monthly_price, annual_price, limits, features)",
    )
    .eq("account_id", accountId)
    .maybeSingle();
  return sub;
}
