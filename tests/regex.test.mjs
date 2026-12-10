// Unit tests for parseTicketRegex in public/js/helpers.js
/* global parseTicketRegex */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const src = fs.readFileSync(path.join(root, 'public/js/helpers.js'), 'utf8');

// --- Browser stubs ---
globalThis.window = globalThis;
globalThis.extractLastSixDocNo = (raw) => {
  const str = String(raw ?? '').trim();
  const digits = str.replace(/\D/g, '');
  return digits.length >= 6 ? digits.slice(-6) : digits;
};
globalThis.sanitizeThaiText = (t) => t.trim();

// Load the script
const scriptToEval = src + `
;Object.assign(window, { parseTicketRegex });
`;
eval(scriptToEval);

test('parseTicketRegex: CPAC style ticket', () => {
  const text = `
    CPAC Concrete
    หน่วยผลิต: SU32-สัตหีบ
    เลขที่เอกสาร: 800123456
    วันที่: 10/12/2026
    หน่วยงาน: มอเตอร์เวย์ สาย 7
    จำนวน (ลบ.ม.): 5.5
    เวลาออก: 08:30
  `;
  const r = parseTicketRegex(text);
  assert.equal(r.date, '10/12/26');
  assert.equal(r.ticketNo, '123456');
  assert.equal(r.plant, 'SU32-สัตหีบ');
  assert.equal(r.destination, 'มอเตอร์เวย์ สาย 7');
  assert.equal(r.cubes, '5.5');
  assert.equal(r.leaveTime, '08:30');
});

test('parseTicketRegex: Asia Cement style ticket', () => {
  const text = `
    บริษัท เอเชียผลิตภัณฑ์ซีเมนต์ จำกัด
    เลขที่ใบส่งของ: ACP-99008877
    วันที่ออกสินค้า: 15-06-2569
    โครงการ: ก่อสร้างสะพานข้ามแม่น้ำ
    ปริมาณ (m3): 10.0
    เวลา: 13.45
  `;
  const r = parseTicketRegex(text);
  assert.equal(r.date, '15/06/69');
  assert.equal(r.ticketNo, '008877');
  assert.equal(r.destination, 'ก่อสร้างสะพานข้ามแม่น้ำ');
  assert.equal(r.cubes, '10.0');
  assert.equal(r.leaveTime, '13:45');
});

test('parseTicketRegex: Noisy OCR with mixed content', () => {
  const text = `
    ใบส่งสินค้้า / Delivery Ticket
    No. 123456
    Date 20/11/26
    Customer: หจก. ระยองการช่าง (สำนักงานใหญ่)
    Qty 7.50 m3
    Time 10:15
  `;
  const r = parseTicketRegex(text);
  assert.equal(r.date, '20/11/26');
  assert.equal(r.ticketNo, '345620');
  assert.equal(r.destination, 'Customer: หจก. ระยองการช่าง (สำนักงานใหญ่)');
  assert.equal(r.cubes, '7.50');
  assert.equal(r.leaveTime, '10:15');
});

test('parseTicketRegex: Fallback for ticket number (long digits)', () => {
  const text = `
    Some header
    Reference: 99887766
    Date: 10/12/2026
  `;
  const r = parseTicketRegex(text);
  assert.equal(r.ticketNo, '');
});

test('parseTicketRegex: Handles Thai characters in keywords', () => {
  const text = `
    จำนวนคิว: 6.25
    หน้างาน: จุดส่งของ นิคมอุตสาหกรรม
  `;
  const r = parseTicketRegex(text);
  assert.equal(r.cubes, '6.25');
  assert.equal(r.destination, 'จุดส่งของ นิคมอุตสาหกรรม');
});
