import { describe, expect, it } from "vitest";

import { resolveMisRange } from "./mis-reports";

describe("resolveMisRange", () => {
  it("resolves today to a single calendar day", () => {
    const { start, end, label } = resolveMisRange("today");
    expect(label).toBe("Today");
    expect(start.getTime()).toBeLessThanOrEqual(end.getTime());
    expect(start.toDateString()).toBe(end.toDateString());
  });

  it("resolves last 7 days", () => {
    const { start, end, label } = resolveMisRange("7d");
    expect(label).toBe("Last 7 days");
    const days =
      (end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000);
    expect(days).toBeGreaterThanOrEqual(6.9);
    expect(days).toBeLessThanOrEqual(7.1);
  });

  it("accepts custom range when valid", () => {
    const { start, end, label } = resolveMisRange(
      "custom",
      "2026-01-01T00:00:00.000Z",
      "2026-01-31T23:59:59.000Z",
    );
    expect(label).toBe("Custom range");
    expect(start.toISOString().startsWith("2026-01-01")).toBe(true);
    expect(end.toISOString().startsWith("2026-01-31")).toBe(true);
  });

  it("treats date-only custom bounds as a full local calendar day", () => {
    const { start, end, label } = resolveMisRange(
      "custom",
      "2026-12-18",
      "2026-12-18",
    );
    expect(label).toBe("Custom range");
    expect(start.getFullYear()).toBe(2026);
    expect(start.getMonth()).toBe(11);
    expect(start.getDate()).toBe(18);
    expect(start.getHours()).toBe(0);
    expect(end.getDate()).toBe(18);
    expect(end.getHours()).toBe(23);
    expect(end.getTime()).toBeGreaterThan(start.getTime());
  });

  it("falls back when custom dates are invalid", () => {
    const { label } = resolveMisRange("custom", "nope", "also-nope");
    expect(label).toBe("Last 30 days");
  });
});
