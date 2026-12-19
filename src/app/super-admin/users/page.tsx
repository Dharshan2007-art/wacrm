"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type UserRow = {
  userId: string;
  fullName: string | null;
  email: string | null;
  accountId: string | null;
  accountName: string | null;
  accountStatus: string | null;
  accountRole: string;
  saasRole: string | null;
  isActive: boolean;
  isSuperAdmin: boolean;
  registeredAt: string;
  lastActivity: string | null;
};

export default function SuperAdminUsersPage() {
  const [q, setQ] = useState("");
  const debouncedQ = useDebouncedValue(q, 300);
  const [role, setRole] = useState("all");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [sort, setSort] = useState<DataTableSort>({
    sort: "created_at",
    order: "desc",
  });
  const [total, setTotal] = useState(0);
  const [rows, setRows] = useState<UserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<UserRow | null>(null);
  const [editRole, setEditRole] = useState("agent");
  const [saving, setSaving] = useState(false);
  const [confirmAccess, setConfirmAccess] = useState<{
    user: UserRow;
    nextActive: boolean;
  } | null>(null);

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
      if (role !== "all") params.set("role", role);
      if (status !== "all") params.set("status", status);
      const res = await fetch(`/api/super-admin/users?${params}`, {
        cache: "no-store",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || "Failed to load users");
        return;
      }
      setRows(json.users ?? []);
      setTotal(json.total ?? 0);
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, sort, debouncedQ, role, status]);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveRole() {
    if (!detail || detail.isSuperAdmin || detail.accountRole === "owner") return;
    setSaving(true);
    try {
      const res = await fetch(`/api/super-admin/users/${detail.userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: editRole }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Role update failed");
        return;
      }
      toast.success("Role updated");
      setDetail(null);
      void load();
    } finally {
      setSaving(false);
    }
  }

  async function applyAccess() {
    if (!confirmAccess) return;
    setSaving(true);
    try {
      const res = await fetch(
        `/api/super-admin/users/${confirmAccess.user.userId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ is_active: confirmAccess.nextActive }),
        },
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Access update failed");
        return;
      }
      toast.success(
        confirmAccess.nextActive ? "User activated" : "User access revoked",
      );
      setConfirmAccess(null);
      void load();
    } finally {
      setSaving(false);
    }
  }

  const indexedRows = useMemo(
    () =>
      rows.map((u, i) => ({
        ...u,
        __sno: serialNumber(page, pageSize, i),
      })),
    [rows, page, pageSize],
  );

  const columns: DataTableColumn<UserRow & { __sno: number }>[] = useMemo(
    () => [
      {
        id: "sno",
        header: "S.No",
        className: "w-12 tabular-nums text-muted-foreground",
        cell: (u) => u.__sno,
      },
      {
        id: "full_name",
        header: "Name",
        sortable: true,
        cell: (u) => <span className="font-medium">{u.fullName || "—"}</span>,
      },
      {
        id: "email",
        header: "Email",
        sortable: true,
        cell: (u) => (
          <span className="text-xs text-muted-foreground">{u.email}</span>
        ),
      },
      {
        id: "userId",
        header: "User ID",
        cell: (u) => (
          <span className="font-mono text-[11px] text-muted-foreground" title={u.userId}>
            {u.userId.slice(0, 8)}…
          </span>
        ),
      },
      {
        id: "account",
        header: "Business",
        cell: (u) => u.accountName ?? "—",
      },
      {
        id: "account_role",
        header: "Role",
        sortable: true,
        cell: (u) => (
          <div className="space-y-0.5">
            <Badge variant="outline">{u.accountRole}</Badge>
            {u.isSuperAdmin ? (
              <div className="text-[10px] text-amber-500">Platform Super Admin</div>
            ) : u.saasRole ? (
              <div className="text-[10px] text-muted-foreground">{u.saasRole}</div>
            ) : null}
          </div>
        ),
      },
      {
        id: "status",
        header: "Account status",
        cell: (u) => (
          <Badge variant={u.isActive ? "default" : "secondary"}>
            {u.isActive ? "active" : "inactive"}
          </Badge>
        ),
      },
      {
        id: "created_at",
        header: "Registration date",
        sortable: true,
        cell: (u) => (
          <span className="text-muted-foreground">
            {new Date(u.registeredAt).toLocaleDateString()}
          </span>
        ),
      },
      {
        id: "last_activity",
        header: "Last activity",
        cell: (u) =>
          u.lastActivity ? (
            <span className="text-muted-foreground" title="Based on profile.updated_at">
              {new Date(u.lastActivity).toLocaleDateString()}
            </span>
          ) : (
            <span className="text-muted-foreground">Not available</span>
          ),
      },
      {
        id: "actions",
        header: "Actions",
        cell: (u) => (
          <div className="flex flex-wrap gap-1">
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2 text-xs"
              onClick={() => {
                setDetail(u);
                setEditRole(
                  u.accountRole === "owner" ? "admin" : u.accountRole || "agent",
                );
              }}
            >
              View / Assign role
            </Button>
            {u.accountId ? (
              <a
                href={`/super-admin/businesses/${u.accountId}`}
                className="inline-flex h-7 items-center rounded-md border border-border px-2 text-xs hover:bg-muted"
              >
                Business
              </a>
            ) : null}
            {!u.isSuperAdmin && u.accountRole !== "owner" ? (
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-xs"
                onClick={() =>
                  setConfirmAccess({ user: u, nextActive: !u.isActive })
                }
              >
                {u.isActive ? "Deactivate" : "Activate"}
              </Button>
            ) : null}
          </div>
        ),
      },
    ],
    [],
  );

  return (
    <div className="space-y-4">
      <div>
        <h1 className="page-title">Users</h1>
        <p className="text-sm text-muted-foreground">
          Global user administration. Super Admin identity cannot be assigned or
          changed here. Passwords and tokens are never shown.
        </p>
      </div>

      <SuperAdminDataTable
        columns={columns}
        rows={indexedRows}
        rowKey={(u) => u.userId}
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
        searchPlaceholder="Search name or email…"
        onRefresh={() => void load()}
        filters={
          <>
            <Select
              value={role}
              onValueChange={(v) => {
                if (!v) return;
                setPage(1);
                setRole(v);
              }}
            >
              <SelectTrigger className="h-8 w-[150px]">
                <SelectValue placeholder="Role" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All roles</SelectItem>
                <SelectItem value="admin_saas">Admin (owner/admin)</SelectItem>
                <SelectItem value="operator">Operator (agent/viewer)</SelectItem>
                <SelectItem value="owner">owner</SelectItem>
                <SelectItem value="admin">admin</SelectItem>
                <SelectItem value="agent">agent</SelectItem>
                <SelectItem value="viewer">viewer</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={status}
              onValueChange={(v) => {
                if (!v) return;
                setPage(1);
                setStatus(v);
              }}
            >
              <SelectTrigger className="h-8 w-[130px]">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="inactive">Inactive</SelectItem>
              </SelectContent>
            </Select>
          </>
        }
      />

      <Dialog open={!!detail} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Manage access</DialogTitle>
          </DialogHeader>
          {detail ? (
            <div className="space-y-3 text-sm">
              <div>
                <div className="font-medium">{detail.fullName || "—"}</div>
                <div className="text-muted-foreground">{detail.email}</div>
              </div>
              <div className="text-muted-foreground">
                Business: {detail.accountName ?? "—"} · Current role:{" "}
                <span className="text-foreground">{detail.accountRole}</span>
              </div>
              {detail.isSuperAdmin ? (
                <p className="rounded-md border border-amber-500/30 bg-amber-500/10 p-2 text-xs">
                  This is the platform Super Admin. Role cannot be changed here.
                </p>
              ) : detail.accountRole === "owner" ? (
                <p className="rounded-md border border-border bg-muted/40 p-2 text-xs">
                  Business owners cannot be reassigned through this dialog. Use
                  ownership transfer inside the account.
                </p>
              ) : (
                <div className="space-y-1">
                  <label className="text-xs text-muted-foreground">
                    Assign account role
                  </label>
                  <Select value={editRole} onValueChange={(v) => v && setEditRole(v)}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="admin">admin (Business Admin)</SelectItem>
                      <SelectItem value="agent">agent (Operator)</SelectItem>
                      <SelectItem value="viewer">viewer (Operator)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDetail(null)}>
              Close
            </Button>
            {detail &&
            !detail.isSuperAdmin &&
            detail.accountRole !== "owner" ? (
              <Button disabled={saving} onClick={() => void saveRole()}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save role"}
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!confirmAccess}
        onOpenChange={(o) => !o && setConfirmAccess(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {confirmAccess?.nextActive ? "Activate user?" : "Revoke access?"}
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {confirmAccess?.nextActive
              ? `Restore CRM access for ${confirmAccess.user.email}?`
              : `Deactivate ${confirmAccess?.user.email}? The Auth user is preserved; they will lose CRM access.`}
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmAccess(null)}>
              Cancel
            </Button>
            <Button disabled={saving} onClick={() => void applyAccess()}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Confirm"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
