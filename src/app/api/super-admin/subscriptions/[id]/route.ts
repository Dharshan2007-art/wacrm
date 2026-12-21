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

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { userId, admin } = await requireSuperAdmin();
    const { id } = await params;
    if (!UUID_RE.test(id)) {
      return NextResponse.json({ error: "Invalid subscription id" }, { status: 400 });
    }

    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    if (!body) {
      return NextResponse.json({ error: "Invalid body" }, { status: 400 });
    }

    const { data: existing } = await admin
      .from("subscriptions")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (!existing) {
      return NextResponse.json({ error: "Subscription not found" }, { status: 404 });
    }

    const updates: Record<string, unknown> = {};
    if (
      typeof body.status === "string" &&
      (STATUSES as readonly string[]).includes(body.status)
    ) {
      updates.status = body.status;
    }
    if (typeof body.planId === "string" && UUID_RE.test(body.planId)) {
      updates.plan_id = body.planId;
    }
    if (body.billingCycle === "monthly" || body.billingCycle === "annual") {
      updates.billing_cycle = body.billingCycle;
    }
    if (typeof body.startDate === "string" && body.startDate) {
      const d = new Date(body.startDate);
      if (!Number.isNaN(d.getTime())) updates.current_period_start = d.toISOString();
    }
    if (typeof body.expiryDate === "string" && body.expiryDate) {
      const d = new Date(body.expiryDate);
      if (!Number.isNaN(d.getTime())) updates.current_period_end = d.toISOString();
    }
    if (body.renew === true) {
      const base = existing.current_period_end
        ? new Date(Math.max(Date.now(), new Date(existing.current_period_end).getTime()))
        : new Date();
      if (existing.billing_cycle === "annual") {
        base.setFullYear(base.getFullYear() + 1);
      } else {
        base.setMonth(base.getMonth() + 1);
      }
      updates.current_period_end = base.toISOString();
      updates.status = "active";
    }

    // Extend trial by N days from max(now, current trial_end)
    if (typeof body.extendTrialDays === "number" && body.extendTrialDays > 0) {
      const base = existing.trial_end
        ? new Date(Math.max(Date.now(), new Date(existing.trial_end).getTime()))
        : new Date();
      base.setDate(base.getDate() + body.extendTrialDays);
      updates.trial_end = base.toISOString();
      updates.status = "trialing";
      if (!existing.trial_start) updates.trial_start = new Date().toISOString();
    }

    if (body.startTrial === true) {
      const days =
        typeof body.trialDays === "number" && body.trialDays >= 0
          ? body.trialDays
          : 14;
      const now = new Date();
      const end = new Date(now);
      end.setDate(end.getDate() + days);
      updates.status = "trialing";
      updates.trial_start = now.toISOString();
      updates.trial_end = end.toISOString();
      updates.current_period_start = now.toISOString();
      updates.current_period_end = end.toISOString();
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ error: "No valid fields" }, { status: 400 });
    }

    const { data, error } = await admin
      .from("subscriptions")
      .update(updates)
      .eq("id", id)
      .select("*")
      .maybeSingle();

    if (error || !data) {
      console.error("[PATCH subscriptions]", error);
      return NextResponse.json({ error: "Update failed" }, { status: 500 });
    }

    let action = "subscription.changed";
    if (updates.status === "suspended") action = "subscription.suspended";
    if (updates.status === "active" && existing.status === "suspended") {
      action = "subscription.reactivated";
    }
    if (updates.status === "cancelled") action = "subscription.cancelled";
    if (body.startTrial === true) action = "subscription.trial_started";
    if (typeof body.extendTrialDays === "number") {
      action = "subscription.trial_extended";
    }

    await writeAuditLog({
      actorUserId: userId,
      targetAccountId: existing.account_id,
      action,
      resourceType: "subscription",
      resourceId: id,
      metadata: updates,
    });

    // Best-effort history row (requires migration 072)
    await admin.from("subscription_history").insert({
      subscription_id: id,
      account_id: existing.account_id,
      actor_user_id: userId,
      from_status: existing.status,
      to_status: (updates.status as string) ?? existing.status,
      from_plan_id: existing.plan_id,
      to_plan_id: (updates.plan_id as string) ?? existing.plan_id,
      note: action,
      metadata: updates,
    });

    return NextResponse.json({ subscription: data });
  } catch (err) {
    return toErrorResponse(err);
  }
}
