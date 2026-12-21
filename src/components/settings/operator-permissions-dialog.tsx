"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  permissionsByCategory,
  type PermissionKey,
} from "@/lib/saas/permissions";

const CATEGORY_LABELS: Record<string, string> = {
  contacts: "Contacts",
  conversations: "Conversations",
  messages: "Messages",
  deals: "Deals",
  campaigns: "Broadcasts",
  automations: "Automations",
  flows: "Flows",
  ai: "AI Agents",
  templates: "Templates",
  reports: "Reports",
  settings: "Settings",
  team: "Team",
};

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
  memberName: string;
  onSaved?: () => void;
}

export function OperatorPermissionsDialog({
  open,
  onOpenChange,
  userId,
  memberName,
  onSaved,
}: Props) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editable, setEditable] = useState(true);
  const [selected, setSelected] = useState<Set<PermissionKey>>(new Set());
  const groups = useMemo(() => permissionsByCategory(), []);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/account/members/${userId}/permissions`,
          { cache: "no-store" },
        );
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          toast.error(json.error || "Failed to load permissions");
          return;
        }
        if (cancelled) return;
        setEditable(json.editable !== false);
        setSelected(new Set(json.permissions as PermissionKey[]));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, userId]);

  function toggle(key: PermissionKey) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  async function save() {
    setSaving(true);
    try {
      const res = await fetch(`/api/account/members/${userId}/permissions`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ permissions: [...selected] }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Failed to save permissions");
        return;
      }
      toast.success("Permissions updated");
      onOpenChange(false);
      onSaved?.();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Operator permissions</DialogTitle>
          <DialogDescription>
            Configure what {memberName || "this operator"} can access. Admins
            always have full access within the business.
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="flex items-center gap-2 py-6 text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading…
          </div>
        ) : !editable ? (
          <p className="text-sm text-muted-foreground">
            This member is a business Admin and cannot have restricted
            permissions.
          </p>
        ) : (
          <div className="space-y-4">
            {Object.entries(groups).map(([category, defs]) => (
              <div key={category} className="space-y-2">
                <h4 className="text-sm font-medium">
                  {CATEGORY_LABELS[category] ?? category}
                </h4>
                <div className="space-y-2 rounded-md border border-border p-3">
                  {defs.map((def) => (
                    <label
                      key={def.key}
                      className="flex cursor-pointer items-start gap-2"
                    >
                      <Checkbox
                        checked={selected.has(def.key)}
                        onCheckedChange={() => toggle(def.key)}
                        className="mt-0.5"
                      />
                      <span>
                        <span className="block text-sm font-medium">
                          {def.name}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {def.description}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          {editable && (
            <Button disabled={saving || loading} onClick={() => void save()}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
