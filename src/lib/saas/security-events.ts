import { createAdminClient } from "@/lib/supabase/admin";

export async function writeSecurityEvent(input: {
  actorUserId?: string | null;
  eventType: string;
  severity?: "info" | "warning" | "critical";
  targetAccountId?: string | null;
  path?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    const admin = createAdminClient();
    const { error } = await admin.from("security_events").insert({
      actor_user_id: input.actorUserId ?? null,
      event_type: input.eventType,
      severity: input.severity ?? "info",
      target_account_id: input.targetAccountId ?? null,
      path: input.path ?? null,
      metadata: input.metadata ?? {},
    });
    if (error) console.error("[security-events] write failed:", error.message);
  } catch (err) {
    console.error("[security-events] write exception:", err);
  }
}
