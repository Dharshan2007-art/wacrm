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
import { Input } from "@/components/ui/input";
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
  saasRole: string | null;
  isActive: boolean;
  isSuperAdmin: boolean;
  registeredAt: string;
  lastActivity: string | null;
};

type BusinessOption = {
  id: string;
  name: string;
  status?: string;
};

type PolicyOption = {
  id: string;
  userName: string;
  role: string;
  accountId: string;
  status: "active" | "inactive";
  permissions: string[];
};

type SlotStats = {
  maxUsers: number | null;
  occupiedSlots: number;
  availableSlots: number | null;
  hasSlotAvailable: boolean;
  subscriptionStatus: string | null;
  planName: string | null;
};

export default function SuperAdminAddUserPage() {
  const [q, setQ] = useState("");
  const debouncedQ = useDebouncedValue(q, 300);
  const [role, setRole] = useState("all");
  const [status, setStatus] = useState("all");
  const [businessFilter, setBusinessFilter] = useState("all");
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

  // Add New User form state
  const [businesses, setBusinesses] = useState<BusinessOption[]>([]);
  const [businessSearch, setBusinessSearch] = useState("");
  const [inviteFullName, setInviteFullName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteMobile, setInviteMobile] = useState("");
  const [inviteRole, setInviteRole] = useState<
    "admin" | "user1" | "user2" | "user3" | "user4" | "user5"
  >("user1");
  const [inviteAccountId, setInviteAccountId] = useState("");
  const [inviteLocation, setInviteLocation] = useState("");
  const [savedPolicies, setSavedPolicies] = useState<PolicyOption[]>([]);
  const [selectedPolicyId, setSelectedPolicyId] = useState("default");
  const [slotStats, setSlotStats] = useState<SlotStats | null>(null);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [inviting, setInviting] = useState(false);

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
          setInviteAccountId((prev) => prev || json.businesses[0]?.id || "");
        }
      })
      .catch(() => undefined);
  }, []);

  const refreshSlotsAndPolicies = useCallback(async (accountId: string) => {
    if (!accountId) {
      setSlotStats(null);
      setSavedPolicies([]);
      return;
    }
    setLoadingSlots(true);
    try {
      const [slotRes, polRes] = await Promise.all([
        fetch(
          `/api/super-admin/users?slotAccountId=${encodeURIComponent(accountId)}&slotsOnly=1`,
          { cache: "no-store" },
        ),
        fetch(
          `/api/super-admin/policies?accountId=${encodeURIComponent(accountId)}&pageSize=100`,
          { cache: "no-store" },
        ),
      ]);
      const slotJson = await slotRes.json().catch(() => ({}));
      const polJson = await polRes.json().catch(() => ({}));
      if (slotJson.slotStats) setSlotStats(slotJson.slotStats);
      if (Array.isArray(polJson.policies)) {
        setSavedPolicies(
          (polJson.policies as PolicyOption[]).filter((p) => p.status === "active"),
        );
      }
    } finally {
      setLoadingSlots(false);
    }
  }, []);

  useEffect(() => {
    void refreshSlotsAndPolicies(inviteAccountId);
  }, [inviteAccountId, refreshSlotsAndPolicies]);

  const filteredBusinesses = useMemo(() => {
    const term = businessSearch.trim().toLowerCase();
    if (!term) return businesses;
    return businesses.filter((b) => b.name.toLowerCase().includes(term));
  }, [businesses, businessSearch]);

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    if (!inviteFullName.trim() || !inviteEmail.trim() || !inviteAccountId) {
      toast.error("Full name, email address, and business are required");
      return;
    }
    if (slotStats && !slotStats.hasSlotAvailable) {
      toast.error(
        "No available user slots for this business. Upgrade the subscription or deactivate an existing user.",
      );
      return;
    }

    setInviting(true);
    try {
      const res = await fetch("/api/super-admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: inviteFullName.trim(),
          email: inviteEmail.trim(),
          mobileNumber: inviteMobile.trim() || undefined,
          location: inviteLocation.trim() || undefined,
          accountId: inviteAccountId,
          role: inviteRole,
          ...(selectedPolicyId !== "default" ? { policyId: selectedPolicyId } : {}),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Failed to create user");
        return;
      }
      toast.success("User created, invited, and assigned to business slot");
      setInviteFullName("");
      setInviteEmail("");
      setInviteMobile("");
      setInviteLocation("");
      setSelectedPolicyId("default");
      await Promise.all([refreshSlotsAndPolicies(inviteAccountId), load()]);
    } finally {
      setInviting(false);
    }
  }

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
      await Promise.all([refreshSlotsAndPolicies(inviteAccountId), load()]);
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
              : u.accountRole === "admin" || u.accountRole === "owner"
                ? "Admin"
                : "Operator"}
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
                  u.accountRole === "owner" ? "admin" : u.accountRole || "agent",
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
            Add New User
          </h1>
          <p className="text-xs text-muted-foreground">
            Create and invite business Admins or Operators, check tenant user slots, and assign a saved permission policy.
          </p>
        </div>
        <Link href="/super-admin/permissions">
          <Button variant="outline" size="sm" className="rounded-md text-xs">
            <ShieldCheck className="mr-1.5 h-3.5 w-3.5" />
            Permission &amp; Policy
          </Button>
        </Link>
      </div>

      <form onSubmit={handleCreateUser} className="space-y-4">
        <div className="rounded-md border border-border bg-card p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
            <div className="flex items-center gap-2">
              <UserPlus className="h-4 w-4 text-primary" />
              <h2 className="text-sm font-semibold text-foreground">
                User Details &amp; Tenant Assignment
              </h2>
            </div>

            {/* User Slot Information */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {loadingSlots ? (
                <span className="text-muted-foreground">Loading user slots...</span>
              ) : slotStats ? (
                <>
                  <Badge variant="outline">
                    Occupied Slots: {slotStats.occupiedSlots}
                  </Badge>
                  <Badge variant="outline">
                    Maximum Slots: {slotStats.maxUsers ?? "Unlimited"}
                  </Badge>
                  <Badge
                    variant={slotStats.hasSlotAvailable ? "default" : "destructive"}
                  >
                    Available Slots:{" "}
                    {slotStats.availableSlots !== null
                      ? slotStats.availableSlots
                      : "Unlimited"}
                  </Badge>
                </>
              ) : null}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="sa-user-name" className="text-xs font-medium">
                Full Name <span className="text-destructive">*</span>
              </Label>
              <Input
                id="sa-user-name"
                required
                value={inviteFullName}
                onChange={(e) => setInviteFullName(e.target.value)}
                placeholder="Jane Doe"
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="sa-user-email" className="text-xs font-medium">
                Email Address <span className="text-destructive">*</span>
              </Label>
              <Input
                id="sa-user-email"
                type="email"
                required
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="jane@company.com"
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="sa-user-mobile" className="text-xs font-medium">
                Mobile Number
              </Label>
              <Input
                id="sa-user-mobile"
                value={inviteMobile}
                onChange={(e) => setInviteMobile(e.target.value)}
                placeholder="+1 555 010 2030"
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium">
                Business / Tenant <span className="text-destructive">*</span>
              </Label>
              <div className="space-y-1.5">
                <Input
                  value={businessSearch}
                  onChange={(e) => setBusinessSearch(e.target.value)}
                  placeholder="Search businesses..."
                  className="h-8 text-xs"
                />
                <Select
                  value={inviteAccountId}
                  onValueChange={(v) => v && setInviteAccountId(v)}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Select business" />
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
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium">
                Role <span className="text-destructive">*</span>
              </Label>
              <Select
                value={inviteRole}
                onValueChange={(v) =>
                  v &&
                  setInviteRole(
                    v as "admin" | "user1" | "user2" | "user3" | "user4" | "user5",
                  )
                }
              >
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

            <div className="space-y-1.5">
              <Label htmlFor="sa-user-location" className="text-xs font-medium">
                Location (Optional)
              </Label>
              <Input
                id="sa-user-location"
                value={inviteLocation}
                onChange={(e) => setInviteLocation(e.target.value)}
                placeholder="Headquarters / Branch"
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5 md:col-span-2 lg:col-span-3">
              <Label className="text-xs font-medium">
                Assign Saved Permission Policy (Optional)
              </Label>
              <Select
                value={selectedPolicyId}
                onValueChange={(v) => v && setSelectedPolicyId(v)}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="default">
                    Role default permissions (customize anytime in Permission &amp; Policy)
                  </SelectItem>
                  {savedPolicies.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.role.toUpperCase()} &middot; {p.userName} ({p.permissions.length} permissions)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <p className="text-xs text-muted-foreground">
              Sends a secure Supabase invitation email and enforces subscription user-slot limits.
            </p>
            <Button
              type="submit"
              disabled={inviting || (slotStats !== null && !slotStats.hasSlotAvailable)}
              className="rounded-md"
            >
              {inviting ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : null}
              Save User
            </Button>
          </div>
        </div>
      </form>

      <div className="space-y-3 rounded-md border border-border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground">
            Registered Users ({total})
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
                <SelectItem value="agent">Operator</SelectItem>
                <SelectItem value="owner">Owner</SelectItem>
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
              {detail.isSuperAdmin || detail.accountRole === "owner" ? (
                <p className="text-xs text-muted-foreground">
                  This protected role cannot be changed here.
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
                      <SelectItem value="agent">Operator</SelectItem>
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
            {detail && !detail.isSuperAdmin && detail.accountRole !== "owner" ? (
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
