/**
 * Unified recipient import for Bulk WhatsApp Messaging:
 *   - Plain TXT (.txt): one per line, comma/semicolon/tab separated,
 *     international (+...) numbers, or "phone, name" / "name, phone".
 *   - CSV (.csv): reuses `parseContactCsv` (header-based) with fallback
 *     counts for total / invalid / duplicates.
 *   - Excel (.xlsx / .xls): reads first worksheet via `exceljs`.
 *
 * Pure & unit-tested (vitest runs in `node` environment).
 */

import ExcelJS from 'exceljs';
import type { BroadcastCsvContact } from '@/lib/broadcast-csv';
import { parseContactCsv } from '@/lib/contacts/parse-contact-csv';
import { findPhoneCountry } from '@/lib/contacts/phone-country';
import {
  isValidE164,
  normalizePhone,
  parseInternationalPhone,
} from '@/lib/whatsapp/phone-utils';

export type RecipientImportFormat = 'txt' | 'csv' | 'excel';

export type RecipientImportError =
  | 'empty_file'
  | 'unsupported_format'
  | 'file_too_large'
  | 'missing_phone_column'
  | 'no_valid_rows'
  | 'excel_parse_failed';

export interface RecipientImportSummary {
  format: RecipientImportFormat;
  totalEntries: number;
  validCount: number;
  invalidCount: number;
  duplicateCount: number;
  ignoredCount: number;
  missingCountryCodeCount: number;
  contacts: BroadcastCsvContact[];
  invalidSamples: string[];
}

export type ParseRecipientImportResult =
  | { ok: true; summary: RecipientImportSummary }
  | {
      ok: false;
      error: RecipientImportError;
      message?: string;
      summary?: RecipientImportSummary;
    };

/** 10 MB ceiling to keep browser parsing responsive. */
export const MAX_RECIPIENT_FILE_BYTES = 10 * 1024 * 1024;

const DATE_LIKE_RE =
  /^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}$|^\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}$/;
const TIME_LIKE_RE = /^\d{1,2}:\d{2}(:\d{2})?$/;

const CSV_HEADER_WORDS = new Set([
  'phone',
  'phone number',
  'phone_number',
  'mobile',
  'mobile number',
  'mobile_number',
  'whatsapp',
  'contact',
  'contact number',
  'name',
  'full name',
  'full_name',
  'email',
]);

export function detectRecipientFileFormat(
  filename: string,
  mimeType?: string,
): RecipientImportFormat | null {
  const lower = filename.trim().toLowerCase();
  if (lower.endsWith('.txt')) return 'txt';
  if (lower.endsWith('.csv')) return 'csv';
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) return 'excel';

  if (mimeType) {
    const mime = mimeType.toLowerCase();
    if (mime === 'text/plain') return 'txt';
    if (mime === 'text/csv' || mime === 'application/csv') return 'csv';
    if (
      mime ===
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
      mime === 'application/vnd.ms-excel'
    ) {
      return 'excel';
    }
  }

  return null;
}

/**
 * Normalize a single phone candidate.
 * - If it begins with `+`, parse strictly as an international number
 *   (never prepending `defaultCountryCode`).
 * - If it does NOT begin with `+`:
 *   - Reject obvious dates/times/too-short/too-long values.
 *   - If `defaultCountryCode` is provided (e.g. `"91"`, `"1"`), prepend
 *     `+${defaultCountryCode}` (stripping one leading trunk `0`) and
 *     validate against E.164 (8–15 digits).
 *   - Otherwise flag `missingCountryCode: true` so the caller can
 *     prompt the user to pick a default country code or add `+`.
 */
export function normalizePhoneCandidate(
  raw: string,
  defaultCountryCode?: string | null,
): {
  phone: string | null;
  missingCountryCode?: boolean;
} {
  const trimmed = raw.trim();
  if (!trimmed) return { phone: null };
  if (DATE_LIKE_RE.test(trimmed) || TIME_LIKE_RE.test(trimmed)) {
    return { phone: null };
  }

  if (trimmed.startsWith('+')) {
    const intl = parseInternationalPhone(trimmed);
    return { phone: intl ? `+${intl}` : null };
  }

  // Handle `00` international prefix (e.g. 00919361489738)
  const digitsOnly = normalizePhone(trimmed);
  if (!digitsOnly) return { phone: null };

  // Must have at least 7 digits to be a plausible phone number; fewer
  // than 7 digits (e.g. student IDs like 12345 or years like 2026) are
  // rejected.
  if (digitsOnly.length < 7 || digitsOnly.length > 15) {
    return { phone: null };
  }

  const country = findPhoneCountry(defaultCountryCode);
  if (!country) {
    return { phone: null, missingCountryCode: true };
  }

  const nationalDigits = digitsOnly.startsWith('0')
    ? digitsOnly.slice(1)
    : digitsOnly;
  const combined = `${country.callingCode}${nationalDigits}`;
  if (!isValidE164(combined)) {
    return { phone: null };
  }
  return { phone: `+${combined}` };
}

function isLikelyHeaderLine(line: string): boolean {
  const parts = line
    .split(/[,;\t|]/)
    .map((p) => p.trim().toLowerCase().replace(/^["']|["']$/g, ''))
    .filter(Boolean);
  if (parts.length === 0) return false;
  return parts.some((p) => CSV_HEADER_WORDS.has(p)) && !parts.some((p) => /\d{7,}/.test(p));
}

function hasPhoneCharacters(token: string): boolean {
  const trimmed = token.trim();
  if (!trimmed) return false;
  if (DATE_LIKE_RE.test(trimmed) || TIME_LIKE_RE.test(trimmed)) return false;
  // Contains at least 4 digits and only phone-formatting characters
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 4) return false;
  return /^[+\d\s().-]+$/.test(trimmed);
}

function cleanName(raw: string): string | undefined {
  const cleaned = raw.replace(/^["'\s-]+|["'\s-]+$/g, '').trim();
  if (!cleaned) return undefined;
  // Don't treat a pure number as a contact name
  if (/^[+\d\s().-]+$/.test(cleaned)) return undefined;
  return cleaned;
}

interface RawCandidate {
  rawPhone: string;
  name?: string;
}

function extractCandidatesFromLine(line: string): {
  candidates: RawCandidate[];
  ignored: boolean;
} {
  const trimmed = line.trim();
  if (!trimmed) return { candidates: [], ignored: true };
  if (trimmed.startsWith('#') || trimmed.startsWith('//')) {
    return { candidates: [], ignored: true };
  }
  if (isLikelyHeaderLine(trimmed)) {
    return { candidates: [], ignored: true };
  }

  // Split by comma, semicolon, tab, or pipe
  const parts = trimmed
    .split(/[,;\t|]/)
    .map((p) => p.trim().replace(/^["']|["']$/g, ''))
    .filter(Boolean);

  if (parts.length === 0) return { candidates: [], ignored: true };

  // Case 1: Multiple parts on the line (e.g. "9361489738, 9876543210" OR "9361489738, AJ Academy" OR "AJ Academy, 9361489738")
  if (parts.length >= 2) {
    const phoneParts = parts.filter((p) => hasPhoneCharacters(p));
    const textParts = parts.filter((p) => !hasPhoneCharacters(p));

    if (phoneParts.length === 0) {
      // Check if any part looks like an invalid short numeric attempt vs pure prose/date
      const numericOnly = parts.filter((p) => /^\d+$/.test(p));
      if (numericOnly.length > 0 && parts.every((p) => /^\d+$/.test(p))) {
        return {
          candidates: numericOnly.map((rawPhone) => ({ rawPhone })),
          ignored: false,
        };
      }
      return { candidates: [], ignored: true };
    }

    // Single phone + name(s) on the line
    if (phoneParts.length === 1 && textParts.length >= 1) {
      const name = cleanName(textParts.join(' '));
      return {
        candidates: [{ rawPhone: phoneParts[0], name }],
        ignored: false,
      };
    }

    // Multiple numbers on the line (Example B: "9361489738, 9876543210, 9123456789")
    return {
      candidates: phoneParts.map((rawPhone) => ({ rawPhone })),
      ignored: false,
    };
  }

  // Case 2: Single segment on the line — could be:
  //   - "9361489738"
  //   - "+91 9361489738"
  //   - "9361489738 - AJ Academy" or "9361489738: AJ Academy" or "9361489738 AJ Academy"
  const single = parts[0];
  if (hasPhoneCharacters(single)) {
    return { candidates: [{ rawPhone: single }], ignored: false };
  }

  const inlineMatch = single.match(
    /^([+]?[\d][\d\s().-]{5,18}\d)\s*(?:[-–—:]\s*|\s+)(.+)$/,
  );
  if (inlineMatch) {
    const rawPhone = inlineMatch[1].trim();
    const name = cleanName(inlineMatch[2]);
    return { candidates: [{ rawPhone, name }], ignored: false };
  }

  const trailingMatch = single.match(
    /^(.+?)\s*(?:[-–—:]\s*|\s+)([+]?[\d][\d\s().-]{5,18}\d)$/,
  );
  if (trailingMatch) {
    const name = cleanName(trailingMatch[1]);
    const rawPhone = trailingMatch[2].trim();
    return { candidates: [{ rawPhone, name }], ignored: false };
  }

  // Unrelated text, dates, or short IDs
  return { candidates: [], ignored: true };
}

function finalizeCandidates(
  format: RecipientImportFormat,
  candidates: RawCandidate[],
  ignoredCount: number,
  defaultCountryCode?: string | null,
): ParseRecipientImportResult {
  const seen = new Set<string>();
  const contacts: BroadcastCsvContact[] = [];
  const invalidSamples: string[] = [];
  let invalidCount = 0;
  let duplicateCount = 0;
  let missingCountryCodeCount = 0;

  for (const c of candidates) {
    const normalized = normalizePhoneCandidate(c.rawPhone, defaultCountryCode);
    if (!normalized.phone) {
      invalidCount++;
      if (normalized.missingCountryCode) missingCountryCodeCount++;
      if (invalidSamples.length < 5) invalidSamples.push(c.rawPhone);
      continue;
    }

    const dedupeKey = normalizePhone(normalized.phone);
    if (seen.has(dedupeKey)) {
      duplicateCount++;
      continue;
    }
    seen.add(dedupeKey);
    contacts.push(
      c.name ? { phone: normalized.phone, name: c.name } : { phone: normalized.phone },
    );
  }

  const summary: RecipientImportSummary = {
    format,
    totalEntries: candidates.length,
    validCount: contacts.length,
    invalidCount,
    duplicateCount,
    ignoredCount,
    missingCountryCodeCount,
    contacts,
    invalidSamples,
  };

  if (contacts.length === 0) {
    return { ok: false, error: 'no_valid_rows', summary };
  }

  return { ok: true, summary };
}

export function parseBroadcastTxt(
  text: string,
  options?: { defaultCountryCode?: string | null },
): ParseRecipientImportResult {
  const stripped = text.replace(/^\uFEFF/, '');
  if (!stripped.trim()) {
    return { ok: false, error: 'empty_file' };
  }

  const lines = stripped.split(/\r?\n/);
  const candidates: RawCandidate[] = [];
  let ignoredCount = 0;

  for (const line of lines) {
    const res = extractCandidatesFromLine(line);
    if (res.ignored) {
      ignoredCount++;
    } else {
      candidates.push(...res.candidates);
    }
  }

  if (candidates.length === 0) {
    return { ok: false, error: 'no_valid_rows' };
  }

  return finalizeCandidates(
    'txt',
    candidates,
    ignoredCount,
    options?.defaultCountryCode,
  );
}

export function parseBroadcastCsvImport(
  text: string,
  options?: { defaultCountryCode?: string | null },
): ParseRecipientImportResult {
  const stripped = text.replace(/^\uFEFF/, '');
  if (!stripped.trim()) {
    return { ok: false, error: 'empty_file' };
  }

  const { rows, hasPhoneColumn } = parseContactCsv(stripped);
  if (!hasPhoneColumn) {
    return { ok: false, error: 'missing_phone_column' };
  }

  const candidates: RawCandidate[] = rows.map((r) => ({
    rawPhone: r.phone,
    name: r.name,
  }));

  return finalizeCandidates(
    'csv',
    candidates,
    0,
    options?.defaultCountryCode,
  );
}

function cellToString(value: ExcelJS.CellValue): string {
  if (value == null) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value).trim();
  }
  if (value instanceof Date) return '';
  if (typeof value === 'object') {
    if ('text' in value && typeof value.text === 'string') return value.text.trim();
    if ('result' in value && value.result != null) return String(value.result).trim();
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText.map((r) => r.text).join('').trim();
    }
  }
  return '';
}

export async function parseBroadcastExcel(
  buffer: ArrayBuffer | Uint8Array,
  options?: { defaultCountryCode?: string | null },
): Promise<ParseRecipientImportResult> {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (bytes.byteLength === 0) {
    return { ok: false, error: 'empty_file' };
  }

  // Legacy BIFF8 `.xls` starts with D0 CF 11 E0; exceljs only parses OOXML (.xlsx)
  if (
    bytes.byteLength >= 4 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0
  ) {
    return {
      ok: false,
      error: 'excel_parse_failed',
      message:
        'Legacy binary .xls files are not supported. Please save as .xlsx, .csv, or .txt.',
    };
  }

  try {
    const workbook = new ExcelJS.Workbook();
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    await workbook.xlsx.load(
      copy.buffer as unknown as Parameters<typeof workbook.xlsx.load>[0],
    );
    const sheet = workbook.worksheets[0];
    if (!sheet || sheet.rowCount === 0) {
      return { ok: false, error: 'empty_file' };
    }

    const lines: string[] = [];
    sheet.eachRow({ includeEmpty: false }, (row) => {
      const cells: string[] = [];
      row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        cells[colNumber - 1] = cellToString(cell.value);
      });
      const joined = cells.map((c) => c ?? '').join(',');
      if (joined.replace(/,/g, '').trim()) {
        lines.push(joined);
      }
    });

    if (lines.length === 0) {
      return { ok: false, error: 'empty_file' };
    }

    const csvText = lines.join('\n');
    const csvResult = parseBroadcastCsvImport(csvText, options);
    if (csvResult.ok) {
      return {
        ok: true,
        summary: { ...csvResult.summary, format: 'excel' },
      };
    }

    // Fallback: headerless Excel sheet (e.g. column A of phone numbers)
    if (csvResult.error === 'missing_phone_column') {
      const txtResult = parseBroadcastTxt(csvText, options);
      if (txtResult.ok) {
        return {
          ok: true,
          summary: { ...txtResult.summary, format: 'excel' },
        };
      }
      return txtResult;
    }

    return csvResult;
  } catch {
    return {
      ok: false,
      error: 'excel_parse_failed',
      message: 'Could not read Excel workbook. Ensure it is a valid .xlsx file.',
    };
  }
}

export async function parseRecipientFile(
  file: { name: string; type?: string; size: number; text: () => Promise<string>; arrayBuffer: () => Promise<ArrayBuffer> },
  options?: { defaultCountryCode?: string | null },
): Promise<ParseRecipientImportResult> {
  if (file.size === 0) {
    return { ok: false, error: 'empty_file' };
  }
  if (file.size > MAX_RECIPIENT_FILE_BYTES) {
    return { ok: false, error: 'file_too_large' };
  }

  const format = detectRecipientFileFormat(file.name, file.type);
  if (!format) {
    return { ok: false, error: 'unsupported_format' };
  }

  if (format === 'txt') {
    return parseBroadcastTxt(await file.text(), options);
  }
  if (format === 'csv') {
    return parseBroadcastCsvImport(await file.text(), options);
  }
  return parseBroadcastExcel(await file.arrayBuffer(), options);
}
