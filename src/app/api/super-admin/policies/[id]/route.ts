import { NextResponse } from "next/server";

import { toErrorResponse } from "@/lib/auth/account";
import { writeAuditLog } from "@/lib/saas/audit";
import { requireSuperAdmin } from "@/lib/saas/authz";
import { isPermissionKey, type PermissionKey } from "@/lib/saas/permissions";
import { isSuperAdminUserId } from "@/lib/saas/super-admin";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { userId: actorId, admin } = await requireSuperAdmin();
    const { id } = await params;
    if (!UUID_RE.test(id)) {
      return NextResponse.json({ error: "Invalid policy id" }, { status: 400 });
    }

    const body = (await request.json().catch(() => null)) as {
      role?: unknown;
      permissions?: unknown;
      status?: unknown;
    } | null;

    const { data: existing, error: findErr } = await admin
      .from("permission_policies")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (findErr || !existing) {
      return NextResponse.json({ error: "Policy not found" }, { status: 404 });
    }

    if (isSuperAdminUserId(existing.user_id as string)) {
      return NextResponse.json(
        { error: "Protected Super Admin policies cannot be modified" },
        { status: 403 },
      );
    }

    const updates: Record<string, unknown> = {
      updated_by: actorId,
      updated_at: new Date().toISOString(),
    };

    if (typeof body?.status === "string" && (body.status === "active" || body.status === "inactive")) {
      updates.status = body.status;
    }

    if (typeof body?.role === "string") {
      const r = body.role.toLowerCase();
      if (r === "admin" || r === "operator" || r === "agent" || r === "viewer") {
        updates.role = r;
      }
    }

    let nextPermissions: PermissionKey[] | null = null;
    if (Array.isArray(body?.permissions)) {
      nextPermissions = Array.from(
        new Set(
          body.permissions.filter(
            (p): p is PermissionKey => typeof p === "string" && isPermissionKey(p),
          ),
        ),
      );
      if (nextPermissions.length === 0) {
        return NextResponse.json(
          { error: "Select at least one feature permission" },
          { status: 400 },
        );
      }
      updates.permissions = nextPermissions;
    }

    const { data: updated, error: updErr } = await admin
      .from("permission_policies")
      .update(updates)
      .eq("id", id)
      .select("*")
      .single();

    if (updErr || !updated) {
      return NextResponse.json({ error: "Failed to update policy" }, { status: 500 });
    }

    if (nextPermissions) {
      await admin
        .from("member_permissions")
        .delete()
        .eq("account_id", existing.account_id)
        .eq("user_id", existing.user_id);

      if ((updates.status ?? existing.status) === "active") {
        await admin.from("member_permissions").insert(
          nextPermissions.map((permission_key) => ({
            account_id: existing.account_id,
            user_id: existing.user_id,
            permission_key,
            granted_by: actorId,
          })),
        );
      }
    }

    await writeAuditLog({
      actorUserId: actorId,
      targetAccountId: existing.account_id as string,
      action: "policy.updated",
      resourceType: "permission_policy",
      resourceId: id,
      metadata: {
        targetUserId: existing.user_id,
        status: updated.status,
        permissionCount: Array.isArray(updated.permissions) ? updated.permissions.length : 0,
      },
    });

    return NextResponse.json({ policy: updated });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { userId: actorId, admin } = await requireSuperAdmin();
    const { id } = await params;
    if (!UUID_RE.test(id)) {
      return NextResponse.json({ error: "Invalid policy id" }, { status: 400 });
    }

    const { data: existing } = await admin
      .from("permission_policies")
      .select("id, account_id, user_id, role")
      .eq("id", id)
      .maybeSingle();

    if (!existing) {
      return NextResponse.json({ error: "Policy not found" }, { status: 404 });
    }

    if (isSuperAdminUserId(existing.user_id as string)) {
      return NextResponse.json(
        { error: "Protected Super Admin policies cannot be deleted" },
        { status: 403 },
      );
    }

    const { error: delErr } = await admin
      .from("permission_policies")
      .delete()
      .eq("id", id);

    if (delErr) {
      return NextResponse.json({ error: "Failed to delete policy" }, { status: 500 });
    }

    await admin
      .from("member_permissions")
      .delete()
      .eq("account_id", existing.account_id)
      .eq("user_id", existing.user_id);

    await writeAuditLog({
      actorUserId: actorId,
      targetAccountId: existing.account_id as string,
      action: "policy.deleted",
      resourceType: "permission_policy",
      resourceId: id,
      metadata: { targetUserId: existing.user_id, role: existing.role },
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
