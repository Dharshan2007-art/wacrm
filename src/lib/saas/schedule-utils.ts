export type QuickRangePreset =
  | "today"
  | "24h"
  | "7d"
  | "30d"
  | "90d"
  | "1y"
  | "custom";

export interface ScheduleWindowResult {
  endDate: string; // YYYY-MM-DD
  endTime: string; // HH:MM
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function toIsoDateInput(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function toIsoTimeInput(d: Date): string {
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/**
 * Calculates End Date (YYYY-MM-DD) and End Time (HH:MM) from Start Date & Start Time
 * according to the selected Quick Range preset.
 */
export function calculateQuickRangeEnd(
  startDate: string,
  startTime: string,
  preset: QuickRangePreset,
): ScheduleWindowResult | null {
  if (preset === "custom") return null;
  if (!startDate || !startTime) return null;

  const start = new Date(`${startDate}T${startTime}`);
  if (Number.isNaN(start.getTime())) return null;

  if (preset === "today") {
    return {
      endDate: startDate,
      endTime: "23:59",
    };
  }

  const end = new Date(start.getTime());
  if (preset === "24h") {
    end.setHours(end.getHours() + 24);
  } else if (preset === "7d") {
    end.setDate(end.getDate() + 7);
  } else if (preset === "30d") {
    end.setDate(end.getDate() + 30);
  } else if (preset === "90d") {
    end.setDate(end.getDate() + 90);
  } else if (preset === "1y") {
    end.setFullYear(end.getFullYear() + 1);
  }

  return {
    endDate: toIsoDateInput(end),
    endTime: toIsoTimeInput(end),
  };
}

/**
 * Validates start/end date + time values and ensures end is strictly after start.
 */
export function validateScheduleWindow(
  startDate: string,
  startTime: string,
  endDate: string,
  endTime: string,
): { ok: true; startsAt: Date; endsAt: Date } | { ok: false; error: string } {
  if (!startDate || !startTime || !endDate || !endTime) {
    return {
      ok: false,
      error: "Start date, start time, end date, and end time are required.",
    };
  }

  const startsAt = new Date(`${startDate}T${startTime}`);
  const endsAt = new Date(`${endDate}T${endTime}`);

  if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) {
    return { ok: false, error: "Invalid date or time format." };
  }

  if (endsAt.getTime() <= startsAt.getTime()) {
    return {
      ok: false,
      error: "End date and time must be strictly after start date and time.",
    };
  }

  return { ok: true, startsAt, endsAt };
}

/** Formats YYYY-MM-DD as DD/MM/YYYY for table display. */
export function formatDateDDMMYYYY(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

/** Formats HH:MM(:SS) as HH:MM AM/PM for table display. */
export function formatTime12Hour(time24: string): string {
  const parts = time24.split(":");
  if (parts.length < 2) return time24;
  const hourNum = Number(parts[0]);
  const minute = parts[1].slice(0, 2);
  if (Number.isNaN(hourNum)) return time24;
  const period = hourNum >= 12 ? "PM" : "AM";
  const h12 = hourNum % 12 === 0 ? 12 : hourNum % 12;
  return `${pad2(h12)}:${minute} ${period}`;
}
