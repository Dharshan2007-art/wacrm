import { NextResponse } from "next/server";

import { getCurrentAccount, toErrorResponse } from "@/lib/auth/account";
import {
  getAccountEntitlements,
  getAccountUsage,
} from "@/lib/saas/entitlements";

/** Business Admin (and members) can view their own subscription + usage. */
export async function GET() {
  try {
    const ctx = await getCurrentAccount();
    const [entitlements, usage] = await Promise.all([
      getAccountEntitlements(ctx.accountId),
      getAccountUsage(ctx.accountId),
    ]);

    return NextResponse.json({
      entitlements,
      usage,
      remaining: {
        operators: Math.max(0, entitlements.limits.operators - usage.operators),
        whatsapp_accounts: Math.max(
          0,
          entitlements.limits.whatsapp_accounts - usage.whatsapp_accounts,
        ),
        contacts: Math.max(0, entitlements.limits.contacts - usage.contacts),
        monthly_messages: Math.max(
          0,
          entitlements.limits.monthly_messages - usage.monthly_messages,
        ),
        campaigns: Math.max(0, entitlements.limits.campaigns - usage.campaigns),
        automations: Math.max(
          0,
          entitlements.limits.automations - usage.automations,
        ),
        storage_mb: Math.max(
          0,
          entitlements.limits.storage_mb - usage.storage_mb,
        ),
      },
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
