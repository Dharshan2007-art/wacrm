'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  AlertCircle,
  Briefcase,
  CheckCircle2,
  FileText,
  Inbox,
  MessageSquare,
  Plus,
  Radio,
  UserPlus,
} from 'lucide-react'
import { useFormatter, useTranslations } from 'next-intl'

import { Button, buttonVariants } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { formatCurrency } from '@/lib/currency'
import {
  bucketDate,
  compare,
  ratio,
  type DashboardOverview,
  type OverviewRange,
} from '@/lib/dashboard/overview'
import type { ActivityItem, ActivityKind } from '@/lib/dashboard/types'
import { cn } from '@/lib/utils'
import { Skeleton } from './skeleton'
import { useFormatDuration } from './use-format-duration'

const RANGE_OPTIONS: { value: OverviewRange; label: string }[] = [
  { value: 1, label: 'Today' },
  { value: 7, label: '7D' },
  { value: 30, label: '30D' },
]

const NEW_ITEMS = [
  { label: 'New Contact', href: '/contacts', icon: UserPlus },
  { label: 'New Broadcast', href: '/broadcasts/new', icon: Radio },
  { label: 'New Conversation', href: '/inbox', icon: MessageSquare },
] as const

export function DashboardHeader({
  range,
  onRangeChange,
}: {
  range: OverviewRange
  onRangeChange: (range: OverviewRange) => void
}) {
  const router = useRouter()
  const period =
    range === 1 ? 'Today' : range === 30 ? 'Last 30 days' : range === 90 ? 'Last 90 days' : 'Last 7 days'

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="page-title">Dashboard</h1>
        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
          {period}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border border-border bg-white p-0.5" role="group" aria-label="Date range">
          {RANGE_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={range === option.value}
              onClick={() => onRangeChange(option.value)}
              className={cn(
                'h-8 rounded-md px-3 text-xs font-medium',
                range === option.value
                  ? 'bg-emerald-800 text-white'
                  : 'text-slate-600 hover:bg-slate-50',
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger
            className={cn(buttonVariants(), 'h-8 bg-emerald-800 px-3 text-white hover:bg-emerald-900')}
          >
            <Plus className="size-4" />
            New
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {NEW_ITEMS.map((item) => {
              const Icon = item.icon
              return (
                <DropdownMenuItem key={item.href} onClick={() => router.push(item.href)}>
                  <Icon className="size-3.5" />
                  {item.label}
                </DropdownMenuItem>
              )
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  )
}

export function PerformanceStrip({ data }: { data: DashboardOverview | null }) {
  const format = useFormatter()
  const formatDuration = useFormatDuration()
  if (!data) {
    return <Skeleton className="h-28 w-full rounded-xl" />
  }

  const change = compare(data.kpis.newConversations, data.kpis.newConversationsPrevious)
  const resolution = ratio(data.kpis.resolved, data.kpis.newConversations)
  const resolvedShare = ratio(data.kpis.resolved, data.kpis.newConversations || data.kpis.resolved)
  const periodHint = data.days === 1 ? 'Today' : data.days === 30 ? 'Last 30 days' : 'This week'

  const metrics = [
    {
      label: 'New Conversations',
      value: format.number(data.kpis.newConversations),
      badge:
        change.percent == null
          ? null
          : `${change.percent > 0 ? '+' : ''}${change.percent}%`,
      helper: null as string | null,
    },
    {
      label: 'Avg. First Reply',
      value: data.replies.medianHuman == null ? '—' : formatDuration(data.replies.medianHuman),
      badge: null,
      helper: `Target < ${data.replyTargetMinutes}m`,
    },
    {
      label: 'Resolved',
      value: format.number(data.kpis.resolved),
      badge: null,
      helper: resolvedShare == null ? '0%' : format.number(resolvedShare, { style: 'percent', maximumFractionDigits: 0 }),
    },
    {
      label: 'Resolution Rate',
      value: resolution == null ? '—' : format.number(resolution, { style: 'percent', maximumFractionDigits: 0 }),
      badge: null,
      helper: periodHint,
    },
  ]

  return (
    <div className="rounded-xl border bg-white">
      <div className="grid grid-cols-2 divide-x divide-y sm:grid-cols-4 sm:divide-y-0">
        {metrics.map((metric) => (
          <div key={metric.label} className="px-4 py-4">
            <p className="text-xs font-medium text-slate-500">{metric.label}</p>
            <div className="mt-2 flex items-center gap-2">
              <p className="text-2xl font-semibold tabular-nums text-foreground">{metric.value}</p>
              {metric.badge ? (
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                  {metric.badge}
                </span>
              ) : null}
            </div>
            {metric.helper ? (
              <p className="mt-1 text-xs text-slate-500">{metric.helper}</p>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  )
}

export function MessageActivityCard({ data }: { data: DashboardOverview | null }) {
  const format = useFormatter()
  const t = useTranslations('Dashboard.overview.volume')
  if (!data) return <Skeleton className="h-80 w-full rounded-xl" />

  const series = data.volume.series
  const incoming = series.reduce((sum, point) => sum + point.incoming, 0)
  const outgoing = series.reduce((sum, point) => sum + point.outgoing, 0)
  const byHour = data.unit === 'hour'
  const chartData = series.map((point) => {
    const date = bucketDate(point.t)
    return {
      label: byHour
        ? format.dateTime(date, { hour: 'numeric' })
        : format.dateTime(date, data.days <= 7 ? { weekday: 'long' } : { day: 'numeric', month: 'short' }),
      incoming: point.incoming,
      outgoing: point.outgoing,
    }
  })
  const empty = incoming === 0 && outgoing === 0

  return (
    <div className="rounded-xl border bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-foreground">Message Activity</h2>
        <div className="flex items-center gap-4 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-emerald-500" />
            {incoming} Incoming
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-slate-400" />
            {outgoing} Outgoing
          </span>
        </div>
      </div>
      {empty ? (
        <p className="mt-10 text-center text-sm text-muted-foreground">{t('empty')}</p>
      ) : (
        <div className="mt-4 h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} width={32} />
              <Tooltip />
              <Bar dataKey="outgoing" name="Outgoing" fill="#94a3b8" radius={[4, 4, 0, 0]} barSize={14} />
              <Area
                type="monotone"
                dataKey="incoming"
                name="Incoming"
                stroke="#059669"
                fill="#d1fae5"
                strokeWidth={2}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  )
}

const KIND_ICON: Record<ActivityKind, typeof MessageSquare> = {
  message: MessageSquare,
  contact: UserPlus,
  deal: Briefcase,
  broadcast: Radio,
  automation: CheckCircle2,
}

export function RecentActivityCard({
  items,
  loading,
  error,
}: {
  items: ActivityItem[] | null
  loading: boolean
  error: boolean
}) {
  const visible = items?.slice(0, 6) ?? []
  return (
    <div className="rounded-xl border bg-white">
      <div className="flex items-center justify-between px-5 py-4">
        <h2 className="text-sm font-semibold text-foreground">Recent Activity</h2>
        <Link href="/inbox" className="text-xs font-medium text-emerald-800 hover:text-emerald-900">
          View all →
        </Link>
      </div>
      {loading ? (
        <div className="space-y-2 px-5 pb-5">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : error ? (
        <p className="px-5 pb-5 text-sm text-red-700">Could not load recent activity.</p>
      ) : visible.length === 0 ? (
        <p className="px-5 pb-5 text-sm text-muted-foreground">No recent activity yet.</p>
      ) : (
        <ul className="divide-y divide-border">
          {visible.map((item) => {
            const Icon = KIND_ICON[item.kind] ?? Inbox
            const row = (
              <div className="flex items-center gap-3 px-5 py-3">
                <span className="flex size-8 items-center justify-center rounded-full bg-slate-100 text-slate-600">
                  <Icon className="size-3.5" />
                </span>
                <span className="min-w-0 flex-1 truncate text-sm text-foreground">{item.text}</span>
                <span className="shrink-0 text-xs text-slate-500">{relativeTime(item.at)}</span>
              </div>
            )
            return (
              <li key={item.id}>
                {item.href ? <Link href={item.href}>{row}</Link> : row}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

export function WhatsAppStatusCard({ connected }: { connected: boolean | null }) {
  if (connected == null) return <Skeleton className="h-40 w-full rounded-xl" />
  if (connected) {
    return (
      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5">
        <p className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-800">
          <span className="size-2 rounded-full bg-emerald-600" />
          WhatsApp Connected
        </p>
        <p className="mt-2 text-sm text-emerald-800/80">
          Your WABA number is connected and ready for live messaging.
        </p>
      </div>
    )
  }
  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-5">
      <p className="inline-flex items-center gap-2 text-sm font-semibold text-amber-900">
        <span className="size-2 rounded-full bg-amber-500" />
        WhatsApp Disconnected
      </p>
      <p className="mt-2 text-sm text-amber-900/80">
        Connect your WABA number to unlock live messaging.
      </p>
      <Link
        href="/settings?tab=whatsapp"
        className={cn(buttonVariants(), 'mt-4 h-10 w-full bg-emerald-800 text-white hover:bg-emerald-900')}
      >
        Connect WhatsApp
      </Link>
    </div>
  )
}

export function InboxQueueCard({ data }: { data: DashboardOverview | null }) {
  if (!data) return <Skeleton className="h-56 w-full rounded-xl" />
  const rows = [
    { label: 'Waiting for reply', count: data.attention.waiting, href: '/inbox?filter=waiting', warn: false },
    { label: 'Unassigned', count: data.attention.unassigned, href: '/inbox?filter=unassigned', warn: data.attention.unassigned > 0 },
    { label: 'Expiring soon', count: data.attention.windowsClosing, href: '/inbox?filter=expiring', warn: false },
    { label: 'Failed messages', count: data.attention.failed, href: '/inbox?filter=failed', warn: data.attention.failed > 0 },
  ]
  return (
    <div className="rounded-xl border bg-white p-5">
      <h2 className="text-sm font-semibold text-foreground">Inbox Queue</h2>
      <div className="mt-3 divide-y divide-border">
        {rows.map((row) => (
          <Link
            key={row.label}
            href={row.href}
            className="flex items-center justify-between py-2.5 text-sm hover:text-emerald-800"
          >
            <span>{row.label}</span>
            <span
              className={cn(
                'rounded-full px-2 py-0.5 text-xs font-medium tabular-nums',
                row.warn ? 'bg-amber-50 text-amber-800' : 'bg-slate-100 text-slate-600',
              )}
            >
              {row.count}
            </span>
          </Link>
        ))}
      </div>
      <div className="mt-2 text-right">
        <Link href="/inbox" className="text-xs font-medium text-emerald-800 hover:text-emerald-900">
          Go to Inbox →
        </Link>
      </div>
    </div>
  )
}

export function QuickOverviewCard({
  data,
  currency,
  broadcastCount,
  broadcastError,
}: {
  data: DashboardOverview | null
  currency: string
  broadcastCount: number | null
  broadcastError: boolean
}) {
  if (!data || (broadcastCount == null && !broadcastError)) {
    return <Skeleton className="h-44 w-full rounded-xl" />
  }
  const deals = data.pipeline.stages.reduce((sum, stage) => sum + stage.dealCount, 0)
  const value = data.pipeline.stages.reduce((sum, stage) => sum + stage.totalValue, 0)
  const rows = [
    {
      label: 'Deals',
      value: `${deals} deal${deals === 1 ? '' : 's'} (${formatCurrency(value, currency)})`,
      href: '/contacts',
      icon: Briefcase,
    },
    {
      label: 'Broadcasts',
      value: broadcastError || broadcastCount == null
        ? 'Count unavailable'
        : `${broadcastCount} campaign${broadcastCount === 1 ? '' : 's'}`,
      href: '/broadcasts',
      icon: Radio,
    },
    {
      label: 'Templates',
      value: `${data.campaigns.templatesApproved} approved`,
      href: '/settings?tab=templates',
      icon: FileText,
    },
  ]
  return (
    <div className="rounded-xl border bg-white p-5">
      <h2 className="text-sm font-semibold text-foreground">Quick Overview</h2>
      <div className="mt-3 divide-y divide-border">
        {rows.map((row) => {
          const Icon = row.icon
          return (
            <Link key={row.label} href={row.href} className="flex items-center gap-3 py-2.5 text-sm hover:text-emerald-800">
              <Icon className="size-4 text-slate-500" />
              <span className="flex-1">{row.label}</span>
              <span className="text-xs text-slate-500">{row.value}</span>
            </Link>
          )
        })}
      </div>
    </div>
  )
}

export function DashboardError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border py-16 text-center">
      <AlertCircle className="size-5 text-red-600" />
      <p className="text-sm text-muted-foreground">Could not load dashboard analytics.</p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        Retry
      </Button>
    </div>
  )
}

function relativeTime(iso: string): string {
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return ''
  const diffSec = Math.round((Date.now() - then) / 1000)
  if (diffSec < 60) return 'just now'
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`
  return `${Math.floor(diffSec / 86400)}d ago`
}
