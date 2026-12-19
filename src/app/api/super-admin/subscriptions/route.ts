import { NextResponse } from "next/server";

import { toErrorResponse } from "@/lib/auth/account";
import { writeAuditLog } from "@/lib/saas/audit";
import { requireSuperAdmin } from "@/lib/saas/authz";

const STATUSES = [
  "trialing",
  "active",
  "past_due",
  "suspended",
  "cancelled",
  "expired",
] as const;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  try {
    const { admin } = await requireSuperAdmin();
    const url = new URL(request.url);
    const status = url.searchParams.get("status")?.trim() ?? "";
    const page = Math.max(1, Number(url.searchParams.get("page") ?? "1") || 1);
    const pageSize = Math.min(
      100,
      Math.max(1, Number(url.searchParams.get("pageSize") ?? "25") || 25),
    );
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    let query = admin
      .from("subscriptions")
      .select(
        "id, account_id, plan_id, status, billing_cycle, trial_start, trial_end, current_period_start, current_period_end, created_at, updated_at, subscription_plans(id, name), accounts(id, name, status)",
        { count: "exact" },
      )
      .order("updated_at", { ascending: false })
      .range(from, to);

    if ((STATUSES as readonly string[]).includes(status)) {
      query = query.eq("status", status);
    }

    const { data, error, count } = await query;
    if (error) {
      console.error("[GET subscriptions]", error);
      return NextResponse.json({ error: "Failed to load subscriptions" }, { status: 500 });
    }

    return NextResponse.json({
      subscriptions: data ?? [],
      page,
      pageSize,
      total: count ?? 0,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

/** Assign or replace a subscription for an account. */
export async function POST(request: Request) {
  try {
    const { userId, admin } = await requireSuperAdmin();
    const body = (await request.json().catch(() => null)) as {
      accountId?: unknown;
      planId?: unknown;
      status?: unknown;
      billingCycle?: unknown;
      trialDays?: unknown;
    } | null;

    const accountId = typeof body?.accountId === "string" ? body.accountId : "";
    const planId = typeof body?.planId === "string" ? body.planId : "";
    if (!UUID_RE.test(accountId) || !UUID_RE.test(planId)) {
      return NextResponse.json({ error: "accountId and planId are required" }, { status: 400 });
    }

    const status =
      typeof body?.status === "string" && (STATUSES as readonly string[]).includes(body.status)
        ? body.status
        : "trialing";
    const billingCycle =
      body?.billingCycle === "annual" ? "annual" : "monthly";
    const trialDays =
      typeof body?.trialDays === "number" && body.trialDays >= 0
        ? body.trialDays
        : 14;

    const now = new Date();
    const trialEnd = new Date(now);
    trialEnd.setDate(trialEnd.getDate() + trialDays);
    const periodEnd = new Date(now);
    if (billingCycle === "annual") {
      periodEnd.setFullYear(periodEnd.getFullYear() + 1);
    } else {
      periodEnd.setMonth(periodEnd.getMonth() + 1);
    }

    const row = {
      account_id: accountId,
      plan_id: planId,
      status,
      billing_cycle: billingCycle,
      trial_start: status === "trialing" ? now.toISOString() : null,
      trial_end: status === "trialing" ? trialEnd.toISOString() : null,
      current_period_start: now.toISOString(),
      current_period_end:
        status === "trialing" ? trialEnd.toISOString() : periodEnd.toISOString(),
    };

    const { data, error } = await admin
      .from("subscriptions")
      .upsert(row, { onConflict: "account_id" })
      .select("*")
      .single();

    if (error || !data) {
      console.error("[POST subscriptions]", error);
      return NextResponse.json({ error: "Failed to assign subscription" }, { status: 500 });
    }

    await writeAuditLog({
      actorUserId: userId,
      targetAccountId: accountId,
      action: "subscription.assigned",
      resourceType: "subscription",
      resourceId: data.id,
      metadata: { planId, status, billingCycle },
    });

    return NextResponse.json({ subscription: data }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
