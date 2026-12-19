/**
 * Aggregated Super Admin metrics from live tables.
 * No fabricated MRR / delivery-rate KPIs — only real counts.
 */

import { createAdminClient } from "@/lib/supabase/admin";

export type DateRangeKey = "7d" | "30d" | "90d" | "year" | "custom";

export function resolveRange(
  range: DateRangeKey,
  customStart?: string | null,
  customEnd?: string | null,
): { start: Date; end: Date } {
  const end = new Date();
  const start = new Date(end);
  switch (range) {
    case "7d":
      start.setDate(start.getDate() - 7);
      break;
    case "90d":
      start.setDate(start.getDate() - 90);
      break;
    case "year":
      start.setMonth(0, 1);
      start.setHours(0, 0, 0, 0);
      break;
    case "custom": {
      const s = customStart ? new Date(customStart) : null;
      const e = customEnd ? new Date(customEnd) : null;
      if (s && !Number.isNaN(s.getTime()) && e && !Number.isNaN(e.getTime())) {
        return { start: s, end: e };
      }
      start.setDate(start.getDate() - 30);
      break;
    }
    case "30d":
    default:
      start.setDate(start.getDate() - 30);
      break;
  }
  return { start, end };
}

function dayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function bucketDays(start: Date, end: Date): string[] {
  const keys: string[] = [];
  const cur = new Date(start);
  cur.setUTCHours(0, 0, 0, 0);
  const last = new Date(end);
  last.setUTCHours(0, 0, 0, 0);
  while (cur <= last) {
    keys.push(dayKey(cur));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return keys;
}

export async function getOverviewMetrics(opts: {
  range: DateRangeKey;
  customStart?: string | null;
  customEnd?: string | null;
}) {
  const admin = createAdminClient();
  const { start, end } = resolveRange(opts.range, opts.customStart, opts.customEnd);
  const startIso = start.toISOString();
  const endIso = end.toISOString();

  const [
    businesses,
    activeBusinesses,
    suspendedBusinesses,
    newBusinesses,
    users,
    activeUsers,
    inactiveUsers,
    adminUsers,
    operatorUsers,
    newUsers,
    activeSubs,
    trialSubs,
    pastDueSubs,
    expiredSubs,
    cancelledSubs,
    suspendedSubs,
    recentAudit,
    accountsCreated,
    messagesOutbound,
    messagesInbound,
    planRows,
    subStatusRows,
  ] = await Promise.all([
    admin.from("accounts").select("id", { count: "exact", head: true }),
    admin.from("accounts").select("id", { count: "exact", head: true }).eq("status", "active"),
    admin.from("accounts").select("id", { count: "exact", head: true }).eq("status", "suspended"),
    admin
      .from("accounts")
      .select("id", { count: "exact", head: true })
      .gte("created_at", startIso)
      .lte("created_at", endIso),
    admin.from("profiles").select("id", { count: "exact", head: true }),
    admin.from("profiles").select("id", { count: "exact", head: true }).neq("is_active", false),
    admin.from("profiles").select("id", { count: "exact", head: true }).eq("is_active", false),
    admin
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .in("account_role", ["owner", "admin"]),
    admin
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .in("account_role", ["agent", "viewer"]),
    admin
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .gte("created_at", startIso)
      .lte("created_at", endIso),
    admin.from("subscriptions").select("id", { count: "exact", head: true }).eq("status", "active"),
    admin.from("subscriptions").select("id", { count: "exact", head: true }).eq("status", "trialing"),
    admin.from("subscriptions").select("id", { count: "exact", head: true }).eq("status", "past_due"),
    admin.from("subscriptions").select("id", { count: "exact", head: true }).eq("status", "expired"),
    admin.from("subscriptions").select("id", { count: "exact", head: true }).eq("status", "cancelled"),
    admin.from("subscriptions").select("id", { count: "exact", head: true }).eq("status", "suspended"),
    admin
      .from("audit_logs")
      .select(
        "id, action, resource_type, resource_id, target_account_id, actor_user_id, created_at, metadata",
      )
      .order("created_at", { ascending: false })
      .limit(25),
    admin
      .from("accounts")
      .select("id, created_at")
      .gte("created_at", startIso)
      .lte("created_at", endIso)
      .order("created_at", { ascending: true }),
    admin
      .from("messages")
      .select("id, created_at, status, sender_type")
      .in("sender_type", ["agent", "bot"])
      .gte("created_at", startIso)
      .lte("created_at", endIso)
      .limit(5000),
    admin
      .from("messages")
      .select("id, created_at, status")
      .eq("sender_type", "contact")
      .gte("created_at", startIso)
      .lte("created_at", endIso)
      .limit(5000),
    admin
      .from("subscriptions")
      .select("plan_id, status, subscription_plans(id, name)"),
    admin.from("subscriptions").select("status"),
  ]);

  const days = bucketDays(start, end);
  const businessTrendMap = Object.fromEntries(days.map((d) => [d, 0]));
  for (const row of accountsCreated.data ?? []) {
    const k = String(row.created_at).slice(0, 10);
    if (k in businessTrendMap) businessTrendMap[k] += 1;
  }

  const messageTrendMap = Object.fromEntries(days.map((d) => [d, 0]));
  let delivered = 0;
  let read = 0;
  let failed = 0;
  let sent = 0;
  for (const row of messagesOutbound.data ?? []) {
    sent += 1;
    const k = String(row.created_at).slice(0, 10);
    if (k in messageTrendMap) messageTrendMap[k] += 1;
    if (row.status === "delivered") delivered += 1;
    if (row.status === "read") {
      read += 1;
      delivered += 1;
    }
    if (row.status === "failed") failed += 1;
  }
  const inbound = messagesInbound.data?.length ?? 0;

  const planDist: Record<string, number> = {};
  for (const row of planRows.data ?? []) {
    const plan = Array.isArray(row.subscription_plans)
      ? row.subscription_plans[0]
      : row.subscription_plans;
    const name = (plan as { name?: string } | null)?.name ?? "Unassigned";
    planDist[name] = (planDist[name] ?? 0) + 1;
  }

  const statusDist: Record<string, number> = {};
  for (const row of subStatusRows.data ?? []) {
    const s = (row.status as string) ?? "unknown";
    statusDist[s] = (statusDist[s] ?? 0) + 1;
  }

  return {
    range: { start: startIso, end: endIso },
    groups: {
      business: {
        total: businesses.count ?? 0,
        active: activeBusinesses.count ?? 0,
        suspended: suspendedBusinesses.count ?? 0,
        newInPeriod: newBusinesses.count ?? 0,
        byPlan: Object.entries(planDist).map(([name, count]) => ({ name, count })),
      },
      users: {
        total: users.count ?? 0,
        active: activeUsers.count ?? 0,
        inactive: inactiveUsers.count ?? 0,
        admins: adminUsers.count ?? 0,
        operators: operatorUsers.count ?? 0,
        newInPeriod: newUsers.count ?? 0,
      },
      subscriptions: {
        active: activeSubs.count ?? 0,
        trial: trialSubs.count ?? 0,
        expired: expiredSubs.count ?? 0,
        suspended: suspendedSubs.count ?? 0,
        pastDue: pastDueSubs.count ?? 0,
        cancelled: cancelledSubs.count ?? 0,
        byPlan: Object.entries(planDist).map(([name, count]) => ({ name, count })),
        byStatus: Object.entries(statusDist).map(([name, count]) => ({ name, count })),
      },
      whatsapp: {
        sent,
        received: inbound,
        delivered,
        read,
        failed,
        capped:
          sent >= 5000 || inbound >= 5000
            ? "Message samples capped at 5,000 rows per direction for this range."
            : null,
      },
    },
    // Backward-compatible flat totals used by usage API
    totals: {
      businesses: businesses.count ?? 0,
      activeBusinesses: activeBusinesses.count ?? 0,
      suspendedBusinesses: suspendedBusinesses.count ?? 0,
      trialBusinesses: trialSubs.count ?? 0,
      users: users.count ?? 0,
      activeOperators: operatorUsers.count ?? 0,
      activeSubscriptions: activeSubs.count ?? 0,
      trialSubscriptions: trialSubs.count ?? 0,
      pastDueSubscriptions: pastDueSubs.count ?? 0,
      expiredSubscriptions: expiredSubs.count ?? 0,
      cancelledSubscriptions: cancelledSubs.count ?? 0,
      outboundMessagesInRange: sent,
      storageNote: "Storage metering is not wired to object storage yet.",
    },
    charts: {
      businessRegistrations: days.map((d) => ({
        date: d,
        count: businessTrendMap[d] ?? 0,
      })),
      messageVolume: days.map((d) => ({
        date: d,
        count: messageTrendMap[d] ?? 0,
      })),
      planDistribution: Object.entries(planDist).map(([name, count]) => ({
        name,
        count,
      })),
      subscriptionStatus: Object.entries(statusDist).map(([name, count]) => ({
        name,
        count,
      })),
    },
    recentActivity: recentAudit.data ?? [],
  };
}
