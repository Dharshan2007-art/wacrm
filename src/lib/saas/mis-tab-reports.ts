/**
 * Tabbed MIS report data — one report at a time, server-side pagination.
 */

import { createAdminClient } from "@/lib/supabase/admin";
import {
  getAccountEntitlements,
  getAccountUsage,
} from "@/lib/saas/entitlements";
import { isSuperAdminUserId } from "@/lib/saas/super-admin";
import { resolveMisRange, type MisRangeKey } from "@/lib/saas/mis-reports";

export type MisReportTab =
  | "businesses"
  | "users"
  | "subscriptions"
  | "whatsapp"
  | "usage"
  | "admin_activity";

export type MisTabQuery = {
  report: MisReportTab;
  range: MisRangeKey;
  customStart?: string | null;
  customEnd?: string | null;
  accountId?: string | null;
  q?: string;
  page?: number;
  pageSize?: number;
  sort?: string;
  order?: "asc" | "desc";
  /** When true, return up to exportLimit rows (for CSV/XLSX). */
  exportAll?: boolean;
  exportLimit?: number;
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function pct(used: number, limit: number): number {
  if (!Number.isFinite(limit) || limit <= 0 || limit >= Number.MAX_SAFE_INTEGER / 2) {
    return 0;
  }
  return Math.round((used / limit) * 1000) / 10;
}

function limitStatus(p: number): string {
  if (p >= 100) return "exceeded";
  if (p >= 90) return "high";
  if (p >= 80) return "approaching";
  return "ok";
}

export async function fetchMisTabReport(query: MisTabQuery) {
  const admin = createAdminClient();
  const { start, end, label } = resolveMisRange(
    query.range,
    query.customStart,
    query.customEnd,
  );
  const startIso = start.toISOString();
  const endIso = end.toISOString();
  const accountId =
    query.accountId && UUID_RE.test(query.accountId) ? query.accountId : null;
  const q = (query.q ?? "").trim();
  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(
    200,
    Math.max(1, query.pageSize ?? 25),
  );
  const exportAll = !!query.exportAll;
  const exportLimit = Math.min(10_000, Math.max(1, query.exportLimit ?? 5000));
  const from = exportAll ? 0 : (page - 1) * pageSize;
  const to = exportAll ? exportLimit - 1 : from + pageSize - 1;
  const ascending = query.order === "asc";

  const rangeMeta = { start: startIso, end: endIso, label, key: query.range };

  switch (query.report) {
    case "businesses":
      return fetchBusinesses(admin, {
        accountId,
        q,
        from,
        to,
        ascending,
        sort: query.sort ?? "created_at",
        startIso,
        endIso,
        rangeMeta,
        page,
        pageSize,
        exportAll,
      });
    case "users":
      return fetchUsers(admin, {
        accountId,
        q,
        from,
        to,
        ascending,
        sort: query.sort ?? "created_at",
        startIso,
        endIso,
        rangeMeta,
        page,
        pageSize,
        exportAll,
      });
    case "subscriptions":
      return fetchSubscriptions(admin, {
        accountId,
        q,
        from,
        to,
        ascending,
        sort: query.sort ?? "created_at",
        startIso,
        endIso,
        rangeMeta,
        page,
        pageSize,
        exportAll,
      });
    case "whatsapp":
      return fetchWhatsapp(admin, {
        accountId,
        q,
        from,
        to,
        startIso,
        endIso,
        rangeMeta,
        page,
        pageSize,
        exportAll,
        exportLimit,
      });
    case "usage":
      return fetchUsage(admin, {
        accountId,
        q,
        from,
        to,
        rangeMeta,
        page,
        pageSize,
        exportAll,
        exportLimit,
      });
    case "admin_activity":
      return fetchAdminActivity(admin, {
        accountId,
        q,
        from,
        to,
        ascending,
        sort: query.sort ?? "created_at",
        startIso,
        endIso,
        rangeMeta,
        page,
        pageSize,
        exportAll,
      });
    default:
      return {
        range: rangeMeta,
        summary: {},
        rows: [],
        page,
        pageSize,
        total: 0,
        columns: [] as string[],
      };
  }
}

async function fetchBusinesses(
  admin: ReturnType<typeof createAdminClient>,
  opts: {
    accountId: string | null;
    q: string;
    from: number;
    to: number;
    ascending: boolean;
    sort: string;
    startIso: string;
    endIso: string;
    rangeMeta: { start: string; end: string; label: string; key: string };
    page: number;
    pageSize: number;
    exportAll: boolean;
  },
) {
  const sortCol = ["name", "created_at", "status"].includes(opts.sort)
    ? opts.sort
    : "created_at";

  let query = admin
    .from("accounts")
    .select("id, name, status, owner_user_id, created_at", { count: "exact" })
    .gte("created_at", opts.startIso)
    .lte("created_at", opts.endIso)
    .order(sortCol, { ascending: opts.ascending })
    .range(opts.from, opts.to);

  if (opts.accountId) query = query.eq("id", opts.accountId);
  if (opts.q) query = query.ilike("name", `%${opts.q}%`);

  const { data, count, error } = await query;
  if (error) throw error;

  const rows = data ?? [];
  const ownerIds = [...new Set(rows.map((r) => r.owner_user_id).filter(Boolean))];
  const accountIds = rows.map((r) => r.id);

  const owners = new Map<string, { email: string | null; full_name: string | null }>();
  if (ownerIds.length) {
    const { data: profiles } = await admin
      .from("profiles")
      .select("user_id, email, full_name")
      .in("user_id", ownerIds);
    for (const p of profiles ?? []) {
      owners.set(p.user_id, { email: p.email, full_name: p.full_name });
    }
  }

  const memberCounts: Record<string, number> = {};
  if (accountIds.length) {
    const { data: profiles } = await admin
      .from("profiles")
      .select("account_id")
      .in("account_id", accountIds);
    for (const p of profiles ?? []) {
      const id = p.account_id as string;
      memberCounts[id] = (memberCounts[id] ?? 0) + 1;
    }
  }

  const subBy = new Map<
    string,
    { status: string; planName: string | null }
  >();
  if (accountIds.length) {
    const { data: subs } = await admin
      .from("subscriptions")
      .select("account_id, status, subscription_plans(name)")
      .in("account_id", accountIds);
    for (const s of subs ?? []) {
      const plan = Array.isArray(s.subscription_plans)
        ? s.subscription_plans[0]
        : s.subscription_plans;
      subBy.set(s.account_id, {
        status: s.status,
        planName: (plan as { name?: string } | null)?.name ?? null,
      });
    }
  }

  const mapped = rows.map((r) => ({
    id: r.id,
    name: r.name,
    ownerName: owners.get(r.owner_user_id)?.full_name ?? null,
    ownerEmail: owners.get(r.owner_user_id)?.email ?? null,
    users: memberCounts[r.id] ?? 0,
    plan: subBy.get(r.id)?.planName ?? null,
    subscriptionStatus: subBy.get(r.id)?.status ?? null,
    status: r.status,
    registeredAt: r.created_at,
  }));

  const { count: totalInRange } = await admin
    .from("accounts")
    .select("id", { count: "exact", head: true })
    .gte("created_at", opts.startIso)
    .lte("created_at", opts.endIso);

  return {
    range: opts.rangeMeta,
    summary: {
      totalInRange: totalInRange ?? 0,
      pageTotal: count ?? 0,
      active: mapped.filter((m) => m.status === "active").length,
      suspended: mapped.filter((m) => m.status === "suspended").length,
    },
    rows: mapped,
    page: opts.page,
    pageSize: opts.pageSize,
    total: count ?? 0,
    columns: [
      "name",
      "id",
      "ownerName",
      "ownerEmail",
      "users",
      "plan",
      "subscriptionStatus",
      "status",
      "registeredAt",
    ],
  };
}

async function fetchUsers(
  admin: ReturnType<typeof createAdminClient>,
  opts: {
    accountId: string | null;
    q: string;
    from: number;
    to: number;
    ascending: boolean;
    sort: string;
    startIso: string;
    endIso: string;
    rangeMeta: { start: string; end: string; label: string; key: string };
    page: number;
    pageSize: number;
    exportAll: boolean;
  },
) {
  const sortCol = ["full_name", "email", "created_at", "account_role"].includes(
    opts.sort,
  )
    ? opts.sort
    : "created_at";

  let query = admin
    .from("profiles")
    .select(
      "user_id, full_name, email, account_id, account_role, is_active, created_at, updated_at",
      { count: "exact" },
    )
    .gte("created_at", opts.startIso)
    .lte("created_at", opts.endIso)
    .order(sortCol, { ascending: opts.ascending })
    .range(opts.from, opts.to);

  if (opts.accountId) query = query.eq("account_id", opts.accountId);
  if (opts.q) {
    query = query.or(`full_name.ilike.%${opts.q}%,email.ilike.%${opts.q}%`);
  }

  const { data, count, error } = await query;
  if (error) throw error;

  const accountIds = [
    ...new Set(
      (data ?? [])
        .map((u) => u.account_id as string | null)
        .filter((id): id is string => !!id),
    ),
  ];
  const names = new Map<string, string>();
  if (accountIds.length) {
    const { data: accts } = await admin
      .from("accounts")
      .select("id, name")
      .in("id", accountIds);
    for (const a of accts ?? []) names.set(a.id, a.name);
  }

  const mapped = (data ?? []).map((u) => ({
    userId: u.user_id,
    fullName: u.full_name,
    email: u.email,
    accountId: u.account_id,
    business: u.account_id ? names.get(u.account_id) ?? null : null,
    role: u.account_role,
    status: u.is_active === false ? "inactive" : "active",
    registeredAt: u.created_at,
    lastActivity: u.updated_at,
  }));

  return {
    range: opts.rangeMeta,
    summary: {
      total: count ?? 0,
      active: mapped.filter((m) => m.status === "active").length,
      inactive: mapped.filter((m) => m.status === "inactive").length,
    },
    rows: mapped,
    page: opts.page,
    pageSize: opts.pageSize,
    total: count ?? 0,
    columns: [
      "fullName",
      "email",
      "userId",
      "business",
      "role",
      "status",
      "registeredAt",
      "lastActivity",
    ],
  };
}

async function fetchSubscriptions(
  admin: ReturnType<typeof createAdminClient>,
  opts: {
    accountId: string | null;
    q: string;
    from: number;
    to: number;
    ascending: boolean;
    sort: string;
    startIso: string;
    endIso: string;
    rangeMeta: { start: string; end: string; label: string; key: string };
    page: number;
    pageSize: number;
    exportAll: boolean;
  },
) {
  const sortCol = ["created_at", "status", "current_period_end"].includes(opts.sort)
    ? opts.sort
    : "created_at";

  let query = admin
    .from("subscriptions")
    .select(
      "id, account_id, status, plan_id, trial_start, trial_end, current_period_start, current_period_end, created_at, subscription_plans(name, monthly_price)",
      { count: "exact" },
    )
    .gte("created_at", opts.startIso)
    .lte("created_at", opts.endIso)
    .order(sortCol, { ascending: opts.ascending });

  if (opts.accountId) query = query.eq("account_id", opts.accountId);

  if (opts.q) {
    const safeQ = opts.q.replace(/[%_,.()]/g, " ").trim();
    if (safeQ) {
      const [{ data: namedAccounts }, { data: namedPlans }] = await Promise.all([
        admin.from("accounts").select("id").ilike("name", `%${safeQ}%`).limit(500),
        admin
          .from("subscription_plans")
          .select("id")
          .ilike("name", `%${safeQ}%`)
          .limit(100),
      ]);
      const orParts = [`status.ilike.%${safeQ}%`];
      const accountIds = (namedAccounts ?? []).map((row) => row.id);
      const planIds = (namedPlans ?? []).map((row) => row.id);
      if (accountIds.length) orParts.push(`account_id.in.(${accountIds.join(",")})`);
      if (planIds.length) orParts.push(`plan_id.in.(${planIds.join(",")})`);
      query = query.or(orParts.join(","));
    }
  }

  const { data, count, error } = await query.range(opts.from, opts.to);
  if (error) throw error;

  const rows = data ?? [];
  const accountIds = [...new Set(rows.map((r) => r.account_id))];
  const names = new Map<string, string>();
  if (accountIds.length) {
    const { data: accts } = await admin
      .from("accounts")
      .select("id, name")
      .in("id", accountIds);
    for (const a of accts ?? []) names.set(a.id, a.name);
  }

  const mapped = rows.map((r) => {
    const plan = Array.isArray(r.subscription_plans)
      ? r.subscription_plans[0]
      : r.subscription_plans;
    const planObj = plan as { name?: string; monthly_price?: number } | null;
    const price = Number(planObj?.monthly_price ?? 0);
    return {
      id: r.id,
      business: names.get(r.account_id) ?? r.account_id,
      accountId: r.account_id,
      plan: planObj?.name ?? null,
      status: r.status,
      startDate: r.current_period_start ?? r.created_at,
      expiryDate: r.current_period_end,
      trialStatus: r.status === "trialing" ? "trialing" : r.trial_end ? "ended" : "n/a",
      renewalDate: r.current_period_end,
      amount: price > 0 ? price : null,
      amountNote: price > 0 ? null : "No recorded plan price",
    };
  });

  return {
    range: opts.rangeMeta,
    summary: {
      total: count ?? 0,
      active: mapped.filter((m) => m.status === "active").length,
      trial: mapped.filter((m) => m.status === "trialing").length,
    },
    rows: mapped,
    page: opts.page,
    pageSize: opts.pageSize,
    total: count ?? 0,
    columns: [
      "business",
      "plan",
      "status",
      "startDate",
      "expiryDate",
      "trialStatus",
      "renewalDate",
      "amount",
    ],
  };
}

async function fetchWhatsapp(
  admin: ReturnType<typeof createAdminClient>,
  opts: {
    accountId: string | null;
    q: string;
    from: number;
    to: number;
    startIso: string;
    endIso: string;
    rangeMeta: { start: string; end: string; label: string; key: string };
    page: number;
    pageSize: number;
    exportAll: boolean;
    exportLimit: number;
  },
) {
  let acctQuery = admin
    .from("accounts")
    .select("id, name", { count: "exact" })
    .order("name", { ascending: true });
  if (opts.accountId) acctQuery = acctQuery.eq("id", opts.accountId);
  if (opts.q) acctQuery = acctQuery.ilike("name", `%${opts.q}%`);

  const limit = opts.exportAll ? opts.exportLimit : opts.to - opts.from + 1;
  const { data: accounts, count } = await acctQuery.range(
    opts.from,
    opts.from + limit - 1,
  );

  const rows = await Promise.all(
    (accounts ?? []).map(async (a) => {
      const { data: wa } = await admin
        .from("whatsapp_config")
        .select("id, phone_number_id, status")
        .eq("account_id", a.id)
        .limit(1)
        .maybeSingle();

      // Aggregate via conversation join — capped samples
      const [out, inn] = await Promise.all([
        admin
          .from("messages")
          .select("id, status, conversations!inner(account_id)")
          .eq("conversations.account_id", a.id)
          .in("sender_type", ["agent", "bot"])
          .gte("created_at", opts.startIso)
          .lte("created_at", opts.endIso)
          .limit(3000),
        admin
          .from("messages")
          .select("id, status, conversations!inner(account_id)")
          .eq("conversations.account_id", a.id)
          .eq("sender_type", "contact")
          .gte("created_at", opts.startIso)
          .lte("created_at", opts.endIso)
          .limit(3000),
      ]);

      let sent = 0;
      let delivered = 0;
      let read = 0;
      let failed = 0;
      for (const m of out.data ?? []) {
        sent += 1;
        if (m.status === "delivered") delivered += 1;
        if (m.status === "read") {
          read += 1;
          delivered += 1;
        }
        if (m.status === "failed") failed += 1;
      }

      return {
        accountId: a.id,
        business: a.name,
        whatsappAccount: wa?.phone_number_id
          ? `${String(wa.phone_number_id).slice(0, 6)}…`
          : wa
            ? "Configured"
            : "Not configured",
        whatsappStatus: wa?.status ?? "not_configured",
        sent,
        received: inn.data?.length ?? 0,
        delivered,
        read,
        failed,
        period: `${opts.rangeMeta.start.slice(0, 10)} → ${opts.rangeMeta.end.slice(0, 10)}`,
        capped: (out.data?.length ?? 0) >= 3000 || (inn.data?.length ?? 0) >= 3000,
      };
    }),
  );

  return {
    range: opts.rangeMeta,
    summary: {
      businesses: count ?? 0,
      totalSent: rows.reduce((s, r) => s + r.sent, 0),
      totalReceived: rows.reduce((s, r) => s + r.received, 0),
      note: "Per-business message samples are capped at 3,000 rows per direction.",
    },
    rows,
    page: opts.page,
    pageSize: opts.pageSize,
    total: count ?? 0,
    columns: [
      "business",
      "whatsappAccount",
      "sent",
      "received",
      "delivered",
      "read",
      "failed",
      "period",
    ],
  };
}

async function fetchUsage(
  admin: ReturnType<typeof createAdminClient>,
  opts: {
    accountId: string | null;
    q: string;
    from: number;
    to: number;
    rangeMeta: { start: string; end: string; label: string; key: string };
    page: number;
    pageSize: number;
    exportAll: boolean;
    exportLimit: number;
  },
) {
  let acctQuery = admin
    .from("accounts")
    .select("id, name, status", { count: "exact" })
    .order("created_at", { ascending: false });
  if (opts.accountId) acctQuery = acctQuery.eq("id", opts.accountId);
  if (opts.q) acctQuery = acctQuery.ilike("name", `%${opts.q}%`);

  const limit = opts.exportAll ? opts.exportLimit : opts.to - opts.from + 1;
  const { data: accounts, count } = await acctQuery.range(
    opts.from,
    opts.from + limit - 1,
  );

  const rows = await Promise.all(
    (accounts ?? []).map(async (a) => {
      const [ent, usage] = await Promise.all([
        getAccountEntitlements(a.id),
        getAccountUsage(a.id),
      ]);
      const percentages = [
        pct(usage.operators, ent.limits.operators),
        pct(usage.contacts, ent.limits.contacts),
        pct(usage.monthly_messages, ent.limits.monthly_messages),
        pct(usage.campaigns, ent.limits.campaigns),
        pct(usage.automations, ent.limits.automations),
      ];
      const usagePercent = Math.max(0, ...percentages);
      return {
        accountId: a.id,
        business: a.name,
        plan: ent.planName,
        usersUsed: usage.operators,
        usersAllowed: ent.limits.operators,
        contactsUsed: usage.contacts,
        contactsAllowed: ent.limits.contacts,
        messagesUsed: usage.monthly_messages,
        messagesAllowed: ent.limits.monthly_messages,
        campaigns: usage.campaigns,
        campaignsAllowed: ent.limits.campaigns,
        automations: usage.automations,
        automationsAllowed: ent.limits.automations,
        usagePercent,
        limitStatus: limitStatus(usagePercent),
      };
    }),
  );

  return {
    range: opts.rangeMeta,
    summary: {
      total: count ?? 0,
      approaching: rows.filter((r) => r.limitStatus === "approaching").length,
      high: rows.filter((r) => r.limitStatus === "high").length,
      exceeded: rows.filter((r) => r.limitStatus === "exceeded").length,
    },
    rows,
    page: opts.page,
    pageSize: opts.pageSize,
    total: count ?? 0,
    columns: [
      "business",
      "plan",
      "usersUsed",
      "usersAllowed",
      "contactsUsed",
      "contactsAllowed",
      "messagesUsed",
      "messagesAllowed",
      "campaigns",
      "automations",
      "usagePercent",
      "limitStatus",
    ],
  };
}

async function fetchAdminActivity(
  admin: ReturnType<typeof createAdminClient>,
  opts: {
    accountId: string | null;
    q: string;
    from: number;
    to: number;
    ascending: boolean;
    sort: string;
    startIso: string;
    endIso: string;
    rangeMeta: { start: string; end: string; label: string; key: string };
    page: number;
    pageSize: number;
    exportAll: boolean;
  },
) {
  const sortCol = opts.sort === "action" ? "action" : "created_at";

  let query = admin
    .from("audit_logs")
    .select(
      "id, action, actor_user_id, target_account_id, resource_type, resource_id, created_at",
      { count: "exact" },
    )
    .gte("created_at", opts.startIso)
    .lte("created_at", opts.endIso)
    .order(sortCol, { ascending: opts.ascending })
    .range(opts.from, opts.to);

  if (opts.accountId) query = query.eq("target_account_id", opts.accountId);
  if (opts.q) query = query.ilike("action", `%${opts.q}%`);

  const { data, count, error } = await query;
  if (error) throw error;

  const actorIds = [
    ...new Set(
      (data ?? []).map((r) => r.actor_user_id).filter(Boolean) as string[],
    ),
  ];
  const accountIds = [
    ...new Set(
      (data ?? [])
        .map((r) => r.target_account_id)
        .filter(Boolean) as string[],
    ),
  ];

  const actors = new Map<
    string,
    { email: string | null; full_name: string | null; account_role: string | null }
  >();
  if (actorIds.length) {
    const { data: profiles } = await admin
      .from("profiles")
      .select("user_id, email, full_name, account_role")
      .in("user_id", actorIds);
    for (const p of profiles ?? []) {
      actors.set(p.user_id, {
        email: p.email,
        full_name: p.full_name,
        account_role: p.account_role,
      });
    }
  }

  const businesses = new Map<string, string>();
  if (accountIds.length) {
    const { data: accts } = await admin
      .from("accounts")
      .select("id, name")
      .in("id", accountIds);
    for (const a of accts ?? []) businesses.set(a.id, a.name);
  }

  const mapped = (data ?? []).map((r) => {
    const actor = r.actor_user_id ? actors.get(r.actor_user_id) : null;
    const isSuper = r.actor_user_id
      ? isSuperAdminUserId(r.actor_user_id)
      : false;
    return {
      id: r.id,
      createdAt: r.created_at,
      actor: actor?.full_name || actor?.email || r.actor_user_id,
      role: isSuper ? "super_admin" : actor?.account_role ?? null,
      business: r.target_account_id
        ? businesses.get(r.target_account_id) ?? r.target_account_id
        : null,
      action: r.action,
      targetType: r.resource_type,
      targetId: r.resource_id,
      result: "ok",
    };
  });

  return {
    range: opts.rangeMeta,
    summary: { total: count ?? 0 },
    rows: mapped,
    page: opts.page,
    pageSize: opts.pageSize,
    total: count ?? 0,
    columns: [
      "createdAt",
      "actor",
      "role",
      "business",
      "action",
      "targetType",
      "targetId",
      "result",
    ],
  };
}
