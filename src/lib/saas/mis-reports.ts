/**
 * MIS (Management Information System) report aggregations for Super Admin.
 * All figures come from live tables — never fabricated.
 */

import { createAdminClient } from "@/lib/supabase/admin";
import { getAccountEntitlements, getAccountUsage } from "@/lib/saas/entitlements";

export type MisRangeKey =
  | "today"
  | "yesterday"
  | "7d"
  | "30d"
  | "this_month"
  | "prev_month"
  | "custom";

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseCustomBound(
  value: string | null | undefined,
  endOfDay: boolean,
): Date | null {
  if (!value) return null;
  if (DATE_ONLY_RE.test(value)) {
    const [year, month, day] = value.split("-").map(Number);
    const parsed = new Date(
      year,
      month - 1,
      day,
      endOfDay ? 23 : 0,
      endOfDay ? 59 : 0,
      endOfDay ? 59 : 0,
      endOfDay ? 999 : 0,
    );
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function resolveMisRange(
  range: MisRangeKey,
  customStart?: string | null,
  customEnd?: string | null,
): { start: Date; end: Date; label: string } {
  const now = new Date();
  const end = new Date(now);
  const start = new Date(now);

  const startOfDay = (d: Date) => {
    const x = new Date(d);
    x.setHours(0, 0, 0, 0);
    return x;
  };
  const endOfDay = (d: Date) => {
    const x = new Date(d);
    x.setHours(23, 59, 59, 999);
    return x;
  };

  switch (range) {
    case "today":
      return { start: startOfDay(now), end: endOfDay(now), label: "Today" };
    case "yesterday": {
      const y = new Date(now);
      y.setDate(y.getDate() - 1);
      return { start: startOfDay(y), end: endOfDay(y), label: "Yesterday" };
    }
    case "7d":
      start.setDate(start.getDate() - 7);
      return { start, end, label: "Last 7 days" };
    case "this_month":
      start.setDate(1);
      start.setHours(0, 0, 0, 0);
      return { start, end, label: "This month" };
    case "prev_month": {
      const firstThis = new Date(now.getFullYear(), now.getMonth(), 1);
      const firstPrev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const lastPrev = new Date(firstThis.getTime() - 1);
      return { start: firstPrev, end: lastPrev, label: "Previous month" };
    }
    case "custom": {
      const s = parseCustomBound(customStart, false);
      const e = parseCustomBound(customEnd, true);
      if (s && e) {
        return { start: s, end: e, label: "Custom range" };
      }
      start.setDate(start.getDate() - 30);
      return { start, end, label: "Last 30 days" };
    }
    case "30d":
    default:
      start.setDate(start.getDate() - 30);
      return { start, end, label: "Last 30 days" };
  }
}

function dayKey(d: Date | string): string {
  return String(d).slice(0, 10);
}

function bucketDays(start: Date, end: Date): string[] {
  const keys: string[] = [];
  const cur = new Date(start);
  cur.setUTCHours(0, 0, 0, 0);
  const last = new Date(end);
  last.setUTCHours(0, 0, 0, 0);
  while (cur <= last) {
    keys.push(dayKey(cur.toISOString()));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return keys;
}

export async function buildMisReports(opts: {
  range: MisRangeKey;
  customStart?: string | null;
  customEnd?: string | null;
  accountId?: string | null;
}) {
  const admin = createAdminClient();
  const { start, end, label } = resolveMisRange(
    opts.range,
    opts.customStart,
    opts.customEnd,
  );
  const startIso = start.toISOString();
  const endIso = end.toISOString();
  const accountId = opts.accountId?.trim() || null;

  const [
    totalBusinesses,
    activeBusinesses,
    suspendedBusinesses,
    newBusinesses,
    businessesInRange,
    totalUsers,
    newUsers,
    adminUsers,
    operatorUsers,
    activeUsers,
    usersInRange,
    subActive,
    subTrial,
    subExpired,
    subPastDue,
    subCancelled,
    allSubs,
    outboundMsgs,
    inboundMsgs,
    auditInRange,
    plans,
  ] = await Promise.all([
    accountId
      ? admin.from("accounts").select("id", { count: "exact", head: true }).eq("id", accountId)
      : admin.from("accounts").select("id", { count: "exact", head: true }),
    accountId
      ? admin
          .from("accounts")
          .select("id", { count: "exact", head: true })
          .eq("id", accountId)
          .eq("status", "active")
      : admin.from("accounts").select("id", { count: "exact", head: true }).eq("status", "active"),
    accountId
      ? admin
          .from("accounts")
          .select("id", { count: "exact", head: true })
          .eq("id", accountId)
          .eq("status", "suspended")
      : admin
          .from("accounts")
          .select("id", { count: "exact", head: true })
          .eq("status", "suspended"),
    accountId
      ? admin
          .from("accounts")
          .select("id", { count: "exact", head: true })
          .eq("id", accountId)
          .gte("created_at", startIso)
          .lte("created_at", endIso)
      : admin
          .from("accounts")
          .select("id", { count: "exact", head: true })
          .gte("created_at", startIso)
          .lte("created_at", endIso),
    accountId
      ? admin
          .from("accounts")
          .select("id, created_at, status")
          .eq("id", accountId)
          .gte("created_at", startIso)
          .lte("created_at", endIso)
      : admin
          .from("accounts")
          .select("id, created_at, status")
          .gte("created_at", startIso)
          .lte("created_at", endIso)
          .order("created_at", { ascending: true }),
    accountId
      ? admin
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .eq("account_id", accountId)
      : admin.from("profiles").select("id", { count: "exact", head: true }),
    accountId
      ? admin
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .eq("account_id", accountId)
          .gte("created_at", startIso)
          .lte("created_at", endIso)
      : admin
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .gte("created_at", startIso)
          .lte("created_at", endIso),
    accountId
      ? admin
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .eq("account_id", accountId)
          .in("account_role", ["owner", "admin"])
      : admin
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .in("account_role", ["owner", "admin"]),
    accountId
      ? admin
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .eq("account_id", accountId)
          .in("account_role", ["agent", "viewer"])
      : admin
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .in("account_role", ["agent", "viewer"]),
    accountId
      ? admin
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .eq("account_id", accountId)
          .neq("is_active", false)
      : admin
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .neq("is_active", false),
    accountId
      ? admin
          .from("profiles")
          .select("id, created_at, account_id")
          .eq("account_id", accountId)
          .gte("created_at", startIso)
          .lte("created_at", endIso)
      : admin
          .from("profiles")
          .select("id, created_at, account_id")
          .gte("created_at", startIso)
          .lte("created_at", endIso)
          .limit(5000),
    accountId
      ? admin
          .from("subscriptions")
          .select("id", { count: "exact", head: true })
          .eq("account_id", accountId)
          .eq("status", "active")
      : admin.from("subscriptions").select("id", { count: "exact", head: true }).eq("status", "active"),
    accountId
      ? admin
          .from("subscriptions")
          .select("id", { count: "exact", head: true })
          .eq("account_id", accountId)
          .eq("status", "trialing")
      : admin
          .from("subscriptions")
          .select("id", { count: "exact", head: true })
          .eq("status", "trialing"),
    accountId
      ? admin
          .from("subscriptions")
          .select("id", { count: "exact", head: true })
          .eq("account_id", accountId)
          .eq("status", "expired")
      : admin
          .from("subscriptions")
          .select("id", { count: "exact", head: true })
          .eq("status", "expired"),
    accountId
      ? admin
          .from("subscriptions")
          .select("id", { count: "exact", head: true })
          .eq("account_id", accountId)
          .eq("status", "past_due")
      : admin
          .from("subscriptions")
          .select("id", { count: "exact", head: true })
          .eq("status", "past_due"),
    accountId
      ? admin
          .from("subscriptions")
          .select("id", { count: "exact", head: true })
          .eq("account_id", accountId)
          .eq("status", "cancelled")
      : admin
          .from("subscriptions")
          .select("id", { count: "exact", head: true })
          .eq("status", "cancelled"),
    accountId
      ? admin
          .from("subscriptions")
          .select("status, plan_id, subscription_plans(name)")
          .eq("account_id", accountId)
      : admin.from("subscriptions").select("status, plan_id, subscription_plans(name)"),
    (() => {
      let q = admin
        .from("messages")
        .select("id, status, created_at, conversations!inner(account_id)")
        .in("sender_type", ["agent", "bot"])
        .gte("created_at", startIso)
        .lte("created_at", endIso)
        .limit(8000);
      if (accountId) {
        q = q.eq("conversations.account_id", accountId);
      }
      return q;
    })(),
    (() => {
      let q = admin
        .from("messages")
        .select("id, status, created_at, conversations!inner(account_id)")
        .eq("sender_type", "contact")
        .gte("created_at", startIso)
        .lte("created_at", endIso)
        .limit(8000);
      if (accountId) {
        q = q.eq("conversations.account_id", accountId);
      }
      return q;
    })(),
    (() => {
      let q = admin
        .from("audit_logs")
        .select(
          "id, action, actor_user_id, target_account_id, resource_type, created_at",
        )
        .gte("created_at", startIso)
        .lte("created_at", endIso)
        .order("created_at", { ascending: false })
        .limit(200);
      if (accountId) q = q.eq("target_account_id", accountId);
      return q;
    })(),
    admin
      .from("subscription_plans")
      .select("id, name, limits, is_active")
      .order("name", { ascending: true }),
  ]);

  const days = bucketDays(start, end);
  const bizTrend: Record<string, number> = Object.fromEntries(days.map((d) => [d, 0]));
  for (const row of businessesInRange.data ?? []) {
    const k = dayKey(row.created_at);
    if (k in bizTrend) bizTrend[k] += 1;
  }

  const userTrend: Record<string, number> = Object.fromEntries(days.map((d) => [d, 0]));
  for (const row of usersInRange.data ?? []) {
    const k = dayKey(row.created_at);
    if (k in userTrend) userTrend[k] += 1;
  }

  const planDist: Record<string, number> = {};
  for (const row of allSubs.data ?? []) {
    const plan = Array.isArray(row.subscription_plans)
      ? row.subscription_plans[0]
      : row.subscription_plans;
    const name = (plan as { name?: string } | null)?.name ?? "Unassigned";
    planDist[name] = (planDist[name] ?? 0) + 1;
  }

  let delivered = 0;
  let read = 0;
  let failed = 0;
  let sent = 0;
  const outbound = outboundMsgs.data ?? [];
  for (const m of outbound) {
    sent += 1;
    if (m.status === "delivered") delivered += 1;
    if (m.status === "read") {
      read += 1;
      delivered += 1;
    }
    if (m.status === "failed") failed += 1;
  }
  const inbound = inboundMsgs.data?.length ?? 0;
  const deliveryRate =
    sent > 0 ? Math.round(((delivered) / sent) * 1000) / 10 : null;

  // Usage sample for warnings (cap accounts for performance)
  let accountQuery = admin
    .from("accounts")
    .select("id, name, status")
    .order("created_at", { ascending: false })
    .limit(40);
  if (accountId) accountQuery = accountQuery.eq("id", accountId);
  const { data: sampleAccounts } = await accountQuery;

  const usageRows = await Promise.all(
    (sampleAccounts ?? []).map(async (a) => {
      const [ent, usage] = await Promise.all([
        getAccountEntitlements(a.id),
        getAccountUsage(a.id),
      ]);
      const pcts = {
        contacts:
          ent.limits.contacts > 0 && ent.limits.contacts < Number.MAX_SAFE_INTEGER
            ? (usage.contacts / ent.limits.contacts) * 100
            : 0,
        messages:
          ent.limits.monthly_messages > 0 &&
          ent.limits.monthly_messages < Number.MAX_SAFE_INTEGER
            ? (usage.monthly_messages / ent.limits.monthly_messages) * 100
            : 0,
        operators:
          ent.limits.operators > 0 && ent.limits.operators < Number.MAX_SAFE_INTEGER
            ? (usage.operators / ent.limits.operators) * 100
            : 0,
      };
      const maxPct = Math.max(pcts.contacts, pcts.messages, pcts.operators);
      return {
        accountId: a.id,
        name: a.name,
        planName: ent.planName,
        usage,
        limits: ent.limits,
        maxPct,
        subscriptionStatus: ent.subscriptionStatus,
      };
    }),
  );

  const approaching = usageRows.filter((r) => r.maxPct >= 80 && r.maxPct < 100);
  const exceeding = usageRows.filter((r) => r.maxPct >= 100);

  const auditRows = auditInRange.data ?? [];
  const adminActivity = {
    total: auditRows.length,
    byActionPrefix: {} as Record<string, number>,
    recent: auditRows.slice(0, 50),
  };
  for (const row of auditRows) {
    const prefix = String(row.action).split(".")[0] ?? "other";
    adminActivity.byActionPrefix[prefix] =
      (adminActivity.byActionPrefix[prefix] ?? 0) + 1;
  }

  // Users by business (top accounts by member count in sample)
  const usersByBusiness: Array<{ accountId: string; name: string; users: number }> = [];
  if (!accountId) {
    const { data: profiles } = await admin
      .from("profiles")
      .select("account_id")
      .not("account_id", "is", null)
      .limit(5000);
    const counts: Record<string, number> = {};
    for (const p of profiles ?? []) {
      const id = p.account_id as string;
      counts[id] = (counts[id] ?? 0) + 1;
    }
    const topIds = Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 15);
    if (topIds.length) {
      const { data: names } = await admin
        .from("accounts")
        .select("id, name")
        .in(
          "id",
          topIds.map(([id]) => id),
        );
      const nameMap = new Map((names ?? []).map((n) => [n.id, n.name]));
      for (const [id, users] of topIds) {
        usersByBusiness.push({
          accountId: id,
          name: nameMap.get(id) ?? id,
          users,
        });
      }
    }
  }

  return {
    range: { start: startIso, end: endIso, label, key: opts.range },
    business: {
      total: totalBusinesses.count ?? 0,
      newlyRegistered: newBusinesses.count ?? 0,
      active: activeBusinesses.count ?? 0,
      suspended: suspendedBusinesses.count ?? 0,
      byPlan: Object.entries(planDist).map(([name, count]) => ({ name, count })),
      registrationTrend: days.map((d) => ({ date: d, count: bizTrend[d] ?? 0 })),
    },
    users: {
      total: totalUsers.count ?? 0,
      newUsers: newUsers.count ?? 0,
      active: activeUsers.count ?? 0,
      adminCount: adminUsers.count ?? 0,
      operatorCount: operatorUsers.count ?? 0,
      byBusiness: usersByBusiness,
      growthTrend: days.map((d) => ({ date: d, count: userTrend[d] ?? 0 })),
    },
    subscriptions: {
      active: subActive.count ?? 0,
      trial: subTrial.count ?? 0,
      expired: subExpired.count ?? 0,
      pastDue: subPastDue.count ?? 0,
      cancelled: subCancelled.count ?? 0,
      planDistribution: Object.entries(planDist).map(([name, count]) => ({
        name,
        count,
      })),
      note: "Subscription change history requires subscription_history (migration 072).",
    },
    whatsapp: {
      outbound: sent,
      inbound,
      sent,
      delivered,
      read,
      failed,
      deliveryRate,
      deliveryRateNote:
        deliveryRate == null
          ? "No outbound messages in range — delivery rate unavailable."
          : null,
      cappedNote:
        sent >= 8000 || inbound >= 8000
          ? "Message counts are capped at 8,000 rows per direction for this report window."
          : null,
    },
    usage: {
      byBusiness: usageRows.map((r) => ({
        accountId: r.accountId,
        name: r.name,
        planName: r.planName,
        subscriptionStatus: r.subscriptionStatus,
        contacts: r.usage.contacts,
        contactsLimit: r.limits.contacts,
        messages: r.usage.monthly_messages,
        messagesLimit: r.limits.monthly_messages,
        automations: r.usage.automations,
        automationsLimit: r.limits.automations,
        maxPct: Math.round(r.maxPct),
      })),
      approachingLimits: approaching.map((r) => ({
        accountId: r.accountId,
        name: r.name,
        maxPct: Math.round(r.maxPct),
      })),
      exceedingLimits: exceeding.map((r) => ({
        accountId: r.accountId,
        name: r.name,
        maxPct: Math.round(r.maxPct),
      })),
      sampleNote: accountId
        ? null
        : "Usage section samples the 40 most recent businesses for performance.",
    },
    adminActivity,
    plans: (plans.data ?? []).map((p) => ({
      id: p.id,
      name: p.name,
      limits: p.limits,
      isActive: p.is_active,
    })),
  };
}
