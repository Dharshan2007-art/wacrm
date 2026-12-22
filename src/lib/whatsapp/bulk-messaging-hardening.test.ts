import { describe, expect, it } from "vitest";

import { classifyConsentReply, isContactMessagingEligible } from "./consent";
import { computeRetryDelayMs, isTransientMetaSendError } from "./broadcast-core";
import { MetaApiError } from "./meta-api";

describe("contact consent & suppression", () => {
  it("blocks opted-out or suppressed contacts from bulk messaging", () => {
    expect(isContactMessagingEligible({ consent_status: "opted_in" })).toBe(true);
    expect(isContactMessagingEligible({ consent_status: "opted_out" })).toBe(false);
    expect(
      isContactMessagingEligible({
        consent_status: "opted_in",
        opted_out_at: "2026-12-22T00:00:00Z",
      }),
    ).toBe(false);
    expect(
      isContactMessagingEligible({
        consent_status: "opted_in",
        suppression_reason: "Customer replied STOP",
      }),
    ).toBe(false);
  });

  it("classifies STOP/UNSUBSCRIBE and START/SUBSCRIBE replies", () => {
    expect(classifyConsentReply("STOP")).toBe("opt_out");
    expect(classifyConsentReply("unsubscribe!")).toBe("opt_out");
    expect(classifyConsentReply("START")).toBe("opt_in");
    expect(classifyConsentReply("Hello, how much is this?")).toBeNull();
  });
});

describe("broadcast retry & rate-limit backoff", () => {
  it("classifies Meta 429 and 5xx errors as transient", () => {
    expect(
      isTransientMetaSendError(
        new MetaApiError("Rate limit", { httpStatus: 429, code: 130429 }),
      ),
    ).toBe(true);
    expect(
      isTransientMetaSendError(
        new MetaApiError("Server error", { httpStatus: 503 }),
      ),
    ).toBe(true);
    expect(
      isTransientMetaSendError(
        new MetaApiError("Invalid template", { httpStatus: 400, code: 132001 }),
      ),
    ).toBe(false);
  });

  it("respects Retry-After header when present and uses exponential backoff otherwise", () => {
    expect(computeRetryDelayMs(1, 12)).toBe(12_000);
    expect(computeRetryDelayMs(1, null, () => 0)).toBe(1_000);
    expect(computeRetryDelayMs(2, null, () => 0)).toBe(2_000);
    expect(computeRetryDelayMs(3, null, () => 0)).toBe(4_000);
  });
});
