/**
 * SaaS product roles and 6 business user roles:
 *   Platform: super_admin (via WACRM_SUPER_ADMIN_USER_ID)
 *   Business: admin | user1 | user2 | user3 | user4 | user5
 *
 * Maps cleanly onto Postgres profiles.account_role (owner|admin|agent|viewer)
 * so existing RLS policies and is_account_member() continue working.
 */

import type { AccountRole } from "@/lib/auth/roles";
import type { PermissionKey } from "./permissions";

export const SAAS_ROLES = ["super_admin", "admin", "operator"] as const;
export type SaasRole = (typeof SAAS_ROLES)[number];

export const BUSINESS_ROLES = [
  "admin",
  "user1",
  "user2",
  "user3",
  "user4",
  "user5",
] as const;

export type BusinessRole = (typeof BUSINESS_ROLES)[number];

export const BUSINESS_ROLE_LABELS: Record<BusinessRole, string> = {
  admin: "Admin",
  user1: "User1",
  user2: "User2",
  user3: "User3",
  user4: "User4",
  user5: "User5",
};

export function isBusinessRole(value: unknown): value is BusinessRole {
  return (
    typeof value === "string" &&
    (BUSINESS_ROLES as readonly string[]).includes(value.toLowerCase())
  );
}

export function normalizeBusinessRole(
  businessRole: string | null | undefined,
  accountRole: AccountRole | string | null | undefined,
): BusinessRole {
  if (typeof businessRole === "string") {
    const lower = businessRole.trim().toLowerCase();
    if (isBusinessRole(lower)) return lower;
  }
  if (accountRole === "owner" || accountRole === "admin") return "admin";
  if (accountRole === "viewer") return "user5";
  return "user1";
}

/** Maps a BusinessRole onto the underlying Postgres account_role_enum. */
export function businessRoleToAccountRole(role: BusinessRole): AccountRole {
  return role === "admin" ? "admin" : "agent";
}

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

/**
 * Default permission sets for each of the 6 business user roles.
 * User-specific overrides in `permission_policies` / `member_permissions`
 * take precedence over these role defaults.
 */
export const ROLE_DEFAULT_PERMISSIONS: Record<BusinessRole, PermissionKey[]> = {
  admin: [
    "dashboard.view",
    "dashboard.advanced",
    "contacts.view",
    "contacts.create",
    "contacts.edit",
    "contacts.delete",
    "contacts.import",
    "contacts.export",
    "conversations.view",
    "conversations.reply",
    "conversations.assign",
    "conversations.close",
    "conversations.delete",
    "messages.view",
    "messages.send",
    "messages.delete",
    "campaigns.view",
    "campaigns.create",
    "campaigns.edit",
    "campaigns.delete",
    "campaigns.send",
    "campaigns.manage",
    "automations.view",
    "automations.create",
    "automations.edit",
    "automations.delete",
    "automations.execute",
    "automations.manage",
    "flows.view",
    "flows.create",
    "flows.edit",
    "flows.delete",
    "flows.publish",
    "flows.manage",
    "ai.view",
    "ai.manage",
    "ai.execute",
    "templates.view",
    "templates.create",
    "templates.edit",
    "templates.delete",
    "templates.submit",
    "templates.manage",
    "reports.view",
    "reports.export",
    "settings.view",
    "settings.edit",
    "team.view",
  ],
  user1: [
    "dashboard.view",
    "contacts.view",
    "contacts.create",
    "contacts.edit",
    "contacts.import",
    "conversations.view",
    "conversations.reply",
    "conversations.assign",
    "conversations.close",
    "messages.view",
    "messages.send",
    "campaigns.view",
    "campaigns.create",
    "campaigns.edit",
    "campaigns.send",
    "templates.view",
    "reports.view",
  ],
  user2: [
    "dashboard.view",
    "contacts.view",
    "contacts.create",
    "contacts.edit",
    "conversations.view",
    "conversations.reply",
    "messages.view",
    "messages.send",
    "campaigns.view",
    "templates.view",
  ],
  user3: [
    "dashboard.view",
    "contacts.view",
    "conversations.view",
    "conversations.reply",
    "messages.view",
    "messages.send",
    "templates.view",
  ],
  user4: [
    "dashboard.view",
    "contacts.view",
    "campaigns.view",
    "templates.view",
    "reports.view",
  ],
  user5: [
    "dashboard.view",
    "contacts.view",
    "conversations.view",
    "messages.view",
    "reports.view",
  ],
};
