import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import {
  MAX_RECIPIENT_FILE_BYTES,
  detectRecipientFileFormat,
  parseBroadcastCsvImport,
  parseBroadcastExcel,
  parseBroadcastTxt,
  parseRecipientFile,
} from './broadcast-recipient-import';

describe('detectRecipientFileFormat', () => {
  it('recognizes txt, csv, xlsx, and xls files', () => {
    expect(detectRecipientFileFormat('numbers.txt')).toBe('txt');
    expect(detectRecipientFileFormat('contacts.CSV')).toBe('csv');
    expect(detectRecipientFileFormat('list.xlsx')).toBe('excel');
    expect(detectRecipientFileFormat('legacy.xls')).toBe('excel');
    expect(detectRecipientFileFormat('image.png', 'image/png')).toBeNull();
  });
});

describe('parseBroadcastTxt', () => {
  it('parses one phone number per line with default country code', () => {
    const input = `
9361489738
9876543210
9123456789
9000012345
`;
    const res = parseBroadcastTxt(input, { defaultCountryCode: '91' });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.summary.validCount).toBe(4);
    expect(res.summary.contacts).toEqual([
      { phone: '+919361489738' },
      { phone: '+919876543210' },
      { phone: '+919123456789' },
      { phone: '+919000012345' },
    ]);
  });

  it('parses comma-separated numbers on a single line', () => {
    const res = parseBroadcastTxt('9361489738, 9876543210, 9123456789', {
      defaultCountryCode: '91',
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.summary.validCount).toBe(3);
    expect(res.summary.contacts.map((c) => c.phone)).toEqual([
      '+919361489738',
      '+919876543210',
      '+919123456789',
    ]);
  });

  it('preserves international numbers without prepending default country code', () => {
    const input = `
+919361489738
+1 415-555-0123
+44 7911 123456
9876543210
`;
    const res = parseBroadcastTxt(input, { defaultCountryCode: '91' });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.summary.validCount).toBe(4);
    expect(res.summary.contacts.map((c) => c.phone)).toEqual([
      '+919361489738',
      '+14155550123',
      '+447911123456',
      '+919876543210',
    ]);
  });

  it('extracts numbers with names in comma, dash, and reversed formats', () => {
    const input = `
9361489738, AJ Academy
9876543210, Student
AJ Tutor, 9123456789
9000012345 - Customer
`;
    const res = parseBroadcastTxt(input, { defaultCountryCode: '91' });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.summary.contacts).toEqual([
      { phone: '+919361489738', name: 'AJ Academy' },
      { phone: '+919876543210', name: 'Student' },
      { phone: '+919123456789', name: 'AJ Tutor' },
      { phone: '+919000012345', name: 'Customer' },
    ]);
  });

  it('deduplicates repeated numbers and counts invalid numbers', () => {
    const input = `
+919361489738
9361489738
+91 93614 89738
12345
+0123456789
+919876543210
`;
    const res = parseBroadcastTxt(input, { defaultCountryCode: '91' });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.summary.validCount).toBe(2);
    expect(res.summary.duplicateCount).toBe(2);
    expect(res.summary.invalidCount).toBe(2);
    expect(res.summary.totalEntries).toBe(6);
  });

  it('does not mistake dates or student IDs for phone numbers', () => {
    const input = `
# Batch exported on 2026-01-02
2026-01-02
02/01/2026
Student ID: 10452
Welcome to the list
+919361489738
`;
    const res = parseBroadcastTxt(input, { defaultCountryCode: '91' });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.summary.validCount).toBe(1);
    expect(res.summary.contacts).toEqual([{ phone: '+919361489738' }]);
    expect(res.summary.ignoredCount).toBeGreaterThanOrEqual(4);
  });

  it('flags local numbers as needing country code when none is set', () => {
    const res = parseBroadcastTxt('9361489738\n9876543210');
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toBe('no_valid_rows');
    expect(res.summary?.missingCountryCodeCount).toBe(2);
  });

  it('rejects empty files', () => {
    const res = parseBroadcastTxt('   \n\n  ');
    expect(res).toEqual({ ok: false, error: 'empty_file' });
  });

  it('handles large TXT files (5,000+ lines) cleanly', () => {
    const lines = Array.from({ length: 5000 }, (_, i) => `+9190000${String(i).padStart(5, '0')}`);
    const res = parseBroadcastTxt(lines.join('\n'));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.summary.validCount).toBe(5000);
    expect(res.summary.duplicateCount).toBe(0);
  });
});

describe('parseBroadcastCsvImport & parseBroadcastExcel', () => {
  it('parses CSV with phone + name and optional defaultCountryCode', () => {
    const csv = 'phone,name\n9361489738,AJ Academy\n+14155550123,Alice\n9361489738,Dup\n';
    const res = parseBroadcastCsvImport(csv, { defaultCountryCode: '91' });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.summary.validCount).toBe(2);
    expect(res.summary.duplicateCount).toBe(1);
    expect(res.summary.contacts).toEqual([
      { phone: '+919361489738', name: 'AJ Academy' },
      { phone: '+14155550123', name: 'Alice' },
    ]);
  });

  it('parses .xlsx workbook with phone and name columns', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Contacts');
    ws.addRow(['phone', 'name']);
    ws.addRow(['+919361489738', 'AJ Academy']);
    ws.addRow(['9876543210', 'Student']);
    const buf = await wb.xlsx.writeBuffer();

    const res = await parseBroadcastExcel(buf as ArrayBuffer, {
      defaultCountryCode: '91',
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.summary.format).toBe('excel');
    expect(res.summary.validCount).toBe(2);
    expect(res.summary.contacts).toEqual([
      { phone: '+919361489738', name: 'AJ Academy' },
      { phone: '+919876543210', name: 'Student' },
    ]);
  });
});

describe('parseRecipientFile', () => {
  it('rejects unsupported formats and oversized files', async () => {
    const bad = await parseRecipientFile({
      name: 'notes.pdf',
      type: 'application/pdf',
      size: 100,
      text: async () => '',
      arrayBuffer: async () => new ArrayBuffer(0),
    });
    expect(bad).toEqual({ ok: false, error: 'unsupported_format' });

    const huge = await parseRecipientFile({
      name: 'big.txt',
      type: 'text/plain',
      size: MAX_RECIPIENT_FILE_BYTES + 1,
      text: async () => '',
      arrayBuffer: async () => new ArrayBuffer(0),
    });
    expect(huge).toEqual({ ok: false, error: 'file_too_large' });
  });
});
