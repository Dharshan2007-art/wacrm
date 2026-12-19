import { NextResponse } from "next/server";

import { toErrorResponse } from "@/lib/auth/account";
import { writeAuditLog } from "@/lib/saas/audit";
import { requireSuperAdmin } from "@/lib/saas/authz";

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
      return NextResponse.json({ error: "Invalid plan id" }, { status: 400 });
    }

    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    if (!body) {
      return NextResponse.json({ error: "Invalid body" }, { status: 400 });
    }

    const updates: Record<string, unknown> = {};
    if (typeof body.name === "string") updates.name = body.name.trim();
    if (typeof body.description === "string") updates.description = body.description.trim();
    if (typeof body.monthly_price === "number") updates.monthly_price = body.monthly_price;
    if (typeof body.annual_price === "number") updates.annual_price = body.annual_price;
    if (typeof body.trial_days === "number") updates.trial_days = body.trial_days;
    if (body.limits && typeof body.limits === "object") updates.limits = body.limits;
    if (body.features && typeof body.features === "object") updates.features = body.features;
    if (typeof body.is_active === "boolean") updates.is_active = body.is_active;

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ error: "No valid fields" }, { status: 400 });
    }

    const { data, error } = await admin
      .from("subscription_plans")
      .update(updates)
      .eq("id", id)
      .select("*")
      .maybeSingle();

    if (error || !data) {
      console.error("[PATCH plans]", error);
      return NextResponse.json({ error: "Update failed" }, { status: 500 });
    }

    const action =
      typeof body.is_active === "boolean"
        ? body.is_active
          ? "plan.activated"
          : "plan.deactivated"
        : "plan.updated";

    await writeAuditLog({
      actorUserId: userId,
      action,
      resourceType: "subscription_plan",
      resourceId: id,
      metadata: updates,
    });

    return NextResponse.json({ plan: data });
  } catch (err) {
    return toErrorResponse(err);
  }
}
