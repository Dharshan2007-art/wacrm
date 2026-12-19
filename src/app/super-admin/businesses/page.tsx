"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Loader2, Plus } from "lucide-react";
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

type Business = {
  id: string;
  name: string;
  status: string;
  created_at: string;
  memberCount: number;
  subscription: { status: string; planName: string | null; planId?: string } | null;
  admin?: { email: string | null; full_name: string | null } | null;
};

type Plan = { id: string; name: string };

export default function SuperAdminBusinessesPage() {
  const [q, setQ] = useState("");
  const debouncedQ = useDebouncedValue(q, 300);
  const [status, setStatus] = useState("all");
  const [planId, setPlanId] = useState("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [sort, setSort] = useState<DataTableSort>({
    sort: "created_at",
    order: "desc",
  });
  const [total, setTotal] = useState(0);
  const [rows, setRows] = useState<Business[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [confirm, setConfirm] = useState<{
    id: string;
    name: string;
    next: "active" | "suspended";
  } | null>(null);
  const [planDialog, setPlanDialog] = useState<{ id: string; name: string } | null>(
    null,
  );
  const [changePlanId, setChangePlanId] = useState("");
  const [plans, setPlans] = useState<Plan[]>([]);
  const [form, setForm] = useState({
    name: "",
    adminEmail: "",
    adminName: "",
    planId: "",
  });
  const [saving, setSaving] = useState(false);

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
      if (debouncedQ.trim()) params.set("q", debouncedQ.trim());
      if (status !== "all") params.set("status", status);
      if (planId !== "all") params.set("planId", planId);
      const res = await fetch(`/api/super-admin/businesses?${params}`, {
        cache: "no-store",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || "Failed to load businesses");
        return;
      }
      setRows(json.businesses ?? []);
      setTotal(json.total ?? 0);
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, sort, debouncedQ, status, planId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void fetch("/api/super-admin/plans", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setPlans(j.plans ?? []))
      .catch(() => undefined);
  }, []);

  async function applyStatus(id: string, next: "active" | "suspended") {
    setSaving(true);
    try {
      const res = await fetch(`/api/super-admin/businesses/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: next }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Update failed");
        return;
      }
      toast.success(next === "suspended" ? "Business suspended" : "Business reactivated");
      setConfirm(null);
      void load();
    } finally {
      setSaving(false);
    }
  }

  async function applyPlanChange() {
    if (!planDialog || !changePlanId) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/super-admin/businesses/${planDialog.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId: changePlanId }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Plan change failed");
        return;
      }
      toast.success("Plan updated");
      setPlanDialog(null);
      setChangePlanId("");
      void load();
    } finally {
      setSaving(false);
    }
  }

  async function createBusiness() {
    setSaving(true);
    try {
      const res = await fetch("/api/super-admin/businesses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name,
          adminEmail: form.adminEmail,
          adminName: form.adminName || undefined,
          planId: form.planId || undefined,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Create failed");
        return;
      }
      toast.success("Business created — invite email sent to the Admin");
      setCreateOpen(false);
      setForm({ name: "", adminEmail: "", adminName: "", planId: "" });
      void load();
    } finally {
      setSaving(false);
    }
  }

  const indexedRows = useMemo(
    () =>
      rows.map((b, i) => ({
        ...b,
        __sno: serialNumber(page, pageSize, i),
      })),
    [rows, page, pageSize],
  );

  const columns: DataTableColumn<Business & { __sno: number }>[] = useMemo(
    () => [
      {
        id: "sno",
        header: "S.No",
        className: "w-12 tabular-nums text-muted-foreground",
        cell: (b) => b.__sno,
      },
      {
        id: "name",
        header: "Business name",
        sortable: true,
        cell: (b) => (
          <Link
            href={`/super-admin/businesses/${b.id}`}
            className="font-medium text-primary hover:underline"
          >
            {b.name}
          </Link>
        ),
      },
      {
        id: "id",
        header: "Business ID",
        cell: (b) => (
          <span className="font-mono text-[11px] text-muted-foreground" title={b.id}>
            {b.id.slice(0, 8)}…
          </span>
        ),
      },
      {
        id: "owner",
        header: "Owner",
        cell: (b) => (
          <div className="text-xs">
            <div>{b.admin?.full_name || "—"}</div>
            <div className="text-muted-foreground">{b.admin?.email || ""}</div>
          </div>
        ),
      },
      {
        id: "members",
        header: "Total users",
        className: "tabular-nums",
        cell: (b) => b.memberCount,
      },
      {
        id: "plan",
        header: "Plan",
        cell: (b) => b.subscription?.planName ?? "—",
      },
      {
        id: "subscription",
        header: "Subscription status",
        cell: (b) => b.subscription?.status ?? "—",
      },
      {
        id: "status",
        header: "Business status",
        sortable: true,
        cell: (b) => (
          <Badge variant={b.status === "active" ? "default" : "secondary"}>
            {b.status}
          </Badge>
        ),
      },
      {
        id: "created_at",
        header: "Registration date",
        sortable: true,
        cell: (b) => (
          <span className="text-muted-foreground">
            {new Date(b.created_at).toLocaleDateString()}
          </span>
        ),
      },
      {
        id: "actions",
        header: "Actions",
        cell: (b) => (
          <div className="flex flex-wrap gap-1">
            <Link
              href={`/super-admin/businesses/${b.id}`}
              className="inline-flex h-7 items-center rounded-md border border-border px-2 text-xs hover:bg-muted"
            >
              View
            </Link>
            <Link
              href={`/super-admin/businesses/${b.id}?tab=users`}
              className="inline-flex h-7 items-center rounded-md border border-border px-2 text-xs hover:bg-muted"
            >
              Users
            </Link>
            <Link
              href={`/super-admin/businesses/${b.id}?tab=usage`}
              className="inline-flex h-7 items-center rounded-md border border-border px-2 text-xs hover:bg-muted"
            >
              Usage
            </Link>
            {b.status === "active" ? (
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-xs"
                onClick={() =>
                  setConfirm({ id: b.id, name: b.name, next: "suspended" })
                }
              >
                Suspend
              </Button>
            ) : (
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-xs"
                onClick={() =>
                  setConfirm({ id: b.id, name: b.name, next: "active" })
                }
              >
                Reactivate
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2 text-xs"
              onClick={() => {
                setPlanDialog({ id: b.id, name: b.name });
                setChangePlanId(b.subscription?.planId ?? "");
              }}
            >
              Change plan
            </Button>
          </div>
        ),
      },
    ],
    [],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">Businesses</h1>
          <p className="text-sm text-muted-foreground">
            Customer workspaces. Suspend preserves all data.
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="mr-1 h-4 w-4" /> Create business
        </Button>
      </div>

      <SuperAdminDataTable
        columns={columns}
        rows={indexedRows}
        rowKey={(b) => b.id}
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
        searchPlaceholder="Search name, ID, or owner…"
        onRefresh={() => void load()}
        filters={
          <>
            <Select
              value={status}
              onValueChange={(v) => {
                if (!v) return;
                setPage(1);
                setStatus(v);
              }}
            >
              <SelectTrigger className="h-8 w-[140px]">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="suspended">Suspended</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={planId}
              onValueChange={(v) => {
                if (!v) return;
                setPage(1);
                setPlanId(v);
              }}
            >
              <SelectTrigger className="h-8 w-[160px]">
                <SelectValue placeholder="Plan" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All plans</SelectItem>
                {plans.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </>
        }
      />

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create business</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="biz-name">Business name</Label>
              <Input
                id="biz-name"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="admin-email">Initial Admin email</Label>
              <Input
                id="admin-email"
                type="email"
                value={form.adminEmail}
                onChange={(e) =>
                  setForm((f) => ({ ...f, adminEmail: e.target.value }))
                }
              />
              <p className="text-xs text-muted-foreground">
                Sends a Supabase Auth invite. No password is invented.
              </p>
            </div>
            <div className="space-y-1">
              <Label htmlFor="admin-name">Admin display name (optional)</Label>
              <Input
                id="admin-name"
                value={form.adminName}
                onChange={(e) =>
                  setForm((f) => ({ ...f, adminName: e.target.value }))
                }
              />
            </div>
            <div className="space-y-1">
              <Label>Starter plan (optional)</Label>
              <Select
                value={form.planId || "none"}
                onValueChange={(v) => {
                  if (!v) return;
                  setForm((f) => ({ ...f, planId: v === "none" ? "" : v }));
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="No plan" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No plan yet</SelectItem>
                  {plans.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={saving || !form.name.trim() || !form.adminEmail.trim()}
              onClick={() => void createBusiness()}
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {confirm?.next === "suspended" ? "Suspend business?" : "Reactivate business?"}
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {confirm?.next === "suspended"
              ? `Suspend "${confirm?.name}"? All customer data is preserved. Team access to CRM features will be restricted.`
              : `Reactivate "${confirm?.name}" and restore normal access?`}
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(null)}>
              Cancel
            </Button>
            <Button
              disabled={saving || !confirm}
              onClick={() => confirm && void applyStatus(confirm.id, confirm.next)}
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Confirm"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!planDialog} onOpenChange={(o) => !o && setPlanDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Change plan — {planDialog?.name}</DialogTitle>
          </DialogHeader>
          <Select
            value={changePlanId || "none"}
            onValueChange={(v) => {
              if (!v || v === "none") return;
              setChangePlanId(v);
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
          <DialogFooter>
            <Button variant="outline" onClick={() => setPlanDialog(null)}>
              Cancel
            </Button>
            <Button
              disabled={saving || !changePlanId}
              onClick={() => void applyPlanChange()}
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Update plan"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
