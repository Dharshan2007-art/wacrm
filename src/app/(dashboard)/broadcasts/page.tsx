'use client';

import { useEffect, useState, useMemo, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import {
  Radio,
  Plus,
  Loader2,
  Search,
  Send,
  Users,
  CheckCheck,
  Eye,
  MoreHorizontal,
  ExternalLink,
  Trash2,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
} from 'lucide-react';

import { createClient } from '@/lib/supabase/client';
import type { Broadcast } from '@/types';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { GatedButton } from '@/components/ui/gated-button';
import { useCan } from '@/hooks/use-can';
import { getBroadcastStatus } from '@/lib/broadcast-status';
import {
  BROADCAST_PAGE_SIZES,
  buildPageNumbers,
  computeBroadcastSummary,
  filterBroadcasts,
  paginateItems,
  percent,
  type BroadcastFilterStatus,
  type BroadcastPageSize,
} from '@/lib/broadcasts/list-utils';
import { cn } from '@/lib/utils';

const POLL_INTERVAL_MS = 5_000;

const STATUS_TABS: { value: BroadcastFilterStatus; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'sent', label: 'Sent' },
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'draft', label: 'Draft' },
  { value: 'failed', label: 'Failed' },
];

function RateCell({
  value,
  total,
  barClass,
}: {
  value: number;
  total: number;
  barClass: string;
}) {
  const pct = percent(value, total);
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
        <div
          className={cn('h-1.5 rounded-full transition-all', barClass)}
          style={{ width: `${Math.min(100, pct)}%` }}
        />
      </div>
      <span className="w-9 text-right text-xs font-medium tabular-nums text-foreground">
        {pct}%
      </span>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const tStatus = useTranslations('Broadcasts.status');
  const display = getBroadcastStatus(status);
  const pillClasses =
    status === 'sent'
      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
      : status === 'sending'
        ? 'border-amber-200 bg-amber-50 text-amber-700'
        : status === 'scheduled'
          ? 'border-blue-200 bg-blue-50 text-blue-700'
          : status === 'failed'
            ? 'border-red-200 bg-red-50 text-red-700'
            : 'border-slate-200 bg-slate-100 text-slate-600';

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium',
        pillClasses,
      )}
    >
      {display.pulse && (
        <span className="relative flex h-1.5 w-1.5">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-500 opacity-75" />
          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-amber-500" />
        </span>
      )}
      {tStatus(display.label)}
    </span>
  );
}

function formatCampaignDate(broadcast: Broadcast): string {
  const raw = broadcast.scheduled_at || broadcast.created_at;
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export default function BroadcastsPage() {
  const router = useRouter();
  const t = useTranslations('Broadcasts.page');
  const tGate = useTranslations('GatedButton');
  const canCreate = useCan('send-messages');

  const [broadcasts, setBroadcasts] = useState<Broadcast[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters & pagination state
  const [statusFilter, setStatusFilter] = useState<BroadcastFilterStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [pageSize, setPageSize] = useState<BroadcastPageSize>(10);
  const [currentPage, setCurrentPage] = useState(1);

  // Selection & delete state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [pendingDelete, setPendingDelete] = useState<Broadcast[] | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [resumingId, setResumingId] = useState<string | null>(null);

  const pollTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const fetchBroadcasts = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    try {
      const supabase = createClient();
      const { data, error: fetchError } = await supabase
        .from('broadcasts')
        .select('*')
        .order('created_at', { ascending: false });

      if (fetchError) throw fetchError;
      setBroadcasts((data ?? []) as Broadcast[]);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('errorLoad'));
    } finally {
      if (!opts?.silent) setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    fetchBroadcasts();
  }, [fetchBroadcasts]);

  const anySending = useMemo(
    () => broadcasts.some((b) => b.status === 'sending'),
    [broadcasts],
  );

  useEffect(() => {
    function startPolling() {
      if (pollTimer.current) return;
      pollTimer.current = setInterval(() => fetchBroadcasts({ silent: true }), POLL_INTERVAL_MS);
    }
    function stopPolling() {
      if (!pollTimer.current) return;
      clearInterval(pollTimer.current);
      pollTimer.current = null;
    }

    function handleVisibilityChange() {
      if (!anySending) return;
      if (document.visibilityState === 'hidden') {
        stopPolling();
      } else {
        fetchBroadcasts({ silent: true });
        startPolling();
      }
    }

    if (anySending && document.visibilityState === 'visible') {
      startPolling();
    } else {
      stopPolling();
    }
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      stopPolling();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [anySending, fetchBroadcasts]);

  const summary = useMemo(() => computeBroadcastSummary(broadcasts), [broadcasts]);

  const filtered = useMemo(
    () => filterBroadcasts(broadcasts, statusFilter, searchQuery),
    [broadcasts, statusFilter, searchQuery],
  );

  const paged = useMemo(
    () => paginateItems(filtered, currentPage, pageSize),
    [filtered, currentPage, pageSize],
  );

  const pageNumbers = useMemo(
    () => buildPageNumbers(paged.page, paged.totalPages),
    [paged.page, paged.totalPages],
  );

  const handleStatusChange = (next: BroadcastFilterStatus) => {
    setStatusFilter(next);
    setCurrentPage(1);
    setSelectedIds(new Set());
  };

  const handleSearchChange = (next: string) => {
    setSearchQuery(next);
    setCurrentPage(1);
    setSelectedIds(new Set());
  };

  const handlePageSizeChange = (next: string | null) => {
    const num = Number(next);
    if ((BROADCAST_PAGE_SIZES as readonly number[]).includes(num)) {
      setPageSize(num as BroadcastPageSize);
      setCurrentPage(1);
      setSelectedIds(new Set());
    }
  };

  const pageIds = useMemo(() => paged.items.map((b) => b.id), [paged.items]);
  const allPageSelected =
    pageIds.length > 0 && pageIds.every((id) => selectedIds.has(id));
  const somePageSelected =
    !allPageSelected && pageIds.some((id) => selectedIds.has(id));

  const toggleAllOnPage = (checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const id of pageIds) {
        if (checked) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  };

  const toggleOne = (id: string, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const selectedDeletable = useMemo(
    () => broadcasts.filter((b) => selectedIds.has(b.id) && b.status !== 'sending'),
    [broadcasts, selectedIds],
  );

  async function handleResume(broadcast: Broadcast, scope: 'pending' | 'failed') {
    setResumingId(broadcast.id);
    try {
      const res = await fetch(`/api/whatsapp/broadcast/${broadcast.id}/resume`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scope }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(payload?.error || `Failed to resume broadcast (HTTP ${res.status})`);
        return;
      }
      toast.success(
        scope === 'failed'
          ? `Retrying ${payload.resuming ?? 0} failed recipient(s)`
          : `Resuming ${payload.resuming ?? 0} pending recipient(s)`,
      );
      await fetchBroadcasts({ silent: true });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to resume broadcast');
    } finally {
      setResumingId(null);
    }
  }

  async function confirmDelete() {
    if (!pendingDelete || pendingDelete.length === 0) return;
    setDeleting(true);
    try {
      const supabase = createClient();
      const ids = pendingDelete.map((b) => b.id);
      const { error: delErr } = await supabase
        .from('broadcasts')
        .delete()
        .in('id', ids);
      if (delErr) throw delErr;
      toast.success(
        ids.length === 1
          ? `Deleted "${pendingDelete[0].name}"`
          : `Deleted ${ids.length} campaigns`,
      );
      setSelectedIds((prev) => {
        const next = new Set(prev);
        ids.forEach((id) => next.delete(id));
        return next;
      });
      setPendingDelete(null);
      await fetchBroadcasts({ silent: true });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete campaign');
    } finally {
      setDeleting(false);
    }
  }

  const tabCounts: Record<BroadcastFilterStatus, number> = {
    all: summary.totalCampaigns,
    sent: summary.sentCount,
    scheduled: summary.scheduledCount,
    draft: summary.draftCount,
    failed: summary.failedCount,
  };

  return (
    <div className="space-y-6">
      {anySending && (
        <div
          role="progressbar"
          aria-label={t('broadcastInProgress')}
          className="fixed inset-x-0 top-0 z-40 h-0.5 overflow-hidden bg-muted"
        >
          <div className="h-0.5 w-1/3 animate-pulse bg-emerald-600" />
        </div>
      )}

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="page-title">{t('title')}</h1>
          <p className="page-desc">{t('subtitle')}</p>
        </div>
        <GatedButton
          canAct={canCreate}
          gateReason={tGate('reasons.createBroadcasts')}
          onClick={() => router.push('/broadcasts/new')}
          className="bg-emerald-700 text-white hover:bg-emerald-800"
        >
          <Plus className="h-4 w-4" />
          {t('newBroadcast')}
        </GatedButton>
      </div>

      {/* Four Campaign Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <SummaryCard
          label="Total Campaigns"
          value={loading ? '—' : summary.totalCampaigns.toLocaleString()}
          hint={
            loading
              ? 'Loading...'
              : `${summary.sentCount} sent · ${summary.scheduledCount} scheduled`
          }
          icon={Send}
        />
        <SummaryCard
          label="Total Recipients"
          value={loading ? '—' : summary.totalRecipients.toLocaleString()}
          hint="Across all campaigns"
          icon={Users}
        />
        <SummaryCard
          label="Delivery Rate"
          value={loading ? '—' : `${summary.deliveryRate}%`}
          hint={loading ? 'Loading...' : `${summary.deliveredTotal.toLocaleString()} delivered`}
          icon={CheckCheck}
        />
        <SummaryCard
          label="Read Rate"
          value={loading ? '—' : `${summary.readRate}%`}
          hint={loading ? 'Loading...' : `${summary.readTotal.toLocaleString()} read`}
          icon={Eye}
        />
      </div>

      {/* Main Card Container */}
      <div className="rounded-xl border border-border bg-white shadow-xs">
        {/* Toolbar: Status filters left, Search right */}
        <div className="flex flex-col gap-3 border-b border-border p-4 md:flex-row md:items-center md:justify-between">
          <div
            role="tablist"
            aria-label="Filter broadcasts by status"
            className="flex flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/40 p-1"
          >
            {STATUS_TABS.map((tab) => {
              const active = statusFilter === tab.value;
              return (
                <button
                  key={tab.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleStatusChange(tab.value)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                    active
                      ? 'bg-emerald-700 text-white shadow-xs'
                      : 'text-muted-foreground hover:bg-white hover:text-foreground',
                  )}
                >
                  <span>{tab.label}</span>
                  <span
                    className={cn(
                      'rounded-full px-1.5 py-0.5 text-[10px] tabular-nums',
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-muted text-muted-foreground',
                    )}
                  >
                    {loading ? '·' : tabCounts[tab.value]}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full md:ml-auto md:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder="Search campaigns..."
              aria-label="Search campaigns"
              className="pl-9"
            />
          </div>
        </div>

        {/* Sub-toolbar: Bulk selection left, Show Entries right */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-muted/15 px-4 py-2.5">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            {selectedIds.size > 0 ? (
              <>
                <span className="font-medium text-foreground">
                  {selectedIds.size} selected
                </span>
                {selectedDeletable.length > 0 && canCreate && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPendingDelete(selectedDeletable)}
                    className="h-7 border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete selected ({selectedDeletable.length})
                  </Button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                >
                  Clear
                </button>
              </>
            ) : (
              <span>
                {loading
                  ? 'Loading campaigns...'
                  : `${filtered.length} campaign${filtered.length === 1 ? '' : 's'}`}
              </span>
            )}
          </div>

          <div className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
            <span>Show Entries</span>
            <Select value={String(pageSize)} onValueChange={handlePageSizeChange}>
              <SelectTrigger className="h-8 w-[76px] bg-white text-xs text-foreground">
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="end">
                {BROADCAST_PAGE_SIZES.map((size) => (
                  <SelectItem key={size} value={String(size)}>
                    {size}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Body States */}
        {loading ? (
          <div className="flex h-64 flex-col items-center justify-center gap-2 text-muted-foreground">
            <Loader2 className="h-6 w-6 animate-spin text-emerald-700" />
            <span className="text-xs">Loading campaigns...</span>
          </div>
        ) : error ? (
          <div className="flex h-64 flex-col items-center justify-center gap-3 px-4 text-center">
            <AlertCircle className="h-6 w-6 text-red-600" />
            <p className="text-sm text-red-700">{error}</p>
            <Button variant="outline" size="sm" onClick={() => fetchBroadcasts()}>
              {t('retry')}
            </Button>
          </div>
        ) : broadcasts.length === 0 ? (
          <div className="flex h-64 flex-col items-center justify-center px-4 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <Radio className="h-6 w-6" />
            </div>
            <p className="text-sm font-medium text-foreground">{t('noBroadcastsYet')}</p>
            <p className="mt-1 text-xs text-muted-foreground">{t('createFirst')}</p>
            <GatedButton
              canAct={canCreate}
              gateReason={tGate('reasons.createBroadcasts')}
              onClick={() => router.push('/broadcasts/new')}
              className="mt-4 bg-emerald-700 text-white hover:bg-emerald-800"
            >
              <Plus className="h-4 w-4" />
              {t('newBroadcast')}
            </GatedButton>
          </div>
        ) : paged.items.length === 0 ? (
          <div className="flex h-56 flex-col items-center justify-center gap-2 px-4 text-center">
            <Search className="h-5 w-5 text-muted-foreground" />
            <p className="text-sm font-medium text-foreground">No matching campaigns</p>
            <p className="text-xs text-muted-foreground">
              Try adjusting your search query or status filter.
            </p>
            <Button
              variant="outline"
              size="sm"
              className="mt-2"
              onClick={() => {
                setStatusFilter('all');
                setSearchQuery('');
                setCurrentPage(1);
              }}
            >
              Clear filters
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="border-border bg-muted/20 hover:bg-muted/20">
                  <TableHead className="w-10 pl-4">
                    <Checkbox
                      checked={allPageSelected}
                      indeterminate={somePageSelected}
                      onCheckedChange={(v) => toggleAllOnPage(Boolean(v))}
                      aria-label="Select all campaigns on this page"
                    />
                  </TableHead>
                  <TableHead className="min-w-[200px] text-xs font-semibold text-muted-foreground">
                    Campaign
                  </TableHead>
                  <TableHead className="whitespace-nowrap text-xs font-semibold text-muted-foreground">
                    Date
                  </TableHead>
                  <TableHead className="text-xs font-semibold text-muted-foreground">
                    Template
                  </TableHead>
                  <TableHead className="text-right text-xs font-semibold text-muted-foreground">
                    Recipients
                  </TableHead>
                  <TableHead className="text-xs font-semibold text-muted-foreground">
                    Delivery
                  </TableHead>
                  <TableHead className="text-xs font-semibold text-muted-foreground">
                    Read
                  </TableHead>
                  <TableHead className="text-xs font-semibold text-muted-foreground">
                    Status
                  </TableHead>
                  <TableHead className="w-16 pr-4 text-right text-xs font-semibold text-muted-foreground">
                    Actions
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paged.items.map((broadcast) => {
                  const isSelected = selectedIds.has(broadcast.id);
                  const canRetry =
                    canCreate &&
                    (broadcast.status === 'failed' || broadcast.failed_count > 0);
                  const canResumePending = canCreate && broadcast.status === 'sending';

                  return (
                    <TableRow
                      key={broadcast.id}
                      data-state={isSelected ? 'selected' : undefined}
                      className="cursor-pointer border-border transition-colors hover:bg-emerald-50/40"
                      onClick={() => router.push(`/broadcasts/${broadcast.id}`)}
                    >
                      <TableCell
                        className="pl-4"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Checkbox
                          checked={isSelected}
                          onCheckedChange={(v) => toggleOne(broadcast.id, Boolean(v))}
                          aria-label={`Select ${broadcast.name}`}
                        />
                      </TableCell>
                      <TableCell className="font-medium text-foreground">
                        <div className="max-w-[260px] truncate">{broadcast.name}</div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                        {formatCampaignDate(broadcast)}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        <div className="max-w-[180px] truncate font-mono text-[11.5px]">
                          {broadcast.template_name}
                        </div>
                      </TableCell>
                      <TableCell className="text-right text-sm tabular-nums text-foreground">
                        {broadcast.total_recipients.toLocaleString()}
                      </TableCell>
                      <TableCell>
                        <RateCell
                          value={broadcast.delivered_count}
                          total={broadcast.total_recipients}
                          barClass="bg-emerald-600"
                        />
                      </TableCell>
                      <TableCell>
                        <RateCell
                          value={broadcast.read_count}
                          total={broadcast.total_recipients}
                          barClass="bg-blue-500"
                        />
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={broadcast.status} />
                      </TableCell>
                      <TableCell
                        className="pr-4 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <DropdownMenu>
                          <DropdownMenuTrigger
                            aria-label={`Actions for ${broadcast.name}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                          >
                            {resumingId === broadcast.id ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <MoreHorizontal className="h-4 w-4" />
                            )}
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem
                              onClick={() => router.push(`/broadcasts/${broadcast.id}`)}
                            >
                              <ExternalLink className="h-4 w-4" />
                              View details
                            </DropdownMenuItem>
                            {canResumePending && (
                              <DropdownMenuItem
                                onClick={() => handleResume(broadcast, 'pending')}
                              >
                                <RotateCcw className="h-4 w-4" />
                                Resume pending
                              </DropdownMenuItem>
                            )}
                            {canRetry && (
                              <DropdownMenuItem
                                onClick={() => handleResume(broadcast, 'failed')}
                              >
                                <RotateCcw className="h-4 w-4" />
                                Retry failed
                              </DropdownMenuItem>
                            )}
                            {canCreate && (
                              <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  variant="destructive"
                                  disabled={broadcast.status === 'sending'}
                                  onClick={() => setPendingDelete([broadcast])}
                                >
                                  <Trash2 className="h-4 w-4" />
                                  Delete
                                </DropdownMenuItem>
                              </>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}

        {/* Pagination Footer */}
        {!loading && !error && paged.total > 0 && (
          <div className="flex flex-col items-center justify-between gap-3 border-t border-border px-4 py-3 sm:flex-row">
            <p className="text-xs text-muted-foreground tabular-nums">
              Showing{' '}
              <span className="font-medium text-foreground">
                {paged.startIndex}–{paged.endIndex}
              </span>{' '}
              of <span className="font-medium text-foreground">{paged.total}</span>
            </p>
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="sm"
                disabled={paged.page <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="h-8 gap-1 px-2.5 text-xs"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Previous
              </Button>
              {pageNumbers.map((item, idx) =>
                item === 'ellipsis' ? (
                  <span
                    key={`ellipsis-${idx}`}
                    className="px-2 text-xs text-muted-foreground"
                  >
                    …
                  </span>
                ) : (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setCurrentPage(item)}
                    aria-current={item === paged.page ? 'page' : undefined}
                    className={cn(
                      'inline-flex h-8 min-w-8 items-center justify-center rounded-md border px-2 text-xs font-medium tabular-nums transition-colors',
                      item === paged.page
                        ? 'border-emerald-700 bg-emerald-700 text-white'
                        : 'border-border bg-white text-foreground hover:bg-muted',
                    )}
                  >
                    {item}
                  </button>
                ),
              )}
              <Button
                variant="outline"
                size="sm"
                disabled={paged.page >= paged.totalPages}
                onClick={() => setCurrentPage((p) => Math.min(paged.totalPages, p + 1))}
                className="h-8 gap-1 px-2.5 text-xs"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={Boolean(pendingDelete)}
        onOpenChange={(open) => !open && !deleting && setPendingDelete(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {pendingDelete?.length === 1
                ? 'Delete campaign?'
                : `Delete ${pendingDelete?.length ?? 0} campaigns?`}
            </DialogTitle>
            <DialogDescription>
              {pendingDelete?.length === 1
                ? `This will permanently delete "${pendingDelete[0].name}" and its recipient delivery history.`
                : 'This will permanently delete the selected campaigns and their recipient delivery history.'}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setPendingDelete(null)}
              disabled={deleting}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={confirmDelete}
              disabled={deleting}
            >
              {deleting && <Loader2 className="h-4 w-4 animate-spin" />}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SummaryCard({
  label,
  value,
  hint,
  icon: Icon,
}: {
  label: string;
  value: string;
  hint: string;
  icon: typeof Send;
}) {
  return (
    <div className="rounded-xl border border-border bg-white p-4 shadow-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
          <Icon className="h-4 w-4" />
        </span>
      </div>
      <p className="mt-2.5 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
        {value}
      </p>
      <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}
