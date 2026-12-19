import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { createClient } from "@/lib/supabase/server";
import {
  getSuperAdminConfig,
  isSuperAdminUserId,
} from "@/lib/saas/super-admin";
import { SuperAdminSetupNeeded } from "@/components/super-admin/setup-needed";
import { SuperAdminShell } from "@/components/super-admin/shell";

export const metadata: Metadata = {
  robots: { index: false, follow: false, nocache: true },
  title: "Super Admin · WACRM",
};

export default async function SuperAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login?next=/super-admin");
  }

  const config = getSuperAdminConfig();
  if (!config.configured) {
    // Do not bounce to /dashboard — that looked like a role denial when
    // the real problem was a missing server env var.
    return (
      <SuperAdminSetupNeeded reason={config.reason} authUserId={user.id} />
    );
  }

  if (!isSuperAdminUserId(user.id)) {
    redirect("/dashboard");
  }

  return <SuperAdminShell>{children}</SuperAdminShell>;
}
