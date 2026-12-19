"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";

import { KpiCard } from "@/components/super-admin/kpi-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const OverviewCharts = dynamic(() => import("./overview-charts"), {
  ssr: false,
  loading: () => (
    <div className="flex h-56 items-center justify-center text-sm text-muted-foreground">
      <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading charts…
    </div>
  ),
});

type Overview = {
  range: { start: string; end: string };
  groups: {
    business: {
      total: number;
      active: number;
      suspended: number;
      newInPeriod: number;
      byPlan: Array<{ name: string; count: number }>;
    };
    users: {
      total: number;
      active: number;
      inactive: number;
      admins: number;
      operators: number;
      newInPeriod: number;
    };
    subscriptions: {
      active: number;
      trial: number;
      expired: number;
      suspended: number;
      pastDue: number;
      cancelled: number;
      byPlan: Array<{ name: string; count: number }>;
      byStatus: Array<{ name: string; count: number }>;
    };
    whatsapp: {
      sent: number;
      received: number;
      delivered: number;
      read: number;
      failed: number;
      capped: string | null;
    };
  };
  charts: {
    businessRegistrations: Array<{ date: string; count: number }>;
    messageVolume: Array<{ date: string; count: number }>;
    planDistribution: Array<{ name: string; count: number }>;
    subscriptionStatus: Array<{ name: string; count: number }>;
  };
  recentActivity: Array<{
    id: string;
    action: string;
    created_at: string;
  }>;
  totals?: { storageNote?: string | null };
};

const RANGES = [
  { key: "7d", label: "7 days" },
  { key: "30d", label: "30 days" },
  { key: "90d", label: "90 days" },
  { key: "year", label: "This year" },
] as const;

export default function SuperAdminOverviewPage() {
  const [range, setRange] = useState<(typeof RANGES)[number]["key"]>("30d");
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/super-admin/overview?range=${range}`, {
        cache: "no-store",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || "Failed to load overview");
        return;
      }
      setError(null);
      setData(json as Overview);
    } catch {
      setError("Network error");
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-48 animate-pulse rounded bg-muted" />
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-20 animate-pulse rounded-lg bg-muted" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-3">
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-4 text-sm">
          {error || "No data"}
        </div>
        <Button size="sm" variant="outline" onClick={() => void load()}>
          <RefreshCw className="mr-1 h-3.5 w-3.5" /> Retry
        </Button>
      </div>
    );
  }

  const g = data.groups;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">Overview</h1>
          <p className="page-desc">
            Live platform metrics ·{" "}
            {new Date(data.range.start).toLocaleDateString()} –{" "}
            {new Date(data.range.end).toLocaleDateString()}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {RANGES.map((r) => (
            <Button
              key={r.key}
              size="sm"
              variant={range === r.key ? "default" : "outline"}
              onClick={() => setRange(r.key)}
            >
              {r.label}
            </Button>
          ))}
          <Button
            size="sm"
            variant="outline"
            onClick={() => void load()}
            disabled={loading}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </Button>
        </div>
      </div>

      <section className="space-y-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          A · Business overview
        </h3>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard label="Total businesses" value={g.business.total} href="/super-admin/businesses" />
          <KpiCard label="Active" value={g.business.active} href="/super-admin/businesses?status=active" />
          <KpiCard label="Suspended" value={g.business.suspended} href="/super-admin/businesses?status=suspended" />
          <KpiCard label="New in period" value={g.business.newInPeriod} />
        </div>
        {g.business.byPlan.length > 0 ? (
          <p className="text-xs text-muted-foreground">
            By plan:{" "}
            {g.business.byPlan.map((p) => `${p.name} (${p.count})`).join(" · ")}
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">No plan assignments yet.</p>
        )}
      </section>

      <section className="space-y-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          B · User overview
        </h3>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          <KpiCard label="Total users" value={g.users.total} href="/super-admin/users" />
          <KpiCard label="Active users" value={g.users.active} />
          <KpiCard label="Inactive users" value={g.users.inactive} />
          <KpiCard label="Admins (owner/admin)" value={g.users.admins} />
          <KpiCard label="Operators (agent/viewer)" value={g.users.operators} />
          <KpiCard label="New registrations" value={g.users.newInPeriod} />
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          C · Subscription overview
        </h3>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard label="Active" value={g.subscriptions.active} href="/super-admin/subscriptions?status=active" />
          <KpiCard label="Trial" value={g.subscriptions.trial} href="/super-admin/subscriptions?status=trialing" />
          <KpiCard label="Expired" value={g.subscriptions.expired} />
          <KpiCard label="Suspended" value={g.subscriptions.suspended} />
        </div>
        {g.subscriptions.byPlan.length > 0 ? (
          <p className="text-xs text-muted-foreground">
            By plan:{" "}
            {g.subscriptions.byPlan.map((p) => `${p.name} (${p.count})`).join(" · ")}
          </p>
        ) : null}
      </section>

      <section className="space-y-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          D · WhatsApp activity
        </h3>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
          <KpiCard label="Messages sent" value={g.whatsapp.sent} />
          <KpiCard label="Messages received" value={g.whatsapp.received} />
          <KpiCard label="Delivered" value={g.whatsapp.delivered} />
          <KpiCard label="Read" value={g.whatsapp.read} />
          <KpiCard label="Failed" value={g.whatsapp.failed} />
        </div>
        {g.whatsapp.capped ? (
          <p className="text-xs text-muted-foreground">{g.whatsapp.capped}</p>
        ) : null}
      </section>

      <OverviewCharts charts={data.charts} />

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Recent platform activity</CardTitle>
        </CardHeader>
        <CardContent>
          {data.recentActivity.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No audit events yet. Administrative actions will appear here.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {data.recentActivity.map((row) => (
                <li
                  key={row.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                >
                  <span className="font-medium">{row.action}</span>
                  <span className="text-muted-foreground">
                    {new Date(row.created_at).toLocaleString()}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {data.totals?.storageNote ? (
        <p className="text-xs text-muted-foreground">{data.totals.storageNote}</p>
      ) : null}
    </div>
  );
}
