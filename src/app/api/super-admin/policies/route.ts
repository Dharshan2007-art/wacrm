import { NextResponse } from "next/server";

import { toErrorResponse } from "@/lib/auth/account";
import { writeAuditLog } from "@/lib/saas/audit";
import { requireSuperAdmin } from "@/lib/saas/authz";
import { isPermissionKey, type PermissionKey } from "@/lib/saas/permissions";
import { isSuperAdminUserId } from "@/lib/saas/super-admin";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  try {
    const { admin } = await requireSuperAdmin();
    const url = new URL(request.url);
    const q = url.searchParams.get("q")?.trim().toLowerCase() ?? "";
    const accountId = url.searchParams.get("accountId")?.trim() ?? "";
    const page = Math.max(1, Number(url.searchParams.get("page") ?? "1") || 1);
    const pageSize = Math.min(
      100,
      Math.max(1, Number(url.searchParams.get("pageSize") ?? "10") || 10),
    );

    let query = admin
      .from("permission_policies")
      .select(
        "id, account_id, user_id, role, permissions, status, created_at, updated_at, accounts(name)",
      )
      .order("updated_at", { ascending: false });

    if (UUID_RE.test(accountId)) {
      query = query.eq("account_id", accountId);
    }

    const { data, error } = await query;

    if (error) {
      // Only flag migrationRequired when the table itself does not exist
      const msg = error.message ?? "";
      const code = (error as { code?: string }).code ?? "";
      if (
        code === "42P01" ||
        code === "PGRST205" ||
        /relation .*permission_policies.* does not exist|could not find the table .*permission_policies/i.test(
          msg,
        )
      ) {
        return NextResponse.json({
          policies: [],
          total: 0,
          page,
          pageSize,
          migrationRequired: true,
        });
      }
      console.error("[GET /api/super-admin/policies]", error);
      return NextResponse.json(
        { error: "Failed to load permission policies" },
        { status: 500 },
      );
    }

    const rawRows = data ?? [];
    const userIds = Array.from(
      new Set(rawRows.map((r) => r.user_id as string).filter(Boolean)),
    );
    const profilesByUserId = new Map<
      string,
      { full_name: string | null; email: string | null }
    >();
    if (userIds.length > 0) {
      const { data: profileRows } = await admin
        .from("profiles")
        .select("user_id, full_name, email")
        .in("user_id", userIds);
      for (const p of profileRows ?? []) {
        profilesByUserId.set(p.user_id as string, {
          full_name: (p.full_name as string | null) ?? null,
          email: (p.email as string | null) ?? null,
        });
      }
    }

    const rows = rawRows.map((row) => {
      const accountObj = Array.isArray(row.accounts)
        ? row.accounts[0]
        : (row.accounts as { name?: string } | null);
      const profileObj = profilesByUserId.get(row.user_id as string) ?? null;

      return {
        id: row.id as string,
        accountId: row.account_id as string,
        accountName: accountObj?.name ?? null,
        userId: row.user_id as string,
        userName: profileObj?.full_name ?? profileObj?.email ?? "Unknown user",
        userEmail: profileObj?.email ?? null,
        role: row.role as string,
        permissions: Array.isArray(row.permissions) ? (row.permissions as string[]) : [],
        status: row.status as "active" | "inactive",
        createdAt: row.created_at as string,
        updatedAt: row.updated_at as string,
      };
    });

    const filtered = q
      ? rows.filter((r) => {
          const hay = [
            r.role,
            r.userName,
            r.userEmail ?? "",
            r.accountName ?? "",
            r.status,
            ...r.permissions,
          ]
            .join(" ")
            .toLowerCase();
          return hay.includes(q);
        })
      : rows;

    const total = filtered.length;
    const from = (page - 1) * pageSize;
    const paged = filtered.slice(from, from + pageSize);

    return NextResponse.json({
      policies: paged,
      total,
      page,
      pageSize,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const { userId: actorId, admin } = await requireSuperAdmin();
    const body = (await request.json().catch(() => null)) as {
      accountId?: unknown;
      userId?: unknown;
      role?: unknown;
      permissions?: unknown;
      status?: unknown;
    } | null;

    const accountId = typeof body?.accountId === "string" ? body.accountId : "";
    const targetUserId = typeof body?.userId === "string" ? body.userId : "";
    if (!UUID_RE.test(accountId) || !UUID_RE.test(targetUserId)) {
      return NextResponse.json(
        { error: "Valid accountId and userId are required" },
        { status: 400 },
      );
    }

    if (isSuperAdminUserId(targetUserId)) {
      return NextResponse.json(
        { error: "Super Admin permissions cannot be restricted or overwritten" },
        { status: 403 },
      );
    }

    const rawRole = typeof body?.role === "string" ? body.role.trim().toLowerCase() : "user1";
    const allowedRoles = new Set(["admin", "user1", "user2", "user3", "user4", "user5", "operator", "agent", "viewer"]);
    const role = allowedRoles.has(rawRole) ? rawRole : "user1";
    const status = body?.status === "inactive" ? "inactive" : "active";

    const permissions: PermissionKey[] = Array.isArray(body?.permissions)
      ? Array.from(
          new Set(
            body.permissions.filter(
              (p): p is PermissionKey => typeof p === "string" && isPermissionKey(p),
            ),
          ),
        )
      : [];

    if (permissions.length === 0) {
      return NextResponse.json(
        { error: "Select at least one feature permission" },
        { status: 400 },
      );
    }

    const { data: saved, error } = await admin
      .from("permission_policies")
      .upsert(
        {
          account_id: accountId,
          user_id: targetUserId,
          role,
          permissions,
          status,
          created_by: actorId,
          updated_by: actorId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "account_id,user_id" },
      )
      .select("*")
      .single();

    if (error || !saved) {
      console.error("[POST /api/super-admin/policies]", error);
      return NextResponse.json(
        { error: error?.message ?? "Failed to save permission policy" },
        { status: 500 },
      );
    }

    // Sync member_permissions for backward compatibility
    await admin
      .from("member_permissions")
      .delete()
      .eq("account_id", accountId)
      .eq("user_id", targetUserId);
    if (status === "active" && permissions.length > 0) {
      await admin.from("member_permissions").insert(
        permissions.map((permission_key) => ({
          account_id: accountId,
          user_id: targetUserId,
          permission_key,
          granted_by: actorId,
        })),
      );
    }

    await writeAuditLog({
      actorUserId: actorId,
      targetAccountId: accountId,
      action: "policy.saved",
      resourceType: "permission_policy",
      resourceId: saved.id as string,
      metadata: { targetUserId, role, status, permissionCount: permissions.length },
    });

    return NextResponse.json({ policy: saved }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
