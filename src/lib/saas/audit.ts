/**
 * Platform / business audit logging via service-role client.
 * Never store secrets (tokens, passwords, service keys) in metadata.
 */

import { createAdminClient } from "@/lib/supabase/admin";

export type AuditAction =
  | "business.created"
  | "business.updated"
  | "business.suspended"
  | "business.reactivated"
  | "plan.created"
  | "plan.updated"
  | "plan.activated"
  | "plan.deactivated"
  | "subscription.assigned"
  | "subscription.changed"
  | "subscription.trial_started"
  | "subscription.trial_extended"
  | "subscription.suspended"
  | "subscription.reactivated"
  | "subscription.cancelled"
  | "operator.invited"
  | "operator.removed"
  | "operator.activated"
  | "operator.deactivated"
  | "operator.permissions_changed"
  | "settings.changed"
  | "whatsapp.config_changed";

export interface AuditEntry {
  actorUserId: string | null;
  actorAccountId?: string | null;
  targetAccountId?: string | null;
  action: AuditAction | string;
  resourceType?: string | null;
  resourceId?: string | null;
  metadata?: Record<string, unknown>;
}

const SENSITIVE_KEY_RE =
  /(password|token|secret|api[_-]?key|service[_-]?role|access[_-]?token|refresh[_-]?token|authorization)/i;

function sanitizeMetadata(
  metadata: Record<string, unknown> | undefined,
): Record<string, unknown> {
  if (!metadata) return {};
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(metadata)) {
    if (SENSITIVE_KEY_RE.test(key)) continue;
    if (typeof value === "string" && value.length > 500) {
      out[key] = `${value.slice(0, 500)}…`;
      continue;
    }
    out[key] = value;
  }
  return out;
}

export async function writeAuditLog(entry: AuditEntry): Promise<void> {
  try {
    const admin = createAdminClient();
    const { error } = await admin.from("audit_logs").insert({
      actor_user_id: entry.actorUserId,
      actor_account_id: entry.actorAccountId ?? null,
      target_account_id: entry.targetAccountId ?? null,
      action: entry.action,
      resource_type: entry.resourceType ?? null,
      resource_id: entry.resourceId ?? null,
      metadata: sanitizeMetadata(entry.metadata),
    });
    if (error) {
      console.error("[audit] write failed:", error.message);
    }
  } catch (err) {
    console.error("[audit] write exception:", err);
  }
}
