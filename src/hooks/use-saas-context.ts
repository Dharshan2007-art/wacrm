"use client";

import { useCallback, useEffect, useState } from "react";

import type { PermissionKey } from "@/lib/saas/permissions";
import type { SaasRole } from "@/lib/saas/roles";

export type SaasClientContext = {
  userId: string;
  accountId: string;
  accountRole: string;
  saasRole: SaasRole;
  isSuperAdmin: boolean;
  permissions: PermissionKey[];
  accountStatus: string;
  memberActive: boolean;
};

/**
 * Client SaaS context (role + effective permissions).
 * Authorization still enforced server-side — this only drives UI.
 */
export function useSaasContext() {
  const [ctx, setCtx] = useState<SaasClientContext | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/me/context", { cache: "no-store" });
      if (!res.ok) {
        setCtx(null);
        return;
      }
      const json = (await res.json()) as SaasClientContext;
      setCtx(json);
    } catch {
      setCtx(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const can = useCallback(
    (permission: PermissionKey) => {
      if (!ctx) return false;
      if (ctx.isSuperAdmin) return true;
      if (ctx.saasRole === "admin") return true;
      return ctx.permissions.includes(permission);
    },
    [ctx],
  );

  return { ctx, loading, can, refresh };
}
