import type { ReactNode } from "react";

export function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-md space-y-4">
        <div className="text-center">
          <p className="text-xl font-semibold tracking-tight text-foreground">WA</p>
          <p className="text-xs text-muted-foreground">WACRM</p>
        </div>
        {children}
      </div>
    </div>
  );
}
