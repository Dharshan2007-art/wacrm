"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

type SettingsMap = Record<string, Record<string, unknown>>;

export default function SuperAdminSettingsPage() {
  const [settings, setSettings] = useState<SettingsMap | null>(null);
  const [runtime, setRuntime] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);

  async function load() {
    try {
      const res = await fetch("/api/super-admin/settings", { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || "Failed to load settings");
        return;
      }
      setError(null);
      setSettings(json.settings);
      setRuntime(json.runtime);
    } catch {
      setError("Network error");
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function save(key: string, value: Record<string, unknown>) {
    setSaving(key);
    try {
      const res = await fetch("/api/super-admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key, value }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Save failed");
        return;
      }
      toast.success("Settings saved");
      void load();
    } finally {
      setSaving(null);
    }
  }

  if (error) {
    return (
      <div className="rounded-md border border-destructive/40 bg-destructive/10 p-4 text-sm">
        {error}
        <p className="mt-2 text-muted-foreground">
          If platform_settings is missing, apply migration 072 in the SQL Editor.
        </p>
      </div>
    );
  }

  if (!settings) {
    return (
      <div className="flex items-center gap-2 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading…
      </div>
    );
  }

  const general = settings.general ?? {};
  const registration = settings.registration ?? {};
  const subscription = settings.subscription ?? {};
  const usage = settings.usage ?? {};
  const notifications = settings.notifications ?? {};
  const maintenance = settings.maintenance ?? {};

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">Platform Settings</h1>
        <p className="text-sm text-muted-foreground">
          Persisted server-side. Secrets are never accepted through this form.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Runtime</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-1 text-sm sm:grid-cols-2">
          <p>Super Admin configured: {String(runtime?.superAdminConfigured)}</p>
          <p>Locale: {String(runtime?.locale)}</p>
          <p>Site URL set: {String(runtime?.siteUrlConfigured)}</p>
          <p>
            Meta secret set: {String(runtime?.whatsappPlatformSecretConfigured)}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">General</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-1">
            <Label>Platform name</Label>
            <Input
              value={String(general.platform_name ?? "")}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  general: { ...general, platform_name: e.target.value },
                })
              }
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>Default locale</Label>
              <Input
                value={String(general.default_locale ?? "en")}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    general: { ...general, default_locale: e.target.value },
                  })
                }
              />
            </div>
            <div className="space-y-1">
              <Label>Timezone</Label>
              <Input
                value={String(general.timezone ?? "UTC")}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    general: { ...general, timezone: e.target.value },
                  })
                }
              />
            </div>
          </div>
          <Button
            disabled={saving === "general"}
            onClick={() => void save("general", general)}
          >
            {saving === "general" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              "Save general"
            )}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Registration</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center justify-between">
            <Label>Registration enabled</Label>
            <Switch
              checked={Boolean(registration.enabled)}
              onCheckedChange={(v) =>
                setSettings({
                  ...settings,
                  registration: { ...registration, enabled: v },
                })
              }
            />
          </div>
          <div className="space-y-1">
            <Label>Default trial days</Label>
            <Input
              type="number"
              value={Number(registration.default_trial_days ?? 14)}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  registration: {
                    ...registration,
                    default_trial_days: Number(e.target.value) || 0,
                  },
                })
              }
            />
          </div>
          <Button
            disabled={saving === "registration"}
            onClick={() => void save("registration", registration)}
          >
            Save registration
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Subscription</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-1">
            <Label>Default billing cycle</Label>
            <Input
              value={String(subscription.default_billing_cycle ?? "monthly")}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  subscription: {
                    ...subscription,
                    default_billing_cycle: e.target.value,
                  },
                })
              }
            />
          </div>
          <div className="space-y-1">
            <Label>Grace period (days)</Label>
            <Input
              type="number"
              value={Number(subscription.grace_period_days ?? 3)}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  subscription: {
                    ...subscription,
                    grace_period_days: Number(e.target.value) || 0,
                  },
                })
              }
            />
          </div>
          <Button
            disabled={saving === "subscription"}
            onClick={() => void save("subscription", subscription)}
          >
            Save subscription
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Usage alerts</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-1">
            <Label>Alert threshold (%)</Label>
            <Input
              type="number"
              value={Number(usage.alert_threshold_percent ?? 80)}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  usage: {
                    ...usage,
                    alert_threshold_percent: Number(e.target.value) || 0,
                  },
                })
              }
            />
          </div>
          <Button
            disabled={saving === "usage"}
            onClick={() => void save("usage", usage)}
          >
            Save usage
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Notifications</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center justify-between">
            <Label>Announcements enabled</Label>
            <Switch
              checked={Boolean(notifications.announcements_enabled)}
              onCheckedChange={(v) =>
                setSettings({
                  ...settings,
                  notifications: {
                    ...notifications,
                    announcements_enabled: v,
                  },
                })
              }
            />
          </div>
          <p className="text-xs text-muted-foreground">
            Email delivery is not configured in this environment — announcement
            records can still be stored after migration 072.
          </p>
          <Button
            disabled={saving === "notifications"}
            onClick={() => void save("notifications", notifications)}
          >
            Save notifications
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Maintenance</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center justify-between">
            <Label>Maintenance mode</Label>
            <Switch
              checked={Boolean(maintenance.enabled)}
              onCheckedChange={(v) =>
                setSettings({
                  ...settings,
                  maintenance: { ...maintenance, enabled: v },
                })
              }
            />
          </div>
          <div className="space-y-1">
            <Label>Announcement</Label>
            <Textarea
              value={String(maintenance.message ?? "")}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  maintenance: { ...maintenance, message: e.target.value },
                })
              }
            />
          </div>
          <p className="text-xs text-muted-foreground">
            Super Admin routes remain accessible when maintenance is enabled.
          </p>
          <Button
            disabled={saving === "maintenance"}
            onClick={() => void save("maintenance", maintenance)}
          >
            Save maintenance
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
