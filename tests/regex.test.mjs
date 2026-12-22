// Unit tests for parseTicketRegex in public/js/helpers.js
// Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeBrowserSandbox, loadScript } from './browser-env.mjs';

const ctx = makeBrowserSandbox({
  sanitizeThaiText: t => String(t ?? '').trim(),
});
loadScript(ctx, 'public/js/helpers.js');
const { parseTicketRegex } = ctx;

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
  assert.equal(r.ticketNo, '123456');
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

// ===== เคสเฉพาะใบส่งของโรงปูน: เลขซ้อนหลายชนิดบนใบเดียวกัน =====
// ต้องกันไม่ให้เลข S/O, ทะเบียนรถ, เบอร์โทร, เลขไมล์ และปี พ.ศ. 2 หลัก
// ไหลเข้า ticketNo
test('parseTicketRegex: cement slip — S/O no, plate, phone, odometer, BE 2-digit year', () => {
  const text = `
    บริษัท เอเชียซีเมนต์ (ประเทศไทย) จำกัด
    ใบส่งสินค้า / Delivery Note
    S/O No. 7700123
    วันที่ 15/06/69
    ทะเบียนรถ 70-1234    เบอร์โทร 081-234-5678
    เลขไมล์เริ่ม 234567
    หน่วยงาน: บมจ. ผลิตภัณฑ์คอนกรีตตัวอย่าง
    จำนวน (ลบ.ม.) 8.5
    เวลาที่ออก 13.45
  `;
  const r = parseTicketRegex(text);
  assert.equal(r.ticketNo, '700123'); // last 6 ของ S/O 7700123
  assert.equal(r.date, '15/06/69');
  assert.equal(r.cubes, '8.5');
  assert.equal(r.leaveTime, '13:45');
});

test('parseTicketRegex: fallback must not grab odometer, phone or plate', () => {
  const text = `
    ใบส่งสินค้า
    วันที่ 20/11/26
    ทะเบียนรถ 70-1234
    เบอร์โทร 0812345678
    เลขไมล์เริ่ม 345678
    เลขไมล์ถึง 345690
    หน่วยงาน: หจก. ทดสอบความแม่นยำ
    จำนวนคิว 7.5
  `;
  const r = parseTicketRegex(text);
  assert.equal(r.ticketNo, '');
  assert.equal(r.date, '20/11/26');
  assert.equal(r.cubes, '7.5');
});

test('parseTicketRegex: phone number after "No." must not become ticketNo', () => {
  const text = `
    Delivery Note
    Contact No. 0812345678
    วันที่ 01/12/26
    หน่วยงาน: บมจ. ตัวอย่าง
    จำนวน (ลบ.ม.) 5
  `;
  const r = parseTicketRegex(text);
  assert.equal(r.ticketNo, '');
});

test('parseTicketRegex: S/O-style doc number via fallback (7 digits)', () => {
  const text = `
    CPAC Concrete Products
    S/O. 1234567
    Date 05/01/69
    Project: มอเตอร์เวย์ สาย 7
    Qty 6.0 m3
    Time 09.30
  `;
  const r = parseTicketRegex(text);
  assert.equal(r.ticketNo, '234567');
  assert.equal(r.date, '05/01/69');
  assert.equal(r.destination, 'มอเตอร์เวย์ สาย 7');
  assert.equal(r.cubes, '6.0');
  assert.equal(r.leaveTime, '09:30');
});
