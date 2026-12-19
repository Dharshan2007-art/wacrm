"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import {
  SuperAdminDataTable,
  serialNumber,
  useDebouncedValue,
  type DataTableColumn,
  type DataTableSort,
} from "@/components/super-admin/data-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

type Log = {
  id: string;
  action: string;
  actorUserId: string | null;
  actorName: string | null;
  actorEmail: string | null;
  actorRole: string | null;
  targetAccountId: string | null;
  businessName: string | null;
  resourceType: string | null;
  resourceId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
  ipAddress: string | null;
  result: string;
};

export default function SuperAdminAuditLogsPage() {
  const [q, setQ] = useState("");
  const debouncedQ = useDebouncedValue(q, 300);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [sort, setSort] = useState<DataTableSort>({
    sort: "created_at",
    order: "desc",
  });
  const [total, setTotal] = useState(0);
  const [rows, setRows] = useState<Log[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Log | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
        sort: sort.sort,
        order: sort.order,
      });
      if (debouncedQ.trim()) params.set("action", debouncedQ.trim());
      if (from) params.set("from", new Date(from).toISOString());
      if (to) {
        const end = new Date(to);
        end.setHours(23, 59, 59, 999);
        params.set("to", end.toISOString());
      }
      const res = await fetch(`/api/super-admin/audit-logs?${params}`, {
        cache: "no-store",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || "Failed to load audit logs");
        return;
      }
      setRows(json.logs ?? []);
      setTotal(json.total ?? 0);
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, sort, debouncedQ, from, to]);

  useEffect(() => {
    void load();
  }, [load]);

  function exportCsv() {
    const header = [
      "created_at",
      "action",
      "actor",
      "actor_role",
      "business",
      "resource_type",
      "resource_id",
      "result",
    ];
    const lines = rows.map((log) =>
      [
        log.createdAt,
        JSON.stringify(log.action),
        JSON.stringify(log.actorEmail || log.actorUserId || ""),
        log.actorRole ?? "",
        JSON.stringify(log.businessName || log.targetAccountId || ""),
        log.resourceType ?? "",
        log.resourceId ?? "",
        log.result,
      ].join(","),
    );
    const blob = new Blob([[header.join(","), ...lines].join("\n")], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `wacrm-audit-logs-page-${page}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Exported current page to CSV");
  }

  const indexedRows = useMemo(
    () => rows.map((l, i) => ({ ...l, __sno: serialNumber(page, pageSize, i) })),
    [rows, page, pageSize],
  );

  const columns: DataTableColumn<Log & { __sno: number }>[] = useMemo(
    () => [
      {
        id: "sno",
        header: "S.No",
        className: "w-12 tabular-nums text-muted-foreground",
        cell: (l) => l.__sno,
      },
      {
        id: "created_at",
        header: "Date / time",
        sortable: true,
        cell: (l) => (
          <span className="whitespace-nowrap text-muted-foreground">
            {new Date(l.createdAt).toLocaleString()}
          </span>
        ),
      },
      {
        id: "actor",
        header: "Actor",
        cell: (l) => (
          <div className="text-xs">
            <div>{l.actorName || l.actorEmail || "—"}</div>
            {l.actorEmail && l.actorName ? (
              <div className="text-muted-foreground">{l.actorEmail}</div>
            ) : null}
          </div>
        ),
      },
      {
        id: "actor_role",
        header: "Actor role",
        cell: (l) => l.actorRole ?? "—",
      },
      {
        id: "action",
        header: "Action",
        sortable: true,
        cell: (l) => <Badge variant="outline">{l.action}</Badge>,
      },
      {
        id: "resource_type",
        header: "Target type",
        cell: (l) => l.resourceType ?? "—",
      },
      {
        id: "resource_id",
        header: "Target ID",
        cell: (l) =>
          l.resourceId ? (
            <span className="font-mono text-[11px]" title={l.resourceId}>
              {l.resourceId.slice(0, 8)}…
            </span>
          ) : (
            "—"
          ),
      },
      {
        id: "business",
        header: "Business",
        cell: (l) => l.businessName ?? "—",
      },
      {
        id: "ip",
        header: "IP",
        cell: (l) =>
          l.ipAddress ?? (
            <span className="text-muted-foreground">Not stored</span>
          ),
      },
      {
        id: "result",
        header: "Result",
        cell: (l) => <Badge variant="secondary">{l.result}</Badge>,
      },
      {
        id: "actions",
        header: "",
        cell: (l) => (
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-2 text-xs"
            onClick={() => setSelected(l)}
          >
            Details
          </Button>
        ),
      },
    ],
    [],
  );

  return (
    <div className="space-y-4">
      <div>
        <h1 className="page-title">Audit Logs</h1>
        <p className="text-sm text-muted-foreground">
          Immutable administrative events. Secrets are never stored or displayed.
        </p>
      </div>

      <SuperAdminDataTable
        columns={columns}
        rows={indexedRows}
        rowKey={(l) => l.id}
        loading={loading}
        error={error}
        total={total}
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
        searchPlaceholder="Filter by action…"
        onRefresh={() => void load()}
        filters={
          <>
            <Input
              type="date"
              className="h-8 w-[150px]"
              value={from}
              onChange={(e) => {
                setPage(1);
                setFrom(e.target.value);
              }}
              aria-label="From date"
            />
            <Input
              type="date"
              className="h-8 w-[150px]"
              value={to}
              onChange={(e) => {
                setPage(1);
                setTo(e.target.value);
              }}
              aria-label="To date"
            />
          </>
        }
        toolbarExtra={
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8"
            onClick={exportCsv}
            disabled={rows.length === 0}
          >
            Export CSV
          </Button>
        }
      />

      <Dialog open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Event details</DialogTitle>
          </DialogHeader>
          {selected ? (
            <div className="space-y-2 text-sm">
              <p>
                <span className="text-muted-foreground">Action:</span>{" "}
                {selected.action}
              </p>
              <p>
                <span className="text-muted-foreground">When:</span>{" "}
                {new Date(selected.createdAt).toLocaleString()}
              </p>
              <p>
                <span className="text-muted-foreground">Actor:</span>{" "}
                {selected.actorEmail || selected.actorUserId || "—"} (
                {selected.actorRole || "—"})
              </p>
              <p>
                <span className="text-muted-foreground">Business:</span>{" "}
                {selected.businessName || selected.targetAccountId || "—"}
              </p>
              <div>
                <p className="mb-1 text-muted-foreground">Safe metadata</p>
                <pre className="max-h-48 overflow-auto rounded-md border border-border bg-muted/40 p-2 text-xs">
                  {JSON.stringify(selected.metadata ?? {}, null, 2)}
                </pre>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
