import { NextResponse } from "next/server";

import { toErrorResponse } from "@/lib/auth/account";
import { writeAuditLog } from "@/lib/saas/audit";
import { requireSuperAdmin } from "@/lib/saas/authz";
import { validateScheduleWindow } from "@/lib/saas/schedule-utils";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Unified transaction-safe / compensating endpoint for Assign / Access Scheduling:
 * 1. Validates business, plan, dates/times, and non-overlapping active rules.
 * 2. Upserts the business subscription with selected plan & window dates.
 * 3. Creates the active access rule linked to that subscription.
 * 4. Rolls back subscription changes if access-rule creation fails.
 */
export async function POST(request: Request) {
  try {
    const { userId: actorId, admin } = await requireSuperAdmin();
    const body = (await request.json().catch(() => null)) as {
      accountId?: unknown;
      planId?: unknown;
      billingCycle?: unknown;
      startDate?: unknown;
      startTime?: unknown;
      endDate?: unknown;
      endTime?: unknown;
      quickRange?: unknown;
    } | null;

    const accountId = typeof body?.accountId === "string" ? body.accountId.trim() : "";
    const planId = typeof body?.planId === "string" ? body.planId.trim() : "";
    const billingCycle = body?.billingCycle === "annual" ? "annual" : "monthly";
    const startDate = typeof body?.startDate === "string" ? body.startDate.trim() : "";
    const startTime = typeof body?.startTime === "string" ? body.startTime.trim() : "";
    const endDate = typeof body?.endDate === "string" ? body.endDate.trim() : "";
    const endTime = typeof body?.endTime === "string" ? body.endTime.trim() : "";
    const quickRange =
      typeof body?.quickRange === "string" && body.quickRange.trim()
        ? body.quickRange.trim()
        : "custom";

    if (!UUID_RE.test(accountId)) {
      return NextResponse.json(
        { error: "Select a valid Business / Customer." },
        { status: 400 },
      );
    }
    if (!UUID_RE.test(planId)) {
      return NextResponse.json(
        { error: "Select a valid Subscription Plan." },
        { status: 400 },
      );
    }

    const windowCheck = validateScheduleWindow(
      startDate,
      startTime,
      endDate,
      endTime,
    );
    if (!windowCheck.ok) {
      return NextResponse.json({ error: windowCheck.error }, { status: 400 });
    }
    const { startsAt, endsAt } = windowCheck;

    // Verify business & plan exist
    const [{ data: business }, { data: plan }] = await Promise.all([
      admin.from("accounts").select("id, name, status").eq("id", accountId).maybeSingle(),
      admin.from("subscription_plans").select("id, name, is_active").eq("id", planId).maybeSingle(),
    ]);

    if (!business) {
      return NextResponse.json({ error: "Business not found." }, { status: 404 });
    }
    if (!plan) {
      return NextResponse.json({ error: "Subscription plan not found." }, { status: 404 });
    }

    // Check for overlapping active access rules BEFORE mutating subscription
    const { data: existingActive, error: overlapCheckErr } = await admin
      .from("subscription_access_rules")
      .select("id, starts_at, ends_at")
      .eq("account_id", accountId)
      .eq("status", "active");

    if (overlapCheckErr) {
      console.error("[POST /api/super-admin/subscriptions/schedule] overlap check:", overlapCheckErr);
      return NextResponse.json(
        { error: overlapCheckErr.message || "Failed to validate existing access rules." },
        { status: 500 },
      );
    }

    const overlaps = (existingActive ?? []).some((rule) => {
      const s = new Date(rule.starts_at as string).getTime();
      const e = new Date(rule.ends_at as string).getTime();
      return startsAt.getTime() < e && endsAt.getTime() > s;
    });

    if (overlaps) {
      return NextResponse.json(
        {
          error:
            "This schedule overlaps an existing active access rule for this business.",
        },
        { status: 409 },
      );
    }

    // Snapshot existing subscription for compensating rollback on partial failure
    const { data: prevSub } = await admin
      .from("subscriptions")
      .select("*")
      .eq("account_id", accountId)
      .maybeSingle();

    const subRow = {
      account_id: accountId,
      plan_id: planId,
      status: "active",
      billing_cycle: billingCycle,
      current_period_start: startsAt.toISOString(),
      current_period_end: endsAt.toISOString(),
    };

    const { data: savedSub, error: subErr } = await admin
      .from("subscriptions")
      .upsert(subRow, { onConflict: "account_id" })
      .select("*")
      .single();

    if (subErr || !savedSub) {
      console.error("[POST /api/super-admin/subscriptions/schedule] sub upsert:", subErr);
      return NextResponse.json(
        { error: subErr?.message ?? "Failed to save subscription." },
        { status: 500 },
      );
    }

    const { data: savedRule, error: ruleErr } = await admin
      .from("subscription_access_rules")
      .insert({
        account_id: accountId,
        subscription_id: savedSub.id,
        start_date: startDate,
        start_time: startTime,
        end_date: endDate,
        end_time: endTime,
        starts_at: startsAt.toISOString(),
        ends_at: endsAt.toISOString(),
        quick_range: quickRange,
        status: "active",
        created_by: actorId,
      })
      .select("*")
      .single();

    if (ruleErr || !savedRule) {
      // Compensating rollback of subscription change
      if (prevSub) {
        await admin
          .from("subscriptions")
          .update({
            plan_id: prevSub.plan_id,
            status: prevSub.status,
            billing_cycle: prevSub.billing_cycle,
            current_period_start: prevSub.current_period_start,
            current_period_end: prevSub.current_period_end,
          })
          .eq("id", savedSub.id);
      } else {
        await admin.from("subscriptions").delete().eq("id", savedSub.id);
      }
      console.error("[POST /api/super-admin/subscriptions/schedule] rule insert:", ruleErr);
      return NextResponse.json(
        { error: ruleErr?.message ?? "Failed to save access rule." },
        { status: 500 },
      );
    }

    await writeAuditLog({
      actorUserId: actorId,
      targetAccountId: accountId,
      action: "subscription.assigned_and_scheduled",
      resourceType: "subscription_access_rule",
      resourceId: savedRule.id as string,
      metadata: {
        planId,
        planName: plan.name,
        startDate,
        startTime,
        endDate,
        endTime,
        quickRange,
      },
    });

    return NextResponse.json(
      { subscription: savedSub, rule: savedRule },
      { status: 201 },
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
