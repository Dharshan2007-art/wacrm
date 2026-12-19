"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type Event = {
  id: string;
  event_type: string;
  severity: string;
  actor_user_id: string | null;
  path: string | null;
  created_at: string;
};

export default function SuperAdminSecurityPage() {
  const [events, setEvents] = useState<Event[]>([]);
  const [eventType, setEventType] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [pendingMigration, setPendingMigration] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: "30",
      });
      if (eventType.trim()) params.set("eventType", eventType.trim());
      const res = await fetch(`/api/super-admin/security-events?${params}`, {
        cache: "no-store",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || "Failed to load security events");
        return;
      }
      setEvents(json.events ?? []);
      setTotal(json.total ?? 0);
      setPendingMigration(json.pendingMigration ?? null);
    } finally {
      setLoading(false);
    }
  }, [eventType, page]);

  useEffect(() => {
    void load();
  }, [load]);

  const pageCount = Math.max(1, Math.ceil(total / 30));

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">Security Events</h2>
        <p className="text-sm text-muted-foreground">
          Failed Super Admin authorization and other security signals. Secrets are never stored.
        </p>
      </div>

      {pendingMigration && (
        <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          Apply migration <code>{pendingMigration}</code> in the Supabase SQL Editor to
          enable this store.
        </div>
      )}

      <Input
        className="max-w-sm"
        placeholder="Filter event type"
        value={eventType}
        onChange={(e) => {
          setPage(1);
          setEventType(e.target.value);
        }}
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{total} events</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center gap-2 text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading…
            </div>
          ) : events.length === 0 ? (
            <p className="text-sm text-muted-foreground">No security events yet.</p>
          ) : (
            <ul className="divide-y">
              {events.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{e.event_type}</span>
                      <Badge variant="outline">{e.severity}</Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      actor {e.actor_user_id ?? "—"} · {e.path ?? "—"}
                    </p>
                  </div>
                  <span className="text-muted-foreground">
                    {new Date(e.created_at).toLocaleString()}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {pageCount > 1 && (
            <div className="mt-4 flex justify-between text-sm">
              <Button
                size="sm"
                variant="outline"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </Button>
              <span>
                Page {page}/{pageCount}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={page >= pageCount}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
