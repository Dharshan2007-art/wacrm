import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  BUSINESS_ROLES,
  businessRoleToAccountRole,
  isBusinessRole,
  normalizeBusinessRole,
  ROLE_DEFAULT_PERMISSIONS,
} from "./roles";

describe("6 business user roles (Admin, User1-User5)", () => {
  it("supports all 6 business roles and maps them safely onto Postgres account_role_enum", () => {
    expect(BUSINESS_ROLES).toEqual([
      "admin",
      "user1",
      "user2",
      "user3",
      "user4",
      "user5",
    ]);

    expect(isBusinessRole("admin")).toBe(true);
    expect(isBusinessRole("user1")).toBe(true);
    expect(isBusinessRole("user5")).toBe(true);
    expect(isBusinessRole("super_admin")).toBe(false);

    expect(businessRoleToAccountRole("admin")).toBe("admin");
    expect(businessRoleToAccountRole("user1")).toBe("agent");
    expect(businessRoleToAccountRole("user5")).toBe("agent");

    expect(normalizeBusinessRole("user3", "agent")).toBe("user3");
    expect(normalizeBusinessRole(null, "owner")).toBe("admin");
  });

  it("defines distinct role defaults with Admin > User1 > User2 > User3 > User4 > User5", () => {
    expect(ROLE_DEFAULT_PERMISSIONS.admin).toContain("settings.edit");
    expect(ROLE_DEFAULT_PERMISSIONS.user1).toContain("campaigns.send");
    expect(ROLE_DEFAULT_PERMISSIONS.user1).not.toContain("settings.edit");
    expect(ROLE_DEFAULT_PERMISSIONS.user3).toContain("messages.send");
    expect(ROLE_DEFAULT_PERMISSIONS.user5).not.toContain("messages.send");
    expect(ROLE_DEFAULT_PERMISSIONS.user5).not.toContain("campaigns.send");
  });

  it("removes Business Management and Usage & Limits from Super Admin sidebar", () => {
    const shell = readFileSync(
      join(process.cwd(), "src", "components", "super-admin", "shell.tsx"),
      "utf8",
    );
    expect(shell).not.toContain("Business Management");
    expect(shell).not.toContain("/super-admin/businesses");
    expect(shell).not.toContain("Usage & Limits");
    expect(shell).not.toContain("/super-admin/usage");
    expect(shell).toContain("Overview");
    expect(shell).toContain("Add New User");
    expect(shell).toContain("User Management");
    expect(shell).toContain("Permission & Policy");
    expect(shell).toContain("Subscription Management");
    expect(shell).toContain("MIS Reports");
    expect(shell).toContain("Audit Logs");
    expect(shell).toContain("Platform Settings");
  });

  it("queries permission_policies without PostgREST profiles FK hint", () => {
    const policiesRoute = readFileSync(
      join(process.cwd(), "src", "app", "api", "super-admin", "policies", "route.ts"),
      "utf8",
    );
    expect(policiesRoute).not.toContain("profiles!permission_policies_user_id_fkey");
    expect(policiesRoute).toContain('code === "42P01"');
  });
});
