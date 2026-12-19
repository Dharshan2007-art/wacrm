import { NextResponse } from "next/server";

import {
  ForbiddenError,
  requireRole,
  toErrorResponse,
} from "@/lib/auth/account";
import { isAccountRole } from "@/lib/auth/roles";
import { writeAuditLog } from "@/lib/saas/audit";
import {
  DEFAULT_OPERATOR_PERMISSIONS,
  isPermissionKey,
  type PermissionKey,
  PERMISSION_CATALOGUE,
} from "@/lib/saas/permissions";
import { isBusinessAdminRole, isOperatorRole } from "@/lib/saas/roles";
import {
  checkRateLimit,
  rateLimitResponse,
  RATE_LIMITS,
} from "@/lib/rate-limit";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ userId: string }> },
) {
  try {
    const ctx = await requireRole("admin");
    const { userId } = await params;
    if (!UUID_RE.test(userId)) {
      return NextResponse.json({ error: "Invalid user id" }, { status: 400 });
    }

    const { data: member, error } = await ctx.supabase
      .from("profiles")
      .select("user_id, account_id, account_role, is_active, full_name, email")
      .eq("user_id", userId)
      .eq("account_id", ctx.accountId)
      .maybeSingle();

    if (error || !member) {
      return NextResponse.json({ error: "Member not found" }, { status: 404 });
    }

    if (!isAccountRole(member.account_role)) {
      return NextResponse.json({ error: "Invalid member role" }, { status: 400 });
    }

    if (isBusinessAdminRole(member.account_role)) {
      return NextResponse.json({
        member,
        permissions: PERMISSION_CATALOGUE.map((p) => p.key),
        catalogue: PERMISSION_CATALOGUE,
        editable: false,
        note: "Admins have full permissions within the business.",
      });
    }

    const { data: grants } = await ctx.supabase
      .from("member_permissions")
      .select("permission_key")
      .eq("account_id", ctx.accountId)
      .eq("user_id", userId);

    const permissions = (grants ?? [])
      .map((g) => g.permission_key as string)
      .filter(isPermissionKey);

    return NextResponse.json({
      member,
      permissions:
        permissions.length > 0 ? permissions : DEFAULT_OPERATOR_PERMISSIONS,
      usingDefaults: permissions.length === 0,
      catalogue: PERMISSION_CATALOGUE,
      editable: true,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ userId: string }> },
) {
  try {
    const ctx = await requireRole("admin");
    const limit = checkRateLimit(
      `admin:memberPerms:${ctx.userId}`,
      RATE_LIMITS.adminAction,
    );
    if (!limit.success) return rateLimitResponse(limit);

    const { userId } = await params;
    if (!UUID_RE.test(userId)) {
      return NextResponse.json({ error: "Invalid user id" }, { status: 400 });
    }

    // Prevent self-escalation of permissions for operators; admins
    // editing their own row is a no-op path (not editable).
    if (userId === ctx.userId) {
      throw new ForbiddenError("You cannot change your own permissions");
    }

    const body = (await request.json().catch(() => null)) as {
      permissions?: unknown;
    } | null;

    if (!Array.isArray(body?.permissions)) {
      return NextResponse.json(
        { error: "permissions must be an array of permission keys" },
        { status: 400 },
      );
    }

    const nextKeys = [
      ...new Set(
        body.permissions.filter(
          (k): k is PermissionKey => typeof k === "string" && isPermissionKey(k),
        ),
      ),
    ];

    const { data: member, error } = await ctx.supabase
      .from("profiles")
      .select("user_id, account_id, account_role")
      .eq("user_id", userId)
      .eq("account_id", ctx.accountId)
      .maybeSingle();

    if (error || !member) {
      return NextResponse.json({ error: "Member not found" }, { status: 404 });
    }
    if (!isAccountRole(member.account_role) || !isOperatorRole(member.account_role)) {
      return NextResponse.json(
        { error: "Permissions can only be assigned to Operators (agent/viewer)" },
        { status: 400 },
      );
    }

    // Replace grants atomically: delete then insert
    const { error: delErr } = await ctx.supabase
      .from("member_permissions")
      .delete()
      .eq("account_id", ctx.accountId)
      .eq("user_id", userId);
    if (delErr) {
      console.error("[PUT permissions] delete:", delErr);
      return NextResponse.json({ error: "Failed to update permissions" }, { status: 500 });
    }

    if (nextKeys.length > 0) {
      const rows = nextKeys.map((permission_key) => ({
        account_id: ctx.accountId,
        user_id: userId,
        permission_key,
        granted_by: ctx.userId,
      }));
      const { error: insErr } = await ctx.supabase
        .from("member_permissions")
        .insert(rows);
      if (insErr) {
        console.error("[PUT permissions] insert:", insErr);
        return NextResponse.json({ error: "Failed to update permissions" }, { status: 500 });
      }
    }

    await writeAuditLog({
      actorUserId: ctx.userId,
      actorAccountId: ctx.accountId,
      targetAccountId: ctx.accountId,
      action: "operator.permissions_changed",
      resourceType: "profile",
      resourceId: userId,
      metadata: { permissions: nextKeys },
    });

    return NextResponse.json({ ok: true, permissions: nextKeys });
  } catch (err) {
    return toErrorResponse(err);
  }
}
