"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Plus } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type SubRow = {
  id: string;
  account_id: string;
  status: string;
  billing_cycle: string;
  trial_end: string | null;
  current_period_end: string | null;
  subscription_plans: { name: string } | { name: string }[] | null;
  accounts: { name: string } | { name: string }[] | null;
};

function embedName(
  value: { name: string } | { name: string }[] | null | undefined,
): string {
  if (!value) return "—";
  if (Array.isArray(value)) return value[0]?.name ?? "—";
  return value.name;
}

export default function SuperAdminSubscriptionsPage() {
  const [status, setStatus] = useState("all");
  const [rows, setRows] = useState<SubRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [plans, setPlans] = useState<Array<{ id: string; name: string }>>([]);
  const [assignOpen, setAssignOpen] = useState(false);
  const [form, setForm] = useState({
    accountId: "",
    planId: "",
    status: "trialing",
    trialDays: 14,
  });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ pageSize: "50" });
      if (status !== "all") params.set("status", status);
      const res = await fetch(`/api/super-admin/subscriptions?${params}`, {
        cache: "no-store",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Failed to load subscriptions");
        return;
      }
      setRows(json.subscriptions ?? []);
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void fetch("/api/super-admin/plans", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setPlans(j.plans ?? []))
      .catch(() => undefined);
  }, []);

  async function patch(id: string, body: Record<string, unknown>, okMsg: string) {
    const res = await fetch(`/api/super-admin/subscriptions/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(json.error || "Update failed");
      return;
    }
    toast.success(okMsg);
    void load();
  }

  async function assign() {
    setSaving(true);
    try {
      const res = await fetch("/api/super-admin/subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Assign failed");
        return;
      }
      toast.success("Subscription assigned");
      setAssignOpen(false);
      void load();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">Subscriptions</h1>
          <p className="text-sm text-muted-foreground">
            Administrative subscription state. Payment collection is not simulated.
          </p>
        </div>
        <Button onClick={() => setAssignOpen(true)}>
          <Plus className="mr-1 h-4 w-4" /> Assign plan
        </Button>
      </div>

      <Select
        value={status}
        onValueChange={(v) => {
          if (v) setStatus(v);
        }}
      >
        <SelectTrigger className="w-[200px]">
          <SelectValue placeholder="Status" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All statuses</SelectItem>
          <SelectItem value="trialing">Trialing</SelectItem>
          <SelectItem value="active">Active</SelectItem>
          <SelectItem value="past_due">Past due</SelectItem>
          <SelectItem value="suspended">Suspended</SelectItem>
          <SelectItem value="cancelled">Cancelled</SelectItem>
          <SelectItem value="expired">Expired</SelectItem>
        </SelectContent>
      </Select>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{rows.length} subscriptions</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center gap-2 text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading…
            </div>
          ) : rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">No subscriptions yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="py-2 pr-3 font-medium">Business</th>
                    <th className="py-2 pr-3 font-medium">Plan</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 pr-3 font-medium">Period end</th>
                    <th className="py-2 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((s) => (
                    <tr key={s.id} className="border-b border-border/60">
                      <td className="py-2 pr-3 font-medium">
                        {embedName(s.accounts)}
                      </td>
                      <td className="py-2 pr-3">
                        {embedName(s.subscription_plans)}
                      </td>
                      <td className="py-2 pr-3">
                        <Badge variant="outline">{s.status}</Badge>
                      </td>
                      <td className="py-2 pr-3 text-muted-foreground">
                        {s.current_period_end
                          ? new Date(s.current_period_end).toLocaleDateString()
                          : "—"}
                      </td>
                      <td className="py-2">
                        <div className="flex flex-wrap gap-1">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              void patch(s.id, { status: "active" }, "Activated")
                            }
                          >
                            Activate
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              void patch(
                                s.id,
                                { status: "suspended" },
                                "Suspended",
                              )
                            }
                          >
                            Suspend
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              void patch(
                                s.id,
                                { extendTrialDays: 7 },
                                "Trial extended +7d",
                              )
                            }
                          >
                            +7d trial
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              void patch(
                                s.id,
                                { status: "cancelled" },
                                "Cancelled",
                              )
                            }
                          >
                            Cancel
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={assignOpen} onOpenChange={setAssignOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Assign subscription</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Account ID</Label>
              <Input
                value={form.accountId}
                onChange={(e) =>
                  setForm((f) => ({ ...f, accountId: e.target.value }))
                }
                placeholder="UUID of the business account"
              />
            </div>
            <div className="space-y-1">
              <Label>Plan</Label>
              <Select
                value={form.planId || undefined}
                onValueChange={(v) => {
                  if (v) setForm((f) => ({ ...f, planId: v }));
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select plan" />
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
            <div className="space-y-1">
              <Label>Status</Label>
              <Select
                value={form.status}
                onValueChange={(v) => {
                  if (v) setForm((f) => ({ ...f, status: v }));
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="trialing">Trialing</SelectItem>
                  <SelectItem value="active">Active</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAssignOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={saving || !form.accountId || !form.planId}
              onClick={() => void assign()}
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Assign"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
