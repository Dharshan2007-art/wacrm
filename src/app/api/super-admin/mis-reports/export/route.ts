import { NextResponse } from "next/server";
import ExcelJS from "exceljs";

import { toErrorResponse } from "@/lib/auth/account";
import { requireSuperAdmin } from "@/lib/saas/authz";
import type { MisRangeKey } from "@/lib/saas/mis-reports";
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

function escapeCsv(value: unknown): string {
  if (value == null) return "";
  const s = String(value);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export async function GET(request: Request) {
  try {
    await requireSuperAdmin();
    const url = new URL(request.url);
    const format = (url.searchParams.get("format") ?? "csv").toLowerCase();
    const reportParam = (url.searchParams.get("report") ??
      "businesses") as MisReportTab;
    const report = REPORTS.has(reportParam) ? reportParam : "businesses";
    const rangeParam = (url.searchParams.get("range") ?? "30d") as MisRangeKey;
    const range = RANGES.has(rangeParam) ? rangeParam : "30d";

    const data = await fetchMisTabReport({
      report,
      range,
      customStart: url.searchParams.get("from"),
      customEnd: url.searchParams.get("to"),
      accountId: url.searchParams.get("accountId"),
      q: url.searchParams.get("q") ?? "",
      exportAll: true,
      exportLimit: 5000,
      sort: url.searchParams.get("sort") ?? undefined,
      order: url.searchParams.get("order") === "asc" ? "asc" : "desc",
    });

    const columns = data.columns.length
      ? data.columns
      : data.rows[0]
        ? Object.keys(data.rows[0] as Record<string, unknown>)
        : [];

    const stamp = new Date().toISOString().slice(0, 10);
    const baseName = `wacrm-mis-${report}-${stamp}`;

    if (format === "xlsx") {
      const workbook = new ExcelJS.Workbook();
      workbook.creator = "WACRM Super Admin";
      const sheet = workbook.addWorksheet(report.slice(0, 28));
      sheet.addRow(columns);
      for (const row of data.rows as Array<Record<string, unknown>>) {
        sheet.addRow(columns.map((c) => row[c] ?? ""));
      }
      const buffer = await workbook.xlsx.writeBuffer();
      return new NextResponse(Buffer.from(buffer), {
        status: 200,
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="${baseName}.xlsx"`,
          "X-Export-Total": String(data.rows.length),
          "X-Export-Capped": (data.total ?? 0) > data.rows.length ? "1" : "0",
        },
      });
    }

    const lines = [
      columns.join(","),
      ...(data.rows as Array<Record<string, unknown>>).map((row) =>
        columns.map((c) => escapeCsv(row[c])).join(","),
      ),
    ];
    return new NextResponse(lines.join("\n"), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${baseName}.csv"`,
        "X-Export-Total": String(data.rows.length),
        "X-Export-Capped": (data.total ?? 0) > data.rows.length ? "1" : "0",
      },
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
