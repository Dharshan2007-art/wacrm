import { describe, expect, it } from 'vitest';
import {
  CUSTOMER_SERVICE_WINDOW_MS,
  formatWindowRemaining,
  getCustomerServiceWindowState,
} from './window';

describe('getCustomerServiceWindowState', () => {
  it('reports no_customer_message when timestamp is missing or invalid', () => {
    expect(getCustomerServiceWindowState(null).reason).toBe('no_customer_message');
    expect(getCustomerServiceWindowState(undefined).isOpen).toBe(false);
    expect(getCustomerServiceWindowState('not-a-date').isOpen).toBe(false);
  });

  it('is open when last customer message is within 24 hours', () => {
    const now = Date.UTC(2027, 0, 2, 12, 0, 0);
    const twoHoursAgo = new Date(now - 2 * 60 * 60 * 1000).toISOString();
    const state = getCustomerServiceWindowState(twoHoursAgo, now);
    expect(state.isOpen).toBe(true);
    expect(state.reason).toBe('open');
    expect(state.remainingMs).toBe(22 * 60 * 60 * 1000);
  });

  it('is expired at or beyond 24 hours', () => {
    const now = Date.UTC(2027, 0, 2, 12, 0, 0);
    const exactly24hAgo = new Date(now - CUSTOMER_SERVICE_WINDOW_MS).toISOString();
    const state = getCustomerServiceWindowState(exactly24hAgo, now);
    expect(state.isOpen).toBe(false);
    expect(state.reason).toBe('expired');
    expect(state.remainingMs).toBe(0);
  });

  it('formats remaining window duration clearly', () => {
    expect(formatWindowRemaining(0)).toBe('0m');
    expect(formatWindowRemaining(45 * 60 * 1000)).toBe('45m');
    expect(formatWindowRemaining(3 * 60 * 60 * 1000)).toBe('3h');
    expect(formatWindowRemaining(3 * 60 * 60 * 1000 + 20 * 60 * 1000)).toBe('3h 20m');
  });
});
