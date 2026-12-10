import fs from 'node:fs';
import path from 'node:path';

const targetDir = fs.existsSync('public') ? 'public' : '.';
const appPath = path.join(targetDir, 'app.js');
const htmlPath = path.join(targetDir, 'index.html');
const swPath = path.join(targetDir, 'sw.js');

// 1. เพิ่มฟังก์ชันช่วยตรวจ URL/Key เบื้องต้นใน app.js
if (fs.existsSync(appPath)) {
  let appCode = fs.readFileSync(appPath, 'utf8');
  if (!appCode.includes('function isValidGeminiKeyFormat(')) {
    const helperCode = `
function isValidGeminiKeyFormat(key) {
  const k = String(key || '').trim();
  if (!k) return false;
  return /^AIza[0-9A-Za-z_-]{20,}$/.test(k);
}

function isValidGasWebAppUrl(url) {
  const u = String(url || '').trim();
  return /^https:\\/\\/script\\.google\\.com\\/macros\\/s\\/[A-Za-z0-9_-]+\\/exec(?:\\?.*)?$/.test(u);
}
`;
    appCode = appCode.replace('function updateConnUI() {', `${helperCode}\nfunction updateConnUI() {`);
  }

  // อัปเดตข้อความแจ้งสถานะการเชื่อมต่อให้ชัดเจนขึ้น
  appCode = appCode.replace(
    "'ตั้งค่า Google Sheet แล้ว (ตรวจสอบการบันทึกในชีต)'",
    "isValidGasWebAppUrl(url) ? 'พร้อมเชื่อม Google Sheet (ตรวจสอบการบันทึกในชีต)' : 'ตั้งค่า URL แล้ว (ควรลงท้ายด้วย /exec)'"
  );

  fs.writeFileSync(appPath, appCode, 'utf8');
  console.log(`✅ อัปเดต ${appPath} สำเร็จ`);
}

// 2. อัปเดตโค้ดใน #appsScriptBox ของ index.html ให้มีฟังก์ชันทดสอบเขียน/อ่านแถวที่ 7 คอลัมน์ 22
if (fs.existsSync(htmlPath)) {
  let htmlCode = fs.readFileSync(htmlPath, 'utf8');
  const startMarker = '<textarea id="appsScriptBox" readonly rows="8" class="w-full font-mono text-[11px] bg-slate-900 text-emerald-300 p-3 rounded-xl focus:outline-none">';
  const endMarker = '</textarea>';
  const sIdx = htmlCode.indexOf(startMarker);
  const eIdx = sIdx !== -1 ? htmlCode.indexOf(endMarker, sIdx + startMarker.length) : -1;

  if (sIdx !== -1 && eIdx !== -1) {
    const newGasScript = `
/**
 * ระบบบันทึกการปฏิบัติงานรถโม่ปูน — Google Apps Script (พร้อมตัวทดสอบในตัว)
 * ชีต: ใบบันทึกเที่ยวรถ | หัวตาราง: แถว 6 | ข้อมูลเริ่ม: แถว 7 | รหัสรายการ: คอลัมน์ 22 (V)
 */
const CONFIG = Object.freeze({
  SPREADSHEET_ID: '',
  SHEET_NAME: 'ใบบันทึกเที่ยวรถ',
  HEADER_ROW: 6,
  DATA_START_ROW: 7,
  COLUMN_COUNT: 22,
  ID_COLUMN: 22
});

const HEADERS = [
  'บริษัท', 'ประจำเดือน', 'ทะเบียนรถ', 'ชื่อคนขับ', 'เบอร์โทร',
  'ว/ด/ป', 'ลำดับเที่ยว', 'ต้นทาง', 'หน่วยงาน', 'เลขที่ส่ง',
  'เวลาออกแพล้นท์', 'เลขไมล์ออก', 'เวลาถึงหน้างาน', 'เลขไมล์ถึง',
  'ระยะทางรถหนัก', 'เริ่มหมุน', 'หมุนเสร็จ', 'เวลากลับแพล้นท์',
  'เลขไมล์กลับ', 'จำนวนคิว', 'เวลาบันทึก', 'รหัสรายการ'
];

// กดปุ่ม Run ฟังก์ชันนี้ใน Apps Script เพื่อทดสอบเขียนแถวที่ 7 คอลัมน์ 22 และอ่านกลับ
function testSheetInsertAndRead() {
  const testId = 'TEST-ROW7-COL22';
  const sample = {
    postData: {
      contents: JSON.stringify({
        id: testId,
        company: 'เสริมสิน',
        month: 'ธันวาคม 2569',
        plate: '70-0000',
        driver: 'ทดสอบระบบ',
        phone: '0800000000',
        date: '07/12/2026',
        tripNo: '999',
        origin: 'Plant',
        destination: 'ทดสอบเขียนแถว 7 คอลัมน์ 22',
        ticketNo: '999999',
        leaveTime: '08:00',
        leaveOdo: '1000',
        arriveTime: '08:20',
        arriveOdo: '1010',
        loadedDist: '10',
        pourStart: '08:25',
        pourEnd: '08:40',
        returnTime: '09:00',
        returnOdo: '1020',
        cubes: '5'
      })
    }
  };
  const postRes = JSON.parse(doPost(sample).getContent());
  const getRes = JSON.parse(doGet({}).getContent());
  const found = (getRes.trips || []).find(function(x) { return String(x.id) === testId; });
  Logger.log('POST result: ' + JSON.stringify(postRes));
  Logger.log('Found row in doGet: ' + JSON.stringify(found));
}

function doGet(e) {
  try {
    const sheet = getSheet_();
    ensureHeaders_(sheet);
    const lastRow = sheet.getLastRow();
    const trips = [];
    if (lastRow >= CONFIG.DATA_START_ROW) {
      const rowCount = lastRow - CONFIG.DATA_START_ROW + 1;
      const rows = sheet.getRange(CONFIG.DATA_START_ROW, 1, rowCount, CONFIG.COLUMN_COUNT).getDisplayValues();
      rows.forEach(function(r, index) {
        if (!r.some(function(value) { return String(value).trim() !== ''; })) return;
        trips.push({
          id: r[21] || ('sheet-row-' + (CONFIG.DATA_START_ROW + index)),
          company: r[0] || '', month: r[1] || '', plate: r[2] || '',
          driver: r[3] || '', phone: r[4] || '', date: r[5] || '',
          tripNo: r[6] || '', origin: r[7] || '', destination: r[8] || '',
          ticketNo: r[9] || '', leaveTime: r[10] || '', leaveOdo: r[11] || '',
          arriveTime: r[12] || '', arriveOdo: r[13] || '', loadedDist: r[14] || '',
          pourStart: r[15] || '', pourEnd: r[16] || '', returnTime: r[17] || '',
          returnOdo: r[18] || '', cubes: r[19] || '', savedAt: r[20] || '',
          synced: true
        });
      });
    }
    return json_({ status: 'success', sheet: CONFIG.SHEET_NAME, count: trips.length, trips: trips });
  } catch (error) {
    return json_({ status: 'error', message: error && error.message ? error.message : String(error) });
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    if (!e || !e.postData || !e.postData.contents) throw new Error('ไม่พบข้อมูลที่ส่งเข้ามา');
    const data = JSON.parse(e.postData.contents);
    if (!data || typeof data !== 'object') throw new Error('รูปแบบข้อมูลไม่ถูกต้อง');

    const sheet = getSheet_();
    ensureHeaders_(sheet);
    const id = String(data.id || Utilities.getUuid()).trim();
    const rowValues = [
      clean_(data.company), clean_(data.month), clean_(data.plate),
      clean_(data.driver), clean_(data.phone), clean_(data.date),
      clean_(data.tripNo), clean_(data.origin || 'Plant'), clean_(data.destination),
      clean_(data.ticketNo), clean_(data.leaveTime), clean_(data.leaveOdo),
      clean_(data.arriveTime), clean_(data.arriveOdo), clean_(data.loadedDist),
      clean_(data.pourStart), clean_(data.pourEnd), clean_(data.returnTime),
      clean_(data.returnOdo), clean_(data.cubes),
      Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm:ss'),
      id
    ];

    const targetRow = findRowById_(sheet, id);
    const row = targetRow || Math.max(CONFIG.DATA_START_ROW, sheet.getLastRow() + 1);
    sheet.getRange(row, 1, 1, CONFIG.COLUMN_COUNT).setValues([rowValues]);
    SpreadsheetApp.flush();

    return json_({
      status: 'success',
      message: targetRow ? 'อัปเดตรายการแล้ว' : 'บันทึกรายการแล้ว',
      id: id,
      row: row
    });
  } catch (error) {
    return json_({ status: 'error', message: error && error.message ? error.message : String(error) });
  } finally {
    try { lock.releaseLock(); } catch (_) {}
  }
}

function getSheet_() {
  const spreadsheet = CONFIG.SPREADSHEET_ID
    ? SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID)
    : SpreadsheetApp.getActiveSpreadsheet();
  if (!spreadsheet) throw new Error('ไม่พบ Spreadsheet');
  let sheet = spreadsheet.getSheetByName(CONFIG.SHEET_NAME);
  if (!sheet) sheet = spreadsheet.insertSheet(CONFIG.SHEET_NAME);
  return sheet;
}

function ensureHeaders_(sheet) {
  const range = sheet.getRange(CONFIG.HEADER_ROW, 1, 1, CONFIG.COLUMN_COUNT);
  const current = range.getValues()[0];
  let changed = false;
  HEADERS.forEach(function(header, index) {
    if (String(current[index] || '').trim() === '') {
      current[index] = header;
      changed = true;
    }
  });
  if (changed) {
    range.setValues([current]);
    sheet.getRange(CONFIG.HEADER_ROW, 1, 1, CONFIG.COLUMN_COUNT)
      .setFontWeight('bold').setBackground('#1e293b').setFontColor('#ffffff')
      .setHorizontalAlignment('center').setVerticalAlignment('middle');
    sheet.setRowHeight(CONFIG.HEADER_ROW, 36);
  }
  sheet.setFrozenRows(Math.max(sheet.getFrozenRows(), CONFIG.HEADER_ROW));
}

function findRowById_(sheet, id) {
  const lastRow = sheet.getLastRow();
  if (lastRow < CONFIG.DATA_START_ROW) return 0;
  const count = lastRow - CONFIG.DATA_START_ROW + 1;
  const ids = sheet.getRange(CONFIG.DATA_START_ROW, CONFIG.ID_COLUMN, count, 1).getDisplayValues();
  const index = ids.findIndex(function(row) { return String(row[0]).trim() === id; });
  return index < 0 ? 0 : CONFIG.DATA_START_ROW + index;
}

function clean_(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return value;
  return String(value).trim();
}

function json_(object) {
  return ContentService.createTextOutput(JSON.stringify(object)).setMimeType(ContentService.MimeType.JSON);
}
`;
    htmlCode = htmlCode.slice(0, sIdx + startMarker.length) + newGasScript + htmlCode.slice(eIdx);
    fs.writeFileSync(htmlPath, htmlCode, 'utf8');
    console.log(`✅ อัปเดตโค้ด Apps Script ใน ${htmlPath} สำเร็จ`);
  }
}

// 3. อัปเดต CACHE_NAME ใน sw.js เป็น v7
if (fs.existsSync(swPath)) {
  let swCode = fs.readFileSync(swPath, 'utf8');
  swCode = swCode.replace(/const CACHE_NAME = 'mixer-logbook-v\d+';/, "const CACHE_NAME = 'mixer-logbook-v7';");
  fs.writeFileSync(swPath, swCode, 'utf8');
  console.log(`✅ อัปเดต CACHE_NAME ใน ${swPath} เป็น v7 สำเร็จ`);
}
