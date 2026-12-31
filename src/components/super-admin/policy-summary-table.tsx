"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Pencil, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { FeaturePermissionsMatrix } from "@/components/super-admin/feature-permissions-matrix";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatPolicyFeatureGroups } from "@/lib/saas/feature-permissions";
import type { PermissionKey } from "@/lib/saas/permissions";

export interface PolicySummaryRow {
  id: string;
  accountId: string;
  accountName: string | null;
  userId: string;
  userName: string;
  userEmail: string | null;
  role: string;
  permissions: string[];
  status: "active" | "inactive";
  createdAt: string;
  updatedAt: string;
}

interface PolicySummaryTableProps {
  refreshTrigger?: number;
  selectedCount?: number;
}

export function PolicySummaryTable({
  refreshTrigger = 0,
  selectedCount,
}: PolicySummaryTableProps) {
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 10;
  const [total, setTotal] = useState(0);
  const [rows, setRows] = useState<PolicySummaryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [migrationRequired, setMigrationRequired] = useState(false);

  const [editing, setEditing] = useState<PolicySummaryRow | null>(null);
  const [editPerms, setEditPerms] = useState<PermissionKey[]>([]);
  const [editStatus, setEditStatus] = useState<"active" | "inactive">("active");
  const [savingEdit, setSavingEdit] = useState(false);

  const [deleting, setDeleting] = useState<PolicySummaryRow | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  const loadPolicies = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
      });
      if (q.trim()) params.set("q", q.trim());
      const res = await fetch(`/api/super-admin/policies?${params}`, {
        cache: "no-store",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || "Failed to load saved policies");
        return;
      }
      setRows(json.policies ?? []);
      setTotal(json.total ?? 0);
      setMigrationRequired(Boolean(json.migrationRequired));
    } finally {
      setLoading(false);
    }
  }, [page, q]);

  useEffect(() => {
    void loadPolicies();
  }, [loadPolicies, refreshTrigger]);

  async function saveEdit() {
    if (!editing) return;
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/super-admin/policies/${editing.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          permissions: editPerms,
          status: editStatus,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Failed to update policy");
        return;
      }
      toast.success("Permission policy updated");
      setEditing(null);
      void loadPolicies();
    } finally {
      setSavingEdit(false);
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    setDeletingBusy(true);
    try {
      const res = await fetch(`/api/super-admin/policies/${deleting.id}`, {
        method: "DELETE",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Failed to delete policy");
        return;
      }
      toast.success("Permission policy deleted");
      setDeleting(null);
      void loadPolicies();
    } finally {
      setDeletingBusy(false);
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-3 rounded-md border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-foreground">
            Policy Summary
          </h3>
          <p className="text-xs text-muted-foreground">
            Saved policies:{" "}
            <span className="font-semibold text-foreground">
              {error ? "Unavailable" : total}
            </span>
            {typeof selectedCount === "number" ? (
              <>
                {" "}
                &middot; Current editor selection:{" "}
                <span className="font-semibold text-foreground">{selectedCount}</span>
              </>
            ) : null}
          </p>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder="Search saved policies..."
            className="h-8 w-56 pl-8 text-xs"
          />
        </div>
      </div>

      {migrationRequired ? (
        <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
          Run migration <code>076_saas_policies_and_access_rules.sql</code> in Supabase SQL Editor to persist Policy Summary records.
        </div>
      ) : null}

      {error ? (
        <div className="rounded-md border border-red-500/30 bg-red-500/10 p-3 text-xs text-destructive">
          {error}
        </div>
      ) : null}

      <div className="overflow-x-auto rounded-md border border-border">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              <th className="border-r border-border px-3 py-2.5">S.No</th>
              <th className="border-r border-border px-3 py-2.5">Role</th>
              <th className="border-r border-border px-3 py-2.5">
                Feature &amp; Permission
              </th>
              <th className="border-r border-border px-3 py-2.5">Status</th>
              <th className="px-3 py-2.5">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-muted-foreground">
                  <Loader2 className="mx-auto mb-1.5 h-4 w-4 animate-spin" />
                  Loading saved permission policies...
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-muted-foreground">
                  No saved permission policies found. Select permissions above and save a user to create a policy.
                </td>
              </tr>
            ) : (
              rows.map((row, idx) => {
                const sno = (page - 1) * pageSize + idx + 1;
                const groups = formatPolicyFeatureGroups(row.permissions);
                const roleLabel =
                  row.role === "admin"
                    ? "Admin"
                    : /^user[1-5]$/.test(row.role)
                      ? row.role.charAt(0).toUpperCase() + row.role.slice(1)
                      : row.role === "operator" || row.role === "agent" || row.role === "viewer"
                        ? "User1"
                        : row.role;

                return (
                  <tr
                    key={row.id}
                    className="border-b border-border last:border-b-0 hover:bg-muted/20"
                  >
                    <td className="border-r border-border px-3 py-2.5 align-top tabular-nums text-muted-foreground">
                      {sno}
                    </td>
                    <td className="border-r border-border px-3 py-2.5 align-top">
                      <div className="font-medium text-foreground">{roleLabel}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {row.userName}
                        {row.accountName ? ` · ${row.accountName}` : ""}
                      </div>
                    </td>
                    <td className="border-r border-border px-3 py-2.5 align-top">
                      {groups.length > 0 ? (
                        <div className="space-y-1">
                          {groups.map((g) => (
                            <div key={g} className="text-foreground">
                              {g}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <span className="text-muted-foreground">
                          {row.permissions.join(", ") || "No permissions"}
                        </span>
                      )}
                    </td>
                    <td className="border-r border-border px-3 py-2.5 align-top">
                      <Badge
                        variant={row.status === "active" ? "default" : "secondary"}
                      >
                        {row.status === "active" ? "Active" : "Inactive"}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5 align-top">
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 rounded px-2 text-xs"
                          onClick={() => {
                            setEditing(row);
                            setEditPerms(row.permissions as PermissionKey[]);
                            setEditStatus(row.status);
                          }}
                        >
                          <Pencil className="mr-1 h-3 w-3" />
                          Edit
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          className="h-7 rounded px-2 text-xs"
                          onClick={() => setDeleting(row)}
                        >
                          <Trash2 className="mr-1 h-3 w-3" />
                          Delete
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {total > pageSize ? (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>
            Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of{" "}
            {total}
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="h-7 rounded px-2 text-xs"
            >
              Previous
            </Button>
            <span>
              Page {page} / {totalPages}
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="h-7 rounded px-2 text-xs"
            >
              Next
            </Button>
          </div>
        </div>
      ) : null}

      <Dialog open={Boolean(editing)} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              Edit Permission Policy &middot; {editing?.userName}
            </DialogTitle>
          </DialogHeader>
          {editing ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-4">
                <div className="text-xs">
                  <span className="text-muted-foreground">Role: </span>
                  <span className="font-semibold capitalize">{editing.role}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">Policy Status:</span>
                  <Select
                    value={editStatus}
                    onValueChange={(v) => setEditStatus(v as "active" | "inactive")}
                  >
                    <SelectTrigger className="h-8 w-32 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="active">Active</SelectItem>
                      <SelectItem value="inactive">Inactive</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <FeaturePermissionsMatrix
                selected={editPerms}
                onChange={setEditPerms}
              />
            </div>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditing(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={savingEdit || editPerms.length === 0}
              onClick={saveEdit}
            >
              {savingEdit ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
              Save Policy Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(deleting)} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Delete Permission Policy</DialogTitle>
          </DialogHeader>
          {deleting ? (
            <p className="text-sm text-muted-foreground">
              Are you sure you want to delete the saved{" "}
              <span className="font-semibold text-foreground">{deleting.role}</span>{" "}
              permission policy for{" "}
              <span className="font-semibold text-foreground">{deleting.userName}</span>{" "}
              ({deleting.permissions.length} permission(s))? This will revoke those explicit grants immediately.
            </p>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleting(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deletingBusy}
              onClick={confirmDelete}
            >
              {deletingBusy ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : null}
              Delete Policy
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
