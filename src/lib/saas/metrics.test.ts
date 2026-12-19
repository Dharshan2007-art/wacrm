import { describe, expect, it } from "vitest";

import { resolveRange } from "./metrics";

describe("resolveRange", () => {
  it("resolves 7d and 30d windows", () => {
    const seven = resolveRange("7d");
    const thirty = resolveRange("30d");
    expect(seven.end.getTime()).toBeGreaterThan(seven.start.getTime());
    expect(thirty.end.getTime() - thirty.start.getTime()).toBeGreaterThan(
      seven.end.getTime() - seven.start.getTime(),
    );
  });

  it("accepts a custom range", () => {
    const { start, end } = resolveRange(
      "custom",
      "2026-01-01T00:00:00.000Z",
      "2026-01-31T00:00:00.000Z",
    );
    expect(start.toISOString().startsWith("2026-01-01")).toBe(true);
    expect(end.toISOString().startsWith("2026-01-31")).toBe(true);
  });
});
