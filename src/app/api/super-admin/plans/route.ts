import { NextResponse } from "next/server";

import { toErrorResponse } from "@/lib/auth/account";
import { writeAuditLog } from "@/lib/saas/audit";
import { requireSuperAdmin } from "@/lib/saas/authz";

export async function GET() {
  try {
    const { admin } = await requireSuperAdmin();
    const { data, error } = await admin
      .from("subscription_plans")
      .select("*")
      .order("monthly_price", { ascending: true });

    if (error) {
      console.error("[GET plans]", error);
      return NextResponse.json({ error: "Failed to load plans" }, { status: 500 });
    }
    return NextResponse.json({ plans: data ?? [] });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const { userId, admin } = await requireSuperAdmin();
    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;

    const name = typeof body?.name === "string" ? body.name.trim() : "";
    if (!name) {
      return NextResponse.json({ error: "Plan name is required" }, { status: 400 });
    }

    const row = {
      name,
      description:
        typeof body?.description === "string" ? body.description.trim() : "",
      monthly_price:
        typeof body?.monthly_price === "number" ? body.monthly_price : 0,
      annual_price:
        typeof body?.annual_price === "number" ? body.annual_price : 0,
      trial_days: typeof body?.trial_days === "number" ? body.trial_days : 0,
      limits:
        body?.limits && typeof body.limits === "object" ? body.limits : {},
      features:
        body?.features && typeof body.features === "object" ? body.features : {},
      is_active: body?.is_active !== false,
    };

    const { data, error } = await admin
      .from("subscription_plans")
      .insert(row)
      .select("*")
      .single();

    if (error || !data) {
      console.error("[POST plans]", error);
      return NextResponse.json({ error: "Failed to create plan" }, { status: 500 });
    }

    await writeAuditLog({
      actorUserId: userId,
      action: "plan.created",
      resourceType: "subscription_plan",
      resourceId: data.id,
      metadata: { name: data.name },
    });

    return NextResponse.json({ plan: data }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
