# WACRM Super Admin (current)

## Navigation

PLATFORM: Overview · Businesses · Users  
REVENUE: Plans · Subscriptions  
OPERATIONS: Usage & Limits · MIS Reports  
SYSTEM: Audit Logs · Settings  

Removed from nav (APIs may remain): Billing · Analytics · Security · Health

## MIS Reports

Six tabs with shared Go filters; table is primary UI.

Export: `/api/super-admin/mis-reports/export?format=csv|xlsx` returns **all matching rows** (capped at 5,000).

## Migrations

| File | Notes |
|------|--------|
| 071 | Core SaaS — applied previously (manual). Do not re-run. |
| 072 | Ops layer — apply in SQL Editor if missing. |
| 073 | Performance indexes — optional; apply manually. |

## Payment

Out of scope. No payment gateway / capture / renewal automation.
