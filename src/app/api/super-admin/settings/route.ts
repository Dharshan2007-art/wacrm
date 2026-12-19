import { NextResponse } from "next/server";

import { toErrorResponse } from "@/lib/auth/account";
import { writeAuditLog } from "@/lib/saas/audit";
import { requireSuperAdmin } from "@/lib/saas/authz";
import {
  getAllPlatformSettings,
  updatePlatformSetting,
  type PlatformSettingsKey,
} from "@/lib/saas/platform-settings";
import { getSuperAdminConfig } from "@/lib/saas/super-admin";

const KEYS: PlatformSettingsKey[] = [
  "general",
  "registration",
  "subscription",
  "usage",
  "notifications",
  "maintenance",
  "billing",
];

export async function GET() {
  try {
    await requireSuperAdmin();
    const config = getSuperAdminConfig();
    const settings = await getAllPlatformSettings();

    return NextResponse.json({
      settings,
      runtime: {
        superAdminConfigured: config.configured,
        locale: process.env.NEXT_PUBLIC_APP_LOCALE ?? "en",
        siteUrlConfigured: Boolean(process.env.NEXT_PUBLIC_SITE_URL?.trim()),
        whatsappPlatformSecretConfigured: Boolean(
          process.env.META_APP_SECRET?.trim(),
        ),
        paymentIntegration: {
          status: settings.billing.status ?? "not_configured",
          provider: settings.billing.provider ?? "none",
          note: "Subscription administration is available. Connect a payment provider separately before treating payments as confirmed.",
        },
      },
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const { userId } = await requireSuperAdmin();
    const body = (await request.json().catch(() => null)) as {
      key?: unknown;
      value?: unknown;
    } | null;

    const key = body?.key;
    if (typeof key !== "string" || !KEYS.includes(key as PlatformSettingsKey)) {
      return NextResponse.json({ error: "Invalid settings key" }, { status: 400 });
    }
    if (!body?.value || typeof body.value !== "object" || Array.isArray(body.value)) {
      return NextResponse.json({ error: "value must be an object" }, { status: 400 });
    }

    // Never accept secrets via this endpoint
    const safeValue = { ...(body.value as Record<string, unknown>) };
    for (const k of Object.keys(safeValue)) {
      if (/(secret|token|password|api[_-]?key|service[_-]?role)/i.test(k)) {
        delete safeValue[k];
      }
    }

    const updated = await updatePlatformSetting(
      key as PlatformSettingsKey,
      safeValue,
      userId,
    );

    await writeAuditLog({
      actorUserId: userId,
      action: "settings.changed",
      resourceType: "platform_settings",
      resourceId: key,
      metadata: { key, fields: Object.keys(safeValue) },
    });

    return NextResponse.json({ key, value: updated });
  } catch (err) {
    return toErrorResponse(err);
  }
}
