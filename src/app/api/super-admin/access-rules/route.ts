import { NextResponse } from "next/server";

import { toErrorResponse } from "@/lib/auth/account";
import { writeAuditLog } from "@/lib/saas/audit";
import { requireSuperAdmin } from "@/lib/saas/authz";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  try {
    const { admin } = await requireSuperAdmin();
    const url = new URL(request.url);
    const accountId = url.searchParams.get("accountId")?.trim() ?? "";

    let query = admin
      .from("subscription_access_rules")
      .select(
        "id, subscription_id, account_id, start_date, start_time, end_date, end_time, starts_at, ends_at, quick_range, status, cancelled_at, created_at, accounts(name)",
      )
      .order("created_at", { ascending: false });

    if (UUID_RE.test(accountId)) {
      query = query.eq("account_id", accountId);
    }

    const { data, error } = await query;
    if (error) {
      if (error.message?.includes("subscription_access_rules")) {
        return NextResponse.json({
          activeRules: [],
          removedRules: [],
          migrationRequired: true,
        });
      }
      console.error("[GET /api/super-admin/access-rules]", error);
      return NextResponse.json(
        { error: "Failed to load access rules" },
        { status: 500 },
      );
    }

    const nowMs = Date.now();
    const normalized = (data ?? []).map((row) => {
      const accountObj = Array.isArray(row.accounts)
        ? row.accounts[0]
        : (row.accounts as { name?: string } | null);
      const endsMs = new Date(row.ends_at as string).getTime();
      const effectiveStatus =
        row.status === "active" && Number.isFinite(endsMs) && endsMs < nowMs
          ? "expired"
          : (row.status as string);

      return {
        id: row.id as string,
        subscriptionId: row.subscription_id as string | null,
        accountId: row.account_id as string,
        accountName: accountObj?.name ?? null,
        startDate: row.start_date as string,
        startTime: row.start_time as string,
        endDate: row.end_date as string,
        endTime: row.end_time as string,
        startsAt: row.starts_at as string,
        endsAt: row.ends_at as string,
        quickRange: row.quick_range as string,
        status: effectiveStatus,
        cancelledAt: row.cancelled_at as string | null,
        createdAt: row.created_at as string,
      };
    });

    const activeRules = normalized.filter((r) => r.status === "active");
    const removedRules = normalized.filter((r) => r.status !== "active");

    return NextResponse.json({ activeRules, removedRules });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const { userId: actorId, admin } = await requireSuperAdmin();
    const body = (await request.json().catch(() => null)) as {
      accountId?: unknown;
      subscriptionId?: unknown;
      startDate?: unknown;
      startTime?: unknown;
      endDate?: unknown;
      endTime?: unknown;
      quickRange?: unknown;
    } | null;

    const accountId = typeof body?.accountId === "string" ? body.accountId : "";
    const subscriptionId =
      typeof body?.subscriptionId === "string" && UUID_RE.test(body.subscriptionId)
        ? body.subscriptionId
        : null;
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
        { error: "Select a valid business for the access rule" },
        { status: 400 },
      );
    }

    if (!startDate || !startTime || !endDate || !endTime) {
      return NextResponse.json(
        { error: "Start date, start time, end date, and end time are required" },
        { status: 400 },
      );
    }

    const startsAt = new Date(`${startDate}T${startTime}`);
    const endsAt = new Date(`${endDate}T${endTime}`);
    if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) {
      return NextResponse.json(
        { error: "Invalid date or time format" },
        { status: 400 },
      );
    }
    if (endsAt.getTime() <= startsAt.getTime()) {
      return NextResponse.json(
        { error: "End date/time must be strictly after start date/time" },
        { status: 400 },
      );
    }

    // Check for overlapping active rules on the same business
    const { data: existingActive } = await admin
      .from("subscription_access_rules")
      .select("id, starts_at, ends_at")
      .eq("account_id", accountId)
      .eq("status", "active");

    const overlaps = (existingActive ?? []).some((rule) => {
      const s = new Date(rule.starts_at as string).getTime();
      const e = new Date(rule.ends_at as string).getTime();
      return startsAt.getTime() < e && endsAt.getTime() > s;
    });
    if (overlaps) {
      return NextResponse.json(
        { error: "This schedule overlaps an existing active access rule for this business" },
        { status: 409 },
      );
    }

    let resolvedSubId = subscriptionId;
    if (!resolvedSubId) {
      const { data: sub } = await admin
        .from("subscriptions")
        .select("id")
        .eq("account_id", accountId)
        .maybeSingle();
      resolvedSubId = (sub?.id as string | undefined) ?? null;
    }

    const { data: created, error } = await admin
      .from("subscription_access_rules")
      .insert({
        account_id: accountId,
        subscription_id: resolvedSubId,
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

    if (error || !created) {
      console.error("[POST /api/super-admin/access-rules]", error);
      return NextResponse.json(
        { error: error?.message ?? "Failed to save access rule" },
        { status: 500 },
      );
    }

    await writeAuditLog({
      actorUserId: actorId,
      targetAccountId: accountId,
      action: "subscription.access_rule_created",
      resourceType: "subscription_access_rule",
      resourceId: created.id as string,
      metadata: { startDate, startTime, endDate, endTime, quickRange },
    });

    return NextResponse.json({ rule: created }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
