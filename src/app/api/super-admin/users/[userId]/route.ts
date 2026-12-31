import { NextResponse } from "next/server";

import { toErrorResponse } from "@/lib/auth/account";
import { isAccountRole, type AccountRole } from "@/lib/auth/roles";
import { writeAuditLog } from "@/lib/saas/audit";
import { requireSuperAdmin } from "@/lib/saas/authz";
import {
  businessRoleToAccountRole,
  isBusinessRole,
  isOperatorRole,
  ROLE_DEFAULT_PERMISSIONS,
} from "@/lib/saas/roles";
import { isSuperAdminUserId } from "@/lib/saas/super-admin";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Super Admin user access control.
 * - Assign account roles: admin | agent | viewer (never owner via this path;
 *   never promote to Super Admin).
 * - Activate / deactivate access (is_active).
 * - Cannot modify the configured Super Admin UID.
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ userId: string }> },
) {
  try {
    const { userId: actorId, admin } = await requireSuperAdmin();
    const { userId } = await params;

    if (!UUID_RE.test(userId)) {
      return NextResponse.json({ error: "Invalid user id" }, { status: 400 });
    }

    if (isSuperAdminUserId(userId)) {
      return NextResponse.json(
        { error: "The platform Super Admin identity cannot be modified through this API" },
        { status: 403 },
      );
    }

    if (userId === actorId) {
      return NextResponse.json(
        { error: "You cannot change your own access through this API" },
        { status: 400 },
      );
    }

    const body = (await request.json().catch(() => null)) as {
      role?: unknown;
      is_active?: unknown;
      resetToDefaults?: unknown;
    } | null;

    const { data: member, error: loadErr } = await admin
      .from("profiles")
      .select("user_id, account_id, account_role, is_active, email, full_name")
      .eq("user_id", userId)
      .maybeSingle();

    if (loadErr || !member) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    if (!isAccountRole(member.account_role)) {
      return NextResponse.json({ error: "User has an invalid account role" }, { status: 400 });
    }

    const updates: Record<string, unknown> = {};
    let action: string | null = null;
    const metadata: Record<string, unknown> = {};

    if (typeof body?.is_active === "boolean") {
      updates.is_active = body.is_active;
      action = body.is_active ? "user.activated" : "user.deactivated";
      metadata.is_active = body.is_active;
    }

    if (typeof body?.role === "string") {
      const rawRole = body.role.trim().toLowerCase();
      if (rawRole === "super_admin") {
        return NextResponse.json(
          { error: "Platform Super Admin privileges cannot be granted through this API." },
          { status: 403 },
        );
      }

      if (isBusinessRole(rawRole)) {
        const mappedAccountRole = businessRoleToAccountRole(rawRole);
        // Preserve 'owner' account_role if already owner while updating business_role,
        // or map Admin -> admin and User1..User5 -> agent
        updates.account_role =
          member.account_role === "owner" && rawRole === "admin"
            ? "owner"
            : mappedAccountRole;
        updates.business_role = rawRole;
        action = action ?? "user.role_changed";
        metadata.fromRole = member.account_role;
        metadata.toRole = rawRole;

        if (member.account_id) {
          // Preserve explicit user-specific overrides if a policy already exists;
          // only update the policy's role label unless resetToDefaults is requested.
          const { data: existingPolicy } = await admin
            .from("permission_policies")
            .select("id, permissions")
            .eq("account_id", member.account_id)
            .eq("user_id", userId)
            .maybeSingle();

          if (existingPolicy && body?.resetToDefaults !== true) {
            await admin
              .from("permission_policies")
              .update({
                role: rawRole,
                updated_by: actorId,
                updated_at: new Date().toISOString(),
              })
              .eq("id", existingPolicy.id);
          } else {
            const defaults = ROLE_DEFAULT_PERMISSIONS[rawRole];
            await admin.from("permission_policies").upsert(
              {
                account_id: member.account_id,
                user_id: userId,
                role: rawRole,
                permissions: defaults,
                status: "active",
                updated_by: actorId,
                updated_at: new Date().toISOString(),
              },
              { onConflict: "account_id,user_id" },
            );
            await admin
              .from("member_permissions")
              .delete()
              .eq("account_id", member.account_id)
              .eq("user_id", userId);
            await admin.from("member_permissions").insert(
              defaults.map((permission_key) => ({
                account_id: member.account_id,
                user_id: userId,
                permission_key,
                granted_by: actorId,
              })),
            );
          }
        }
      } else {
        const role = rawRole as AccountRole | string;
        if (!isAccountRole(role) || role === "owner") {
          return NextResponse.json(
            { error: "Role must be Admin, User1, User2, User3, User4, or User5" },
            { status: 400 },
          );
        }
        updates.account_role = role;
        action = action ?? "user.role_changed";
        metadata.fromRole = member.account_role;
        metadata.toRole = role;
      }
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json(
        { error: "Provide role and/or is_active" },
        { status: 400 },
      );
    }

    let { data: updated, error: updErr } = await admin
      .from("profiles")
      .update(updates)
      .eq("user_id", userId)
      .select("user_id, account_id, account_role, business_role, is_active, email, full_name")
      .single();

    // Graceful fallback if migration 078 is not yet applied
    if (updErr && updErr.message?.includes("business_role")) {
      const safeUpdates = { ...updates };
      delete safeUpdates.business_role;
      const retry = await admin
        .from("profiles")
        .update(safeUpdates)
        .eq("user_id", userId)
        .select("user_id, account_id, account_role, is_active, email, full_name")
        .single();
      updated = retry.data as typeof updated;
      updErr = retry.error;
    }

    if (updErr || !updated) {
      console.error("[PATCH /api/super-admin/users]", updErr);
      return NextResponse.json({ error: "Failed to update user" }, { status: 500 });
    }

    await writeAuditLog({
      actorUserId: actorId,
      targetAccountId: member.account_id,
      action: action ?? "user.updated",
      resourceType: "profile",
      resourceId: userId,
      metadata: {
        ...metadata,
        email: member.email,
      },
    });

    return NextResponse.json({
      user: {
        userId: updated.user_id,
        accountId: updated.account_id,
        accountRole: updated.account_role,
        isActive: updated.is_active !== false,
        email: updated.email,
        fullName: updated.full_name,
      },
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ userId: string }> },
) {
  try {
    const { admin } = await requireSuperAdmin();
    const { userId } = await params;
    if (!UUID_RE.test(userId)) {
      return NextResponse.json({ error: "Invalid user id" }, { status: 400 });
    }

    const { data: profile, error } = await admin
      .from("profiles")
      .select(
        "user_id, full_name, email, account_id, account_role, is_active, created_at, updated_at",
      )
      .eq("user_id", userId)
      .maybeSingle();

    if (error || !profile) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    let account: { id: string; name: string; status: string } | null = null;
    if (profile.account_id) {
      const { data } = await admin
        .from("accounts")
        .select("id, name, status")
        .eq("id", profile.account_id)
        .maybeSingle();
      account = data;
    }

    const { data: audit } = await admin
      .from("audit_logs")
      .select("id, action, created_at, resource_type, resource_id, metadata")
      .or(
        `resource_id.eq.${userId},actor_user_id.eq.${userId}`,
      )
      .order("created_at", { ascending: false })
      .limit(30);

    let permissions: string[] = [];
    if (profile.account_id && isOperatorRole(profile.account_role as AccountRole)) {
      const { data: perms } = await admin
        .from("member_permissions")
        .select("permission_key")
        .eq("account_id", profile.account_id)
        .eq("user_id", userId);
      permissions = (perms ?? []).map((p) => p.permission_key as string);
    }

    return NextResponse.json({
      user: {
        userId: profile.user_id,
        fullName: profile.full_name,
        email: profile.email,
        accountId: profile.account_id,
        accountRole: profile.account_role,
        isActive: profile.is_active !== false,
        isSuperAdmin: isSuperAdminUserId(profile.user_id),
        registeredAt: profile.created_at,
        lastActivity: profile.updated_at,
      },
      account,
      permissions,
      audit: audit ?? [],
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
