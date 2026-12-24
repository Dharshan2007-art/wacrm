import { NextResponse } from "next/server";

import { toErrorResponse } from "@/lib/auth/account";
import { getSaasAuthContext } from "@/lib/saas/authz";
import { PERMISSION_CATALOGUE } from "@/lib/saas/permissions";
import { getSuperAdminConfig } from "@/lib/saas/super-admin";

/** Session SaaS context for the client (role + effective permissions). */
export async function GET() {
  try {
    const ctx = await getSaasAuthContext();
    const superAdminConfig = getSuperAdminConfig();
    return NextResponse.json({
      userId: ctx.userId,
      accountId: ctx.accountId,
      accountName: ctx.account.name,
      accountRole: ctx.role,
      businessRole: ctx.businessRole,
      saasRole: ctx.saasRole,
      isSuperAdmin: ctx.isSuperAdmin,
      superAdminConfigured: superAdminConfig.configured,
      permissions: ctx.permissions,
      accountStatus: ctx.accountStatus,
      memberActive: ctx.memberActive,
      catalogue: PERMISSION_CATALOGUE,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
