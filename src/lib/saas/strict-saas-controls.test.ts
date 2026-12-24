import { describe, expect, it, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const mockRequireSuperAdmin = vi.fn();
vi.mock("@/lib/saas/authz", () => ({
  requireSuperAdmin: (...args: unknown[]) => mockRequireSuperAdmin(...args),
}));

import { POST as postInvitation } from "@/app/api/account/invitations/route";
import { ForbiddenError } from "@/lib/auth/account";

describe("SaaS strict user-creation & navigation controls", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects non-Super-Admin attempts to create user invitations on POST /api/account/invitations", async () => {
    mockRequireSuperAdmin.mockRejectedValue(
      new ForbiddenError("Super Admin access denied"),
    );

    const req = new Request("http://localhost:3000/api/account/invitations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: "agent" }),
    });

    const res = await postInvitation(req);
    expect(res.status).toBe(403);
  });

  it("reorganizes Super Admin navigation without Usage & Limits", () => {
    const shellSource = readFileSync(
      join(process.cwd(), "src", "components", "super-admin", "shell.tsx"),
      "utf8",
    );

    expect(shellSource).not.toContain("/super-admin/usage");
    expect(shellSource).not.toContain("Usage & Limits");
    expect(shellSource).not.toContain("Business Management");
    expect(shellSource).toContain("Overview");
    expect(shellSource).toContain("Add New User");
    expect(shellSource).toContain("User Management");
    expect(shellSource).toContain("Permission & Policy");
    expect(shellSource).toContain("Subscription Management");
    expect(shellSource).toContain("MIS Reports");
    expect(shellSource).toContain("Audit Logs");
    expect(shellSource).toContain("Platform Settings");
  });

  it("disables public self-registration when no invite token is present", () => {
    const signupSource = readFileSync(
      join(process.cwd(), "src", "app", "(auth)", "signup", "page.tsx"),
      "utf8",
    );
    expect(signupSource).toContain("Public registration is disabled");
    expect(signupSource).toContain("Invitation Required");
  });
});
