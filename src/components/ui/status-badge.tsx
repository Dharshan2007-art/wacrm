import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

const TONE = {
  success:
    "border-status-good/20 bg-status-good/10 text-status-good",
  warning:
    "border-status-warning/25 bg-status-warning/10 text-status-warning",
  danger:
    "border-status-critical/25 bg-status-critical/10 text-status-critical",
  info: "border-primary/20 bg-primary/10 text-primary",
  neutral: "border-border bg-muted text-muted-foreground",
} as const;

export type StatusTone = keyof typeof TONE;

export function StatusBadge({
  children,
  tone = "neutral",
  className,
}: {
  children: ReactNode;
  tone?: StatusTone;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize",
        TONE[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
