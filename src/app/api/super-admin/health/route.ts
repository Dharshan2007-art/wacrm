import { NextResponse } from "next/server";

import { toErrorResponse } from "@/lib/auth/account";
import { requireSuperAdmin } from "@/lib/saas/authz";
import { getAllPlatformSettings } from "@/lib/saas/platform-settings";
import { createAdminClient } from "@/lib/supabase/admin";
import { probeDatabase } from "@/lib/health/report";
import { version } from "../../../../../package.json";

type CheckStatus =
  | "healthy"
  | "degraded"
  | "unavailable"
  | "not_configured"
  | "unknown";

async function checkWhatsAppConfig(): Promise<{
  status: CheckStatus;
  detail: string;
}> {
  const admin = createAdminClient();
  const { count, error } = await admin
    .from("whatsapp_config")
    .select("id", { count: "exact", head: true });
  if (error) {
    return { status: "unavailable", detail: "Could not query WhatsApp configs" };
  }
  const n = count ?? 0;
  if (n === 0) {
    return {
      status: "not_configured",
      detail: "No business WhatsApp configs yet",
    };
  }
  return {
    status: "healthy",
    detail: `${n} WhatsApp config row(s) present (tokens not inspected)`,
  };
}

export async function GET() {
  try {
    await requireSuperAdmin();
    const checkedAt = new Date().toISOString();

    const [db, settings, whatsapp, { count: auditCount }] = await Promise.all([
      probeDatabase(() => createAdminClient()),
      getAllPlatformSettings(),
      checkWhatsAppConfig(),
      createAdminClient()
        .from("audit_logs")
        .select("id", { count: "exact", head: true }),
    ]);

    const metaSecret = Boolean(process.env.META_APP_SECRET?.trim());
    const encryption = Boolean(process.env.ENCRYPTION_KEY?.trim());
    const billing = settings.billing ?? {};
    const billingStatus =
      billing.status === "connected" ? "healthy" : "not_configured";

    const checks: Array<{
      id: string;
      label: string;
      status: CheckStatus;
      detail: string;
    }> = [
      {
        id: "app",
        label: "Application",
        status: "healthy",
        detail: `WACRM ${version} responding`,
      },
      {
        id: "database",
        label: "Supabase database",
        status: db === "ok" ? "healthy" : "unavailable",
        detail:
          db === "ok"
            ? "Accounts probe succeeded"
            : "Database probe failed or timed out",
      },
      {
        id: "whatsapp_platform",
        label: "Meta app secret",
        status: metaSecret ? "healthy" : "not_configured",
        detail: metaSecret
          ? "META_APP_SECRET is set (value not shown)"
          : "META_APP_SECRET is not set",
      },
      {
        id: "encryption",
        label: "Token encryption",
        status: encryption ? "healthy" : "not_configured",
        detail: encryption
          ? "ENCRYPTION_KEY is set (value not shown)"
          : "ENCRYPTION_KEY is not set",
      },
      {
        id: "whatsapp_tenants",
        label: "Tenant WhatsApp configs",
        status: whatsapp.status,
        detail: whatsapp.detail,
      },
      {
        id: "billing",
        label: "Payment provider",
        status: billingStatus as CheckStatus,
        detail:
          billingStatus === "healthy"
            ? `Provider: ${String(billing.provider)}`
            : "No payment provider connected — subscription admin works without capture",
      },
      {
        id: "audit",
        label: "Audit log store",
        status: "healthy",
        detail: `${auditCount ?? 0} audit event(s) stored`,
      },
    ];

    const hasUnavailable = checks.some((c) => c.status === "unavailable");
    const hasDegraded = checks.some(
      (c) => c.status === "degraded" || c.status === "not_configured",
    );
    const overall: CheckStatus = hasUnavailable
      ? "unavailable"
      : hasDegraded
        ? "degraded"
        : "healthy";

    return NextResponse.json({
      overall,
      checkedAt,
      version,
      checks,
      maintenance: settings.maintenance,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
