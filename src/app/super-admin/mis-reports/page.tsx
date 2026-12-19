"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Download, Loader2, Printer } from "lucide-react";
import { toast } from "sonner";

import {
  SuperAdminDataTable,
  serialNumber,
  useDebouncedValue,
  type DataTableColumn,
  type DataTableSort,
} from "@/components/super-admin/data-table";
import { KpiCard } from "@/components/super-admin/kpi-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

type ReportTab =
  | "businesses"
  | "users"
  | "subscriptions"
  | "whatsapp"
  | "usage"
  | "admin_activity";

const TABS: Array<{ id: ReportTab; label: string }> = [
  { id: "businesses", label: "Businesses" },
  { id: "users", label: "Users" },
  { id: "subscriptions", label: "Subscriptions" },
  { id: "whatsapp", label: "WhatsApp Activity" },
  { id: "usage", label: "Usage & Limits" },
  { id: "admin_activity", label: "Admin Activity" },
];

const QUICK_RANGES = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "7d", label: "Last 7 Days" },
  { key: "30d", label: "Last 30 Days" },
  { key: "this_month", label: "This Month" },
  { key: "prev_month", label: "Previous Month" },
  { key: "custom", label: "Custom" },
] as const;

type MisResponse = {
  report: ReportTab;
  range: { start: string; end: string; label: string; key: string };
  summary: Record<string, unknown>;
  rows: Array<Record<string, unknown>>;
  page: number;
  pageSize: number;
  total: number;
};

export default function MisReportsPage() {
  const [tab, setTab] = useState<ReportTab>("businesses");
  const [draftRange, setDraftRange] =
    useState<(typeof QUICK_RANGES)[number]["key"]>("30d");
  const [draftFrom, setDraftFrom] = useState("");
  const [draftTo, setDraftTo] = useState("");
  const [draftAccountId, setDraftAccountId] = useState("all");
  const [applied, setApplied] = useState({
    range: "30d" as (typeof QUICK_RANGES)[number]["key"],
    from: "",
    to: "",
    accountId: "all",
  });
  const [q, setQ] = useState("");
  const debouncedQ = useDebouncedValue(q, 300);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [sort, setSort] = useState<DataTableSort>({
    sort: "created_at",
    order: "desc",
  });
  const [data, setData] = useState<MisResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [businesses, setBusinesses] = useState<Array<{ id: string; name: string }>>(
    [],
  );
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    void fetch("/api/super-admin/businesses?page=1&pageSize=100", {
      cache: "no-store",
    })
      .then((r) => r.json())
      .then((j) =>
        setBusinesses(
          (j.businesses ?? []).map((b: { id: string; name: string }) => ({
            id: b.id,
            name: b.name,
          })),
        ),
      )
      .catch(() => undefined);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        report: tab,
        range: applied.range,
        page: String(page),
        pageSize: String(pageSize),
        sort: sort.sort,
        order: sort.order,
      });
      if (applied.accountId !== "all") params.set("accountId", applied.accountId);
      if (applied.range === "custom") {
        if (applied.from) params.set("from", applied.from);
        if (applied.to) params.set("to", applied.to);
      }
      if (debouncedQ.trim()) params.set("q", debouncedQ.trim());

      const res = await fetch(`/api/super-admin/mis-reports?${params}`, {
        cache: "no-store",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || "Failed to load report");
        return;
      }
      setData(json as MisResponse);
    } finally {
      setLoading(false);
    }
  }, [tab, applied, page, pageSize, sort, debouncedQ]);

  useEffect(() => {
    void load();
  }, [load]);

  function applyFilters() {
    if (draftRange === "custom") {
      if (!draftFrom || !draftTo) {
        toast.error("Select both start and end dates for a custom range");
        return;
      }
      if (new Date(draftFrom) > new Date(draftTo)) {
        toast.error("Start date must be before end date");
        return;
      }
    }
    setPage(1);
    setApplied({
      range: draftRange,
      from: draftFrom,
      to: draftTo,
      accountId: draftAccountId,
    });
  }

  async function exportFile(format: "csv" | "xlsx") {
    setExporting(true);
    try {
      const params = new URLSearchParams({
        report: tab,
        range: applied.range,
        format,
        sort: sort.sort,
        order: sort.order,
      });
      if (applied.accountId !== "all") params.set("accountId", applied.accountId);
      if (applied.range === "custom") {
        if (applied.from) params.set("from", applied.from);
        if (applied.to) params.set("to", applied.to);
      }
      if (debouncedQ.trim()) params.set("q", debouncedQ.trim());

      const res = await fetch(`/api/super-admin/mis-reports/export?${params}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        toast.error(json.error || "Export failed");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `wacrm-mis-${tab}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
      const capped = res.headers.get("X-Export-Capped") === "1";
      toast.success(
        capped
          ? `Exported (capped at 5,000 matching rows)`
          : `Exported all matching rows as ${format.toUpperCase()}`,
      );
    } finally {
      setExporting(false);
    }
  }

  const indexedRows = useMemo(
    () =>
      (data?.rows ?? []).map((row, index) => ({
        ...row,
        __sno: serialNumber(page, pageSize, index),
        __key: String(
          row.id ?? row.userId ?? row.accountId ?? `row-${index}`,
        ),
      })),
    [data?.rows, page, pageSize],
  );

  const columns: DataTableColumn<Record<string, unknown>>[] = useMemo(() => {
    const withSno = (
      cols: DataTableColumn<Record<string, unknown>>[],
    ): DataTableColumn<Record<string, unknown>>[] => [
      {
        id: "sno",
        header: "S.No",
        className: "w-12 tabular-nums text-muted-foreground",
        cell: (row) => String(row.__sno ?? ""),
      },
      ...cols,
    ];

    switch (tab) {
      case "businesses":
        return withSno([
          {
            id: "name",
            header: "Business",
            sortable: true,
            cell: (r) => (
              <Link
                href={`/super-admin/businesses/${r.id}`}
                className="font-medium text-primary hover:underline"
              >
                {String(r.name ?? "—")}
              </Link>
            ),
          },
          {
            id: "id",
            header: "Business ID",
            cell: (r) => (
              <span className="font-mono text-[11px]" title={String(r.id)}>
                {String(r.id).slice(0, 8)}…
              </span>
            ),
          },
          {
            id: "owner",
            header: "Owner",
            cell: (r) => (
              <div className="text-xs">
                <div>{String(r.ownerName ?? "—")}</div>
                <div className="text-muted-foreground">{String(r.ownerEmail ?? "")}</div>
              </div>
            ),
          },
          {
            id: "users",
            header: "Users",
            className: "tabular-nums",
            cell: (r) => String(r.users ?? 0),
          },
          { id: "plan", header: "Plan", cell: (r) => String(r.plan ?? "—") },
          {
            id: "subscriptionStatus",
            header: "Subscription",
            cell: (r) => String(r.subscriptionStatus ?? "—"),
          },
          {
            id: "status",
            header: "Status",
            sortable: true,
            cell: (r) => <Badge variant="outline">{String(r.status)}</Badge>,
          },
          {
            id: "created_at",
            header: "Registered",
            sortable: true,
            cell: (r) =>
              r.registeredAt
                ? new Date(String(r.registeredAt)).toLocaleDateString()
                : "—",
          },
          {
            id: "view",
            header: "Action",
            cell: (r) => (
              <Link
                href={`/super-admin/businesses/${r.id}`}
                className="text-xs text-primary hover:underline"
              >
                View
              </Link>
            ),
          },
        ]);
      case "users":
        return withSno([
          { id: "full_name", header: "Name", sortable: true, cell: (r) => String(r.fullName ?? "—") },
          { id: "email", header: "Email", sortable: true, cell: (r) => String(r.email ?? "—") },
          {
            id: "userId",
            header: "User ID",
            cell: (r) => (
              <span className="font-mono text-[11px]">{String(r.userId).slice(0, 8)}…</span>
            ),
          },
          { id: "business", header: "Business", cell: (r) => String(r.business ?? "—") },
          { id: "account_role", header: "Role", sortable: true, cell: (r) => String(r.role ?? "—") },
          {
            id: "status",
            header: "Status",
            cell: (r) => <Badge variant="outline">{String(r.status)}</Badge>,
          },
          {
            id: "created_at",
            header: "Registered",
            sortable: true,
            cell: (r) =>
              r.registeredAt
                ? new Date(String(r.registeredAt)).toLocaleDateString()
                : "—",
          },
          {
            id: "lastActivity",
            header: "Last activity",
            cell: (r) =>
              r.lastActivity
                ? new Date(String(r.lastActivity)).toLocaleDateString()
                : "Not available",
          },
        ]);
      case "subscriptions":
        return withSno([
          { id: "business", header: "Business", cell: (r) => String(r.business ?? "—") },
          { id: "plan", header: "Plan", cell: (r) => String(r.plan ?? "—") },
          {
            id: "status",
            header: "Status",
            sortable: true,
            cell: (r) => <Badge variant="outline">{String(r.status)}</Badge>,
          },
          {
            id: "startDate",
            header: "Start",
            cell: (r) =>
              r.startDate ? new Date(String(r.startDate)).toLocaleDateString() : "—",
          },
          {
            id: "expiryDate",
            header: "Expiry",
            cell: (r) =>
              r.expiryDate
                ? new Date(String(r.expiryDate)).toLocaleDateString()
                : "—",
          },
          {
            id: "trialStatus",
            header: "Trial",
            cell: (r) => String(r.trialStatus ?? "—"),
          },
          {
            id: "renewalDate",
            header: "Renewal",
            cell: (r) =>
              r.renewalDate
                ? new Date(String(r.renewalDate)).toLocaleDateString()
                : "—",
          },
          {
            id: "amount",
            header: "Amount",
            cell: (r) =>
              r.amount != null ? String(r.amount) : String(r.amountNote ?? "Not available"),
          },
        ]);
      case "whatsapp":
        return withSno([
          { id: "business", header: "Business", cell: (r) => String(r.business ?? "—") },
          {
            id: "whatsappAccount",
            header: "WhatsApp",
            cell: (r) => String(r.whatsappAccount ?? "—"),
          },
          { id: "sent", header: "Sent", className: "tabular-nums", cell: (r) => String(r.sent ?? 0) },
          {
            id: "received",
            header: "Received",
            className: "tabular-nums",
            cell: (r) => String(r.received ?? 0),
          },
          {
            id: "delivered",
            header: "Delivered",
            className: "tabular-nums",
            cell: (r) => String(r.delivered ?? 0),
          },
          { id: "read", header: "Read", className: "tabular-nums", cell: (r) => String(r.read ?? 0) },
          {
            id: "failed",
            header: "Failed",
            className: "tabular-nums",
            cell: (r) => String(r.failed ?? 0),
          },
          { id: "period", header: "Period", cell: (r) => String(r.period ?? "—") },
        ]);
      case "usage":
        return withSno([
          { id: "business", header: "Business", cell: (r) => String(r.business ?? "—") },
          { id: "plan", header: "Plan", cell: (r) => String(r.plan ?? "—") },
          {
            id: "users",
            header: "Users",
            cell: (r) => `${r.usersUsed ?? 0} / ${fmtLimit(r.usersAllowed)}`,
          },
          {
            id: "contacts",
            header: "Contacts",
            cell: (r) => `${r.contactsUsed ?? 0} / ${fmtLimit(r.contactsAllowed)}`,
          },
          {
            id: "messages",
            header: "Messages",
            cell: (r) => `${r.messagesUsed ?? 0} / ${fmtLimit(r.messagesAllowed)}`,
          },
          {
            id: "campaigns",
            header: "Campaigns",
            cell: (r) => String(r.campaigns ?? 0),
          },
          {
            id: "automations",
            header: "Automations",
            cell: (r) => String(r.automations ?? 0),
          },
          {
            id: "usagePercent",
            header: "Usage %",
            className: "tabular-nums",
            cell: (r) => `${r.usagePercent ?? 0}%`,
          },
          {
            id: "limitStatus",
            header: "Limit status",
            cell: (r) => <Badge variant="outline">{String(r.limitStatus)}</Badge>,
          },
        ]);
      case "admin_activity":
        return withSno([
          {
            id: "created_at",
            header: "Date / time",
            sortable: true,
            cell: (r) =>
              r.createdAt ? new Date(String(r.createdAt)).toLocaleString() : "—",
          },
          { id: "actor", header: "Actor", cell: (r) => String(r.actor ?? "—") },
          { id: "role", header: "Role", cell: (r) => String(r.role ?? "—") },
          { id: "business", header: "Business", cell: (r) => String(r.business ?? "—") },
          {
            id: "action",
            header: "Action",
            sortable: true,
            cell: (r) => <Badge variant="outline">{String(r.action)}</Badge>,
          },
          {
            id: "targetType",
            header: "Target type",
            cell: (r) => String(r.targetType ?? "—"),
          },
          {
            id: "targetId",
            header: "Target ID",
            cell: (r) =>
              r.targetId ? (
                <span className="font-mono text-[11px]">
                  {String(r.targetId).slice(0, 8)}…
                </span>
              ) : (
                "—"
              ),
          },
          { id: "result", header: "Result", cell: (r) => String(r.result ?? "ok") },
        ]);
      default:
        return [];
    }
  }, [tab, page, pageSize]);

  const summaryCards = useMemo(() => {
    const s = data?.summary ?? {};
    switch (tab) {
      case "businesses":
        return [
          { label: "In range", value: Number(s.pageTotal ?? s.totalInRange ?? 0) },
          { label: "Active (page)", value: Number(s.active ?? 0) },
          { label: "Suspended (page)", value: Number(s.suspended ?? 0) },
        ];
      case "users":
        return [
          { label: "Total", value: Number(s.total ?? 0) },
          { label: "Active (page)", value: Number(s.active ?? 0) },
          { label: "Inactive (page)", value: Number(s.inactive ?? 0) },
        ];
      case "subscriptions":
        return [
          { label: "Total", value: Number(s.total ?? 0) },
          { label: "Active (page)", value: Number(s.active ?? 0) },
          { label: "Trial (page)", value: Number(s.trial ?? 0) },
        ];
      case "whatsapp":
        return [
          { label: "Businesses", value: Number(s.businesses ?? 0) },
          { label: "Sent (page)", value: Number(s.totalSent ?? 0) },
          { label: "Received (page)", value: Number(s.totalReceived ?? 0) },
        ];
      case "usage":
        return [
          { label: "Businesses", value: Number(s.total ?? 0) },
          { label: "Approaching", value: Number(s.approaching ?? 0) },
          { label: "Exceeded", value: Number(s.exceeded ?? 0) },
        ];
      case "admin_activity":
        return [{ label: "Events", value: Number(s.total ?? 0) }];
      default:
        return [];
    }
  }, [data?.summary, tab]);

  return (
    <div className="space-y-4 print:space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
        <div>
          <h1 className="page-title">MIS Reports</h1>
          <p className="text-sm text-muted-foreground">
            Tabbed management reports. Table is primary; filters apply via Go.
          </p>
        </div>
      </div>

      {/* Shared filters */}
      <div className="flex flex-wrap items-end gap-2 rounded-md border border-border bg-card p-3 print:hidden">
        <div className="space-y-1">
          <label className="text-[11px] text-muted-foreground">Business</label>
          <Select
            value={draftAccountId}
            onValueChange={(v) => v && setDraftAccountId(v)}
          >
            <SelectTrigger className="h-8 w-[180px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Businesses</SelectItem>
              {businesses.map((b) => (
                <SelectItem key={b.id} value={b.id}>
                  {b.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <label className="text-[11px] text-muted-foreground">Quick range</label>
          <Select
            value={draftRange}
            onValueChange={(v) =>
              v && setDraftRange(v as (typeof QUICK_RANGES)[number]["key"])
            }
          >
            <SelectTrigger className="h-8 w-[160px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {QUICK_RANGES.map((r) => (
                <SelectItem key={r.key} value={r.key}>
                  {r.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {draftRange === "custom" ? (
          <>
            <div className="space-y-1">
              <label className="text-[11px] text-muted-foreground">Start</label>
              <Input
                type="date"
                className="h-8 w-[150px]"
                value={draftFrom}
                onChange={(e) => setDraftFrom(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-muted-foreground">End</label>
              <Input
                type="date"
                className="h-8 w-[150px]"
                value={draftTo}
                onChange={(e) => setDraftTo(e.target.value)}
              />
            </div>
          </>
        ) : null}
        <Button size="sm" className="h-8" onClick={applyFilters}>
          Go
        </Button>
        <div className="ml-auto flex flex-wrap gap-1">
          <Button
            size="sm"
            variant="outline"
            className="h-8"
            disabled={exporting}
            onClick={() => void exportFile("csv")}
          >
            {exporting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            CSV
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-8"
            disabled={exporting}
            onClick={() => void exportFile("xlsx")}
          >
            Excel
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-8"
            onClick={() => window.print()}
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </Button>
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        Applied: {data?.range.label ?? applied.range}
        {data?.range
          ? ` (${new Date(data.range.start).toLocaleDateString()} – ${new Date(data.range.end).toLocaleDateString()})`
          : ""}
        {applied.accountId !== "all"
          ? ` · Business ${businesses.find((b) => b.id === applied.accountId)?.name ?? applied.accountId}`
          : " · All businesses"}
      </p>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 border-b border-border pb-2 print:hidden">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={cn(
              "rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors",
              tab === t.id
                ? "bg-primary/10 text-primary"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
            onClick={() => {
              setTab(t.id);
              setPage(1);
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Compact summary */}
      <div className="grid gap-2 sm:grid-cols-3 xl:grid-cols-4">
        {summaryCards.map((c) => (
          <KpiCard key={c.label} label={c.label} value={c.value} />
        ))}
      </div>
      {typeof data?.summary.note === "string" ? (
        <p className="text-xs text-muted-foreground">{data.summary.note}</p>
      ) : null}

      <SuperAdminDataTable
        columns={columns}
        rows={indexedRows}
        rowKey={(r) => String(r.__key)}
        loading={loading}
        error={error}
        total={data?.total ?? 0}
        page={page}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
        sort={sort}
        onSortChange={(s) => {
          setPage(1);
          setSort(s);
        }}
        search={q}
        onSearchChange={(v) => {
          setPage(1);
          setQ(v);
        }}
        searchPlaceholder="Search this report…"
        onRefresh={() => void load()}
      />
    </div>
  );
}

function fmtLimit(n: unknown): string {
  const v = Number(n);
  if (!Number.isFinite(v)) return "—";
  if (v >= Number.MAX_SAFE_INTEGER / 2) return "∞";
  return String(v);
}
