"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, Copy } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

/**
 * Shown when WACRM_SUPER_ADMIN_USER_ID is missing/invalid.
 * Reveals only the signed-in user's own Auth UID (never another user's).
 */
export function SuperAdminSetupNeeded({
  reason,
  authUserId,
}: {
  reason: "missing" | "invalid";
  authUserId: string;
}) {
  const [copied, setCopied] = useState(false);
  const line = `WACRM_SUPER_ADMIN_USER_ID=${authUserId}`;

  async function copyLine() {
    try {
      await navigator.clipboard.writeText(line);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-4 p-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">Super Admin is not configured</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <p className="text-muted-foreground">
            {reason === "invalid"
              ? "WACRM_SUPER_ADMIN_USER_ID is set but is not a valid Supabase Auth UUID."
              : "WACRM_SUPER_ADMIN_USER_ID is missing from the server environment (.env.local)."}{" "}
            Without it, /super-admin stays locked (fail closed).
          </p>

          <ol className="list-decimal space-y-2 pl-5">
            <li>
              Copy the line below (uses <strong>your</strong> signed-in Auth UID).
            </li>
            <li>
              Paste it into <code className="text-xs">.env.local</code> (server-only —
              never use a <code className="text-xs">NEXT_PUBLIC_</code> prefix).
            </li>
            <li>
              Restart the Next.js server (<code className="text-xs">npm run dev</code>).
            </li>
            <li>
              Open <code className="text-xs">/super-admin</code> again while signed in
              as this same user.
            </li>
          </ol>

          <div className="rounded-md border border-border bg-muted/40 p-3">
            <code className="block break-all text-xs">{line}</code>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="mt-2"
              onClick={() => void copyLine()}
            >
              {copied ? (
                <>
                  <Check className="mr-1 h-3.5 w-3.5" /> Copied
                </>
              ) : (
                <>
                  <Copy className="mr-1 h-3.5 w-3.5" /> Copy line
                </>
              )}
            </Button>
          </div>

          <p className="text-xs text-muted-foreground">
            You can also copy the User UID from Supabase → Authentication → Users.
            Only the person who can edit server env can enable Super Admin.
          </p>

          <Link
            href="/dashboard"
            className="inline-flex h-9 items-center justify-center rounded-md border border-border bg-background px-4 text-sm font-medium hover:bg-muted"
          >
            Back to CRM dashboard
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
