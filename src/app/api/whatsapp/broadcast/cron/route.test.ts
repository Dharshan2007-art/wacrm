import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  scheduled: [] as Array<{ id: string; account_id: string }>,
  staleSending: [] as Array<{ id: string; account_id: string }>,
  claimBroadcastDelivery: vi.fn(),
  planBroadcastResume: vi.fn(),
  markBroadcastSending: vi.fn(),
  deliverBroadcast: vi.fn(),
  finalizeBroadcastStatus: vi.fn(),
  releaseBroadcastDelivery: vi.fn(),
}));

vi.mock("@/lib/flows/admin-client", () => ({
  supabaseAdmin: () => ({
    from() {
      let statusFilter = "";
      const chain = {
        select() {
          return chain;
        },
        eq(_col: string, val: string) {
          statusFilter = val;
          return chain;
        },
        lte() {
          return chain;
        },
        or() {
          return chain;
        },
        limit() {
          if (statusFilter === "scheduled") {
            return Promise.resolve({ data: mocks.scheduled, error: null });
          }
          return Promise.resolve({ data: mocks.staleSending, error: null });
        },
      };
      return chain;
    },
  }),
}));

vi.mock("@/lib/whatsapp/broadcast-resume", () => ({
  claimBroadcastDelivery: (...args: unknown[]) =>
    mocks.claimBroadcastDelivery(...args),
  planBroadcastResume: (...args: unknown[]) =>
    mocks.planBroadcastResume(...args),
  markBroadcastSending: (...args: unknown[]) =>
    mocks.markBroadcastSending(...args),
  releaseBroadcastDelivery: (...args: unknown[]) =>
    mocks.releaseBroadcastDelivery(...args),
}));

vi.mock("@/lib/whatsapp/broadcast-core", () => ({
  deliverBroadcast: (...args: unknown[]) => mocks.deliverBroadcast(...args),
  finalizeBroadcastStatus: (...args: unknown[]) =>
    mocks.finalizeBroadcastStatus(...args),
}));

import { GET } from "./route";

const ORIGINAL_CRON_SECRET = process.env.CRON_SECRET;

beforeEach(() => {
  vi.clearAllMocks();
  process.env.CRON_SECRET = "test-cron-secret-value";
  mocks.scheduled = [];
  mocks.staleSending = [];
});

afterEach(() => {
  if (ORIGINAL_CRON_SECRET === undefined) {
    delete process.env.CRON_SECRET;
  } else {
    process.env.CRON_SECRET = ORIGINAL_CRON_SECRET;
  }
});

describe("vercel.json Hobby compatibility", () => {
  it("contains no unsupported Vercel cron schedules", () => {
    const raw = readFileSync(join(process.cwd(), "vercel.json"), "utf8");
    const parsed = JSON.parse(raw) as { crons?: unknown[] };
    expect(parsed.crons).toBeUndefined();
  });
});

describe("GET /api/whatsapp/broadcast/cron", () => {
  it("rejects unauthorized requests with 401", async () => {
    const res1 = await GET(
      new Request("https://wacrm-glvr.vercel.app/api/whatsapp/broadcast/cron"),
    );
    expect(res1.status).toBe(401);

    const res2 = await GET(
      new Request("https://wacrm-glvr.vercel.app/api/whatsapp/broadcast/cron", {
        headers: { Authorization: "Bearer wrong-secret" },
      }),
    );
    expect(res2.status).toBe(401);
  });

  it("accepts Authorization Bearer CRON_SECRET and processes claimed campaigns", async () => {
    mocks.scheduled = [{ id: "b-1", account_id: "acc-1" }];
    mocks.claimBroadcastDelivery.mockResolvedValue(true);
    mocks.planBroadcastResume.mockResolvedValue({
      plan: {
        broadcastId: "b-1",
        accountId: "acc-1",
        planned: [{ recipientRowId: "r-1", phone: "+15550001111", params: [] }],
      },
    });

    const res = await GET(
      new Request("https://wacrm-glvr.vercel.app/api/whatsapp/broadcast/cron", {
        headers: { Authorization: "Bearer test-cron-secret-value" },
      }),
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toEqual({ ok: true, candidates: 1, processed: 1 });
    expect(mocks.claimBroadcastDelivery).toHaveBeenCalledTimes(1);
    expect(mocks.deliverBroadcast).toHaveBeenCalledTimes(1);
    expect(mocks.releaseBroadcastDelivery).toHaveBeenCalledTimes(1);
  });

  it("skips campaigns already claimed by another concurrent worker", async () => {
    mocks.scheduled = [{ id: "b-1", account_id: "acc-1" }];
    mocks.claimBroadcastDelivery.mockResolvedValue(false);

    const res = await GET(
      new Request("https://wacrm-glvr.vercel.app/api/whatsapp/broadcast/cron", {
        headers: { "x-cron-secret": "test-cron-secret-value" },
      }),
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toEqual({ ok: true, candidates: 1, processed: 0 });
    expect(mocks.deliverBroadcast).not.toHaveBeenCalled();
  });
});
