"use client";

import { useEffect, useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type Check = {
  id: string;
  label: string;
  status: string;
  detail: string;
};

type Health = {
  overall: string;
  checkedAt: string;
  version: string;
  checks: Check[];
  maintenance: Record<string, unknown>;
};

const STATUS_VARIANT: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  healthy: "default",
  degraded: "secondary",
  unavailable: "destructive",
  not_configured: "outline",
  unknown: "outline",
};

export default function SuperAdminHealthPage() {
  const [data, setData] = useState<Health | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const res = await fetch("/api/super-admin/health", { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || "Health check failed");
        return;
      }
      setError(null);
      setData(json as Health);
    } catch {
      setError("Network error");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">System Health</h2>
          <p className="text-sm text-muted-foreground">
            Live probes only — statuses are never fabricated.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
          {loading ? (
            <Loader2 className="mr-1 h-4 w-4 animate-spin" />
          ) : (
            <RefreshCw className="mr-1 h-4 w-4" />
          )}
          Re-check
        </Button>
      </div>

      {error && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
          {error}
        </div>
      )}

      {data && (
        <>
          <Card>
            <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-6">
              <div>
                <p className="text-sm text-muted-foreground">Overall</p>
                <div className="mt-1 flex items-center gap-2">
                  <Badge variant={STATUS_VARIANT[data.overall] ?? "outline"}>
                    {data.overall}
                  </Badge>
                  <span className="text-sm">v{data.version}</span>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                Checked {new Date(data.checkedAt).toLocaleString()}
              </p>
            </CardContent>
          </Card>

          <div className="grid gap-3 md:grid-cols-2">
            {data.checks.map((c) => (
              <Card key={c.id}>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-base">{c.label}</CardTitle>
                  <Badge variant={STATUS_VARIANT[c.status] ?? "outline"}>
                    {c.status}
                  </Badge>
                </CardHeader>
                <CardContent className="text-sm text-muted-foreground">
                  {c.detail}
                </CardContent>
              </Card>
            ))}
          </div>

          {Boolean(data.maintenance?.enabled) && (
            <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
              Maintenance mode is enabled: {String(data.maintenance.message || "")}
            </div>
          )}
        </>
      )}
    </div>
  );
}
