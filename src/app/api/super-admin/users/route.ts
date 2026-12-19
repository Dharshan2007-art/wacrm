import { NextResponse } from "next/server";

import { toErrorResponse } from "@/lib/auth/account";
import { requireSuperAdmin } from "@/lib/saas/authz";
import { isBusinessAdminRole, isOperatorRole, toSaasRole } from "@/lib/saas/roles";
import { isSuperAdminUserId } from "@/lib/saas/super-admin";

export async function GET(request: Request) {
  try {
    const { admin } = await requireSuperAdmin();
    const url = new URL(request.url);
    const q = url.searchParams.get("q")?.trim() ?? "";
    const role = url.searchParams.get("role")?.trim() ?? "";
    const status = url.searchParams.get("status")?.trim() ?? "";
    const accountId = url.searchParams.get("accountId")?.trim() ?? "";
    const sort = url.searchParams.get("sort")?.trim() ?? "created_at";
    const order = url.searchParams.get("order") === "asc";
    const page = Math.max(1, Number(url.searchParams.get("page") ?? "1") || 1);
    const pageSize = Math.min(
      200,
      Math.max(1, Number(url.searchParams.get("pageSize") ?? "25") || 25),
    );
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    const sortCol = ["full_name", "email", "created_at", "account_role"].includes(sort)
      ? sort
      : "created_at";

    let query = admin
      .from("profiles")
      .select(
        "user_id, full_name, email, account_id, account_role, is_active, created_at, updated_at, avatar_url",
        { count: "exact" },
      )
      .order(sortCol, { ascending: order })
      .range(from, to);

    if (q) {
      query = query.or(`full_name.ilike.%${q}%,email.ilike.%${q}%`);
    }
    if (accountId) {
      query = query.eq("account_id", accountId);
    }
    if (role === "owner" || role === "admin" || role === "agent" || role === "viewer") {
      query = query.eq("account_role", role);
    } else if (role === "admin_saas") {
      query = query.in("account_role", ["owner", "admin"]);
    } else if (role === "operator") {
      query = query.in("account_role", ["agent", "viewer"]);
    }
    if (status === "active") {
      query = query.neq("is_active", false);
    } else if (status === "inactive") {
      query = query.eq("is_active", false);
    }

    const { data, error, count } = await query;
    if (error) {
      console.error("[GET /api/super-admin/users]", error);
      return NextResponse.json({ error: "Failed to load users" }, { status: 500 });
    }

    const accountIds = [
      ...new Set(
        (data ?? [])
          .map((u) => u.account_id as string | null)
          .filter((id): id is string => !!id),
      ),
    ];

    const accounts = new Map<string, { name: string; status: string }>();
    if (accountIds.length > 0) {
      const { data: accountRows } = await admin
        .from("accounts")
        .select("id, name, status")
        .in("id", accountIds);
      for (const a of accountRows ?? []) {
        accounts.set(a.id, { name: a.name, status: a.status });
      }
    }

    const users = (data ?? []).map((row) => {
      const isSuper = isSuperAdminUserId(row.user_id);
      const accountRole = row.account_role as "owner" | "admin" | "agent" | "viewer";
      const account = row.account_id ? accounts.get(row.account_id) : null;
      return {
        userId: row.user_id,
        fullName: row.full_name,
        email: row.email,
        accountId: row.account_id,
        accountName: account?.name ?? null,
        accountStatus: account?.status ?? null,
        accountRole: row.account_role,
        saasRole: toSaasRole(accountRole, isSuper),
        isBusinessAdmin: isBusinessAdminRole(accountRole),
        isOperator: isOperatorRole(accountRole),
        isSuperAdmin: isSuper,
        isActive: row.is_active !== false,
        registeredAt: row.created_at,
        lastActivity: row.updated_at ?? null,
        avatarUrl: row.avatar_url,
      };
    });

    return NextResponse.json({ users, page, pageSize, total: count ?? 0 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
