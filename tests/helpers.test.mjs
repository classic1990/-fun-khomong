// Unit tests for pure functions in public/js/helpers.js
// Run: node --test tests/
/* global parseUnifiedDate, getUnifiedDateSortKey, formatUnifiedDate, repairDateString, extractLastSixDocNo, timeToMinutes, sortTripsUnified, parseTicketRegex */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const src = fs.readFileSync(path.join(root, 'public/js/helpers.js'), 'utf8');

// --- Browser stubs ---
const store = new Map();
globalThis.localStorage = {
  getItem: k => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: k => store.delete(k),
};
globalThis.document = {
  body: {},
  getElementById: () => null,
  querySelectorAll: () => [],
};
globalThis.window = globalThis;

// Expose the functions we test (classic script shares scope via eval)
const expose = `
;Object.assign(window, {
  parseUnifiedDate, getUnifiedDateSortKey, formatUnifiedDate,
  repairDateString, extractLastSixDocNo, timeToMinutes,
  sortTripsUnified, parseTicketRegex,
});`;
eval(src + expose);

test('parseUnifiedDate handles BE 2-digit, BE 4-digit, AD, ISO', () => {
  assert.equal(parseUnifiedDate('5/3/69').yearAd, 2026);        // พ.ศ. 69 -> ค.ศ. 2026
  assert.equal(parseUnifiedDate('15/06/2569').yearAd, 2026);    // พ.ศ. 4 หลัก
  assert.equal(parseUnifiedDate('2026-01-05').adKey, 20260105); // ISO
  assert.equal(parseUnifiedDate('5/3/26').yearAd, 2026);        // ค.ศ. 2 หลัก
  assert.equal(parseUnifiedDate('32/13/2026'), null);           // invalid
  assert.equal(parseUnifiedDate(''), null);
});

test('parseUnifiedDate swaps day/month when month > 12', () => {
  const r = parseUnifiedDate('05/13/2026'); // day=5 month=13 -> swaps to 13/05
  assert.equal(r.day, 13);
  assert.equal(r.month, 5);
  assert.equal(parseUnifiedDate('25/13/2026'), null); // both >12 -> invalid
});

test('getUnifiedDateSortKey returns adKey or sentinel', () => {
  assert.equal(getUnifiedDateSortKey('01/01/2026'), 20260101);
  assert.equal(getUnifiedDateSortKey('not-a-date'), 99999999);
});

test('formatUnifiedDate normalizes display', () => {
  assert.equal(formatUnifiedDate('5/3/69'), '05/03/2026');
  assert.equal(formatUnifiedDate('2026-01-05'), '05/01/2026');
});

test('repairDateString pads and converts BE years', () => {
  assert.equal(repairDateString('5/3/69'), '05/03/2026');
  assert.equal(repairDateString('05/03/2026'), '05/03/2026');
  assert.equal(repairDateString('15/06/2569'), '15/06/2026');
  assert.equal(repairDateString('abc'), 'abc');
  assert.equal(repairDateString(''), '');
});

test('extractLastSixDocNo keeps last 6 digits', () => {
  assert.equal(extractLastSixDocNo('DOC-123456789'), '456789');
  assert.equal(extractLastSixDocNo('12'), '12');
  assert.equal(extractLastSixDocNo(''), '');
});

test('timeToMinutes parses HH:MM and HH.MM', () => {
  assert.equal(timeToMinutes('08:30'), 510);
  assert.equal(timeToMinutes('8.05'), 485);
  assert.equal(timeToMinutes(''), 999999);
  assert.equal(timeToMinutes('bad'), 999999);
});

test('sortTripsUnified orders by unified date then tripNo', () => {
  const trips = [
    { date: '10/01/2026', tripNo: '2' },
    { date: '05/01/2569', tripNo: '9' },  // BE -> sorts before AD Jan 10
    { date: '05/01/2026', tripNo: '1' },
  ];
  const sorted = sortTripsUnified(trips);
  assert.deepEqual(sorted.map(t => t.tripNo), ['1', '9', '2']);
});

test('parseTicketRegex extracts date and cubes from bill text', () => {
  const text = [
    'บริษัท ตัวอย่าง',
    'วันที่ 05/01/2026',
    'เลขที่เอกสาร 123456789',
    'หน่วยงาน: โครงการทดสอบ',
    'จำนวน (ลบ.ม.) 12.5',
    'ระยะทางขาเดียว 15 กม.',
  ].join('\n');
  const r = parseTicketRegex(text);
  assert.equal(r.date, '05/01/26');
  assert.equal(r.ticketNo, '456789'); // last 6 digits of doc no
  assert.equal(r.destination, 'โครงการทดสอบ');
  assert.equal(r.cubes, '12.5');
  assert.equal(r.oneWayDist, '15');
});
