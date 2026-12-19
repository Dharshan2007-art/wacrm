"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

type Detail = {
  business: {
    id: string;
    name: string;
    status: string;
    owner_user_id: string;
    created_at: string;
    updated_at: string;
    default_currency: string;
  };
  members: Array<{
    user_id: string;
    full_name: string | null;
    email: string | null;
    account_role: string;
    is_active: boolean | null;
    created_at: string;
  }>;
  subscription: Record<string, unknown> | null;
  entitlements: {
    planName: string | null;
    subscriptionStatus: string | null;
    limits: Record<string, number>;
  };
  usage: Record<string, number>;
  whatsapp: Array<Record<string, unknown>>;
  activity: Array<{
    id: string;
    action: string;
    created_at: string;
    actor_user_id: string | null;
  }>;
  subscriptionHistory: Array<Record<string, unknown>>;
};

const DETAIL_TABS = new Set([
  "overview",
  "users",
  "subscription",
  "usage",
  "whatsapp",
  "activity",
  "audit",
]);

export default function BusinessDetailPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const id = String(params.id ?? "");
  const tabParam = searchParams.get("tab") ?? "overview";
  const initialTab = DETAIL_TABS.has(tabParam) ? tabParam : "overview";
  const [tab, setTab] = useState(initialTab);
  const [data, setData] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [plans, setPlans] = useState<Array<{ id: string; name: string }>>([]);
  const [confirm, setConfirm] = useState<{
    title: string;
    body: string;
    action: () => Promise<void>;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [planId, setPlanId] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/super-admin/businesses/${id}`, {
        cache: "no-store",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || "Failed to load business");
        return;
      }
      setError(null);
      setData(json as Detail);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void fetch("/api/super-admin/plans", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setPlans(j.plans ?? []))
      .catch(() => undefined);
  }, []);

  async function patch(body: Record<string, unknown>, ok: string) {
    setBusy(true);
    try {
      const res = await fetch(`/api/super-admin/businesses/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Update failed");
        return;
      }
      toast.success(ok);
      setConfirm(null);
      void load();
    } finally {
      setBusy(false);
    }
  }

  if (loading && !data) {
    return (
      <div className="flex items-center gap-2 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading business…
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-3">
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-4 text-sm">
          {error || "Not found"}
        </div>
        <Link
          href="/super-admin/businesses"
          className="inline-flex h-9 items-center rounded-md border border-border px-4 text-sm"
        >
          Back
        </Link>
      </div>
    );
  }

  const b = data.business;
  const planEmbed = data.subscription?.subscription_plans;
  const planName = Array.isArray(planEmbed)
    ? (planEmbed[0] as { name?: string } | undefined)?.name
    : (planEmbed as { name?: string } | null)?.name;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link
            href="/super-admin/businesses"
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            ← Businesses
          </Link>
          <h1 className="page-title mt-1">{b.name}</h1>
          <p className="font-mono text-xs text-muted-foreground">{b.id}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge variant={b.status === "active" ? "default" : "secondary"}>
            {b.status}
          </Badge>
          {b.status === "active" ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                setConfirm({
                  title: "Suspend business?",
                  body: "Login remains. CRM operations for this tenant will be blocked. All data is preserved.",
                  action: () => patch({ status: "suspended" }, "Business suspended"),
                })
              }
            >
              Suspend
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                setConfirm({
                  title: "Reactivate business?",
                  body: "Normal CRM operations will resume for this tenant.",
                  action: () => patch({ status: "active" }, "Business reactivated"),
                })
              }
            >
              Reactivate
            </Button>
          )}
        </div>
      </div>

      <Tabs value={tab} onValueChange={(v) => v && setTab(v)}>
        <TabsList className="flex h-auto flex-wrap">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="users">Users</TabsTrigger>
          <TabsTrigger value="subscription">Subscription</TabsTrigger>
          <TabsTrigger value="usage">Usage</TabsTrigger>
          <TabsTrigger value="whatsapp">WhatsApp</TabsTrigger>
          <TabsTrigger value="activity">Activity</TabsTrigger>
          <TabsTrigger value="audit">Audit History</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Business profile</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-2 text-sm sm:grid-cols-2">
              <p>Status: {b.status}</p>
              <p>Currency: {b.default_currency}</p>
              <p>Created: {new Date(b.created_at).toLocaleString()}</p>
              <p>Updated: {new Date(b.updated_at).toLocaleString()}</p>
              <p>Plan: {data.entitlements.planName ?? planName ?? "—"}</p>
              <p>Subscription: {data.entitlements.subscriptionStatus ?? "—"}</p>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="users">
          <Card>
            <CardContent className="pt-6">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="py-2">Name</th>
                    <th className="py-2">Email</th>
                    <th className="py-2">Role</th>
                    <th className="py-2">Active</th>
                  </tr>
                </thead>
                <tbody>
                  {data.members.map((m) => (
                    <tr key={m.user_id} className="border-b border-border/60">
                      <td className="py-2">{m.full_name || "—"}</td>
                      <td className="py-2">{m.email}</td>
                      <td className="py-2">{m.account_role}</td>
                      <td className="py-2">{m.is_active === false ? "No" : "Yes"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="subscription" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Current subscription</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <p>Status: {String(data.subscription?.status ?? "—")}</p>
              <p>Plan: {planName ?? "—"}</p>
              <p>
                Period end:{" "}
                {data.subscription?.current_period_end
                  ? new Date(String(data.subscription.current_period_end)).toLocaleDateString()
                  : "—"}
              </p>
              <div className="flex flex-wrap items-end gap-2 pt-2">
                <div className="min-w-[200px]">
                  <Select value={planId || undefined} onValueChange={(v) => v && setPlanId(v)}>
                    <SelectTrigger>
                      <SelectValue placeholder="Change plan" />
                    </SelectTrigger>
                    <SelectContent>
                      {plans.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Button
                  disabled={!planId || busy}
                  onClick={() =>
                    setConfirm({
                      title: "Change plan?",
                      body: "Entitlements for this business will follow the new plan. Historical subscription rows are preserved via history.",
                      action: () => patch({ planId }, "Plan updated"),
                    })
                  }
                >
                  Apply plan
                </Button>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Subscription history</CardTitle>
            </CardHeader>
            <CardContent>
              {data.subscriptionHistory.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No subscription history recorded for this business.
                </p>
              ) : (
                <ul className="divide-y text-sm">
                  {data.subscriptionHistory.map((h) => (
                    <li key={String(h.id)} className="py-2">
                      {String(h.from_status ?? "—")} → {String(h.to_status ?? "—")} ·{" "}
                      {new Date(String(h.created_at)).toLocaleString()}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="usage">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {Object.keys(data.entitlements.limits).map((metric) => {
              const used = data.usage[metric] ?? 0;
              const limit = data.entitlements.limits[metric] ?? 0;
              const unlimited = limit >= Number.MAX_SAFE_INTEGER / 2;
              const pct =
                !unlimited && limit > 0
                  ? Math.min(100, Math.round((used / limit) * 100))
                  : 0;
              return (
                <Card key={metric}>
                  <CardContent className="space-y-2 pt-6 text-sm">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">{metric}</span>
                      <span className="tabular-nums">
                        {used}/{unlimited ? "Unlimited" : limit}
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                      <div className="h-full bg-primary" style={{ width: `${pct}%` }} />
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </TabsContent>

        <TabsContent value="whatsapp">
          <Card>
            <CardContent className="pt-6 text-sm">
              {data.whatsapp.length === 0 ? (
                <p className="text-muted-foreground">No WhatsApp config for this business.</p>
              ) : (
                <ul className="space-y-2">
                  {data.whatsapp.map((w) => (
                    <li key={String(w.id)} className="rounded-md border border-border p-3">
                      Status: {String(w.status)} · phone {String(w.phoneNumberId ?? "—")} ·
                      WABA {String(w.wabaId ?? "—")}
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-3 text-xs text-muted-foreground">
                Access tokens are never shown here.
              </p>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="activity">
          <Card>
            <CardContent className="pt-6">
              {data.activity.length === 0 ? (
                <p className="text-sm text-muted-foreground">No recent activity.</p>
              ) : (
                <ul className="divide-y text-sm">
                  {data.activity.map((a) => (
                    <li key={a.id} className="flex justify-between gap-2 py-2">
                      <span>{a.action}</span>
                      <span className="text-muted-foreground">
                        {new Date(a.created_at).toLocaleString()}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="audit">
          <Card>
            <CardContent className="pt-6">
              <p className="mb-3 text-sm text-muted-foreground">
                Same audit stream filtered to this business (Activity tab).
              </p>
              <Link
                href="/super-admin/audit-logs"
                className="inline-flex h-8 items-center rounded-md border border-border px-3 text-sm"
              >
                Open global audit logs
              </Link>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{confirm?.title}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">{confirm?.body}</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(null)}>
              Cancel
            </Button>
            <Button
              disabled={busy}
              onClick={() => confirm && void confirm.action()}
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Confirm"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
