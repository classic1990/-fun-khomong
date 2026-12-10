import fs from 'node:fs';
import path from 'node:path';

const targetDir = fs.existsSync('public') ? 'public' : '.';
const filePath = path.join(targetDir, 'app.js');

if (!fs.existsSync(filePath)) {
  throw new Error(`ไม่พบไฟล์ ${filePath}`);
}

const backupDir = path.join(targetDir, `.backup_step2_${new Date().toISOString().replace(/[:.]/g, '-')}`);
fs.mkdirSync(backupDir, { recursive: true });
fs.copyFileSync(filePath, path.join(backupDir, 'app.js'));
console.log(`✅ สำรอง ${filePath} ไว้ที่ ${backupDir}/`);

let code = fs.readFileSync(filePath, 'utf8');

// 1. เพิ่ม state กัน syncAllPending ทำงานซ้อน
const stateAnchor = 'let autoSyncSuppress = 0;';
if (code.includes(stateAnchor) && !code.includes('let isSyncingPending = false;')) {
  code = code.replace(stateAnchor, `${stateAnchor}\nlet isSyncingPending = false;`);
}

// 2. ปรับ buildGasPayload ให้คง id เดิมไม่สุ่ม id ใหม่ซ้ำเมื่อเรียกซ้ำ
const oldBuildPayload = `function buildGasPayload(trip) {
  const profile = JSON.parse(localStorage.getItem(KEY_PROFILE) || '{}');
  return JSON.stringify({ ...profile, ...trip, id: trip.id || ('trip-' + Date.now()) });
}`;

const newBuildPayload = `function buildGasPayload(trip) {
  const profile = JSON.parse(localStorage.getItem(KEY_PROFILE) || '{}');
  const stableId = String((trip && trip.id) || '').trim() || ('trip-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7));
  if (trip && !trip.id) trip.id = stableId;
  return JSON.stringify({ ...profile, ...trip, id: stableId });
}`;

if (!code.includes(oldBuildPayload)) {
  throw new Error('ไม่พบฟังก์ชัน buildGasPayload ใน app.js');
}
code = code.replace(oldBuildPayload, newBuildPayload);

// 3. ตรวจโปรโตคอล https:// และกัน syncAllPending ซ้อนกัน
const oldSyncAllHead = `async function syncAllPending(options = {}) {
  const silent = !!(options && options.silent);
  const notify = (msg) => { if (!silent) showToast(msg); };
  const emptyResult = { confirmedCount: 0, unconfirmedCount: 0, failedCount: 0, pendingCount: 0 };

  if (currentRole !== 'owner') {
    if (!silent) showToast('คุณอยู่ใน "โหมดผู้ชม" ไม่สามารถดำเนินการนี้ได้');
    return emptyResult;
  }

  const url = (localStorage.getItem(KEY_GAS) || '').trim();
  if (!url) {
    notify('ยังไม่ตั้งค่า URL');
    return emptyResult;
  }`;

const newSyncAllHead = `async function syncAllPending(options = {}) {
  const silent = !!(options && options.silent);
  const notify = (msg) => { if (!silent) showToast(msg); };
  const emptyResult = { confirmedCount: 0, unconfirmedCount: 0, failedCount: 0, pendingCount: 0 };

  if (isSyncingPending) {
    return emptyResult;
  }

  if (currentRole !== 'owner') {
    if (!silent) showToast('คุณอยู่ใน "โหมดผู้ชม" ไม่สามารถดำเนินการนี้ได้');
    return emptyResult;
  }

  const url = (localStorage.getItem(KEY_GAS) || '').trim();
  if (!url) {
    notify('ยังไม่ตั้งค่า URL');
    return emptyResult;
  }
  if (!/^https:\/\//i.test(url)) {
    notify('URL ของ Google Apps Script ต้องขึ้นต้นด้วย https://');
    return emptyResult;
  }

  isSyncingPending = true;
  try {`;

if (!code.includes(oldSyncAllHead)) {
  throw new Error('ไม่พบส่วนต้นของ syncAllPending ใน app.js');
}
code = code.replace(oldSyncAllHead, newSyncAllHead);

const oldSyncAllTail = `  if (failedCount === 0 && unconfirmedCount === 0) {
    notify(\`ส่งและยืนยันครบ \${confirmedCount} รายการใน Google Sheet แล้ว\`);
  } else {
    notify(\`ยืนยันสำเร็จ \${confirmedCount} • รอยืนยัน \${unconfirmedCount} • ล้มเหลว \${failedCount} รายการ\`);
  }
  return result;
}`;

const newSyncAllTail = `  if (failedCount === 0 && unconfirmedCount === 0) {
    notify(\`ส่งและยืนยันครบ \${confirmedCount} รายการใน Google Sheet แล้ว\`);
  } else {
    notify(\`ยืนยันสำเร็จ \${confirmedCount} • รอยืนยัน \${unconfirmedCount} • ล้มเหลว \${failedCount} รายการ\`);
  }
  return result;
  } finally {
    isSyncingPending = false;
  }
}`;

if (!code.includes(oldSyncAllTail)) {
  throw new Error('ไม่พบส่วนท้ายของ syncAllPending ใน app.js');
}
code = code.replace(oldSyncAllTail, newSyncAllTail);

// 4. อัปเดต CACHE_NAME ใน sw.js เป็น v6
const swPath = path.join(targetDir, 'sw.js');
if (fs.existsSync(swPath)) {
  let swCode = fs.readFileSync(swPath, 'utf8');
  swCode = swCode.replace(/const CACHE_NAME = 'mixer-logbook-v\d+';/, "const CACHE_NAME = 'mixer-logbook-v6';");
  fs.writeFileSync(swPath, swCode, 'utf8');
  console.log(`✅ อัปเดต CACHE_NAME ใน ${swPath} เป็น v6 สำเร็จ`);
}

fs.writeFileSync(filePath, code, 'utf8');
console.log(`✅ อัปเดต ${filePath} สำเร็จ`);
