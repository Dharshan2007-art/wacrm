import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

import { supabaseAdmin } from "@/lib/flows/admin-client";
import { deliverBroadcast, finalizeBroadcastStatus } from "@/lib/whatsapp/broadcast-core";
import { DELIVERY_LOCK_STALE_MS } from "@/lib/whatsapp/broadcast-delivery-lease";
import {
  claimBroadcastDelivery,
  markBroadcastSending,
  planBroadcastResume,
  releaseBroadcastDelivery,
} from "@/lib/whatsapp/broadcast-resume";

export const maxDuration = 300;

function isAuthorizedCron(request: Request): boolean {
  const expected = process.env.CRON_SECRET || process.env.AUTOMATION_CRON_SECRET;
  if (!expected) return false;

  const headerSecret = request.headers.get("x-cron-secret") ?? "";
  const authHeader = request.headers.get("authorization") ?? "";
  const bearerSecret = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : "";
  const supplied = headerSecret || bearerSecret;
  if (!supplied) return false;

  const suppliedBuf = Buffer.from(supplied);
  const expectedBuf = Buffer.from(expected);
  return (
    suppliedBuf.length === expectedBuf.length &&
    timingSafeEqual(suppliedBuf, expectedBuf)
  );
}

/**
 * Durable background worker drain for:
 * 1. Scheduled campaigns whose `scheduled_at` has arrived.
 * 2. Interrupted `sending` campaigns whose delivery lock is stale/expired.
 */
export async function GET(request: Request) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = supabaseAdmin();
  const now = new Date();
  const nowIso = now.toISOString();
  const staleCutoff = new Date(now.getTime() - DELIVERY_LOCK_STALE_MS).toISOString();

  const [{ data: scheduled }, { data: staleSending }] = await Promise.all([
    admin
      .from("broadcasts")
      .select("id, account_id")
      .eq("status", "scheduled")
      .lte("scheduled_at", nowIso)
      .limit(20),
    admin
      .from("broadcasts")
      .select("id, account_id")
      .eq("status", "sending")
      .or(`delivery_locked_at.is.null,delivery_locked_at.lt.${staleCutoff}`)
      .limit(20),
  ]);

  const candidates = [...(scheduled ?? []), ...(staleSending ?? [])];
  let processed = 0;

  for (const row of candidates) {
    const broadcastId = row.id as string;
    const accountId = row.account_id as string;
    const claimed = await claimBroadcastDelivery(admin, accountId, broadcastId, now);
    if (!claimed) continue;

    try {
      const { plan } = await planBroadcastResume(admin, accountId, broadcastId, "pending");
      await markBroadcastSending(admin, broadcastId);
      if (plan.planned.length > 0) {
        await deliverBroadcast(admin, plan);
      } else {
        await finalizeBroadcastStatus(admin, broadcastId);
      }
      processed += 1;
    } catch (err) {
      console.error("[broadcast-cron] failed for", broadcastId, err);
      await finalizeBroadcastStatus(admin, broadcastId).catch(() => {});
    } finally {
      await releaseBroadcastDelivery(admin, broadcastId);
    }
  }

  return NextResponse.json({ ok: true, candidates: candidates.length, processed });
}
