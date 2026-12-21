"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  Activity,
  Building2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  CreditCard,
  FileBarChart2,
  Gauge,
  LayoutDashboard,
  Menu,
  Settings,
  ShieldCheck,
  UserPlus,
  X,
} from "lucide-react";

import { ModeToggle } from "@/components/layout/mode-toggle";
import { useLocalFlag } from "@/hooks/use-local-flag";
import { cn } from "@/lib/utils";

type NavItem = {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  exact?: boolean;
};

type NavGroup = { label: string; items: NavItem[] };

const NAV_GROUPS: NavGroup[] = [
  {
    label: "Platform",
    items: [
      { href: "/super-admin", label: "Overview", icon: LayoutDashboard, exact: true },
      { href: "/super-admin/businesses", label: "Businesses", icon: Building2 },
      { href: "/super-admin/users", label: "Add New User", icon: UserPlus },
      { href: "/super-admin/permissions", label: "Permission & Policy", icon: ShieldCheck },
    ],
  },
  {
    label: "Revenue",
    items: [
      { href: "/super-admin/plans", label: "Plans", icon: CreditCard },
      { href: "/super-admin/subscriptions", label: "Subscriptions", icon: ClipboardList },
    ],
  },
  {
    label: "Operations",
    items: [
      { href: "/super-admin/usage", label: "Usage & Limits", icon: Gauge },
      { href: "/super-admin/mis-reports", label: "MIS Reports", icon: FileBarChart2 },
    ],
  },
  {
    label: "System",
    items: [
      { href: "/super-admin/audit-logs", label: "Audit Logs", icon: Activity },
      { href: "/super-admin/settings", label: "Settings", icon: Settings },
    ],
  },
];

const COLLAPSED_KEY = "wacrm.sa.sidebar.collapsed";

export function SuperAdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useLocalFlag(COLLAPSED_KEY);

  const toggleCollapsed = () => {
    setCollapsed(!collapsed);
  };

  const nav = (
    <nav className="flex flex-1 flex-col gap-3 overflow-y-auto p-2">
      {NAV_GROUPS.map((group) => (
        <div key={group.label}>
          <p
            className={cn(
              "mb-1 px-2 text-[10px] font-semibold uppercase tracking-[0.1em] text-sidebar-foreground/60",
              collapsed && "lg:hidden",
            )}
          >
            {group.label}
          </p>
          <div className="flex flex-col gap-0.5">
            {group.items.map((item) => {
              const active = item.exact
                ? pathname === item.href
                : pathname === item.href || pathname.startsWith(`${item.href}/`);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  title={collapsed ? item.label : undefined}
                  className={cn(
                    "flex items-center gap-2 rounded-md px-2.5 py-1.5 text-[13px] transition-colors",
                    collapsed && "lg:justify-center lg:px-0",
                    active
                      ? "bg-primary font-medium text-primary-foreground"
                      : "text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className={cn(collapsed && "lg:hidden")}>{item.label}</span>
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      {mobileOpen ? (
        <button
          type="button"
          aria-label="Close menu"
          className="fixed inset-0 z-30 bg-foreground/20 lg:hidden print:hidden"
          onClick={() => setMobileOpen(false)}
        />
      ) : null}

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex h-full w-60 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground print:hidden",
          "transition-[transform,width] duration-200 ease-out lg:static",
          mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0",
          collapsed ? "lg:w-[var(--sidebar-collapsed-width)]" : "lg:w-[var(--sidebar-width)]",
        )}
      >
        <div
          className={cn(
            "flex h-14 shrink-0 items-center justify-between gap-2 border-b border-sidebar-border px-3",
            collapsed && "lg:justify-center lg:px-2",
          )}
        >
          <Link href="/super-admin" className="flex min-w-0 items-center gap-2">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary text-sm font-semibold text-primary-foreground">
              WA
            </span>
            <span className={cn("min-w-0", collapsed && "lg:hidden")}>
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-sidebar-foreground/60">
                WACRM
              </p>
              <p className="truncate text-sm font-semibold tracking-tight text-sidebar-foreground">Super Admin</p>
            </span>
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close menu"
            className="flex h-8 w-8 items-center justify-center rounded-md text-sidebar-foreground/75 hover:bg-sidebar-accent lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="hidden h-8 w-8 items-center justify-center rounded-md text-sidebar-foreground/75 hover:bg-sidebar-accent lg:flex"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>
        {nav}
        <div className="border-t border-sidebar-border p-2">
          <div className={cn("mb-2 flex items-center", collapsed ? "justify-center" : "justify-between")}>
            <ModeToggle className="h-8 w-8 text-sidebar-foreground/80 hover:bg-sidebar-accent" />
          </div>
          <Link
            href="/dashboard"
            className={cn(
              "block rounded-md px-2 py-1.5 text-xs text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
              collapsed && "lg:px-0 lg:text-center",
            )}
          >
            {collapsed ? "←" : "← CRM dashboard"}
          </Link>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 items-center gap-2 border-b border-border bg-card px-3 lg:hidden print:hidden">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open menu"
            className="flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-muted"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="text-sm font-semibold">Super Admin</span>
        </header>
        <main className="flex-1 p-4 md:p-5 lg:p-6">{children}</main>
      </div>
    </div>
  );
}
