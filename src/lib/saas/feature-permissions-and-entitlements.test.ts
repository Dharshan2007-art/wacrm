import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

import {
  ALL_EXACT_FEATURE_KEYS,
  EXACT_FEATURE_CATEGORIES,
  formatPolicyFeatureGroups,
} from "./feature-permissions";
import {
  enforceSubscriptionEntitlement,
  getBusinessUserSlotStats,
  permissionToPlanFeature,
} from "./subscription-access";

function mockSupabase(config: {
  activeUserCount?: number;
  subscription?: Record<string, unknown> | null;
  activeRules?: Array<{ starts_at: string; ends_at: string }>;
}): SupabaseClient {
  return {
    from(table: string) {
      const state: { eqs: Record<string, unknown> } = { eqs: {} };
      const chain = {
        select(_cols?: string, _opts?: Record<string, unknown>) {
          return chain;
        },
        eq(col: string, val: unknown) {
          state.eqs[col] = val;
          return chain;
        },
        async maybeSingle() {
          if (table === "subscriptions") {
            return { data: config.subscription ?? null, error: null };
          }
          return { data: null, error: null };
        },
        then(resolve: (val: unknown) => unknown) {
          if (table === "profiles") {
            return Promise.resolve({
              count: config.activeUserCount ?? 0,
              error: null,
            }).then(resolve);
          }
          if (table === "subscription_access_rules") {
            return Promise.resolve({
              data: config.activeRules ?? [],
              error: null,
            }).then(resolve);
          }
          return Promise.resolve({ data: [], error: null }).then(resolve);
        },
      };
      return chain;
    },
  } as unknown as SupabaseClient;
}

describe("EXACT_FEATURE_CATEGORIES", () => {
  it("defines the exact 10 feature categories and exact actions", () => {
    expect(EXACT_FEATURE_CATEGORIES.map((c) => c.label)).toEqual([
      "Dashboard",
      "Contacts",
      "Conversations",
      "Broadcasts",
      "Automations",
      "Flows",
      "AI Agents",
      "Templates",
      "Reports",
      "Settings",
    ]);

    const uniqueKeys = new Set(ALL_EXACT_FEATURE_KEYS);
    expect(uniqueKeys.size).toBe(ALL_EXACT_FEATURE_KEYS.length);
  });

  it("formats grouped permissions cleanly for Policy Summary", () => {
    const groups = formatPolicyFeatureGroups([
      "dashboard.view",
      "dashboard.advanced",
      "contacts.view",
      "contacts.create",
    ]);

    expect(groups).toEqual([
      "Dashboard – View, Advanced dashboard",
      "Contacts – View, Create",
    ]);
  });
});

describe("getBusinessUserSlotStats", () => {
  it("enforces max_users and detects when slots are full", async () => {
    const supabase = mockSupabase({
      activeUserCount: 5,
      subscription: {
        status: "active",
        subscription_plans: { name: "Starter", limits: { max_users: 5 } },
      },
    });

    const stats = await getBusinessUserSlotStats(supabase, "acc-1");
    expect(stats.occupiedSlots).toBe(5);
    expect(stats.maxUsers).toBe(5);
    expect(stats.availableSlots).toBe(0);
    expect(stats.hasSlotAvailable).toBe(false);
  });

  it("reports available slots when below plan limit", async () => {
    const supabase = mockSupabase({
      activeUserCount: 2,
      subscription: {
        status: "active",
        subscription_plans: { name: "Growth", limits: { max_users: 10 } },
      },
    });

    const stats = await getBusinessUserSlotStats(supabase, "acc-1");
    expect(stats.availableSlots).toBe(8);
    expect(stats.hasSlotAvailable).toBe(true);
  });
});

describe("enforceSubscriptionEntitlement", () => {
  it("allows Super Admin even when subscription is suspended", async () => {
    const supabase = mockSupabase({
      subscription: { status: "suspended", subscription_plans: { features: { broadcasts: false } } },
    });

    await expect(
      enforceSubscriptionEntitlement(supabase, "acc-1", "campaigns.send", true),
    ).resolves.toBeUndefined();
  });

  it("blocks suspended or expired subscriptions for business users", async () => {
    const supabase = mockSupabase({
      subscription: { status: "suspended", subscription_plans: { features: {} } },
    });

    await expect(
      enforceSubscriptionEntitlement(supabase, "acc-1", "contacts.view", false),
    ).rejects.toThrow(/suspended/i);
  });

  it("enforces plan feature availability as intersection with user permissions", async () => {
    expect(permissionToPlanFeature("campaigns.send")).toBe("broadcasts");

    const supabase = mockSupabase({
      subscription: {
        status: "active",
        subscription_plans: { features: { broadcasts: false } },
      },
    });

    await expect(
      enforceSubscriptionEntitlement(supabase, "acc-1", "campaigns.send", false),
    ).rejects.toThrow(/does not include broadcasts/i);
  });

  it("enforces active subscription access rules window", async () => {
    const futureStart = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const futureEnd = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    const supabaseOutside = mockSupabase({
      subscription: { status: "active", subscription_plans: { features: {} } },
      activeRules: [{ starts_at: futureStart, ends_at: futureEnd }],
    });

    await expect(
      enforceSubscriptionEntitlement(supabaseOutside, "acc-1", "contacts.view", false),
    ).rejects.toThrow(/outside the scheduled/i);

    const activeStart = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const activeEnd = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const supabaseInside = mockSupabase({
      subscription: { status: "active", subscription_plans: { features: {} } },
      activeRules: [{ starts_at: activeStart, ends_at: activeEnd }],
    });

    await expect(
      enforceSubscriptionEntitlement(supabaseInside, "acc-1", "contacts.view", false),
    ).resolves.toBeUndefined();
  });

  it("never lets an active access rule override an expired subscription period", async () => {
    const activeStart = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const activeEnd = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const expiredPeriod = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const supabase = mockSupabase({
      subscription: {
        status: "active",
        current_period_end: expiredPeriod,
        subscription_plans: { features: {} },
      },
      activeRules: [{ starts_at: activeStart, ends_at: activeEnd }],
    });

    await expect(
      enforceSubscriptionEntitlement(supabase, "acc-1", "contacts.view", false),
    ).rejects.toThrow(/expired/i);
  });
});
