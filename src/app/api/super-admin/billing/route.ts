import { NextResponse } from "next/server";

import { toErrorResponse } from "@/lib/auth/account";
import { requireSuperAdmin } from "@/lib/saas/authz";
import { getAllPlatformSettings } from "@/lib/saas/platform-settings";

/**
 * Billing foundation readout — never invents paid invoices.
 */
export async function GET(request: Request) {
  try {
    const { admin } = await requireSuperAdmin();
    const settings = await getAllPlatformSettings();
    const url = new URL(request.url);
    const page = Math.max(1, Number(url.searchParams.get("page") ?? "1") || 1);
    const pageSize = Math.min(
      50,
      Math.max(1, Number(url.searchParams.get("pageSize") ?? "25") || 25),
    );
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    const [{ data: invoices, count }, { data: events }] = await Promise.all([
      admin
        .from("billing_invoices")
        .select(
          "id, account_id, status, currency, amount_due, amount_paid, issued_at, paid_at, created_at, accounts(name)",
          { count: "exact" },
        )
        .order("created_at", { ascending: false })
        .range(from, to),
      admin
        .from("billing_events")
        .select("id, account_id, provider, event_type, created_at")
        .order("created_at", { ascending: false })
        .limit(20),
    ]);

    return NextResponse.json({
      provider: {
        name: settings.billing.provider ?? "none",
        status: settings.billing.status ?? "not_configured",
        note: "Payment capture and webhooks require an external provider. No fake payment records are created.",
      },
      invoices: invoices ?? [],
      events: events ?? [],
      page,
      pageSize,
      total: count ?? 0,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
