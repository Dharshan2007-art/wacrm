"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import {
  SuperAdminDataTable,
  useDebouncedValue,
  type DataTableColumn,
} from "@/components/super-admin/data-table";
import { KpiCard } from "@/components/super-admin/kpi-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type UsagePayload = {
  overview: {
    businesses: number;
    activeBusinesses: number;
    suspendedBusinesses: number;
    users: number;
    activeOperators: number;
    activeSubscriptions: number;
    trialSubscriptions: number;
    pastDueSubscriptions: number;
  };
  metrics: {
    range: { start: string; end: string };
    messagesSent: number;
    messagesReceived: number;
    outboundMessages: number;
    contacts: number;
    conversations: number;
    campaigns: number;
    automations: number;
  };
  planComparison: Array<{
    id: string;
    name: string;
    maxUsers: number | null;
    maxContacts: number | null;
    monthlyMessages: number | null;
    campaigns: number | null;
    automations: number | null;
    currentUsageOnPage: {
      operators: number;
      contacts: number;
      messages: number;
      campaigns: number;
      automations: number;
    };
  }>;
  accounts: Array<{
    accountId: string;
    name: string;
    status: string;
    planName: string | null;
    subscriptionStatus: string | null;
    usage: Record<string, number>;
    limits: Record<string, number>;
    usagePercent: number;
    warning: "approaching" | "near" | "exceeded" | null;
  }>;
  warnings: Array<{
    accountId: string;
    name: string;
    usagePercent: number;
    warning: string | null;
  }>;
  page: number;
  pageSize: number;
  total: number;
};

const RANGES = [
  { key: "7d", label: "7 days" },
  { key: "30d", label: "30 days" },
  { key: "90d", label: "90 days" },
] as const;

function fmtLimit(n: number | null | undefined) {
  if (n == null) return "—";
  if (n >= Number.MAX_SAFE_INTEGER / 2) return "Unlimited";
  return String(n);
}

export default function SuperAdminUsagePage() {
  const [range, setRange] = useState<(typeof RANGES)[number]["key"]>("30d");
  const [q, setQ] = useState("");
  const debouncedQ = useDebouncedValue(q, 300);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [data, setData] = useState<UsagePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        range,
        page: String(page),
        pageSize: String(pageSize),
      });
      if (debouncedQ.trim()) params.set("q", debouncedQ.trim());
      const res = await fetch(`/api/super-admin/usage?${params}`, {
        cache: "no-store",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || "Failed to load usage");
        return;
      }
      setData(json as UsagePayload);
    } finally {
      setLoading(false);
    }
  }, [range, page, pageSize, debouncedQ]);

  useEffect(() => {
    void load();
  }, [load]);

  const columns: DataTableColumn<UsagePayload["accounts"][number]>[] = useMemo(
    () => [
      {
        id: "name",
        header: "Business",
        cell: (r) => r.name,
      },
      {
        id: "plan",
        header: "Plan",
        cell: (r) => r.planName ?? "—",
      },
      {
        id: "users",
        header: "Users",
        cell: (r) =>
          `${r.usage.operators ?? 0} / ${fmtLimit(r.limits.operators)}`,
      },
      {
        id: "contacts",
        header: "Contacts",
        cell: (r) =>
          `${r.usage.contacts ?? 0} / ${fmtLimit(r.limits.contacts)}`,
      },
      {
        id: "messages",
        header: "Messages",
        cell: (r) =>
          `${r.usage.monthly_messages ?? 0} / ${fmtLimit(r.limits.monthly_messages)}`,
      },
      {
        id: "campaigns",
        header: "Campaigns",
        cell: (r) =>
          `${r.usage.campaigns ?? 0} / ${fmtLimit(r.limits.campaigns)}`,
      },
      {
        id: "automations",
        header: "Automations",
        cell: (r) =>
          `${r.usage.automations ?? 0} / ${fmtLimit(r.limits.automations)}`,
      },
      {
        id: "pct",
        header: "Usage %",
        cell: (r) => (
          <span className="tabular-nums">{r.usagePercent}%</span>
        ),
      },
      {
        id: "sub",
        header: "Subscription",
        cell: (r) => r.subscriptionStatus ?? "—",
      },
    ],
    [],
  );

  const o = data?.overview;
  const m = data?.metrics;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">Usage & Limits</h1>
          <p className="text-sm text-muted-foreground">
            Platform consumption versus configured plan limits.
          </p>
        </div>
        <div className="flex flex-wrap gap-1">
          {RANGES.map((r) => (
            <Button
              key={r.key}
              size="sm"
              variant={range === r.key ? "default" : "outline"}
              onClick={() => {
                setPage(1);
                setRange(r.key);
              }}
            >
              {r.label}
            </Button>
          ))}
        </div>
      </div>

      {error ? (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
          {error}
        </div>
      ) : null}

      <section className="space-y-2">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          A · Platform overview
        </h3>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard label="Total businesses" value={o?.businesses ?? "—"} />
          <KpiCard label="Active businesses" value={o?.activeBusinesses ?? "—"} />
          <KpiCard label="Suspended" value={o?.suspendedBusinesses ?? "—"} />
          <KpiCard label="Registered users" value={o?.users ?? "—"} />
          <KpiCard label="Active operators" value={o?.activeOperators ?? "—"} />
          <KpiCard label="Active subscriptions" value={o?.activeSubscriptions ?? "—"} />
          <KpiCard label="Trial subscriptions" value={o?.trialSubscriptions ?? "—"} />
          <KpiCard label="Past-due" value={o?.pastDueSubscriptions ?? "—"} />
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          B · Usage trends / period metrics
          {m?.range ? (
            <span className="ml-2 font-normal normal-case tracking-normal">
              ({new Date(m.range.start).toLocaleDateString()} –{" "}
              {new Date(m.range.end).toLocaleDateString()})
            </span>
          ) : null}
        </h3>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard label="Messages sent (outbound)" value={m?.messagesSent ?? "—"} />
          <KpiCard label="Messages received" value={m?.messagesReceived ?? "—"} />
          <KpiCard label="Contacts (total)" value={m?.contacts ?? "—"} />
          <KpiCard label="Conversations (total)" value={m?.conversations ?? "—"} />
          <KpiCard label="Campaigns (total)" value={m?.campaigns ?? "—"} />
          <KpiCard label="Automations (total)" value={m?.automations ?? "—"} />
        </div>
        <p className="text-xs text-muted-foreground">
          Historical trend charts are not shown here because a durable
          time-series usage store is not configured. Values above are live
          aggregates for the selected period (messages) or current totals.
        </p>
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          C · Plan limits
        </h3>
        <Card>
          <CardContent className="overflow-x-auto pt-4">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="py-2 pr-3 font-medium">Plan</th>
                  <th className="py-2 pr-3 font-medium">Max users</th>
                  <th className="py-2 pr-3 font-medium">Max contacts</th>
                  <th className="py-2 pr-3 font-medium">Monthly messages</th>
                  <th className="py-2 pr-3 font-medium">Campaigns</th>
                  <th className="py-2 pr-3 font-medium">Automations</th>
                  <th className="py-2 font-medium">Usage on this page</th>
                </tr>
              </thead>
              <tbody>
                {(data?.planComparison ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-muted-foreground">
                      {loading ? "Loading…" : "No plans configured."}
                    </td>
                  </tr>
                ) : (
                  data!.planComparison.map((p) => (
                    <tr key={p.id} className="border-b border-border/60">
                      <td className="py-2 pr-3 font-medium">{p.name}</td>
                      <td className="py-2 pr-3">{fmtLimit(p.maxUsers)}</td>
                      <td className="py-2 pr-3">{fmtLimit(p.maxContacts)}</td>
                      <td className="py-2 pr-3">{fmtLimit(p.monthlyMessages)}</td>
                      <td className="py-2 pr-3">{fmtLimit(p.campaigns)}</td>
                      <td className="py-2 pr-3">{fmtLimit(p.automations)}</td>
                      <td className="py-2 text-xs text-muted-foreground">
                        {p.currentUsageOnPage.contacts} contacts ·{" "}
                        {p.currentUsageOnPage.messages} msgs
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </CardContent>
        </Card>
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          D · Business-level usage
        </h3>
        <SuperAdminDataTable
          columns={columns}
          rows={data?.accounts ?? []}
          rowKey={(r) => r.accountId}
          loading={loading}
          total={data?.total ?? 0}
          page={page}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          search={q}
          onSearchChange={(v) => {
            setPage(1);
            setQ(v);
          }}
          searchPlaceholder="Search business…"
          onRefresh={() => void load()}
        />
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          E · Limit warnings
        </h3>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">
              Thresholds: 80% approaching · 90% near · 100% exceeded
            </CardTitle>
          </CardHeader>
          <CardContent>
            {(data?.warnings ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {loading
                  ? "Loading…"
                  : "No businesses on this page are approaching their limits."}
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {data!.warnings.map((w) => (
                  <li
                    key={w.accountId}
                    className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                  >
                    <span>{w.name}</span>
                    <div className="flex items-center gap-2">
                      <span className="tabular-nums text-muted-foreground">
                        {w.usagePercent}%
                      </span>
                      <Badge
                        variant={
                          w.warning === "exceeded" ? "destructive" : "secondary"
                        }
                      >
                        {w.warning}
                      </Badge>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
