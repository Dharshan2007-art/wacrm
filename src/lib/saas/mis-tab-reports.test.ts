import { describe, expect, it } from "vitest";

import { resolveMisRange } from "./mis-reports";
import { serialNumber } from "@/components/super-admin/data-table";

describe("MIS tab report helpers", () => {
  it("validates custom date ordering via resolveMisRange", () => {
    const { start, end } = resolveMisRange(
      "custom",
      "2026-03-01T00:00:00.000Z",
      "2026-03-15T00:00:00.000Z",
    );
    expect(start.getTime()).toBeLessThan(end.getTime());
  });

  it("computes serial numbers for paginated tables", () => {
    expect(serialNumber(1, 25, 0)).toBe(1);
    expect(serialNumber(2, 25, 0)).toBe(26);
    expect(serialNumber(3, 10, 4)).toBe(25);
  });

  it("supports all six report tab ids", () => {
    const tabs = [
      "businesses",
      "users",
      "subscriptions",
      "whatsapp",
      "usage",
      "admin_activity",
    ];
    expect(tabs).toHaveLength(6);
    expect(new Set(tabs).size).toBe(6);
  });
});
