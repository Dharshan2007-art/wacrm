import { NextResponse } from "next/server";

import { toErrorResponse } from "@/lib/auth/account";
import { requireSuperAdmin } from "@/lib/saas/authz";
import { isSuperAdminUserId } from "@/lib/saas/super-admin";

const SENSITIVE_META_KEYS = new Set([
  "password",
  "token",
  "access_token",
  "refresh_token",
  "secret",
  "api_key",
  "apikey",
  "service_role",
  "authorization",
]);

function sanitizeMetadata(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (SENSITIVE_META_KEYS.has(k.toLowerCase())) continue;
    if (typeof v === "string" && v.length > 500) {
      out[k] = `${v.slice(0, 500)}…`;
      continue;
    }
    out[k] = v;
  }
  return out;
}

export async function GET(request: Request) {
  try {
    const { admin } = await requireSuperAdmin();
    const url = new URL(request.url);
    const q = url.searchParams.get("q")?.trim() ?? "";
    const action = url.searchParams.get("action")?.trim() ?? "";
    const actorUserId = url.searchParams.get("actorUserId")?.trim() ?? "";
    const targetAccountId = url.searchParams.get("targetAccountId")?.trim() ?? "";
    const fromDate = url.searchParams.get("from")?.trim() ?? "";
    const toDate = url.searchParams.get("to")?.trim() ?? "";
    const sort = url.searchParams.get("sort")?.trim() ?? "created_at";
    const order = url.searchParams.get("order") === "asc";
    const page = Math.max(1, Number(url.searchParams.get("page") ?? "1") || 1);
    const pageSize = Math.min(
      200,
      Math.max(1, Number(url.searchParams.get("pageSize") ?? "25") || 25),
    );
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    const sortCol = ["created_at", "action"].includes(sort) ? sort : "created_at";

    let query = admin
      .from("audit_logs")
      .select(
        "id, actor_user_id, actor_account_id, target_account_id, action, resource_type, resource_id, metadata, created_at",
        { count: "exact" },
      )
      .order(sortCol, { ascending: order })
      .range(from, to);

    if (action) {
      if (action.includes("%") || action.includes("*")) {
        query = query.ilike("action", action.replace(/\*/g, "%"));
      } else if (q && !action) {
        // no-op
      } else {
        query = query.ilike("action", `%${action}%`);
      }
    }
    if (q && !action) {
      query = query.ilike("action", `%${q}%`);
    }
    if (actorUserId) query = query.eq("actor_user_id", actorUserId);
    if (targetAccountId) query = query.eq("target_account_id", targetAccountId);
    if (fromDate) query = query.gte("created_at", fromDate);
    if (toDate) query = query.lte("created_at", toDate);

    const { data, error, count } = await query;
    if (error) {
      console.error("[GET audit-logs]", error);
      return NextResponse.json({ error: "Failed to load audit logs" }, { status: 500 });
    }

    const rows = data ?? [];
    const actorIds = [
      ...new Set(rows.map((r) => r.actor_user_id).filter(Boolean) as string[]),
    ];
    const accountIds = [
      ...new Set(
        rows
          .flatMap((r) => [r.target_account_id, r.actor_account_id])
          .filter(Boolean) as string[],
      ),
    ];

    const actors = new Map<
      string,
      { email: string | null; full_name: string | null; account_role: string | null }
    >();
    if (actorIds.length) {
      const { data: profiles } = await admin
        .from("profiles")
        .select("user_id, email, full_name, account_role")
        .in("user_id", actorIds);
      for (const p of profiles ?? []) {
        actors.set(p.user_id, {
          email: p.email,
          full_name: p.full_name,
          account_role: p.account_role,
        });
      }
    }

    const accounts = new Map<string, string>();
    if (accountIds.length) {
      const { data: acctRows } = await admin
        .from("accounts")
        .select("id, name")
        .in("id", accountIds);
      for (const a of acctRows ?? []) accounts.set(a.id, a.name);
    }

    const logs = rows.map((row) => {
      const actor = row.actor_user_id ? actors.get(row.actor_user_id) : null;
      const isSuper = row.actor_user_id
        ? isSuperAdminUserId(row.actor_user_id)
        : false;
      return {
        id: row.id,
        action: row.action,
        actorUserId: row.actor_user_id,
        actorName: actor?.full_name ?? null,
        actorEmail: actor?.email ?? null,
        actorRole: isSuper
          ? "super_admin"
          : actor?.account_role ?? null,
        targetAccountId: row.target_account_id,
        businessName: row.target_account_id
          ? accounts.get(row.target_account_id) ?? null
          : null,
        resourceType: row.resource_type,
        resourceId: row.resource_id,
        metadata: sanitizeMetadata(row.metadata),
        createdAt: row.created_at,
        // IP is not stored in current audit_logs schema
        ipAddress: null as string | null,
        result: "ok",
      };
    });

    return NextResponse.json({
      logs,
      page,
      pageSize,
      total: count ?? 0,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
