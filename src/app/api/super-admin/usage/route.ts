import { NextResponse } from "next/server";

import { toErrorResponse } from "@/lib/auth/account";
import { requireSuperAdmin } from "@/lib/saas/authz";
import {
  getAccountEntitlements,
  getAccountUsage,
  type PlanLimits,
} from "@/lib/saas/entitlements";
import { resolveRange } from "@/lib/saas/metrics";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const FINITE = (n: number) =>
  Number.isFinite(n) && n > 0 && n < Number.MAX_SAFE_INTEGER;

function usagePct(used: number, limit: number): number {
  if (!FINITE(limit)) return 0;
  return Math.min(999, Math.round((used / limit) * 1000) / 10);
}

export async function GET(request: Request) {
  try {
    const { admin } = await requireSuperAdmin();
    const url = new URL(request.url);
    const accountId = url.searchParams.get("accountId")?.trim() ?? "";
    const q = url.searchParams.get("q")?.trim() ?? "";
    const page = Math.max(1, Number(url.searchParams.get("page") ?? "1") || 1);
    const pageSize = Math.min(
      100,
      Math.max(1, Number(url.searchParams.get("pageSize") ?? "25") || 25),
    );
    const range = (url.searchParams.get("range") ?? "30d") as
      | "7d"
      | "30d"
      | "90d"
      | "year";

    if (accountId) {
      if (!UUID_RE.test(accountId)) {
        return NextResponse.json({ error: "Invalid accountId" }, { status: 400 });
      }
      const [entitlements, usage] = await Promise.all([
        getAccountEntitlements(accountId),
        getAccountUsage(accountId),
      ]);
      return NextResponse.json({ accountId, entitlements, usage });
    }

    const { start, end } = resolveRange(range);
    const startIso = start.toISOString();
    const endIso = end.toISOString();
    const [
      businesses,
      activeBusinesses,
      suspendedBusinesses,
      users,
      activeOperators,
      activeSubscriptions,
      trialSubscriptions,
      pastDueSubscriptions,
      outbound,
      inbound,
      contacts,
      conversations,
      campaigns,
      automations,
    ] = await Promise.all([
      admin.from("accounts").select("id", { count: "exact", head: true }),
      admin
        .from("accounts")
        .select("id", { count: "exact", head: true })
        .eq("status", "active"),
      admin
        .from("accounts")
        .select("id", { count: "exact", head: true })
        .eq("status", "suspended"),
      admin.from("profiles").select("id", { count: "exact", head: true }),
      admin
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .in("account_role", ["agent", "viewer"]),
      admin
        .from("subscriptions")
        .select("id", { count: "exact", head: true })
        .eq("status", "active"),
      admin
        .from("subscriptions")
        .select("id", { count: "exact", head: true })
        .eq("status", "trialing"),
      admin
        .from("subscriptions")
        .select("id", { count: "exact", head: true })
        .eq("status", "past_due"),
      admin
        .from("messages")
        .select("id", { count: "exact", head: true })
        .in("sender_type", ["agent", "bot"])
        .gte("created_at", startIso)
        .lte("created_at", endIso),
      admin
        .from("messages")
        .select("id", { count: "exact", head: true })
        .eq("sender_type", "contact")
        .gte("created_at", startIso)
        .lte("created_at", endIso),
      admin.from("contacts").select("id", { count: "exact", head: true }),
      admin.from("conversations").select("id", { count: "exact", head: true }),
      admin.from("broadcasts").select("id", { count: "exact", head: true }),
      admin.from("automations").select("id", { count: "exact", head: true }),
    ]);

    const { data: plans } = await admin
      .from("subscription_plans")
      .select("id, name, limits, is_active")
      .order("name", { ascending: true });

    let accountsQuery = admin
      .from("accounts")
      .select("id, name, status, created_at", { count: "exact" })
      .order("created_at", { ascending: false });

    if (q) {
      accountsQuery = accountsQuery.ilike("name", `%${q}%`);
    }

    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;
    const { data: accounts, count } = await accountsQuery.range(from, to);

    const rows = await Promise.all(
      (accounts ?? []).map(async (a) => {
        const [entitlements, usage] = await Promise.all([
          getAccountEntitlements(a.id),
          getAccountUsage(a.id),
        ]);
        const limits = entitlements.limits as PlanLimits;
        const pcts = [
          usagePct(usage.operators, limits.operators),
          usagePct(usage.contacts, limits.contacts),
          usagePct(usage.monthly_messages, limits.monthly_messages),
          usagePct(usage.campaigns, limits.campaigns),
          usagePct(usage.automations, limits.automations),
        ];
        const usagePercent = Math.max(0, ...pcts);
        return {
          accountId: a.id,
          name: a.name,
          status: a.status,
          planName: entitlements.planName,
          subscriptionStatus: entitlements.subscriptionStatus,
          usage,
          limits,
          usagePercent,
          warning:
            usagePercent >= 100
              ? "exceeded"
              : usagePercent >= 90
                ? "near"
                : usagePercent >= 80
                  ? "approaching"
                  : null,
        };
      }),
    );

    const warnings = rows.filter((r) => r.warning);

    // Plan comparison with aggregate current usage across returned page
    const planComparison = (plans ?? []).map((p) => {
      const limits = (p.limits ?? {}) as Partial<PlanLimits>;
      const subscribers = rows.filter((r) => r.planName === p.name);
      const sum = (key: keyof typeof rows[0]["usage"]) =>
        subscribers.reduce((acc, r) => acc + (r.usage[key] ?? 0), 0);
      return {
        id: p.id,
        name: p.name,
        isActive: p.is_active,
        maxUsers: limits.operators ?? null,
        maxContacts: limits.contacts ?? null,
        monthlyMessages: limits.monthly_messages ?? null,
        campaigns: limits.campaigns ?? null,
        automations: limits.automations ?? null,
        currentUsageOnPage: {
          operators: sum("operators"),
          contacts: sum("contacts"),
          messages: sum("monthly_messages"),
          campaigns: sum("campaigns"),
          automations: sum("automations"),
        },
        subscriberCountOnPage: subscribers.length,
      };
    });

    return NextResponse.json({
      overview: {
        businesses: businesses.count ?? 0,
        activeBusinesses: activeBusinesses.count ?? 0,
        suspendedBusinesses: suspendedBusinesses.count ?? 0,
        users: users.count ?? 0,
        activeOperators: activeOperators.count ?? 0,
        activeSubscriptions: activeSubscriptions.count ?? 0,
        trialSubscriptions: trialSubscriptions.count ?? 0,
        pastDueSubscriptions: pastDueSubscriptions.count ?? 0,
      },
      metrics: {
        range: { start: startIso, end: endIso },
        messagesSent: outbound.count ?? 0,
        messagesReceived: inbound.count ?? 0,
        outboundMessages: outbound.count ?? 0,
        contacts: contacts.count ?? 0,
        conversations: conversations.count ?? 0,
        campaigns: campaigns.count ?? 0,
        automations: automations.count ?? 0,
      },
      planComparison,
      accounts: rows,
      warnings,
      page,
      pageSize,
      total: count ?? 0,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
