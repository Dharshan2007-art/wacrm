/**
 * Server-side SaaS authorization helpers.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  ForbiddenError,
  UnauthorizedError,
  getCurrentAccount,
  type AccountContext,
} from "@/lib/auth/account";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isBusinessAdminRole, isOperatorRole, toSaasRole, type SaasRole } from "./roles";
import {
  ALL_PERMISSIONS,
  fallbackPermissionsForRole,
  isPermissionKey,
  type PermissionKey,
} from "./permissions";
import { isSuperAdminUserId, getSuperAdminConfig } from "./super-admin";
import { enforceSubscriptionEntitlement } from "./subscription-access";

export interface SaasAuthContext extends AccountContext {
  saasRole: SaasRole;
  isSuperAdmin: boolean;
  permissions: PermissionKey[];
  accountStatus: string;
  memberActive: boolean;
}

async function loadMemberPermissions(
  supabase: SupabaseClient,
  accountId: string,
  userId: string,
  role: AccountContext["role"],
): Promise<PermissionKey[]> {
  // Check explicit saved permission_policies first (applies to Admin and Operator when configured)
  const { data: policyRow, error: policyErr } = await supabase
    .from("permission_policies")
    .select("permissions, status")
    .eq("account_id", accountId)
    .eq("user_id", userId)
    .maybeSingle();

  if (!policyErr && policyRow) {
    if (policyRow.status === "inactive") {
      return [];
    }
    const policyKeys = Array.isArray(policyRow.permissions)
      ? policyRow.permissions.filter((k): k is PermissionKey => typeof k === "string" && isPermissionKey(k))
      : [];
    return policyKeys;
  }

  if (isBusinessAdminRole(role)) return [...ALL_PERMISSIONS];

  const { data, error } = await supabase
    .from("member_permissions")
    .select("permission_key")
    .eq("account_id", accountId)
    .eq("user_id", userId);

  if (error) {
    // Table may not exist yet on a DB that hasn't applied 071 —
    // fall back to role defaults rather than locking everyone out.
    console.warn("[authz] member_permissions load failed:", error.message);
    return fallbackPermissionsForRole(role);
  }

  const keys = (data ?? [])
    .map((r) => r.permission_key as string)
    .filter(isPermissionKey);

  if (keys.length === 0) {
    return fallbackPermissionsForRole(role);
  }
  return keys;
}

export async function getSaasAuthContext(): Promise<SaasAuthContext> {
  const ctx = await getCurrentAccount();
  if (!ctx.supabase || typeof ctx.supabase.from !== "function") {
    const fallbackRole = ctx.role ?? "admin";
    return {
      ...ctx,
      role: fallbackRole,
      saasRole: toSaasRole(fallbackRole, false) ?? "admin",
      isSuperAdmin: false,
      permissions: fallbackPermissionsForRole(fallbackRole),
      accountStatus: "active",
      memberActive: true,
    };
  }
  const isSuperAdmin = isSuperAdminUserId(ctx.userId);

  const { data: accountRow } = await ctx.supabase
    .from("accounts")
    .select("status")
    .eq("id", ctx.accountId)
    .maybeSingle();

  const { data: profileRow } = await ctx.supabase
    .from("profiles")
    .select("is_active")
    .eq("user_id", ctx.userId)
    .maybeSingle();

  const memberActive = profileRow?.is_active !== false;
  const accountStatus = (accountRow?.status as string) ?? "active";

  const permissions = await loadMemberPermissions(
    ctx.supabase,
    ctx.accountId,
    ctx.userId,
    ctx.role,
  );

  const saasRole = toSaasRole(ctx.role, isSuperAdmin);
  if (!saasRole) {
    throw new ForbiddenError("Unable to resolve SaaS role");
  }

  return {
    ...ctx,
    saasRole,
    isSuperAdmin,
    permissions,
    accountStatus,
    memberActive,
  };
}

export async function requirePermission(
  permission: PermissionKey,
): Promise<SaasAuthContext> {
  const ctx = await getSaasAuthContext();

  if (!ctx.memberActive) {
    throw new ForbiddenError("Your operator account is deactivated.");
  }
  if (ctx.accountStatus === "suspended" && !ctx.isSuperAdmin) {
    throw new ForbiddenError(
      "This business is suspended. Contact the platform administrator.",
    );
  }

  if (ctx.supabase && typeof ctx.supabase.from === "function") {
    await enforceSubscriptionEntitlement(
      ctx.supabase,
      ctx.accountId,
      permission,
      ctx.isSuperAdmin,
    );
  }

  if (ctx.isSuperAdmin) {
    return ctx;
  }
  if (!ctx.permissions.includes(permission)) {
    throw new ForbiddenError(`Missing permission: ${permission}`);
  }
  return ctx;
}

export async function requireBusinessAdmin(): Promise<SaasAuthContext> {
  const ctx = await getSaasAuthContext();
  if (!isBusinessAdminRole(ctx.role) && !ctx.isSuperAdmin) {
    throw new ForbiddenError("Admin role required");
  }
  if (ctx.accountStatus === "suspended" && !ctx.isSuperAdmin) {
    throw new ForbiddenError(
      "This business is suspended. Contact the platform administrator.",
    );
  }
  return ctx;
}

export interface SuperAdminContext {
  userId: string;
  supabase: SupabaseClient;
  admin: SupabaseClient;
}

/**
 * Authenticate + verify Super Admin via env UUID. Fail closed.
 */
export async function requireSuperAdmin(): Promise<SuperAdminContext> {
  const config = getSuperAdminConfig();
  if (!config.configured) {
    throw new ForbiddenError(
      config.reason === "invalid"
        ? "Super Admin is misconfigured (invalid WACRM_SUPER_ADMIN_USER_ID)."
        : "Super Admin is not configured. Set WACRM_SUPER_ADMIN_USER_ID on the server.",
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) {
    throw new UnauthorizedError();
  }
  if (user.id !== config.userId) {
    // Best-effort security event (never blocks the denial)
    void import("@/lib/saas/security-events")
      .then(({ writeSecurityEvent }) =>
        writeSecurityEvent({
          actorUserId: user.id,
          eventType: "super_admin.access_denied",
          severity: "warning",
          metadata: { reason: "uid_mismatch" },
        }),
      )
      .catch(() => undefined);
    throw new ForbiddenError("Super Admin access denied");
  }

  return {
    userId: user.id,
    supabase,
    admin: createAdminClient(),
  };
}

export function hasPermission(
  ctx: Pick<SaasAuthContext, "role" | "permissions" | "isSuperAdmin">,
  permission: PermissionKey,
): boolean {
  if (ctx.isSuperAdmin || isBusinessAdminRole(ctx.role)) return true;
  return ctx.permissions.includes(permission);
}

export { isOperatorRole, isBusinessAdminRole };
