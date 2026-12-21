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
    const { userId: actorId, admin } = await requireSuperAdmin();
    const { id } = await params;
    if (!UUID_RE.test(id)) {
      return NextResponse.json({ error: "Invalid rule id" }, { status: 400 });
    }

    const body = (await request.json().catch(() => null)) as {
      action?: unknown;
    } | null;

    if (body?.action !== "cancel") {
      return NextResponse.json(
        { error: "Only cancel action is supported" },
        { status: 400 },
      );
    }

    const { data: existing } = await admin
      .from("subscription_access_rules")
      .select("id, account_id, status")
      .eq("id", id)
      .maybeSingle();

    if (!existing) {
      return NextResponse.json({ error: "Access rule not found" }, { status: 404 });
    }

    if (existing.status !== "active") {
      return NextResponse.json(
        { error: "Only active access rules can be cancelled" },
        { status: 400 },
      );
    }

    const { data: updated, error } = await admin
      .from("subscription_access_rules")
      .update({
        status: "cancelled",
        cancelled_at: new Date().toISOString(),
        cancelled_by: actorId,
      })
      .eq("id", id)
      .select("*")
      .single();

    if (error || !updated) {
      return NextResponse.json(
        { error: "Failed to cancel access rule" },
        { status: 500 },
      );
    }

    await writeAuditLog({
      actorUserId: actorId,
      targetAccountId: existing.account_id as string,
      action: "subscription.access_rule_cancelled",
      resourceType: "subscription_access_rule",
      resourceId: id,
      metadata: { previousStatus: existing.status },
    });

    return NextResponse.json({ rule: updated });
  } catch (err) {
    return toErrorResponse(err);
  }
}
