"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

import { FeaturePermissionsMatrix } from "@/components/super-admin/feature-permissions-matrix";
import { PolicySummaryTable } from "@/components/super-admin/policy-summary-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { PermissionKey } from "@/lib/saas/permissions";

type BusinessOption = { id: string; name: string; status?: string };
type UserOption = {
  userId: string;
  fullName: string | null;
  email: string | null;
  accountId: string | null;
  accountRole: string;
  isSuperAdmin: boolean;
};

export default function SuperAdminPermissionsPage() {
  const [businesses, setBusinesses] = useState<BusinessOption[]>([]);
  const [businessSearch, setBusinessSearch] = useState("");
  const [selectedAccountId, setSelectedAccountId] = useState("");

  const [users, setUsers] = useState<UserOption[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState("");

  const [policyStatus, setPolicyStatus] = useState<"active" | "inactive">("active");
  const [selectedPerms, setSelectedPerms] = useState<PermissionKey[]>([
    "dashboard.view",
    "contacts.view",
    "conversations.view",
  ]);
  const [saving, setSaving] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    void fetch("/api/super-admin/businesses?pageSize=200", { cache: "no-store" })
      .then((r) => r.json())
      .then((json) => {
        if (Array.isArray(json.businesses)) {
          setBusinesses(json.businesses);
          setSelectedAccountId((prev) => prev || json.businesses[0]?.id || "");
        }
      })
      .catch(() => undefined);
  }, []);

  const loadBusinessUsers = useCallback(async (accountId: string) => {
    if (!accountId) {
      setUsers([]);
      setSelectedUserId("");
      return;
    }
    setLoadingUsers(true);
    try {
      const res = await fetch(
        `/api/super-admin/users?accountId=${encodeURIComponent(accountId)}&pageSize=200`,
        { cache: "no-store" },
      );
      const json = await res.json().catch(() => ({}));
      const list = ((json.users ?? []) as UserOption[]).filter((u) => !u.isSuperAdmin);
      setUsers(list);
      setSelectedUserId(list[0]?.userId ?? "");
    } finally {
      setLoadingUsers(false);
    }
  }, []);

  useEffect(() => {
    void loadBusinessUsers(selectedAccountId);
  }, [selectedAccountId, loadBusinessUsers]);

  // Load existing saved permissions when the target user changes
  useEffect(() => {
    if (!selectedUserId) return;
    let cancelled = false;
    fetch(`/api/super-admin/users/${selectedUserId}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((json) => {
        if (!cancelled && Array.isArray(json.permissions) && json.permissions.length > 0) {
          setSelectedPerms(json.permissions as PermissionKey[]);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [selectedUserId]);

  const filteredBusinesses = useMemo(() => {
    const q = businessSearch.trim().toLowerCase();
    if (!q) return businesses;
    return businesses.filter((b) => b.name.toLowerCase().includes(q));
  }, [businesses, businessSearch]);

  const selectedUser = useMemo(
    () => users.find((u) => u.userId === selectedUserId) ?? null,
    [users, selectedUserId],
  );

  async function handleSavePolicy(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedAccountId || !selectedUserId) {
      toast.error("Select a business and a user to assign this permission policy");
      return;
    }
    if (selectedPerms.length === 0) {
      toast.error("Select at least one feature permission");
      return;
    }

    const role =
      selectedUser?.accountRole === "admin" || selectedUser?.accountRole === "owner"
        ? "admin"
        : "operator";

    setSaving(true);
    try {
      const res = await fetch("/api/super-admin/policies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountId: selectedAccountId,
          userId: selectedUserId,
          role,
          permissions: selectedPerms,
          status: policyStatus,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Failed to save permission policy");
        return;
      }
      toast.success("Permission policy saved");
      setRefreshTick((n) => n + 1);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="border-b border-border pb-4">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Permission &amp; Policy
        </h1>
        <p className="text-xs text-muted-foreground">
          Configure granular feature permissions for business Admins and Operators, and manage saved policies enforced on the backend.
        </p>
      </div>

      <form onSubmit={handleSavePolicy} className="space-y-5">
        <div className="rounded-md border border-border bg-card p-5">
          <div className="mb-4 flex items-center gap-2 border-b border-border pb-3">
            <ShieldCheck className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-semibold text-foreground">
              Assign Permission Policy
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">
                Business / Tenant <span className="text-destructive">*</span>
              </Label>
              <Input
                value={businessSearch}
                onChange={(e) => setBusinessSearch(e.target.value)}
                placeholder="Search businesses..."
                className="h-8 text-xs"
              />
              <Select
                value={selectedAccountId}
                onValueChange={(v) => v && setSelectedAccountId(v)}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Select business" />
                </SelectTrigger>
                <SelectContent>
                  {filteredBusinesses.map((b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {b.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium">
                Target User <span className="text-destructive">*</span>
              </Label>
              <Select
                value={selectedUserId}
                onValueChange={(v) => v && setSelectedUserId(v)}
                disabled={loadingUsers || users.length === 0}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue
                    placeholder={
                      loadingUsers
                        ? "Loading users..."
                        : users.length === 0
                          ? "No users in business"
                          : "Select user"
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {users.map((u) => (
                    <SelectItem key={u.userId} value={u.userId}>
                      {u.fullName || u.email} (
                      {u.accountRole === "admin" || u.accountRole === "owner"
                        ? "Admin"
                        : "Operator"}
                      )
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Policy Status</Label>
              <Select
                value={policyStatus}
                onValueChange={(v) =>
                  v && setPolicyStatus(v as "active" | "inactive")
                }
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="inactive">Inactive</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>

        <FeaturePermissionsMatrix
          selected={selectedPerms}
          onChange={setSelectedPerms}
        />

        <div className="flex justify-end rounded-md border border-border bg-card px-4 py-3">
          <Button
            type="submit"
            disabled={saving || !selectedUserId || selectedPerms.length === 0}
            className="rounded-md"
          >
            {saving ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
            Save Policy
          </Button>
        </div>
      </form>

      <PolicySummaryTable
        refreshTrigger={refreshTick}
        selectedCount={selectedPerms.length}
      />
    </div>
  );
}
