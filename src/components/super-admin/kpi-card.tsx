import Link from "next/link";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export function KpiCard({
  label,
  value,
  href,
  hint,
  className,
}: {
  label: string;
  value: string | number;
  href?: string;
  hint?: string | null;
  className?: string;
}) {
  const inner = (
    <Card className={cn(href && "transition-colors hover:border-primary/40", className)}>
      <CardHeader className="p-3 pb-1">
        <CardTitle className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
          {label}
        </CardTitle>
      </CardHeader>
      <CardContent className="p-3 pt-0">
        <p className="text-2xl font-semibold tabular-nums tracking-tight">{value}</p>
        {hint ? (
          <p className="mt-1 text-[11px] text-muted-foreground">{hint}</p>
        ) : null}
      </CardContent>
    </Card>
  );
  return href ? <Link href={href}>{inner}</Link> : inner;
}
