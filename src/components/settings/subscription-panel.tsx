"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SettingsPanelHead } from "./settings-panel-head";

type Payload = {
  entitlements: {
    planName: string | null;
    subscriptionStatus: string | null;
    billingCycle: string | null;
    trialEnd: string | null;
    currentPeriodEnd: string | null;
    accountStatus: string;
    limits: Record<string, number>;
  };
  usage: Record<string, number>;
  remaining: Record<string, number>;
};

export function SubscriptionPanel() {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/account/subscription", { cache: "no-store" });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (!cancelled) setError(json.error || "Failed to load subscription");
          return;
        }
        if (!cancelled) setData(json as Payload);
      } catch {
        if (!cancelled) setError("Network error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section className="animate-in fade-in-50 space-y-6 duration-200">
      <SettingsPanelHead
        title="Subscription"
        description="Your current plan, usage, and remaining limits for this business."
      />

      {error && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
          {error}
        </div>
      )}

      {!data && !error && (
        <div className="flex items-center gap-2 text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading…
        </div>
      )}

      {data && (
        <>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Current plan</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 text-sm">
              <p>
                Plan:{" "}
                <span className="font-medium">
                  {data.entitlements.planName ?? "No plan assigned"}
                </span>
              </p>
              <p>
                Status:{" "}
                <span className="font-medium">
                  {data.entitlements.subscriptionStatus ?? "—"}
                </span>
              </p>
              <p>
                Billing cycle: {data.entitlements.billingCycle ?? "—"}
              </p>
              <p>
                Renews / period end:{" "}
                {data.entitlements.currentPeriodEnd
                  ? new Date(
                      data.entitlements.currentPeriodEnd,
                    ).toLocaleDateString()
                  : "—"}
              </p>
              {data.entitlements.trialEnd && (
                <p>
                  Trial ends:{" "}
                  {new Date(data.entitlements.trialEnd).toLocaleDateString()}
                </p>
              )}
              <p className="pt-2 text-xs text-muted-foreground">
                Payment collection is managed by the platform administrator.
                Upgrade requests should go through your Super Admin.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Usage</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid gap-2 sm:grid-cols-2">
                {Object.keys(data.entitlements.limits).map((metric) => {
                  const used = data.usage[metric] ?? 0;
                  const limit = data.entitlements.limits[metric] ?? 0;
                  const remaining = data.remaining[metric] ?? 0;
                  return (
                    <div
                      key={metric}
                      className="rounded-md border border-border p-3 text-sm"
                    >
                      <div className="font-medium">{metric}</div>
                      <div className="text-muted-foreground">
                        {used} used · {remaining} remaining · limit {limit}
                      </div>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </section>
  );
}
