import { describe, expect, it } from "vitest";

import {
  calculateQuickRangeEnd,
  formatDateDDMMYYYY,
  formatTime12Hour,
  validateScheduleWindow,
} from "./schedule-utils";

describe("schedule-utils", () => {
  it("calculates End Date and End Time from Start Date & Start Time for presets", () => {
    expect(calculateQuickRangeEnd("2026-12-21", "09:30", "today")).toEqual({
      endDate: "2026-12-21",
      endTime: "23:59",
    });
    expect(calculateQuickRangeEnd("2026-12-21", "09:30", "24h")).toEqual({
      endDate: "2026-12-22",
      endTime: "09:30",
    });
    expect(calculateQuickRangeEnd("2026-12-21", "09:30", "7d")).toEqual({
      endDate: "2026-12-28",
      endTime: "09:30",
    });
    expect(calculateQuickRangeEnd("2026-12-21", "09:30", "custom")).toBeNull();
  });

  it("validates start/end date-time windows and rejects end <= start", () => {
    const empty = validateScheduleWindow("", "09:00", "2026-12-22", "09:00");
    expect(empty.ok).toBe(false);

    const reversed = validateScheduleWindow(
      "2026-12-22",
      "10:00",
      "2026-12-22",
      "09:00",
    );
    expect(reversed.ok).toBe(false);

    const valid = validateScheduleWindow(
      "2026-12-21",
      "09:00",
      "2026-12-28",
      "09:00",
    );
    expect(valid.ok).toBe(true);
  });

  it("formats DD/MM/YYYY and 12-hour AM/PM display strings", () => {
    expect(formatDateDDMMYYYY("2026-12-21")).toBe("21/12/2026");
    expect(formatTime12Hour("00:15")).toBe("12:15 AM");
    expect(formatTime12Hour("09:05:00")).toBe("09:05 AM");
    expect(formatTime12Hour("17:45")).toBe("05:45 PM");
  });
});
