// Unit tests for public/js/odo-auto.js — cascadeAllOdometers logic
// Run: node --test tests/
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const src = fs.readFileSync(path.join(root, 'public/js/odo-auto.js'), 'utf8');

// --- Browser stubs (odo-auto.js is a classic script attaching to window) ---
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
  createElement: () => ({ style: {}, classList: { add() {}, remove() {} }, addEventListener() {} }),
};
globalThis.MutationObserver = class { observe() {} disconnect() {} };
globalThis.getComputedStyle = () => ({ display: 'block' });
globalThis.window = globalThis;
window.sortTripsUnified = list => [...list].sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')) || (parseInt(a.tripNo) || 0) - (parseInt(b.tripNo) || 0));

// Load the script once (IIFE installs window.cascadeAllOdometers etc.)
eval(src);

const cascade = () => window.cascadeAllOdometers();
const warnings = () => window.__LAST_ODO_WARNINGS__ || [];

function run(trips) {
  window.trips = trips;
  window.__LAST_ODO_WARNINGS__ = [];
  cascade();
  return trips;
}

test('chains leaveOdo from previous returnOdo when missing', () => {
  const trips = run([
    { id: '1', date: '2026-01-01', tripNo: '1', leaveOdo: '1000', arriveOdo: '1010', returnOdo: '1020', loadedDist: '10' },
    { id: '2', date: '2026-01-01', tripNo: '2', arriveOdo: '1030', returnOdo: '1040', loadedDist: '10' },
  ]);
  assert.equal(trips[1].leaveOdo, '1020');
  assert.equal(trips[1].__odoAuto.leaveOdo, true);
});

test('computes arriveOdo = leaveOdo + loadedDist and returnOdo = arrive + dist', () => {
  const trips = run([
    { id: '1', date: '2026-01-01', tripNo: '1', leaveOdo: '500', loadedDist: '7.5' },
  ]);
  const t = trips[0];
  assert.equal(t.arriveOdo, '507.5');
  assert.equal(t.returnOdo, '515');
  assert.equal(t.__odoAuto.arriveOdo, true);
  assert.equal(t.__odoAuto.returnOdo, true);
});

test('computes loadedDist from arriveOdo - leaveOdo when missing', () => {
  const trips = run([
    { id: '1', date: '2026-01-01', tripNo: '1', leaveOdo: '500', arriveOdo: '512', returnOdo: '524' },
  ]);
  assert.equal(trips[0].loadedDist, '12');
});

test('never overwrites user-entered conflicting leaveOdo — warns instead', () => {
  const trips = run([
    { id: '1', date: '2026-01-01', tripNo: '1', leaveOdo: '100', returnOdo: '120' },
    { id: '2', date: '2026-01-01', tripNo: '2', leaveOdo: '999', returnOdo: '1010' },
  ]);
  assert.equal(trips[1].leaveOdo, '999'); // untouched
  assert.ok(warnings().some(w => w.includes('ไม่ตรงกับไมล์กลับ')));
});

test('skips trip and warns when arriveOdo < leaveOdo', () => {
  const trips = run([
    { id: '1', date: '2026-01-01', tripNo: '1', leaveOdo: '500', arriveOdo: '480', loadedDist: '10' },
  ]);
  assert.equal(trips[0].returnOdo, undefined); // cascade stopped for this trip
  assert.ok(warnings().some(w => w.includes('น้อยกว่าเลขไมล์ออก')));
});

test('auto values get corrected on re-run; user values stay', () => {
  const trips = [
    { id: '1', date: '2026-01-01', tripNo: '1', leaveOdo: '100', returnOdo: '130' },
    { id: '2', date: '2026-01-01', tripNo: '2', leaveOdo: '130', arriveOdo: '140', loadedDist: '10' },
  ];
  run(trips);
  assert.equal(trips[1].returnOdo, '150'); // auto-filled
  // now user edits returnOdo manually -> marker cleared, next run must not touch
  trips[1].returnOdo = '155';
  trips[1].__odoAuto.returnOdo = false;
  run(trips);
  assert.equal(trips[1].returnOdo, '155');
});
