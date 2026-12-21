"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarClock, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import {
  calculateQuickRangeEnd,
  formatDateDDMMYYYY,
  formatTime12Hour,
  toIsoDateInput,
  toIsoTimeInput,
  validateScheduleWindow,
  type QuickRangePreset,
} from "@/lib/saas/schedule-utils";

type BusinessOption = {
  id: string;
  name: string;
  status?: string;
};

type PlanOption = {
  id: string;
  name: string;
  description?: string;
  monthly_price?: number;
  annual_price?: number;
};

type AccessRuleRow = {
  id: string;
  accountId: string;
  accountName: string | null;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  startsAt: string;
  endsAt: string;
  quickRange: string;
  status: string;
  cancelledAt: string | null;
};

export default function SuperAdminSubscriptionsPage() {
  const [businesses, setBusinesses] = useState<BusinessOption[]>([]);
  const [businessSearch, setBusinessSearch] = useState("");
  const [selectedAccountId, setSelectedAccountId] = useState("");

  const [plans, setPlans] = useState<PlanOption[]>([]);
  const [selectedPlanId, setSelectedPlanId] = useState("");
  const [billingCycle, setBillingCycle] = useState<"monthly" | "annual">("monthly");

  const now = useMemo(() => new Date(), []);
  const initialStartDate = toIsoDateInput(now);
  const initialStartTime = toIsoTimeInput(now);
  const initialEnd = calculateQuickRangeEnd(initialStartDate, initialStartTime, "7d");

  const [startDate, setStartDate] = useState(initialStartDate);
  const [startTime, setStartTime] = useState(initialStartTime);
  const [quickRange, setQuickRange] = useState<QuickRangePreset>("7d");
  const [endDate, setEndDate] = useState(initialEnd?.endDate ?? initialStartDate);
  const [endTime, setEndTime] = useState(initialEnd?.endTime ?? initialStartTime);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [activeRules, setActiveRules] = useState<AccessRuleRow[]>([]);
  const [removedRules, setRemovedRules] = useState<AccessRuleRow[]>([]);
  const [loadingRules, setLoadingRules] = useState(true);
  const [rulesMigrationNeeded, setRulesMigrationNeeded] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<AccessRuleRow | null>(null);
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    void Promise.all([
      fetch("/api/super-admin/businesses?pageSize=200", { cache: "no-store" }).then((r) =>
        r.json(),
      ),
      fetch("/api/super-admin/plans", { cache: "no-store" }).then((r) => r.json()),
    ])
      .then(([bizJson, plansJson]) => {
        const bizList = (bizJson?.businesses ?? []) as BusinessOption[];
        const planList = (plansJson?.plans ?? []) as PlanOption[];
        setBusinesses(bizList);
        setPlans(planList);
        setSelectedAccountId((prev) => prev || bizList[0]?.id || "");
        setSelectedPlanId((prev) => prev || planList[0]?.id || "");
      })
      .catch(() => undefined);
  }, []);

  const loadAccessRules = useCallback(async () => {
    setLoadingRules(true);
    try {
      const params = new URLSearchParams();
      if (selectedAccountId) params.set("accountId", selectedAccountId);
      const res = await fetch(`/api/super-admin/access-rules?${params}`, {
        cache: "no-store",
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        setActiveRules(json.activeRules ?? []);
        setRemovedRules(json.removedRules ?? []);
        setRulesMigrationNeeded(Boolean(json.migrationRequired));
      }
    } finally {
      setLoadingRules(false);
    }
  }, [selectedAccountId]);

  useEffect(() => {
    void loadAccessRules();
  }, [loadAccessRules]);

  const filteredBusinesses = useMemo(() => {
    const q = businessSearch.trim().toLowerCase();
    if (!q) return businesses;
    return businesses.filter((b) => b.name.toLowerCase().includes(q));
  }, [businesses, businessSearch]);

  const selectedPlan = useMemo(
    () => plans.find((p) => p.id === selectedPlanId) ?? null,
    [plans, selectedPlanId],
  );

  function handleStartDateChange(nextStartDate: string) {
    setStartDate(nextStartDate);
    setFormError(null);
    if (quickRange !== "custom") {
      const calc = calculateQuickRangeEnd(nextStartDate, startTime, quickRange);
      if (calc) {
        setEndDate(calc.endDate);
        setEndTime(calc.endTime);
      }
    }
  }

  function handleStartTimeChange(nextStartTime: string) {
    setStartTime(nextStartTime);
    setFormError(null);
    if (quickRange !== "custom") {
      const calc = calculateQuickRangeEnd(startDate, nextStartTime, quickRange);
      if (calc) {
        setEndDate(calc.endDate);
        setEndTime(calc.endTime);
      }
    }
  }

  function handleQuickRangeChange(preset: QuickRangePreset) {
    setQuickRange(preset);
    setFormError(null);
    if (preset === "custom") return;
    const calc = calculateQuickRangeEnd(startDate, startTime, preset);
    if (calc) {
      setEndDate(calc.endDate);
      setEndTime(calc.endTime);
    }
  }

  async function handleSaveUnified(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (!selectedAccountId) {
      setFormError("Please select a Business / Customer.");
      return;
    }
    if (!selectedPlanId) {
      setFormError("Please select a Subscription Plan.");
      return;
    }

    const validation = validateScheduleWindow(
      startDate,
      startTime,
      endDate,
      endTime,
    );
    if (!validation.ok) {
      setFormError(validation.error);
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/super-admin/subscriptions/schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountId: selectedAccountId,
          planId: selectedPlanId,
          billingCycle,
          startDate,
          startTime,
          endDate,
          endTime,
          quickRange,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = json.error || "Failed to save subscription and access rule.";
        setFormError(msg);
        toast.error(msg);
        return;
      }

      toast.success("Subscription assigned and access rule scheduled.");
      await loadAccessRules();
    } finally {
      setSaving(false);
    }
  }

  async function confirmCancelRule() {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      const res = await fetch(`/api/super-admin/access-rules/${cancelTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel" }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Failed to cancel access rule.");
        return;
      }
      toast.success("Access rule cancelled and moved to Removed Access Rules.");
      setCancelTarget(null);
      await loadAccessRules();
    } finally {
      setCancelling(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* 1. Subscription Management page heading */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            Subscription Management
          </h1>
          <p className="text-xs text-muted-foreground">
            Assign subscription plans to businesses and schedule active access windows.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="rounded-md"
          onClick={() => void loadAccessRules()}
        >
          <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
          Refresh
        </Button>
      </div>

      {/* 2. Unified Assign / Access Scheduling Form */}
      <form
        onSubmit={handleSaveUnified}
        className="space-y-5 rounded-md border border-border bg-card p-5"
      >
        <div className="flex items-center gap-2 border-b border-border pb-3">
          <CalendarClock className="h-4 w-4 text-primary" />
          <h2 className="text-sm font-semibold text-foreground">
            Assign / Access Scheduling
          </h2>
        </div>

        {rulesMigrationNeeded ? (
          <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
            Run migration <code>076_saas_policies_and_access_rules.sql</code> in Supabase SQL Editor to persist access scheduling rules.
          </div>
        ) : null}

        {formError ? (
          <div className="rounded-md border border-red-500/30 bg-red-500/10 p-3 text-xs text-destructive">
            {formError}
          </div>
        ) : null}

        {/* 3. Business / Customer + 4. Subscription Plan selection */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="space-y-1.5">
            <Label className="text-xs font-medium">
              Business / Customer <span className="text-destructive">*</span>
            </Label>
            <Input
              value={businessSearch}
              onChange={(e) => setBusinessSearch(e.target.value)}
              placeholder="Search business / customer..."
              className="h-8 text-xs"
            />
            <Select
              value={selectedAccountId}
              onValueChange={(v) => v && setSelectedAccountId(v)}
            >
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="Select Business / Customer" />
              </SelectTrigger>
              <SelectContent>
                {filteredBusinesses.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.name}
                    {b.status === "suspended" ? " (Suspended)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-medium">
              Subscription Plan <span className="text-destructive">*</span>
            </Label>
            <Select
              value={selectedPlanId}
              onValueChange={(v) => v && setSelectedPlanId(v)}
            >
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="Select Subscription Plan" />
              </SelectTrigger>
              <SelectContent>
                {plans.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {selectedPlan?.description ? (
              <p className="text-[11px] text-muted-foreground">
                {selectedPlan.description}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-medium">Billing Cycle</Label>
            <Select
              value={billingCycle}
              onValueChange={(v) => v && setBillingCycle(v as "monthly" | "annual")}
            >
              <SelectTrigger className="h-9 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="monthly">Monthly</SelectItem>
                <SelectItem value="annual">Yearly (Annual)</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* 5. Subscription scheduling row in exact desktop order */}
        <div className="grid grid-cols-1 gap-3 border-t border-border pt-4 sm:grid-cols-2 lg:grid-cols-6">
          <div className="space-y-1">
            <Label htmlFor="sub-start-date" className="text-xs font-medium">
              Start Date
            </Label>
            <Input
              id="sub-start-date"
              type="date"
              required
              placeholder="DD/MM/YYYY"
              value={startDate}
              onChange={(e) => handleStartDateChange(e.target.value)}
              className="h-9 text-xs"
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="sub-start-time" className="text-xs font-medium">
              Start Time
            </Label>
            <Input
              id="sub-start-time"
              type="time"
              required
              placeholder="HH:MM AM"
              value={startTime}
              onChange={(e) => handleStartTimeChange(e.target.value)}
              className="h-9 text-xs"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-medium">Quick Range</Label>
            <Select
              value={quickRange}
              onValueChange={(v) =>
                v && handleQuickRangeChange(v as QuickRangePreset)
              }
            >
              <SelectTrigger className="h-9 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="today">Today</SelectItem>
                <SelectItem value="24h">Next 24 Hours</SelectItem>
                <SelectItem value="7d">Next 7 Days</SelectItem>
                <SelectItem value="30d">Next 30 Days</SelectItem>
                <SelectItem value="90d">Next 90 Days</SelectItem>
                <SelectItem value="1y">1 Year</SelectItem>
                <SelectItem value="custom">Custom</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="sub-end-date" className="text-xs font-medium">
              End Date
            </Label>
            <Input
              id="sub-end-date"
              type="date"
              required
              placeholder="DD/MM/YYYY"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setQuickRange("custom");
                setFormError(null);
              }}
              className="h-9 text-xs"
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="sub-end-time" className="text-xs font-medium">
              End Time
            </Label>
            <Input
              id="sub-end-time"
              type="time"
              required
              placeholder="HH:MM AM"
              value={endTime}
              onChange={(e) => {
                setEndTime(e.target.value);
                setQuickRange("custom");
                setFormError(null);
              }}
              className="h-9 text-xs"
            />
          </div>

          <div className="flex items-end">
            <Button
              type="submit"
              disabled={saving}
              className="h-9 w-full rounded-md text-xs"
            >
              {saving ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : null}
              Save Access Rule
            </Button>
          </div>
        </div>
      </form>

      {/* 6. Active Access Rules table — full width */}
      <div className="space-y-3 rounded-md border border-border bg-card p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-foreground">
            Active Access Rules ({activeRules.length})
          </h2>
        </div>

        <div className="w-full overflow-x-auto rounded-md border border-border">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                <th className="border-r border-border px-3 py-2.5">S.No</th>
                <th className="border-r border-border px-3 py-2.5">Start Date</th>
                <th className="border-r border-border px-3 py-2.5">Start Time</th>
                <th className="border-r border-border px-3 py-2.5">End Date</th>
                <th className="border-r border-border px-3 py-2.5">End Time</th>
                <th className="px-3 py-2.5">Action</th>
              </tr>
            </thead>
            <tbody>
              {loadingRules ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-muted-foreground">
                    <Loader2 className="mx-auto mb-1 h-4 w-4 animate-spin" />
                    Loading active access rules...
                  </td>
                </tr>
              ) : activeRules.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-muted-foreground">
                    No active access rules for the selected business.
                  </td>
                </tr>
              ) : (
                activeRules.map((rule, idx) => (
                  <tr
                    key={rule.id}
                    className="border-b border-border last:border-b-0 hover:bg-muted/20"
                  >
                    <td className="border-r border-border px-3 py-2.5 tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="border-r border-border px-3 py-2.5 tabular-nums">
                      {formatDateDDMMYYYY(rule.startDate)}
                    </td>
                    <td className="border-r border-border px-3 py-2.5 tabular-nums">
                      {formatTime12Hour(rule.startTime)}
                    </td>
                    <td className="border-r border-border px-3 py-2.5 tabular-nums">
                      {formatDateDDMMYYYY(rule.endDate)}
                    </td>
                    <td className="border-r border-border px-3 py-2.5 tabular-nums">
                      {formatTime12Hour(rule.endTime)}
                    </td>
                    <td className="px-3 py-2.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        className="h-7 rounded px-2.5 text-xs"
                        onClick={() => setCancelTarget(rule)}
                      >
                        Cancel
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 7. Removed Access Rules table — full width, vertically below Active Access Rules */}
      <div className="space-y-3 rounded-md border border-border bg-card p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-foreground">
            Removed Access Rules ({removedRules.length})
          </h2>
        </div>

        <div className="w-full overflow-x-auto rounded-md border border-border">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                <th className="border-r border-border px-3 py-2.5">S.No</th>
                <th className="border-r border-border px-3 py-2.5">Start Date</th>
                <th className="border-r border-border px-3 py-2.5">Start Time</th>
                <th className="border-r border-border px-3 py-2.5">End Date</th>
                <th className="border-r border-border px-3 py-2.5">End Time</th>
                <th className="px-3 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody>
              {loadingRules ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-muted-foreground">
                    Loading removed access rules...
                  </td>
                </tr>
              ) : removedRules.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-muted-foreground">
                    No cancelled or expired access rules.
                  </td>
                </tr>
              ) : (
                removedRules.map((rule, idx) => (
                  <tr
                    key={rule.id}
                    className="border-b border-border last:border-b-0 hover:bg-muted/20"
                  >
                    <td className="border-r border-border px-3 py-2.5 tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="border-r border-border px-3 py-2.5 tabular-nums">
                      {formatDateDDMMYYYY(rule.startDate)}
                    </td>
                    <td className="border-r border-border px-3 py-2.5 tabular-nums">
                      {formatTime12Hour(rule.startTime)}
                    </td>
                    <td className="border-r border-border px-3 py-2.5 tabular-nums">
                      {formatDateDDMMYYYY(rule.endDate)}
                    </td>
                    <td className="border-r border-border px-3 py-2.5 tabular-nums">
                      {formatTime12Hour(rule.endTime)}
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge
                        variant={
                          rule.status === "cancelled" ? "destructive" : "secondary"
                        }
                        className="capitalize"
                      >
                        {rule.status === "cancelled" ? "Cancelled" : "Expired"}
                      </Badge>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Cancel Access Rule Confirmation Dialog */}
      <Dialog
        open={Boolean(cancelTarget)}
        onOpenChange={(o) => !o && setCancelTarget(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Cancel Access Rule</DialogTitle>
          </DialogHeader>
          {cancelTarget ? (
            <p className="text-sm text-muted-foreground">
              Are you sure you want to cancel the access rule from{" "}
              <span className="font-semibold text-foreground">
                {formatDateDDMMYYYY(cancelTarget.startDate)}{" "}
                {formatTime12Hour(cancelTarget.startTime)}
              </span>{" "}
              to{" "}
              <span className="font-semibold text-foreground">
                {formatDateDDMMYYYY(cancelTarget.endDate)}{" "}
                {formatTime12Hour(cancelTarget.endTime)}
              </span>
              ? The record will be preserved in Removed Access Rules with status{" "}
              <span className="font-semibold text-foreground">Cancelled</span>.
            </p>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelTarget(null)}>
              Go Back
            </Button>
            <Button
              variant="destructive"
              disabled={cancelling}
              onClick={confirmCancelRule}
            >
              {cancelling ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : null}
              Confirm Cancel
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
