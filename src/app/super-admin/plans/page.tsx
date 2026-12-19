"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type Plan = {
  id: string;
  name: string;
  description: string;
  monthly_price: number;
  annual_price: number;
  trial_days: number;
  limits: Record<string, number>;
  features: Record<string, boolean>;
  is_active: boolean;
};

const EMPTY_LIMITS = {
  operators: 3,
  whatsapp_accounts: 1,
  contacts: 1000,
  monthly_messages: 2000,
  campaigns: 5,
  automations: 5,
  storage_mb: 500,
};

export default function SuperAdminPlansPage() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Plan | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: "",
    description: "",
    monthly_price: 0,
    annual_price: 0,
    trial_days: 14,
    limits: { ...EMPTY_LIMITS },
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/super-admin/plans", { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Failed to load plans");
        return;
      }
      setPlans(json.plans ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function openCreate() {
    setEditing(null);
    setForm({
      name: "",
      description: "",
      monthly_price: 0,
      annual_price: 0,
      trial_days: 14,
      limits: { ...EMPTY_LIMITS },
    });
    setOpen(true);
  }

  function openEdit(plan: Plan) {
    setEditing(plan);
    setForm({
      name: plan.name,
      description: plan.description ?? "",
      monthly_price: Number(plan.monthly_price) || 0,
      annual_price: Number(plan.annual_price) || 0,
      trial_days: plan.trial_days ?? 0,
      limits: { ...EMPTY_LIMITS, ...(plan.limits ?? {}) },
    });
    setOpen(true);
  }

  async function save() {
    setSaving(true);
    try {
      const payload = {
        name: form.name,
        description: form.description,
        monthly_price: form.monthly_price,
        annual_price: form.annual_price,
        trial_days: form.trial_days,
        limits: form.limits,
        features: editing?.features ?? {
          inbox: true,
          pipelines: true,
          broadcasts: true,
        },
      };
      const res = await fetch(
        editing ? `/api/super-admin/plans/${editing.id}` : "/api/super-admin/plans",
        {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Save failed");
        return;
      }
      toast.success(editing ? "Plan updated" : "Plan created");
      setOpen(false);
      void load();
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(plan: Plan) {
    const res = await fetch(`/api/super-admin/plans/${plan.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_active: !plan.is_active }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(json.error || "Update failed");
      return;
    }
    toast.success(plan.is_active ? "Plan deactivated" : "Plan activated");
    void load();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">
            Subscription Plans
          </h1>
          <p className="text-sm text-muted-foreground">
            Prices are administrative placeholders until a payment provider is connected.
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="mr-1 h-4 w-4" /> Create plan
        </Button>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading…
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {plans.map((plan) => (
            <Card key={plan.id}>
              <CardHeader className="flex flex-row items-start justify-between gap-2 space-y-0">
                <div>
                  <CardTitle className="text-lg">{plan.name}</CardTitle>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {plan.description || "No description"}
                  </p>
                </div>
                <Badge variant={plan.is_active ? "default" : "secondary"}>
                  {plan.is_active ? "Active" : "Inactive"}
                </Badge>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <p>
                  Monthly: <span className="font-medium">{plan.monthly_price}</span>
                  {" · "}
                  Annual: <span className="font-medium">{plan.annual_price}</span>
                </p>
                <p className="text-muted-foreground">
                  Trial {plan.trial_days} days
                </p>
                <ul className="grid grid-cols-2 gap-1 text-xs text-muted-foreground">
                  {Object.entries(plan.limits ?? {}).map(([k, v]) => (
                    <li key={k}>
                      {k}: {String(v)}
                    </li>
                  ))}
                </ul>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => openEdit(plan)}>
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void toggleActive(plan)}
                  >
                    {plan.is_active ? "Deactivate" : "Activate"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit plan" : "Create plan"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Name</Label>
              <Input
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label>Description</Label>
              <Textarea
                value={form.description}
                onChange={(e) =>
                  setForm((f) => ({ ...f, description: e.target.value }))
                }
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Monthly price</Label>
                <Input
                  type="number"
                  value={form.monthly_price}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      monthly_price: Number(e.target.value) || 0,
                    }))
                  }
                />
              </div>
              <div className="space-y-1">
                <Label>Annual price</Label>
                <Input
                  type="number"
                  value={form.annual_price}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      annual_price: Number(e.target.value) || 0,
                    }))
                  }
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Trial days</Label>
              <Input
                type="number"
                value={form.trial_days}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    trial_days: Number(e.target.value) || 0,
                  }))
                }
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              {Object.keys(EMPTY_LIMITS).map((key) => (
                <div key={key} className="space-y-1">
                  <Label className="text-xs">{key}</Label>
                  <Input
                    type="number"
                    value={form.limits[key as keyof typeof EMPTY_LIMITS]}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        limits: {
                          ...f.limits,
                          [key]: Number(e.target.value) || 0,
                        },
                      }))
                    }
                  />
                </div>
              ))}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button disabled={saving || !form.name.trim()} onClick={() => void save()}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
