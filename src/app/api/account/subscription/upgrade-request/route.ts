import { NextResponse } from "next/server";

import { requireRole, toErrorResponse } from "@/lib/auth/account";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAccountEntitlements } from "@/lib/saas/entitlements";

/**
 * Business admins can ask the Super Admin to review plan limits.
 * The request is stored in audit_logs and the response is success
 * only after the insert is confirmed.
 */
export async function POST() {
  try {
    const ctx = await requireRole("admin");
    const entitlements = await getAccountEntitlements(ctx.accountId);
    const admin = createAdminClient();

    const { data, error } = await admin
      .from("audit_logs")
      .insert({
        actor_user_id: ctx.userId,
        actor_account_id: ctx.accountId,
        target_account_id: ctx.accountId,
        action: "subscription.upgrade_requested",
        resource_type: "subscription",
        resource_id: entitlements.planId,
        metadata: {
          planName: entitlements.planName,
          subscriptionStatus: entitlements.subscriptionStatus,
        },
      })
      .select("id")
      .maybeSingle();

    if (error || !data?.id) {
      console.error("[subscription] upgrade request failed:", error?.message);
      return NextResponse.json(
        { error: "Could not submit the upgrade request. Try again." },
        { status: 500 },
      );
    }

    return NextResponse.json({ ok: true, id: data.id });
  } catch (err) {
    return toErrorResponse(err);
  }
}
