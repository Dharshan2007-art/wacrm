import { afterEach, describe, expect, it, vi } from "vitest";

describe("super-admin identity", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("fails closed when env is missing", async () => {
    vi.stubEnv("WACRM_SUPER_ADMIN_USER_ID", "");
    const { getSuperAdminConfig, isSuperAdminUserId } = await import(
      "./super-admin"
    );
    expect(getSuperAdminConfig()).toEqual({
      configured: false,
      reason: "missing",
    });
    expect(isSuperAdminUserId("11111111-1111-4111-8111-111111111111")).toBe(
      false,
    );
  });

  it("fails closed when env is not a UUID", async () => {
    vi.stubEnv("WACRM_SUPER_ADMIN_USER_ID", "not-a-uuid");
    const { getSuperAdminConfig, isSuperAdminUserId } = await import(
      "./super-admin"
    );
    expect(getSuperAdminConfig()).toEqual({
      configured: false,
      reason: "invalid",
    });
    expect(isSuperAdminUserId("not-a-uuid")).toBe(false);
  });

  it("accepts only the configured UUID", async () => {
    const id = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
    vi.stubEnv("WACRM_SUPER_ADMIN_USER_ID", id);
    const { isSuperAdminUserId, getSuperAdminConfig } = await import(
      "./super-admin"
    );
    expect(getSuperAdminConfig()).toEqual({ configured: true, userId: id });
    expect(isSuperAdminUserId(id)).toBe(true);
    expect(isSuperAdminUserId("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb")).toBe(
      false,
    );
    expect(isSuperAdminUserId(null)).toBe(false);
  });

  it("strips quotes and compares case-insensitively", async () => {
    vi.stubEnv(
      "WACRM_SUPER_ADMIN_USER_ID",
      '"AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE"',
    );
    const { isSuperAdminUserId, getSuperAdminConfig } = await import(
      "./super-admin"
    );
    expect(getSuperAdminConfig().configured).toBe(true);
    expect(
      isSuperAdminUserId("aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee"),
    ).toBe(true);
  });

  it("does not trust a different user spoofing the role", async () => {
    vi.stubEnv(
      "WACRM_SUPER_ADMIN_USER_ID",
      "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
    );
    const { isSuperAdminUserId } = await import("./super-admin");
    // Browser cannot set env; a normal admin UUID must never match
    expect(isSuperAdminUserId("11111111-1111-4111-8111-111111111111")).toBe(
      false,
    );
  });
});
