import { NextResponse } from "next/server";

import { toErrorResponse } from "@/lib/auth/account";
import { requireSuperAdmin } from "@/lib/saas/authz";

export async function GET(request: Request) {
  try {
    const { admin } = await requireSuperAdmin();
    const url = new URL(request.url);
    const eventType = url.searchParams.get("eventType")?.trim() ?? "";
    const severity = url.searchParams.get("severity")?.trim() ?? "";
    const page = Math.max(1, Number(url.searchParams.get("page") ?? "1") || 1);
    const pageSize = Math.min(
      100,
      Math.max(1, Number(url.searchParams.get("pageSize") ?? "30") || 30),
    );
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    let query = admin
      .from("security_events")
      .select(
        "id, actor_user_id, event_type, severity, target_account_id, path, metadata, created_at",
        { count: "exact" },
      )
      .order("created_at", { ascending: false })
      .range(from, to);

    if (eventType) query = query.eq("event_type", eventType);
    if (severity) query = query.eq("severity", severity);

    const { data, error, count } = await query;
    if (error) {
      // Table may not exist until migration 072 is applied
      if (error.code === "42P01" || error.message?.includes("does not exist")) {
        return NextResponse.json({
          events: [],
          page,
          pageSize,
          total: 0,
          pendingMigration: "072_saas_platform_ops.sql",
        });
      }
      console.error("[GET security-events]", error);
      return NextResponse.json({ error: "Failed to load security events" }, { status: 500 });
    }

    return NextResponse.json({
      events: data ?? [],
      page,
      pageSize,
      total: count ?? 0,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
