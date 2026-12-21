import { safeNextPath } from "@/lib/auth/callback";

/**
 * Canonical public production origin for WACRM on Vercel.
 *
 * `wacrm-glvr-mddharshan05-6052.vercel.app` is the team-scoped deployment
 * alias which can be gated by Vercel Deployment Protection; `wacrm-glvr.vercel.app`
 * is the canonical public production hostname.
 */
export const CANONICAL_VERCEL_PRODUCTION_URL = "https://wacrm-glvr.vercel.app";

const TEAM_SCOPED_VERCEL_HOST = "wacrm-glvr-mddharshan05-6052.vercel.app";

/**
 * Official Resend Custom SMTP settings for Supabase Auth
 * (Dashboard -> Authentication -> SMTP Settings).
 * Credentials (API key) must NEVER be stored in code or client env vars.
 */
export const RESEND_SMTP_SETTINGS = {
  host: "smtp.resend.com",
  port: 465,
  encryption: "SSL/TLS",
  username: "resend",
  senderName: "WACRM",
} as const;

export const RESET_EMAIL_COOLDOWN_SECONDS = 60;

export type AuthEmailErrorKind =
  | "rate_limit"
  | "smtp_error"
  | "invalid_email"
  | "unknown";

export interface MappedAuthEmailError {
  kind: AuthEmailErrorKind;
  userMessage: string;
  retryable: boolean;
}

function isLocalHostname(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "::1" ||
    hostname.endsWith(".local")
  );
}

/**
 * Normalizes a candidate origin URL:
 * - Strips trailing slashes and paths
 * - Rewrites the team-scoped Vercel alias to the canonical public production URL
 */
export function normalizePublicOrigin(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(
      /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`,
    );
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    if (parsed.hostname.toLowerCase() === TEAM_SCOPED_VERCEL_HOST) {
      return CANONICAL_VERCEL_PRODUCTION_URL;
    }
    return parsed.origin.replace(/\/+$/, "");
  } catch {
    return null;
  }
}

/**
 * Resolves the canonical public base URL for auth emails (password reset,
 * signup confirmation, invitations).
 *
 * Precedence:
 * 1. Explicit `NEXT_PUBLIC_SITE_URL` when set to a non-localhost origin
 *    (or when running on localhost in local development).
 * 2. Vercel-injected `VERCEL_PROJECT_PRODUCTION_URL` (server-side).
 * 3. Browser `window.location.origin`, with team-scoped Vercel aliases
 *    canonicalized to `https://wacrm-glvr.vercel.app`.
 * 4. `CANONICAL_VERCEL_PRODUCTION_URL` fallback.
 */
export function getCanonicalAuthOrigin(explicitOrigin?: string): string {
  if (explicitOrigin) {
    const normalized = normalizePublicOrigin(explicitOrigin);
    if (normalized) return normalized;
  }

  const envSiteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  const normalizedEnvSite = envSiteUrl ? normalizePublicOrigin(envSiteUrl) : null;

  const isBrowser = typeof window !== "undefined";
  const browserOrigin = isBrowser
    ? normalizePublicOrigin(window.location.origin)
    : null;

  if (normalizedEnvSite) {
    const envHost = new URL(normalizedEnvSite).hostname;
    // Ignore a leftover localhost NEXT_PUBLIC_SITE_URL if we are actually
    // serving from a non-localhost public deployment.
    if (
      !isLocalHostname(envHost) ||
      !browserOrigin ||
      isLocalHostname(new URL(browserOrigin).hostname)
    ) {
      return normalizedEnvSite;
    }
  }

  const vercelProdUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercelProdUrl) {
    const normalizedVercel = normalizePublicOrigin(vercelProdUrl);
    if (normalizedVercel) return normalizedVercel;
  }

  if (browserOrigin) {
    return browserOrigin;
  }

  return CANONICAL_VERCEL_PRODUCTION_URL;
}

/**
 * Builds an explicit, open-redirect-safe `/auth/callback?next=...` URL
 * for Supabase `resetPasswordForEmail` and `signUp` (`emailRedirectTo`).
 */
export function buildAuthCallbackRedirectUrl(
  nextPath: string,
  originOverride?: string,
): string {
  const origin = getCanonicalAuthOrigin(originOverride);
  const safeNext = safeNextPath(nextPath);
  return `${origin}/auth/callback?next=${encodeURIComponent(safeNext)}`;
}

/**
 * Maps Supabase Auth email errors (including default-mailer / Resend SMTP
 * rate limits and provider failures) into safe, actionable UI messages
 * without leaking whether an email address is registered.
 */
export function mapAuthEmailError(
  error: { message?: string; status?: number; code?: string } | null | undefined,
): MappedAuthEmailError {
  const message = error?.message?.trim() ?? "";
  const code = error?.code?.trim().toLowerCase() ?? "";
  const status = error?.status;

  if (
    status === 429 ||
    code === "over_email_send_rate_limit" ||
    code === "over_request_rate_limit" ||
    /rate\s*limit|too many requests|email rate limit exceeded/i.test(message)
  ) {
    return {
      kind: "rate_limit",
      userMessage:
        "Email sending rate limit reached. Please wait a minute before requesting another link.",
      retryable: true,
    };
  }

  if (/invalid.*email|unable to validate email/i.test(message)) {
    return {
      kind: "invalid_email",
      userMessage: "Please enter a valid email address.",
      retryable: false,
    };
  }

  if (
    (typeof status === "number" && status >= 500) ||
    code === "unexpected_failure" ||
    /\bsmtp\b|\bresend\b|error sending|failed to send|\bmail\b|provider|timeout/i.test(
      message,
    )
  ) {
    return {
      kind: "smtp_error",
      userMessage:
        "We could not send the email right now due to a mail delivery error. Please try again in a moment.",
      retryable: true,
    };
  }

  return {
    kind: "unknown",
    userMessage:
      message || "Unable to send the email right now. Please try again.",
    retryable: true,
  };
}
