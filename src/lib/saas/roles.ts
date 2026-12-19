/**
 * SaaS product roles (exactly three).
 * Maps onto existing profiles.account_role (owner|admin|agent|viewer)
 * plus platform Super Admin identified only via WACRM_SUPER_ADMIN_USER_ID.
 */

import type { AccountRole } from "@/lib/auth/roles";

export const SAAS_ROLES = ["super_admin", "admin", "operator"] as const;
export type SaasRole = (typeof SAAS_ROLES)[number];

/** Business-level Admin = owner or admin in the DB enum. */
export function isBusinessAdminRole(role: AccountRole | null | undefined): boolean {
  return role === "owner" || role === "admin";
}

/** Operator = agent or viewer (granular permissions apply). */
export function isOperatorRole(role: AccountRole | null | undefined): boolean {
  return role === "agent" || role === "viewer";
}

export function toSaasRole(
  accountRole: AccountRole | null | undefined,
  isSuperAdmin: boolean,
): SaasRole | null {
  if (isSuperAdmin) return "super_admin";
  if (isBusinessAdminRole(accountRole)) return "admin";
  if (isOperatorRole(accountRole)) return "operator";
  return null;
}
