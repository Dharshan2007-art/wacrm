import { NextResponse } from "next/server";

import { toErrorResponse } from "@/lib/auth/account";
import { requireSuperAdmin } from "@/lib/saas/authz";
import { getOverviewMetrics, type DateRangeKey } from "@/lib/saas/metrics";

const RANGES: DateRangeKey[] = ["7d", "30d", "90d", "year", "custom"];

export async function GET(request: Request) {
  try {
    await requireSuperAdmin();
    const url = new URL(request.url);
    const rangeParam = (url.searchParams.get("range") ?? "30d") as DateRangeKey;
    const range = RANGES.includes(rangeParam) ? rangeParam : "30d";

    const metrics = await getOverviewMetrics({
      range,
      customStart: url.searchParams.get("start"),
      customEnd: url.searchParams.get("end"),
    });

    return NextResponse.json(metrics);
  } catch (err) {
    return toErrorResponse(err);
  }
}
