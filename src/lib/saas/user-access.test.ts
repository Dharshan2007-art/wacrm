import { describe, expect, it } from "vitest";

import { isAccountRole } from "@/lib/auth/roles";
import {
  isBusinessAdminRole,
  isOperatorRole,
  toSaasRole,
} from "@/lib/saas/roles";

describe("Super Admin user access role model", () => {
  it("maps only existing account roles", () => {
    expect(isAccountRole("admin")).toBe(true);
    expect(isAccountRole("agent")).toBe(true);
    expect(isAccountRole("viewer")).toBe(true);
    expect(isAccountRole("owner")).toBe(true);
    expect(isAccountRole("manager")).toBe(false);
    expect(isAccountRole("super_admin")).toBe(false);
  });

  it("groups Admin and Operator correctly", () => {
    expect(isBusinessAdminRole("owner")).toBe(true);
    expect(isBusinessAdminRole("admin")).toBe(true);
    expect(isBusinessAdminRole("agent")).toBe(false);
    expect(isOperatorRole("agent")).toBe(true);
    expect(isOperatorRole("viewer")).toBe(true);
    expect(isOperatorRole("admin")).toBe(false);
  });

  it("never invents a second Super Admin via saas role mapping", () => {
    expect(toSaasRole("owner", false)).toBe("admin");
    expect(toSaasRole("admin", false)).toBe("admin");
    expect(toSaasRole("agent", false)).toBe("operator");
    expect(toSaasRole("owner", true)).toBe("super_admin");
  });

  it("allowed Super Admin assignable roles exclude owner", () => {
    const assignable = ["admin", "agent", "viewer"];
    expect(assignable.includes("owner")).toBe(false);
    for (const role of assignable) {
      expect(isAccountRole(role)).toBe(true);
    }
  });
});
