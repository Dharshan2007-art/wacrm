import type { Broadcast, BroadcastStatus } from '@/types';

export type BroadcastFilterStatus = 'all' | 'sent' | 'scheduled' | 'draft' | 'failed';

export const BROADCAST_PAGE_SIZES = [10, 25, 50, 100] as const;
export type BroadcastPageSize = (typeof BROADCAST_PAGE_SIZES)[number];

export interface BroadcastSummaryStats {
  totalCampaigns: number;
  totalRecipients: number;
  deliveredTotal: number;
  readTotal: number;
  deliveryRate: number;
  readRate: number;
  sentCount: number;
  scheduledCount: number;
  draftCount: number;
  failedCount: number;
}

export function percent(numerator: number, denominator: number): number {
  if (!denominator || denominator <= 0) return 0;
  return Math.round((numerator / denominator) * 100);
}

export function computeBroadcastSummary(broadcasts: Broadcast[]): BroadcastSummaryStats {
  let totalRecipients = 0;
  let deliveredTotal = 0;
  let readTotal = 0;
  let sentCount = 0;
  let scheduledCount = 0;
  let draftCount = 0;
  let failedCount = 0;

  for (const b of broadcasts) {
    totalRecipients += b.total_recipients || 0;
    deliveredTotal += b.delivered_count || 0;
    readTotal += b.read_count || 0;
    if (b.status === 'sent' || b.status === 'sending') sentCount += 1;
    else if (b.status === 'scheduled') scheduledCount += 1;
    else if (b.status === 'draft') draftCount += 1;
    else if (b.status === 'failed') failedCount += 1;
  }

  return {
    totalCampaigns: broadcasts.length,
    totalRecipients,
    deliveredTotal,
    readTotal,
    deliveryRate: percent(deliveredTotal, totalRecipients),
    readRate: percent(readTotal, totalRecipients),
    sentCount,
    scheduledCount,
    draftCount,
    failedCount,
  };
}

export function filterBroadcasts(
  broadcasts: Broadcast[],
  status: BroadcastFilterStatus,
  search: string,
): Broadcast[] {
  const q = search.trim().toLowerCase();
  return broadcasts.filter((b) => {
    if (status !== 'all') {
      const matchesStatus =
        status === 'sent'
          ? b.status === 'sent' || b.status === 'sending'
          : (b.status as BroadcastStatus) === status;
      if (!matchesStatus) return false;
    }
    if (q) {
      const name = (b.name ?? '').toLowerCase();
      const template = (b.template_name ?? '').toLowerCase();
      if (!name.includes(q) && !template.includes(q)) return false;
    }
    return true;
  });
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  totalPages: number;
  startIndex: number;
  endIndex: number;
}

export function paginateItems<T>(
  items: T[],
  requestedPage: number,
  pageSize: number,
): PaginatedResult<T> {
  const total = items.length;
  const safeSize = Math.max(1, Math.floor(pageSize));
  const totalPages = Math.max(1, Math.ceil(total / safeSize));
  const page = Math.min(Math.max(1, Math.floor(requestedPage)), totalPages);
  const start = (page - 1) * safeSize;
  const end = Math.min(start + safeSize, total);
  return {
    items: items.slice(start, end),
    total,
    page,
    totalPages,
    startIndex: total === 0 ? 0 : start + 1,
    endIndex: end,
  };
}

export function buildPageNumbers(current: number, totalPages: number): (number | 'ellipsis')[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages: (number | 'ellipsis')[] = [1];
  const left = Math.max(2, current - 1);
  const right = Math.min(totalPages - 1, current + 1);

  if (left > 2) pages.push('ellipsis');
  for (let p = left; p <= right; p += 1) pages.push(p);
  if (right < totalPages - 1) pages.push('ellipsis');
  pages.push(totalPages);
  return pages;
}
