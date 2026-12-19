"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type BillingPayload = {
  provider: { name: string; status: string; note: string };
  invoices: Array<{
    id: string;
    status: string;
    currency: string;
    amount_due: number;
    amount_paid: number;
    created_at: string;
    accounts: { name: string } | { name: string }[] | null;
  }>;
  events: Array<{
    id: string;
    event_type: string;
    provider: string;
    created_at: string;
  }>;
  total: number;
};

function accountName(
  value: { name: string } | { name: string }[] | null | undefined,
): string {
  if (!value) return "—";
  if (Array.isArray(value)) return value[0]?.name ?? "—";
  return value.name;
}

export default function SuperAdminBillingPage() {
  const [data, setData] = useState<BillingPayload | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/super-admin/billing", { cache: "no-store" });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          toast.error(json.error || "Failed to load billing");
          return;
        }
        if (!cancelled) setData(json as BillingPayload);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading…
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">Billing & Invoices</h2>
        <p className="text-sm text-muted-foreground">
          Provider-independent billing foundation. No fake payments are created.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Payment provider</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p>
            Status:{" "}
            <Badge variant="secondary">{data?.provider.status ?? "not_configured"}</Badge>
          </p>
          <p>Provider: {String(data?.provider.name ?? "none")}</p>
          <p className="text-muted-foreground">{data?.provider.note}</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Invoices ({data?.total ?? 0})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {!data?.invoices.length ? (
            <p className="text-sm text-muted-foreground">
              No invoices yet. Rows appear after a payment provider is connected
              and real invoice events are recorded. Apply migration 072 if this
              table is missing.
            </p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="py-2">Business</th>
                  <th className="py-2">Status</th>
                  <th className="py-2">Due</th>
                  <th className="py-2">Paid</th>
                  <th className="py-2">Created</th>
                </tr>
              </thead>
              <tbody>
                {data.invoices.map((inv) => (
                  <tr key={inv.id} className="border-b border-border/60">
                    <td className="py-2">{accountName(inv.accounts)}</td>
                    <td className="py-2">{inv.status}</td>
                    <td className="py-2 tabular-nums">
                      {inv.amount_due} {inv.currency}
                    </td>
                    <td className="py-2 tabular-nums">{inv.amount_paid}</td>
                    <td className="py-2 text-muted-foreground">
                      {new Date(inv.created_at).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
