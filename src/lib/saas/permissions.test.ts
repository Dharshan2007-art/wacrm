import { describe, expect, it } from "vitest";

import {
  DEFAULT_OPERATOR_PERMISSIONS,
  PERMISSION_KEYS,
  fallbackPermissionsForRole,
  isPermissionKey,
} from "./permissions";

describe("operator permissions catalogue", () => {
  it("includes the required CRM permission keys", () => {
    expect(PERMISSION_KEYS).toContain("contacts.view");
    expect(PERMISSION_KEYS).toContain("messages.send");
    expect(PERMISSION_KEYS).toContain("campaigns.manage");
    expect(PERMISSION_KEYS).toContain("team.view");
    expect(PERMISSION_KEYS).not.toContain("team.manage");
  });

  it("defaults do not grant every permission", () => {
    expect(DEFAULT_OPERATOR_PERMISSIONS.length).toBeLessThan(
      PERMISSION_KEYS.length,
    );
    expect(DEFAULT_OPERATOR_PERMISSIONS).not.toContain("contacts.delete");
    expect(DEFAULT_OPERATOR_PERMISSIONS).not.toContain("campaigns.manage");
  });

  it("narrows unknown strings", () => {
    expect(isPermissionKey("contacts.view")).toBe(true);
    expect(isPermissionKey("contacts.nuke")).toBe(false);
  });

  it("gives admins full fallback access", () => {
    expect(fallbackPermissionsForRole("admin")).toEqual([...PERMISSION_KEYS]);
    expect(fallbackPermissionsForRole("viewer").every((k) => k.endsWith(".view") || k === "team.view")).toBe(true);
  });
});
