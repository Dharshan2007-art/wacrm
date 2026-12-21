import { describe, expect, it } from 'vitest';
import type { Broadcast } from '@/types';
import {
  buildPageNumbers,
  computeBroadcastSummary,
  filterBroadcasts,
  paginateItems,
  percent,
} from './list-utils';

function makeBroadcast(overrides: Partial<Broadcast> & { id: string }): Broadcast {
  return {
    id: overrides.id,
    user_id: 'u-1',
    name: overrides.name ?? `Campaign ${overrides.id}`,
    template_name: overrides.template_name ?? 'welcome_v1',
    template_language: overrides.template_language ?? 'en_US',
    status: overrides.status ?? 'sent',
    total_recipients: overrides.total_recipients ?? 100,
    sent_count: overrides.sent_count ?? 100,
    delivered_count: overrides.delivered_count ?? 80,
    read_count: overrides.read_count ?? 40,
    replied_count: overrides.replied_count ?? 5,
    failed_count: overrides.failed_count ?? 0,
    scheduled_at: overrides.scheduled_at,
    created_at: overrides.created_at ?? '2026-12-01T10:00:00Z',
  };
}

describe('broadcast list-utils', () => {
  const sample: Broadcast[] = [
    makeBroadcast({ id: '1', name: 'Holiday Sale', template_name: 'promo_holiday', status: 'sent', total_recipients: 200, delivered_count: 180, read_count: 90 }),
    makeBroadcast({ id: '2', name: 'Product Launch', template_name: 'launch_v2', status: 'scheduled', total_recipients: 100, delivered_count: 0, read_count: 0 }),
    makeBroadcast({ id: '3', name: 'Welcome Draft', template_name: 'welcome_v1', status: 'draft', total_recipients: 50, delivered_count: 0, read_count: 0 }),
    makeBroadcast({ id: '4', name: 'Failed Blast', template_name: 'promo_old', status: 'failed', total_recipients: 50, delivered_count: 10, read_count: 2 }),
    makeBroadcast({ id: '5', name: 'Active Send', template_name: 'live_msg', status: 'sending', total_recipients: 100, delivered_count: 60, read_count: 20 }),
  ];

  it('computes percentages safely including zero denominator', () => {
    expect(percent(0, 0)).toBe(0);
    expect(percent(50, 200)).toBe(25);
    expect(percent(2, 3)).toBe(67);
  });

  it('computes summary stats accurately from real rows', () => {
    const s = computeBroadcastSummary(sample);
    expect(s.totalCampaigns).toBe(5);
    expect(s.totalRecipients).toBe(500);
    expect(s.deliveredTotal).toBe(250);
    expect(s.readTotal).toBe(112);
    expect(s.deliveryRate).toBe(50);
    expect(s.readRate).toBe(22);
    expect(s.sentCount).toBe(2); // sent + sending
    expect(s.scheduledCount).toBe(1);
    expect(s.draftCount).toBe(1);
    expect(s.failedCount).toBe(1);
  });

  it('filters by status and search query together', () => {
    expect(filterBroadcasts(sample, 'all', '').length).toBe(5);
    expect(filterBroadcasts(sample, 'sent', '').map((b) => b.id)).toEqual(['1', '5']);
    expect(filterBroadcasts(sample, 'scheduled', '').map((b) => b.id)).toEqual(['2']);
    expect(filterBroadcasts(sample, 'draft', '').map((b) => b.id)).toEqual(['3']);
    expect(filterBroadcasts(sample, 'failed', '').map((b) => b.id)).toEqual(['4']);
    expect(filterBroadcasts(sample, 'all', 'promo').map((b) => b.id)).toEqual(['1', '4']);
    expect(filterBroadcasts(sample, 'sent', 'holiday').map((b) => b.id)).toEqual(['1']);
    expect(filterBroadcasts(sample, 'draft', 'holiday')).toEqual([]);
  });

  it('paginates cleanly and clamps out-of-range page numbers', () => {
    const rows = Array.from({ length: 23 }, (_, i) => i + 1);
    const p1 = paginateItems(rows, 1, 10);
    expect(p1.startIndex).toBe(1);
    expect(p1.endIndex).toBe(10);
    expect(p1.totalPages).toBe(3);
    expect(p1.items).toHaveLength(10);

    const p3 = paginateItems(rows, 99, 10);
    expect(p3.page).toBe(3);
    expect(p3.startIndex).toBe(21);
    expect(p3.endIndex).toBe(23);
    expect(p3.items).toEqual([21, 22, 23]);

    const empty = paginateItems([], 1, 10);
    expect(empty.startIndex).toBe(0);
    expect(empty.endIndex).toBe(0);
    expect(empty.totalPages).toBe(1);
  });

  it('builds page numbers with ellipses when totalPages > 7', () => {
    expect(buildPageNumbers(1, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(buildPageNumbers(1, 10)).toEqual([1, 2, 'ellipsis', 10]);
    expect(buildPageNumbers(5, 10)).toEqual([1, 'ellipsis', 4, 5, 6, 'ellipsis', 10]);
    expect(buildPageNumbers(10, 10)).toEqual([1, 'ellipsis', 9, 10]);
  });
});
