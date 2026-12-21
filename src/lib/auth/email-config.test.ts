import { afterEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  buildAuthCallbackRedirectUrl,
  CANONICAL_VERCEL_PRODUCTION_URL,
  getCanonicalAuthOrigin,
  mapAuthEmailError,
  normalizePublicOrigin,
  RESEND_SMTP_SETTINGS,
} from "./email-config";

const ORIGINAL_SITE_URL = process.env.NEXT_PUBLIC_SITE_URL;
const ORIGINAL_VERCEL_PROD = process.env.VERCEL_PROJECT_PRODUCTION_URL;

afterEach(() => {
  if (ORIGINAL_SITE_URL === undefined) {
    delete process.env.NEXT_PUBLIC_SITE_URL;
  } else {
    process.env.NEXT_PUBLIC_SITE_URL = ORIGINAL_SITE_URL;
  }
  if (ORIGINAL_VERCEL_PROD === undefined) {
    delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
  } else {
    process.env.VERCEL_PROJECT_PRODUCTION_URL = ORIGINAL_VERCEL_PROD;
  }
});

describe("email-config canonical URL & redirect helpers", () => {
  it("exposes official Resend SMTP constants without secrets", () => {
    expect(RESEND_SMTP_SETTINGS).toEqual({
      host: "smtp.resend.com",
      port: 465,
      encryption: "SSL/TLS",
      username: "resend",
      senderName: "WACRM",
    });
  });

  it("normalizes the team-scoped Vercel alias to the canonical public URL", () => {
    expect(
      normalizePublicOrigin(
        "https://wacrm-glvr-mddharshan05-6052.vercel.app/forgot-password",
      ),
    ).toBe(CANONICAL_VERCEL_PRODUCTION_URL);
    expect(normalizePublicOrigin("https://wacrm-glvr.vercel.app/")).toBe(
      CANONICAL_VERCEL_PRODUCTION_URL,
    );
  });

  it("rejects non-http(s) origins", () => {
    expect(normalizePublicOrigin("javascript:alert(1)")).toBeNull();
    expect(normalizePublicOrigin("")).toBeNull();
  });

  it("resolves canonical origin from NEXT_PUBLIC_SITE_URL and strips trailing slash", () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://wacrm-glvr.vercel.app/";
    expect(getCanonicalAuthOrigin()).toBe("https://wacrm-glvr.vercel.app");
  });

  it("builds open-redirect-safe /auth/callback redirect URLs", () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://wacrm-glvr.vercel.app";
    expect(buildAuthCallbackRedirectUrl("/reset-password")).toBe(
      "https://wacrm-glvr.vercel.app/auth/callback?next=%2Freset-password",
    );
    // Open-redirect attempts fall back to /dashboard
    expect(buildAuthCallbackRedirectUrl("https://evil.example/steal")).toBe(
      "https://wacrm-glvr.vercel.app/auth/callback?next=%2Fdashboard",
    );
  });
});

describe("mapAuthEmailError", () => {
  it("maps Supabase rate-limit errors cleanly without leaking account existence", () => {
    const mapped = mapAuthEmailError({
      message: "email rate limit exceeded",
      code: "over_email_send_rate_limit",
      status: 429,
    });
    expect(mapped.kind).toBe("rate_limit");
    expect(mapped.retryable).toBe(true);
    expect(mapped.userMessage).toMatch(/rate limit/i);
  });

  it("maps SMTP / Resend delivery errors to a safe retryable message", () => {
    const mapped = mapAuthEmailError({
      message: "Error sending recovery email: SMTP timeout",
      status: 500,
    });
    expect(mapped.kind).toBe("smtp_error");
    expect(mapped.retryable).toBe(true);
    expect(mapped.userMessage).not.toMatch(/re_/);
  });

  it("maps invalid email format errors", () => {
    const mapped = mapAuthEmailError({
      message: "Unable to validate email address: invalid format",
      status: 400,
    });
    expect(mapped.kind).toBe("invalid_email");
    expect(mapped.retryable).toBe(false);
  });
});

describe("WACRM Supabase Auth HTML email templates", () => {
  const templateDir = join(process.cwd(), "docs", "email-templates");

  it("reset-password.html uses SiteURL + TokenHash recovery callback with no hardcoded team alias", () => {
    const html = readFileSync(join(templateDir, "reset-password.html"), "utf8");
    expect(html).toContain(
      "{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=recovery&next=/reset-password",
    );
    expect(html).not.toContain("wacrm-glvr-mddharshan05-6052.vercel.app");
    expect(html).toContain("WACRM");
  });

  it("confirm-signup.html uses SiteURL + TokenHash email callback", () => {
    const html = readFileSync(join(templateDir, "confirm-signup.html"), "utf8");
    expect(html).toContain(
      "{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=email&next=/dashboard",
    );
    expect(html).not.toContain("wacrm-glvr-mddharshan05-6052.vercel.app");
  });

  it("invite-user.html uses SiteURL + TokenHash invite callback", () => {
    const html = readFileSync(join(templateDir, "invite-user.html"), "utf8");
    expect(html).toContain(
      "{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=invite&next=/reset-password",
    );
    expect(html).not.toContain("wacrm-glvr-mddharshan05-6052.vercel.app");
  });
});
