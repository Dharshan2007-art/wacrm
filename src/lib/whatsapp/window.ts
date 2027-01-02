/**
 * WhatsApp 24-hour customer service window helper.
 *
 * Meta allows free-form (text, media, interactive) replies only within
 * 24 hours of the customer's most recent inbound message. Outside that
 * window, business-initiated messages must use an approved template.
 */

export const CUSTOMER_SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000;

export interface CustomerServiceWindowState {
  isOpen: boolean;
  remainingMs: number;
  expiresAt: string | null;
  reason: 'open' | 'no_customer_message' | 'expired';
}

export function getCustomerServiceWindowState(
  lastCustomerMessageAt: string | Date | null | undefined,
  nowMs: number = Date.now(),
): CustomerServiceWindowState {
  if (!lastCustomerMessageAt) {
    return {
      isOpen: false,
      remainingMs: 0,
      expiresAt: null,
      reason: 'no_customer_message',
    };
  }

  const ts =
    lastCustomerMessageAt instanceof Date
      ? lastCustomerMessageAt.getTime()
      : new Date(lastCustomerMessageAt).getTime();

  if (!Number.isFinite(ts)) {
    return {
      isOpen: false,
      remainingMs: 0,
      expiresAt: null,
      reason: 'no_customer_message',
    };
  }

  const expiresMs = ts + CUSTOMER_SERVICE_WINDOW_MS;
  const remainingMs = Math.max(0, expiresMs - nowMs);
  const isOpen = remainingMs > 0;

  return {
    isOpen,
    remainingMs,
    expiresAt: new Date(expiresMs).toISOString(),
    reason: isOpen ? 'open' : 'expired',
  };
}

export function formatWindowRemaining(remainingMs: number): string {
  if (remainingMs <= 0) return '0m';
  const totalMinutes = Math.ceil(remainingMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours <= 0) return `${minutes}m`;
  if (minutes === 0) return `${hours}h`;
  return `${hours}h ${minutes}m`;
}
