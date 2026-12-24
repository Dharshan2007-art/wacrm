"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, ShieldCheck, UserPlus } from "lucide-react";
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
import { Label } from "@/components/ui/label";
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
  businessRole?: string;
  saasRole: string | null;
  isActive: boolean;
  isSuperAdmin: boolean;
  registeredAt: string;
  lastActivity: string | null;
};

type BusinessOption = {
  id: string;
  name: string;
};

export default function SuperAdminUserManagementPage() {
  const [q, setQ] = useState("");
  const debouncedQ = useDebouncedValue(q, 300);
  const [role, setRole] = useState("all");
  const [status, setStatus] = useState("all");
  const [businessFilter, setBusinessFilter] = useState("all");
  const [businesses, setBusinesses] = useState<BusinessOption[]>([]);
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
  const [editRole, setEditRole] = useState("user1");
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
      if (businessFilter !== "all") params.set("accountId", businessFilter);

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
  }, [page, pageSize, sort, debouncedQ, role, status, businessFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void fetch("/api/super-admin/businesses?pageSize=200", { cache: "no-store" })
      .then((r) => r.json())
      .then((json) => {
        if (Array.isArray(json.businesses)) {
          setBusinesses(json.businesses);
        }
      })
      .catch(() => undefined);
  }, []);

  async function saveRole() {
    if (!detail || detail.isSuperAdmin) return;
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
      toast.success("User role updated");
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
        confirmAccess.nextActive ? "User activated" : "User deactivated",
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
        id: "account",
        header: "Business",
        cell: (u) => u.accountName ?? "—",
      },
      {
        id: "account_role",
        header: "Role",
        sortable: true,
        cell: (u) => (
          <Badge variant="outline">
            {u.isSuperAdmin
              ? "Super Admin"
              : u.businessRole
                ? u.businessRole.charAt(0).toUpperCase() + u.businessRole.slice(1)
                : u.accountRole === "admin" || u.accountRole === "owner"
                  ? "Admin"
                  : "User1"}
          </Badge>
        ),
      },
      {
        id: "status",
        header: "Status",
        cell: (u) => (
          <Badge variant={u.isActive ? "default" : "secondary"}>
            {u.isActive ? "Active" : "Inactive"}
          </Badge>
        ),
      },
      {
        id: "created_at",
        header: "Registered",
        sortable: true,
        cell: (u) => (
          <span className="text-muted-foreground">
            {new Date(u.registeredAt).toLocaleDateString()}
          </span>
        ),
      },
      {
        id: "actions",
        header: "Actions",
        cell: (u) => (
          <div className="flex flex-wrap gap-1.5">
            <Button
              size="sm"
              variant="outline"
              className="h-7 rounded px-2 text-xs"
              onClick={() => {
                setDetail(u);
                setEditRole(
                  u.businessRole ??
                    (u.accountRole === "owner" || u.accountRole === "admin"
                      ? "admin"
                      : "user1"),
                );
              }}
            >
              Edit Role
            </Button>
            {u.isSuperAdmin ? null : u.isActive ? (
              <Button
                size="sm"
                variant="destructive"
                className="h-7 rounded px-2 text-xs"
                onClick={() => setConfirmAccess({ user: u, nextActive: false })}
              >
                Deactivate
              </Button>
            ) : (
              <Button
                size="sm"
                variant="outline"
                className="h-7 rounded px-2 text-xs"
                onClick={() => setConfirmAccess({ user: u, nextActive: true })}
              >
                Activate
              </Button>
            )}
          </div>
        ),
      },
    ],
    [],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            User Management
          </h1>
          <p className="text-xs text-muted-foreground">
            Inspect all platform users across businesses, change authorized roles, and activate or suspend access.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/super-admin/users">
            <Button size="sm" className="rounded-md text-xs">
              <UserPlus className="mr-1.5 h-3.5 w-3.5" />
              Add New User
            </Button>
          </Link>
          <Link href="/super-admin/permissions">
            <Button variant="outline" size="sm" className="rounded-md text-xs">
              <ShieldCheck className="mr-1.5 h-3.5 w-3.5" />
              Permission &amp; Policy
            </Button>
          </Link>
        </div>
      </div>

      <div className="space-y-3 rounded-md border border-border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground">
            All Platform Users ({total})
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={businessFilter}
              onValueChange={(v) => {
                if (!v) return;
                setBusinessFilter(v);
                setPage(1);
              }}
            >
              <SelectTrigger className="h-8 w-44 text-xs">
                <SelectValue placeholder="All businesses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All businesses</SelectItem>
                {businesses.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={role}
              onValueChange={(v) => {
                if (!v) return;
                setRole(v);
                setPage(1);
              }}
            >
              <SelectTrigger className="h-8 w-36 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All roles</SelectItem>
                <SelectItem value="admin">Admin</SelectItem>
                <SelectItem value="user1">User1</SelectItem>
                <SelectItem value="user2">User2</SelectItem>
                <SelectItem value="user3">User3</SelectItem>
                <SelectItem value="user4">User4</SelectItem>
                <SelectItem value="user5">User5</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={status}
              onValueChange={(v) => {
                if (!v) return;
                setStatus(v);
                setPage(1);
              }}
            >
              <SelectTrigger className="h-8 w-32 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="inactive">Inactive</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <SuperAdminDataTable
          columns={columns}
          rows={indexedRows}
          rowKey={(u) => u.userId}
          loading={loading}
          error={error}
          search={q}
          onSearchChange={(v) => {
            setQ(v);
            setPage(1);
          }}
          searchPlaceholder="Search name or email…"
          sort={sort}
          onSortChange={(s) => {
            setSort(s);
            setPage(1);
          }}
          page={page}
          pageSize={pageSize}
          total={total}
          onPageChange={setPage}
          onPageSizeChange={(n) => {
            setPageSize(n);
            setPage(1);
          }}
          emptyMessage="No users match."
        />
      </div>

      <Dialog open={Boolean(detail)} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              Edit User Role &middot; {detail?.fullName || detail?.email}
            </DialogTitle>
          </DialogHeader>
          {detail ? (
            <div className="space-y-4">
              <div className="space-y-1 text-xs">
                <div>
                  <span className="text-muted-foreground">Email: </span>
                  <span className="font-medium">{detail.email}</span>
                </div>
                <div>
                  <span className="text-muted-foreground">Business: </span>
                  <span className="font-medium">{detail.accountName ?? "—"}</span>
                </div>
              </div>
              {detail.isSuperAdmin ? (
                <p className="text-xs text-muted-foreground">
                  Platform Super Admin identity cannot be changed here.
                </p>
              ) : (
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Role</Label>
                  <Select value={editRole} onValueChange={(v) => v && setEditRole(v)}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="admin">Admin</SelectItem>
                      <SelectItem value="user1">User1</SelectItem>
                      <SelectItem value="user2">User2</SelectItem>
                      <SelectItem value="user3">User3</SelectItem>
                      <SelectItem value="user4">User4</SelectItem>
                      <SelectItem value="user5">User5</SelectItem>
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
            {detail && !detail.isSuperAdmin ? (
              <Button disabled={saving} onClick={saveRole}>
                {saving ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : null}
                Save Role
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(confirmAccess)}
        onOpenChange={(o) => !o && setConfirmAccess(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {confirmAccess?.nextActive
                ? "Activate user access?"
                : "Deactivate user access?"}
            </DialogTitle>
          </DialogHeader>
          {confirmAccess ? (
            <p className="text-sm text-muted-foreground">
              {confirmAccess.nextActive
                ? `Restore platform access for ${confirmAccess.user.email}?`
                : `Deactivate ${confirmAccess.user.email}? They will no longer occupy an active user slot or access their workspace.`}
            </p>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmAccess(null)}>
              Cancel
            </Button>
            <Button
              variant={confirmAccess?.nextActive ? "default" : "destructive"}
              disabled={saving}
              onClick={applyAccess}
            >
              {confirmAccess?.nextActive ? "Activate" : "Deactivate"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
