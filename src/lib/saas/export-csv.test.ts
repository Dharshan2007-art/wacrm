import { describe, expect, it } from "vitest";

function escapeCsv(value: unknown): string {
  if (value == null) return "";
  const s = String(value);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

describe("MIS export CSV escaping", () => {
  it("escapes commas and quotes", () => {
    expect(escapeCsv("Acme, Inc")).toBe('"Acme, Inc"');
    expect(escapeCsv('say "hi"')).toBe('"say ""hi"""');
  });

  it("keeps plain values unquoted", () => {
    expect(escapeCsv("active")).toBe("active");
    expect(escapeCsv(42)).toBe("42");
    expect(escapeCsv(null)).toBe("");
  });
});
