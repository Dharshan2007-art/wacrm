'use client'

import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'

import { createClient } from '@/lib/supabase/client'
import { useAuth } from '@/hooks/use-auth'
import { useRealtime } from '@/hooks/use-realtime'
import { loadActivity } from '@/lib/dashboard/queries'
import type { ActivityItem } from '@/lib/dashboard/types'
import {
  browserTimeZone,
  loadOverview,
  parseOverviewRange,
  type DashboardOverview,
  type OverviewRange,
} from '@/lib/dashboard/overview'
import {
  DashboardError,
  DashboardHeader,
  InboxQueueCard,
  MessageActivityCard,
  PerformanceStrip,
  QuickOverviewCard,
  RecentActivityCard,
  WhatsAppStatusCard,
} from '@/components/dashboard/redesign-panels'

const POLL_MS = 60_000
const REALTIME_DEBOUNCE_MS = 2_000

export default function DashboardPage() {
  return (
    <Suspense fallback={null}>
      <DashboardPageInner />
    </Suspense>
  )
}

function DashboardPageInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const range = parseOverviewRange(searchParams.get('range'))
  const { defaultCurrency, accountId } = useAuth()

  const [overview, setOverview] = useState<DashboardOverview | null>(null)
  const [failed, setFailed] = useState(false)
  const [activity, setActivity] = useState<ActivityItem[] | null>(null)
  const [activityLoading, setActivityLoading] = useState(true)
  const [activityError, setActivityError] = useState(false)
  const [broadcastCount, setBroadcastCount] = useState<number | null>(null)
  const [broadcastError, setBroadcastError] = useState(false)
  const requestRef = useRef(0)
  const debounceRef = useRef<number | null>(null)

  const refresh = useCallback((days: OverviewRange) => {
    const request = ++requestRef.current
    loadOverview(createClient(), days, browserTimeZone())
      .then((data) => {
        if (request !== requestRef.current) return
        setOverview(data)
        setFailed(false)
      })
      .catch((err) => {
        if (request !== requestRef.current) return
        console.error('[dashboard] overview failed:', err)
        setFailed(true)
      })
  }, [])

  useEffect(() => {
    refresh(range)
  }, [range, refresh])

  useEffect(() => {
    loadActivity(createClient(), 50)
      .then((items) => {
        setActivity(items)
        setActivityError(false)
      })
      .catch((err) => {
        console.error('[dashboard] activity failed:', err)
        setActivityError(true)
      })
      .finally(() => setActivityLoading(false))
  }, [])

  useEffect(() => {
    if (!accountId) return
    let cancelled = false
    createClient()
      .from('broadcasts')
      .select('id', { count: 'exact', head: true })
      .eq('account_id', accountId)
      .then(({ count, error }) => {
        if (cancelled) return
        if (error) {
          console.error('[dashboard] broadcast count failed:', error.message)
          setBroadcastError(true)
          return
        }
        setBroadcastError(false)
        setBroadcastCount(count ?? 0)
      })
    return () => {
      cancelled = true
    }
  }, [accountId])

  useEffect(() => {
    const tick = window.setInterval(() => {
      if (document.visibilityState === 'visible') refresh(range)
    }, POLL_MS)
    return () => window.clearInterval(tick)
  }, [range, refresh])

  useEffect(
    () => () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current)
    },
    [],
  )

  const scheduleRefresh = useCallback(() => {
    if (debounceRef.current) window.clearTimeout(debounceRef.current)
    debounceRef.current = window.setTimeout(() => refresh(range), REALTIME_DEBOUNCE_MS)
  }, [range, refresh])

  useRealtime({
    channelName: 'dashboard-overview',
    onMessageEvent: scheduleRefresh,
    onConversationEvent: scheduleRefresh,
  })

  const handleRangeChange = useCallback(
    (next: OverviewRange) => {
      const params = new URLSearchParams(searchParams.toString())
      params.set('range', String(next))
      setFailed(false)
      router.replace(`/dashboard?${params.toString()}`, { scroll: false })
    },
    [router, searchParams],
  )

  const data = overview?.days === range ? overview : null

  if (failed && !data) {
    return <DashboardError onRetry={() => refresh(range)} />
  }

  return (
    <div className="space-y-6">
      <DashboardHeader range={range} onRangeChange={handleRangeChange} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          <PerformanceStrip data={data} />
          <MessageActivityCard data={data} />
          <RecentActivityCard
            items={activity}
            loading={activityLoading}
            error={activityError}
          />
        </div>
        <div className="space-y-6 lg:col-span-4">
          <WhatsAppStatusCard connected={data ? data.setup.whatsappConnected : null} />
          <InboxQueueCard data={data} />
          <QuickOverviewCard
            data={data}
            currency={defaultCurrency}
            broadcastCount={broadcastCount}
            broadcastError={broadcastError}
          />
        </div>
      </div>
    </div>
  )
}
