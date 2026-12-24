import { NextResponse } from "next/server";

import { toErrorResponse } from "@/lib/auth/account";
import { buildAuthCallbackRedirectUrl } from "@/lib/auth/email-config";
import { writeAuditLog } from "@/lib/saas/audit";
import { requireSuperAdmin } from "@/lib/saas/authz";
import { getBusinessUserSlotStats } from "@/lib/saas/subscription-access";
import { DEFAULT_OPERATOR_PERMISSIONS, isPermissionKey, type PermissionKey } from "@/lib/saas/permissions";
import {
  businessRoleToAccountRole,
  isBusinessAdminRole,
  isBusinessRole,
  isOperatorRole,
  normalizeBusinessRole,
  ROLE_DEFAULT_PERMISSIONS,
  toSaasRole,
} from "@/lib/saas/roles";
import { isSuperAdminUserId } from "@/lib/saas/super-admin";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  try {
    const { admin } = await requireSuperAdmin();
    const url = new URL(request.url);
    const q = url.searchParams.get("q")?.trim() ?? "";
    const role = url.searchParams.get("role")?.trim() ?? "";
    const status = url.searchParams.get("status")?.trim() ?? "";
    const accountId = url.searchParams.get("accountId")?.trim() ?? "";
    const slotAccountId = url.searchParams.get("slotAccountId")?.trim() ?? "";
    if (UUID_RE.test(slotAccountId) && url.searchParams.get("slotsOnly") === "1") {
      const slotStats = await getBusinessUserSlotStats(admin, slotAccountId);
      return NextResponse.json({ slotStats });
    }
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
        "user_id, full_name, email, account_id, account_role, business_role, is_active, created_at, updated_at, avatar_url",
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
    if (isBusinessRole(role)) {
      query = query.eq("business_role", role.toLowerCase());
    } else if (role === "owner" || role === "admin" || role === "agent" || role === "viewer") {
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

    let { data, error, count } = await query;
    // Graceful fallback if migration 078 is not yet applied
    if (error && error.message?.includes("business_role")) {
      let fallbackQuery = admin
        .from("profiles")
        .select(
          "user_id, full_name, email, account_id, account_role, is_active, created_at, updated_at, avatar_url",
          { count: "exact" },
        )
        .order(sortCol, { ascending: order })
        .range(from, to);
      if (q) fallbackQuery = fallbackQuery.or(`full_name.ilike.%${q}%,email.ilike.%${q}%`);
      if (accountId) fallbackQuery = fallbackQuery.eq("account_id", accountId);
      if (status === "active") fallbackQuery = fallbackQuery.neq("is_active", false);
      else if (status === "inactive") fallbackQuery = fallbackQuery.eq("is_active", false);
      const retry = await fallbackQuery;
      data = retry.data as typeof data;
      error = retry.error;
      count = retry.count;
    }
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
      const businessRole = normalizeBusinessRole(
        (row as { business_role?: string | null }).business_role,
        accountRole,
      );
      const account = row.account_id ? accounts.get(row.account_id) : null;
      return {
        userId: row.user_id,
        fullName: row.full_name,
        email: row.email,
        accountId: row.account_id,
        accountName: account?.name ?? null,
        accountStatus: account?.status ?? null,
        accountRole: row.account_role,
        businessRole,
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

export async function POST(request: Request) {
  try {
    const { userId: actorId, admin } = await requireSuperAdmin();
    const body = (await request.json().catch(() => null)) as {
      email?: unknown;
      fullName?: unknown;
      mobileNumber?: unknown;
      location?: unknown;
      accountId?: unknown;
      role?: unknown;
      permissions?: unknown;
      policyId?: unknown;
    } | null;

    const email =
      typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const fullName =
      typeof body?.fullName === "string" ? body.fullName.trim() : "";
    const mobileNumber =
      typeof body?.mobileNumber === "string" ? body.mobileNumber.trim() : "";
    const location =
      typeof body?.location === "string" ? body.location.trim() : "";
    const accountId =
      typeof body?.accountId === "string" ? body.accountId.trim() : "";
    const rawRole = typeof body?.role === "string" ? body.role.trim().toLowerCase() : "user1";
    const resolvedBusinessRole = isBusinessRole(rawRole)
      ? rawRole
      : rawRole === "operator" || rawRole === "agent"
        ? "user1"
        : rawRole === "viewer"
          ? "user5"
          : null;

    if (!EMAIL_RE.test(email)) {
      return NextResponse.json({ error: "Valid email is required" }, { status: 400 });
    }
    if (!UUID_RE.test(accountId)) {
      return NextResponse.json({ error: "Valid business id is required" }, { status: 400 });
    }
    if (!resolvedBusinessRole) {
      return NextResponse.json(
        { error: "Role must be Admin, User1, User2, User3, User4, or User5" },
        { status: 400 },
      );
    }

    const dbRole = businessRoleToAccountRole(resolvedBusinessRole);
    const policyRole = resolvedBusinessRole;

    const { data: business } = await admin
      .from("accounts")
      .select("id, name, status")
      .eq("id", accountId)
      .maybeSingle();
    if (!business) {
      return NextResponse.json({ error: "Business not found" }, { status: 404 });
    }
    if (business.status === "suspended") {
      return NextResponse.json(
        { error: "Cannot add users to a suspended business. Reactivate the business first." },
        { status: 403 },
      );
    }

    const slotStats = await getBusinessUserSlotStats(admin, accountId);
    if (!slotStats.hasSlotAvailable) {
      return NextResponse.json(
        {
          error: `User limit reached (${slotStats.occupiedSlots}/${slotStats.maxUsers} slots occupied). Upgrade the subscription plan or deactivate an existing user.`,
        },
        { status: 403 },
      );
    }

    let requestedPermissions: PermissionKey[] = Array.isArray(body?.permissions)
      ? Array.from(
          new Set(
            body.permissions.filter(
              (p): p is PermissionKey => typeof p === "string" && isPermissionKey(p),
            ),
          ),
        )
      : [];

    // If a saved policyId was selected during Add New User, load its permissions
    const policyId =
      typeof body?.policyId === "string" ? body.policyId.trim() : "";
    if (requestedPermissions.length === 0 && UUID_RE.test(policyId)) {
      const { data: sourcePolicy } = await admin
        .from("permission_policies")
        .select("permissions, status")
        .eq("id", policyId)
        .maybeSingle();
      if (sourcePolicy && sourcePolicy.status === "active" && Array.isArray(sourcePolicy.permissions)) {
        requestedPermissions = sourcePolicy.permissions.filter(
          (p): p is PermissionKey => typeof p === "string" && isPermissionKey(p),
        );
      }
    }

    // Prevent duplicate user creation
    const { data: existingProfile } = await admin
      .from("profiles")
      .select("user_id, account_id")
      .eq("email", email)
      .maybeSingle();
    if (existingProfile) {
      return NextResponse.json(
        { error: "A user with this email address already exists." },
        { status: 409 },
      );
    }

    const redirectTo = buildAuthCallbackRedirectUrl("/reset-password");
    const { data: invited, error: inviteErr } = await admin.auth.admin.inviteUserByEmail(
      email,
      {
        data: { full_name: fullName || email.split("@")[0] },
        redirectTo,
      },
    );

    if (inviteErr || !invited.user) {
      return NextResponse.json(
        { error: inviteErr?.message ?? "Failed to invite user" },
        { status: 400 },
      );
    }

    const newUserId = invited.user.id;
    const baseProfile = {
      user_id: newUserId,
      email,
      full_name: fullName || email.split("@")[0],
      account_id: accountId,
      account_role: dbRole,
      is_active: true,
    };

    let { error: profileErr } = await admin.from("profiles").upsert(
      {
        ...baseProfile,
        business_role: resolvedBusinessRole,
        ...(mobileNumber ? { mobile_number: mobileNumber } : {}),
        ...(location ? { location } : {}),
      },
      { onConflict: "user_id" },
    );

    // Fallback when 076/078 columns are not yet migrated
    if (profileErr) {
      const retry = await admin
        .from("profiles")
        .upsert(baseProfile, { onConflict: "user_id" });
      profileErr = retry.error;
    }

    if (profileErr) {
      console.error("[POST /api/super-admin/users] profile upsert:", profileErr);
      return NextResponse.json(
        { error: "Invited auth user but failed to link profile" },
        { status: 500 },
      );
    }

    const effectivePermissions =
      requestedPermissions.length > 0
        ? requestedPermissions
        : ROLE_DEFAULT_PERMISSIONS[resolvedBusinessRole] ?? DEFAULT_OPERATOR_PERMISSIONS;

    if (effectivePermissions.length > 0) {
      await admin.from("member_permissions").upsert(
        effectivePermissions.map((key) => ({
          account_id: accountId,
          user_id: newUserId,
          permission_key: key,
          granted_by: actorId,
        })),
        { onConflict: "account_id,user_id,permission_key", ignoreDuplicates: true },
      );

      // Best-effort persistent policy row (requires migration 076)
      await admin.from("permission_policies").upsert(
        {
          account_id: accountId,
          user_id: newUserId,
          role: policyRole,
          permissions: effectivePermissions,
          status: "active",
          created_by: actorId,
          updated_by: actorId,
        },
        { onConflict: "account_id,user_id" },
      );
    }

    await writeAuditLog({
      actorUserId: actorId,
      targetAccountId: accountId,
      action: "user.invited",
      resourceType: "profile",
      resourceId: newUserId,
      metadata: {
        email,
        role: dbRole,
        businessName: business.name,
        permissionCount: effectivePermissions.length,
      },
    });

    return NextResponse.json(
      {
        user: {
          userId: newUserId,
          email,
          fullName: fullName || email.split("@")[0],
          accountId,
          accountRole: dbRole,
          isActive: true,
        },
      },
      { status: 201 },
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
