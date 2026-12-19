import { describe, expect, it } from "vitest";

import {
  isBusinessAdminRole,
  isOperatorRole,
  toSaasRole,
} from "./roles";

describe("saas roles", () => {
  it("maps owner/admin to business Admin", () => {
    expect(isBusinessAdminRole("owner")).toBe(true);
    expect(isBusinessAdminRole("admin")).toBe(true);
    expect(isBusinessAdminRole("agent")).toBe(false);
    expect(toSaasRole("owner", false)).toBe("admin");
    expect(toSaasRole("admin", false)).toBe("admin");
  });

  it("maps agent/viewer to Operator", () => {
    expect(isOperatorRole("agent")).toBe(true);
    expect(isOperatorRole("viewer")).toBe(true);
    expect(toSaasRole("agent", false)).toBe("operator");
    expect(toSaasRole("viewer", false)).toBe("operator");
  });

  it("Super Admin wins over account role", () => {
    expect(toSaasRole("viewer", true)).toBe("super_admin");
    expect(toSaasRole("owner", true)).toBe("super_admin");
  });
});
