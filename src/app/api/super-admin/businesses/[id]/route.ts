import { NextResponse } from "next/server";

import { toErrorResponse } from "@/lib/auth/account";
import { writeAuditLog } from "@/lib/saas/audit";
import { requireSuperAdmin } from "@/lib/saas/authz";
import {
  getAccountEntitlements,
  getAccountUsage,
} from "@/lib/saas/entitlements";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { admin } = await requireSuperAdmin();
    const { id } = await params;
    if (!UUID_RE.test(id)) {
      return NextResponse.json({ error: "Invalid business id" }, { status: 400 });
    }

    const { data: account, error } = await admin
      .from("accounts")
      .select("id, name, status, owner_user_id, created_at, updated_at, default_currency")
      .eq("id", id)
      .maybeSingle();

    if (error || !account) {
      return NextResponse.json({ error: "Business not found" }, { status: 404 });
    }

    const [
      { data: members },
      { data: subscription },
      entitlements,
      usage,
      { data: whatsapp },
      { data: audit },
      { data: history },
    ] = await Promise.all([
      admin
        .from("profiles")
        .select("user_id, full_name, email, account_role, is_active, created_at")
        .eq("account_id", id)
        .order("created_at", { ascending: true }),
      admin
        .from("subscriptions")
        .select(
          "id, status, billing_cycle, trial_start, trial_end, current_period_start, current_period_end, plan_id, created_at, updated_at, subscription_plans(id, name, monthly_price, annual_price, limits, features, trial_days)",
        )
        .eq("account_id", id)
        .maybeSingle(),
      getAccountEntitlements(id),
      getAccountUsage(id),
      admin
        .from("whatsapp_config")
        .select("id, status, phone_number_id, waba_id, connected_at, created_at, updated_at")
        .eq("account_id", id),
      admin
        .from("audit_logs")
        .select(
          "id, action, actor_user_id, resource_type, resource_id, metadata, created_at",
        )
        .eq("target_account_id", id)
        .order("created_at", { ascending: false })
        .limit(50),
      admin
        .from("subscription_history")
        .select("*")
        .eq("account_id", id)
        .order("created_at", { ascending: false })
        .limit(50),
    ]);

    // Strip secrets — never return access tokens
    const whatsappSafe = (whatsapp ?? []).map((w) => ({
      id: w.id,
      status: w.status,
      phoneNumberId: w.phone_number_id ? `${String(w.phone_number_id).slice(0, 4)}…` : null,
      wabaId: w.waba_id ? `${String(w.waba_id).slice(0, 4)}…` : null,
      connectedAt: w.connected_at,
      createdAt: w.created_at,
      updatedAt: w.updated_at,
    }));

    return NextResponse.json({
      business: account,
      members: members ?? [],
      subscription: subscription ?? null,
      entitlements,
      usage,
      whatsapp: whatsappSafe,
      activity: audit ?? [],
      subscriptionHistory: history ?? [],
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { userId, admin } = await requireSuperAdmin();
    const { id } = await params;
    if (!UUID_RE.test(id)) {
      return NextResponse.json({ error: "Invalid business id" }, { status: 400 });
    }

    const body = (await request.json().catch(() => null)) as {
      name?: unknown;
      status?: unknown;
      default_currency?: unknown;
      planId?: unknown;
    } | null;

    const updates: Record<string, unknown> = {};
    if (typeof body?.name === "string") {
      const name = body.name.trim();
      if (!name || name.length > 120) {
        return NextResponse.json({ error: "Invalid name" }, { status: 400 });
      }
      updates.name = name;
    }
    if (body?.status === "active" || body?.status === "suspended") {
      updates.status = body.status;
    }
    if (typeof body?.default_currency === "string" && body.default_currency.length === 3) {
      updates.default_currency = body.default_currency.toUpperCase();
    }

    if (Object.keys(updates).length > 0) {
      const { data, error } = await admin
        .from("accounts")
        .update(updates)
        .eq("id", id)
        .select("id, name, status, owner_user_id, created_at, updated_at, default_currency")
        .maybeSingle();

      if (error || !data) {
        console.error("[PATCH businesses]", error);
        return NextResponse.json({ error: "Update failed" }, { status: 500 });
      }

      let action = "business.updated";
      if (updates.status === "suspended") action = "business.suspended";
      if (updates.status === "active" && body?.status === "active") {
        action = "business.reactivated";
      }

      await writeAuditLog({
        actorUserId: userId,
        targetAccountId: id,
        action,
        resourceType: "account",
        resourceId: id,
        metadata: updates,
      });
    }

    if (typeof body?.planId === "string" && UUID_RE.test(body.planId)) {
      const { data: existing } = await admin
        .from("subscriptions")
        .select("id, status, plan_id")
        .eq("account_id", id)
        .maybeSingle();

      const now = new Date();
      const periodEnd = new Date(now);
      periodEnd.setMonth(periodEnd.getMonth() + 1);

      const { data: sub, error: subErr } = await admin
        .from("subscriptions")
        .upsert(
          {
            account_id: id,
            plan_id: body.planId,
            status: existing?.status === "trialing" ? "trialing" : "active",
            billing_cycle: "monthly",
            current_period_start: now.toISOString(),
            current_period_end: periodEnd.toISOString(),
          },
          { onConflict: "account_id" },
        )
        .select("id, status, plan_id")
        .single();

      if (subErr || !sub) {
        return NextResponse.json({ error: "Failed to change plan" }, { status: 500 });
      }

      await admin.from("subscription_history").insert({
        subscription_id: sub.id,
        account_id: id,
        actor_user_id: userId,
        from_status: existing?.status ?? null,
        to_status: sub.status,
        from_plan_id: existing?.plan_id ?? null,
        to_plan_id: body.planId,
        note: "Plan changed by Super Admin",
      });

      await writeAuditLog({
        actorUserId: userId,
        targetAccountId: id,
        action: "subscription.changed",
        resourceType: "subscription",
        resourceId: sub.id,
        metadata: { planId: body.planId },
      });
    }

    const { data: business } = await admin
      .from("accounts")
      .select("id, name, status, owner_user_id, created_at, updated_at, default_currency")
      .eq("id", id)
      .maybeSingle();

    return NextResponse.json({ business });
  } catch (err) {
    return toErrorResponse(err);
  }
}
