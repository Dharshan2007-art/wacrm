import { NextResponse } from "next/server";

import { toErrorResponse } from "@/lib/auth/account";
import { buildAuthCallbackRedirectUrl } from "@/lib/auth/email-config";
import { writeAuditLog } from "@/lib/saas/audit";
import { requireSuperAdmin } from "@/lib/saas/authz";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  try {
    const { admin } = await requireSuperAdmin();
    const url = new URL(request.url);
    const q = url.searchParams.get("q")?.trim() ?? "";
    const status = url.searchParams.get("status")?.trim() ?? "";
    const planId = url.searchParams.get("planId")?.trim() ?? "";
    const sort = url.searchParams.get("sort")?.trim() ?? "created_at";
    const order = url.searchParams.get("order") === "asc";
    const page = Math.max(1, Number(url.searchParams.get("page") ?? "1") || 1);
    const pageSize = Math.min(
      200,
      Math.max(1, Number(url.searchParams.get("pageSize") ?? "25") || 25),
    );
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    const sortCol = ["name", "created_at", "updated_at", "status"].includes(sort)
      ? sort
      : "created_at";

    // Owner/email/id search: resolve matching account IDs first (server-side).
    let idFilter: string[] | null = null;
    if (q) {
      const ids = new Set<string>();
      if (UUID_RE.test(q)) {
        ids.add(q);
      }

      const { data: byName } = await admin
        .from("accounts")
        .select("id")
        .ilike("name", `%${q}%`)
        .limit(500);
      for (const row of byName ?? []) ids.add(row.id);

      const { data: ownerProfiles } = await admin
        .from("profiles")
        .select("user_id, email, full_name")
        .or(`email.ilike.%${q}%,full_name.ilike.%${q}%`)
        .limit(200);
      const ownerUserIds = (ownerProfiles ?? []).map((p) => p.user_id);
      if (ownerUserIds.length) {
        const { data: owned } = await admin
          .from("accounts")
          .select("id")
          .in("owner_user_id", ownerUserIds);
        for (const row of owned ?? []) ids.add(row.id);
      }

      idFilter = [...ids];
      if (idFilter.length === 0) {
        return NextResponse.json({
          businesses: [],
          page,
          pageSize,
          total: 0,
        });
      }
    }

    // Plan filter: resolve account IDs from subscriptions first (server-side).
    if (planId) {
      const { data: planSubs } = await admin
        .from("subscriptions")
        .select("account_id")
        .eq("plan_id", planId);
      const planAccountIds = (planSubs ?? []).map((s) => s.account_id as string);
      if (planAccountIds.length === 0) {
        return NextResponse.json({
          businesses: [],
          page,
          pageSize,
          total: 0,
        });
      }
      idFilter = idFilter
        ? idFilter.filter((id) => planAccountIds.includes(id))
        : planAccountIds;
      if (idFilter.length === 0) {
        return NextResponse.json({
          businesses: [],
          page,
          pageSize,
          total: 0,
        });
      }
    }

    let query = admin
      .from("accounts")
      .select(
        "id, name, status, owner_user_id, created_at, updated_at, default_currency",
        { count: "exact" },
      )
      .order(sortCol, { ascending: order })
      .range(from, to);

    if (status === "active" || status === "suspended") {
      query = query.eq("status", status);
    }
    if (idFilter) {
      query = query.in("id", idFilter);
    }

    const { data, error, count } = await query;
    if (error) {
      console.error("[GET /api/super-admin/businesses]", error);
      return NextResponse.json({ error: "Failed to load businesses" }, { status: 500 });
    }

    const rows = data ?? [];
    const accountIds = rows.map((a) => a.id);

    const ownerIds = [...new Set(rows.map((a) => a.owner_user_id).filter(Boolean))];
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

    const { data: subs } = accountIds.length
      ? await admin
          .from("subscriptions")
          .select("account_id, status, plan_id, subscription_plans(id, name)")
          .in("account_id", accountIds)
      : { data: [] as Array<{
          account_id: string;
          status: string;
          plan_id: string;
          subscription_plans: unknown;
        }> };

    const subByAccount = new Map(
      (subs ?? []).map((s) => {
        const plan = Array.isArray(s.subscription_plans)
          ? s.subscription_plans[0]
          : s.subscription_plans;
        return [
          s.account_id,
          {
            status: s.status,
            planId: s.plan_id,
            planName: (plan as { name?: string } | null)?.name ?? null,
          },
        ] as const;
      }),
    );

    // Lightweight list — no per-row usage N+1 (detail page has full usage).
    const enriched = rows.map((a) => ({
      id: a.id,
      name: a.name,
      status: a.status,
      created_at: a.created_at,
      updated_at: a.updated_at,
      owner_user_id: a.owner_user_id,
      admin: owners.get(a.owner_user_id) ?? null,
      memberCount: memberCounts[a.id] ?? 0,
      subscription: subByAccount.get(a.id) ?? null,
      lastActivity: a.updated_at,
    }));

    return NextResponse.json({
      businesses: enriched,
      page,
      pageSize,
      total: count ?? 0,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const { userId, admin } = await requireSuperAdmin();
    const body = (await request.json().catch(() => null)) as {
      name?: unknown;
      adminEmail?: unknown;
      adminName?: unknown;
      planId?: unknown;
    } | null;

    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const adminEmail =
      typeof body?.adminEmail === "string" ? body.adminEmail.trim().toLowerCase() : "";
    const adminName =
      typeof body?.adminName === "string" ? body.adminName.trim() : "";
    const planId = typeof body?.planId === "string" ? body.planId : null;

    if (!name || name.length > 120) {
      return NextResponse.json({ error: "Business name is required (max 120 chars)" }, { status: 400 });
    }
    if (!EMAIL_RE.test(adminEmail)) {
      return NextResponse.json({ error: "A valid admin email is required" }, { status: 400 });
    }

    const redirectTo = buildAuthCallbackRedirectUrl("/reset-password");
    const { data: invited, error: inviteErr } = await admin.auth.admin.inviteUserByEmail(
      adminEmail,
      {
        data: { full_name: adminName || name },
        redirectTo,
      },
    );

    if (inviteErr || !invited.user) {
      const { data: listed } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
      const existing = listed?.users?.find(
        (u) => u.email?.toLowerCase() === adminEmail,
      );
      if (!existing) {
        console.error("[POST businesses] invite failed:", inviteErr);
        return NextResponse.json(
          { error: inviteErr?.message ?? "Failed to invite admin user" },
          { status: 400 },
        );
      }
      const { data: owned } = await admin
        .from("accounts")
        .select("id, name")
        .eq("owner_user_id", existing.id)
        .maybeSingle();
      if (owned) {
        return NextResponse.json(
          {
            error: `That user already owns business "${owned.name}". Use a new email for a new business.`,
          },
          { status: 409 },
        );
      }
      return NextResponse.json(
        { error: "User exists but has no owned account; contact support to attach." },
        { status: 409 },
      );
    }

    const ownerId = invited.user.id;
    let account: { id: string; name: string } | null = null;
    for (let i = 0; i < 8; i++) {
      const { data } = await admin
        .from("accounts")
        .select("id, name")
        .eq("owner_user_id", ownerId)
        .maybeSingle();
      if (data) {
        account = data;
        break;
      }
      await new Promise((r) => setTimeout(r, 250));
    }

    if (!account) {
      const { data: created, error: createErr } = await admin
        .from("accounts")
        .insert({ name, owner_user_id: ownerId, status: "active" })
        .select("id, name")
        .single();
      if (createErr || !created) {
        console.error("[POST businesses] create account:", createErr);
        return NextResponse.json({ error: "Failed to create business account" }, { status: 500 });
      }
      account = created;
      await admin
        .from("profiles")
        .update({
          account_id: created.id,
          account_role: "owner",
          full_name: adminName || name,
        })
        .eq("user_id", ownerId);
    } else {
      await admin
        .from("accounts")
        .update({ name, status: "active" })
        .eq("id", account.id);
      await admin
        .from("profiles")
        .update({
          account_role: "owner",
          full_name: adminName || undefined,
        })
        .eq("user_id", ownerId);
      account = { ...account, name };
    }

    if (planId) {
      const now = new Date();
      const trialEnd = new Date(now);
      trialEnd.setDate(trialEnd.getDate() + 14);
      const { data: sub } = await admin.from("subscriptions").upsert(
        {
          account_id: account.id,
          plan_id: planId,
          status: "trialing",
          billing_cycle: "monthly",
          trial_start: now.toISOString(),
          trial_end: trialEnd.toISOString(),
          current_period_start: now.toISOString(),
          current_period_end: trialEnd.toISOString(),
        },
        { onConflict: "account_id" },
      ).select("id, plan_id, status").single();

      if (sub) {
        await admin.from("subscription_history").insert({
          subscription_id: sub.id,
          account_id: account.id,
          actor_user_id: userId,
          from_status: null,
          to_status: "trialing",
          from_plan_id: null,
          to_plan_id: planId,
          note: "Assigned on business create",
        });
      }
    }

    await writeAuditLog({
      actorUserId: userId,
      targetAccountId: account.id,
      action: "business.created",
      resourceType: "account",
      resourceId: account.id,
      metadata: { name, adminEmail },
    });

    return NextResponse.json(
      {
        business: account,
        admin: { userId: ownerId, email: adminEmail },
        invited: true,
      },
      { status: 201 },
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
