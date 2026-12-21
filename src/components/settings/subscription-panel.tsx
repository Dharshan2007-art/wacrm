"use client";

import { useEffect, useState } from "react";
import {
  Bot,
  Check,
  Contact,
  HardDrive,
  Loader2,
  Megaphone,
  MessageSquare,
  Phone,
  Users,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuth } from "@/hooks/use-auth";
import { SettingsPanelHead } from "./settings-panel-head";

type Payload = {
  entitlements: {
    planId: string | null;
    planName: string | null;
    subscriptionStatus: string | null;
    billingCycle: string | null;
    trialEnd: string | null;
    currentPeriodEnd: string | null;
    accountStatus: string;
    limits: Record<string, number | null>;
  };
  usage: Record<string, number>;
  remaining: Record<string, number>;
};

const RESOURCES = [
  { key: "operators", label: "Team Members", icon: Users },
  { key: "whatsapp_accounts", label: "WhatsApp Numbers", icon: Phone },
  { key: "contacts", label: "Contacts", icon: Contact },
  { key: "monthly_messages", label: "Monthly Messages", icon: MessageSquare },
  { key: "campaigns", label: "Campaigns", icon: Megaphone },
  { key: "automations", label: "Automations", icon: Bot },
  { key: "storage_mb", label: "Storage", icon: HardDrive },
] as const;

function isUnlimited(limit: number | null | undefined): boolean {
  return limit === -1 || limit === Number.MAX_SAFE_INTEGER;
}

function formatLimit(limit: number | null | undefined, key: string): string {
  if (limit == null || !Number.isFinite(limit)) return "—";
  if (isUnlimited(limit)) return "Unlimited";
  if (key === "storage_mb") return `${limit} MB`;
  return String(limit);
}

function formatUsage(value: number | null | undefined, key: string): string {
  const used = typeof value === "number" && Number.isFinite(value) ? value : 0;
  if (key === "storage_mb") return `${used} MB`;
  return String(used);
}

function resourceStatus(
  used: number,
  limit: number | null | undefined,
): { label: string; tone: "ok" | "warn" | "bad" | "muted" } {
  if (limit == null || !Number.isFinite(limit)) {
    return { label: "Limit unavailable", tone: "muted" };
  }
  if (limit === 0) return { label: "Disabled", tone: "bad" };
  if (!isUnlimited(limit) && used >= limit) {
    return { label: "Limit reached", tone: "warn" };
  }
  return { label: "Available", tone: "ok" };
}

function isActiveSubscription(data: Payload): boolean {
  const status = data.entitlements.subscriptionStatus;
  const accountActive = data.entitlements.accountStatus === "active";
  const hasPlan = Boolean(data.entitlements.planId || data.entitlements.planName);
  return (
    accountActive &&
    hasPlan &&
    (status === "active" || status === "trialing" || status === "trial")
  );
}

export function SubscriptionPanel() {
  const { canManageMembers } = useAuth();
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [requesting, setRequesting] = useState(false);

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
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function submitUpgradeRequest() {
    setRequesting(true);
    try {
      const res = await fetch("/api/account/subscription/upgrade-request", {
        method: "POST",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Could not submit the upgrade request.");
      }
      toast.success("Upgrade request sent to your Super Admin.");
      setConfirmOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not submit the upgrade request.");
    } finally {
      setRequesting(false);
    }
  }

  const active = data ? isActiveSubscription(data) : false;
  const planTitle = data?.entitlements.planName?.trim() || (data?.entitlements.planId ? "Admin-Managed Plan" : "No plan assigned");
  const billingCycle = data?.entitlements.billingCycle?.trim()
    || (data && (data.entitlements.planId || data.entitlements.planName) ? "Custom / Managed" : "—");
  const periodEnd = data?.entitlements.currentPeriodEnd
    ? new Date(data.entitlements.currentPeriodEnd).toLocaleDateString()
    : data && (data.entitlements.planId || data.entitlements.planName)
      ? "No expiration"
      : "—";

  return (
    <section className="animate-in fade-in-50 space-y-6 duration-200">
      <SettingsPanelHead
        title="Subscription"
        description="Your current plan, usage, and remaining limits for this business."
      />

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading && !data && !error && (
        <div className="flex items-center gap-2 text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading subscription…
        </div>
      )}

      {!loading && !data && !error && (
        <div className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">
          No subscription data is available for this business.
        </div>
      )}

      {data && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-xl border bg-white p-5 lg:col-span-4">
            <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-emerald-700">
              CURRENT PLAN
            </span>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold text-foreground">{planTitle}</h2>
              {active ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                  <span className="size-1.5 rounded-full bg-emerald-600" />
                  Active
                </span>
              ) : (
                <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                  {data.entitlements.subscriptionStatus || "Inactive"}
                </span>
              )}
            </div>

            <dl className="mt-4 divide-y divide-border text-sm">
              <div className="flex items-center justify-between gap-3 py-2.5">
                <dt className="text-muted-foreground">Billing Cycle</dt>
                <dd className="font-medium text-foreground">{billingCycle}</dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-2.5">
                <dt className="text-muted-foreground">Period End</dt>
                <dd className="font-medium text-foreground">{periodEnd}</dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-2.5">
                <dt className="text-muted-foreground">Billing Contact</dt>
                <dd className="font-medium text-foreground">Platform Administrator</dd>
              </div>
            </dl>

            <p className="mt-4 rounded-lg bg-muted/60 px-3 py-2.5 text-sm text-muted-foreground">
              Need custom limits or plan changes? Contact your Super Admin.
            </p>

            <Button
              className="mt-4 h-10 w-full bg-emerald-800 text-white hover:bg-emerald-900"
              onClick={() => setConfirmOpen(true)}
              disabled={!canManageMembers}
            >
              Request Upgrade
            </Button>
            {!canManageMembers && (
              <p className="mt-2 text-xs text-muted-foreground">
                Only a business admin can send an upgrade request.
              </p>
            )}
          </div>

          <div className="overflow-hidden rounded-xl border bg-white lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-4">
              <h2 className="text-sm font-semibold text-foreground">Usage & Quotas</h2>
              <span className="text-xs text-muted-foreground">Current billing cycle</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="bg-muted/40 text-[11px] uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-5 py-3 font-medium">Resource</th>
                    <th className="px-5 py-3 font-medium">Current Usage</th>
                    <th className="px-5 py-3 font-medium">Plan Limit</th>
                    <th className="px-5 py-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {RESOURCES.map((resource) => {
                    const Icon = resource.icon;
                    const used = data.usage[resource.key] ?? 0;
                    const limit = data.entitlements.limits[resource.key];
                    const status = resourceStatus(used, limit);
                    const unlimited = isUnlimited(limit);
                    return (
                      <tr key={resource.key} className="border-t border-border">
                        <td className="px-5 py-3">
                          <span className="inline-flex items-center gap-2 font-medium text-foreground">
                            <Icon className="size-4 text-slate-500" />
                            {resource.label}
                          </span>
                        </td>
                        <td className="px-5 py-3 tabular-nums text-foreground">
                          {formatUsage(used, resource.key)}
                        </td>
                        <td className="px-5 py-3">
                          {unlimited ? (
                            <span className="inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                              Unlimited
                            </span>
                          ) : (
                            <span className="tabular-nums text-foreground">
                              {formatLimit(limit, resource.key)}
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-3">
                          <span
                            className={
                              status.tone === "ok"
                                ? "inline-flex items-center gap-1 text-emerald-700"
                                : status.tone === "warn"
                                  ? "text-amber-700"
                                  : status.tone === "bad"
                                    ? "text-red-700"
                                    : "text-muted-foreground"
                            }
                          >
                            {status.tone === "ok" ? <Check className="size-3.5" /> : null}
                            {status.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Request an upgrade?</DialogTitle>
            <DialogDescription>
              This sends a request to your Super Admin. Your current plan stays unchanged until they update it.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)} disabled={requesting}>
              Cancel
            </Button>
            <Button onClick={submitUpgradeRequest} disabled={requesting}>
              {requesting ? <Loader2 className="size-4 animate-spin" /> : null}
              Send request
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
