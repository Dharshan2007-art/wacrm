import { NextResponse } from "next/server";

import { toErrorResponse } from "@/lib/auth/account";
import { requireSuperAdmin } from "@/lib/saas/authz";
import { resolveMisRange, type MisRangeKey } from "@/lib/saas/mis-reports";
import {
  fetchMisTabReport,
  type MisReportTab,
} from "@/lib/saas/mis-tab-reports";

const RANGES = new Set<MisRangeKey>([
  "today",
  "yesterday",
  "7d",
  "30d",
  "this_month",
  "prev_month",
  "custom",
]);

const REPORTS = new Set<MisReportTab>([
  "businesses",
  "users",
  "subscriptions",
  "whatsapp",
  "usage",
  "admin_activity",
]);

export async function GET(request: Request) {
  try {
    await requireSuperAdmin();
    const url = new URL(request.url);
    const reportParam = (url.searchParams.get("report") ??
      "businesses") as MisReportTab;
    const report = REPORTS.has(reportParam) ? reportParam : "businesses";
    const rangeParam = (url.searchParams.get("range") ?? "30d") as MisRangeKey;
    const range = RANGES.has(rangeParam) ? rangeParam : "30d";

    const from = url.searchParams.get("from");
    const to = url.searchParams.get("to");
    if (range === "custom") {
      if (!from || !to) {
        return NextResponse.json(
          { error: "Custom range requires from and to dates" },
          { status: 400 },
        );
      }
      const { start: s, end: e, label } = resolveMisRange("custom", from, to);
      if (label !== "Custom range" || s > e) {
        return NextResponse.json(
          { error: "Invalid custom date range" },
          { status: 400 },
        );
      }
    }

    const data = await fetchMisTabReport({
      report,
      range,
      customStart: from,
      customEnd: to,
      accountId: url.searchParams.get("accountId"),
      q: url.searchParams.get("q") ?? "",
      page: Number(url.searchParams.get("page") ?? "1") || 1,
      pageSize: Number(url.searchParams.get("pageSize") ?? "25") || 25,
      sort: url.searchParams.get("sort") ?? undefined,
      order: url.searchParams.get("order") === "asc" ? "asc" : "desc",
    });

    return NextResponse.json({ report, ...data });
  } catch (err) {
    return toErrorResponse(err);
  }
}
