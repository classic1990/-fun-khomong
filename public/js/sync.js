// ===== sync — split from app.js (load order matters) =====

// ==========================================
// 11. SYNC & EXPORT
// ==========================================

function isAutoSyncEnabled() {
  return localStorage.getItem(KEY_AUTO_SYNC) !== '0';
}

function queueAutoSync(delay = 1000, reason = 'auto') {
  if (autoSyncSuppress > 0 || !isAutoSyncEnabled() || currentRole !== 'owner') return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  clearTimeout(autoSyncTimer);
  autoSyncTimer = setTimeout(() => {
    autoSyncTimer = null;
    syncAllPending({ silent: true, reason });
  }, Math.max(0, delay));
}

function buildGasPayload(trip) {
  const profile = JSON.parse(localStorage.getItem(KEY_PROFILE) || '{}');
  const token = (localStorage.getItem(KEY_GAS_TOKEN) || '').trim();
  return JSON.stringify({ token, ...profile, ...trip, id: trip.id || ('trip-' + Date.now()) });
}

function sendGasPayloadOnHide(url, body) {
  try {
    if (typeof navigator !== 'undefined' && navigator.sendBeacon && typeof Blob === 'function') {
      const blob = new Blob([body], { type: 'text/plain;charset=utf-8' });
      if (navigator.sendBeacon(url, blob)) return;
    }
    if (typeof fetch === 'function') {
      fetch(url, {
        method: 'POST',
        mode: 'no-cors',
        keepalive: true,
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body
      }).catch(() => {});
    }
  } catch (e) {}
}

function flushPendingOnHide() {
  if (!isAutoSyncEnabled() || currentRole !== 'owner') return;
  const url = (localStorage.getItem(KEY_GAS) || '').trim();
  if (!url || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;

  const pending = (Array.isArray(trips) ? trips : []).filter(t => t && !t.synced).slice(0, 30);
  pending.forEach((t, index) => {
    const payload = { ...t, id: t.id || (`trip-hide-${Date.now()}-${index}`) };
    sendGasPayloadOnHide(url, buildGasPayload(payload));
  });
}

async function syncSingle(id) {
  if (!checkOwner()) return;
  const url = localStorage.getItem(KEY_GAS);
  if (!url) {
    showToast('กรุณาตั้งค่า Google Apps Script URL ก่อน');
    openSettingsModal();
    return;
  }
  const t = trips.find(x => x.id === id);
  if (!t) return;

  try {
    showToast('กำลังส่งข้อมูล...');
    const res = await postToGas(t);
    if (res && res.confirmed) {
      t.synced = true;
      saveTrips();
      renderTrips();
      showToast('ส่งและยืนยันการบันทึกใน Google Sheet แล้ว');
    } else {
      renderTrips();
      showToast('ส่งคำขอแล้ว แต่ยังยืนยันผลไม่ได้ — จะถูกส่งซ้ำอัตโนมัติ');
    }
  } catch (e) {
    showToast('ส่งไม่สำเร็จ ตรวจสอบ URL หรืออินเทอร์เน็ต');
  }
}

// wrapper: กัน sync ทำงานซ้อนกัน (trigger จากหลายจุดพร้อมกัน)
// ถ้ามี sync ใหม่เข้ามาระหว่างกำลังส่ง → ตั้ง flag ให้รันซ้ำอีก 1 รอบหลังจบ
async function syncAllPending(options = {}) {
  const emptyResult = { confirmedCount: 0, unconfirmedCount: 0, failedCount: 0, pendingCount: 0 };
  if (autoSyncRunning) {
    autoSyncRerun = true;
    return emptyResult;
  }
  autoSyncRunning = true;
  try {
    return await syncAllPendingRun(options);
  } finally {
    autoSyncRunning = false;
    if (autoSyncRerun) {
      autoSyncRerun = false;
      queueAutoSync(500, 'queued');
    }
  }
}

async function syncAllPendingRun(options = {}) {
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
  }

  const pending = (Array.isArray(trips) ? trips : []).filter(x => x && !x.synced);
  if (pending.length === 0) {
    notify('ไม่มีข้อมูลค้างส่ง');
    return emptyResult;
  }

  if (!silent) showToast(`กำลังส่ง ${pending.length} รายการ...`);
  let confirmedCount = 0, unconfirmedCount = 0, failedCount = 0;
  for (let i = 0; i < pending.length; i++) {
    const t = pending[i];
    try {
      const res = await postToGas(t);
      if (res && res.confirmed) {
        t.synced = true;
        confirmedCount++;
      } else {
        unconfirmedCount++;
      }
    } catch (e) {
      failedCount++;
    }
    // เว้นจังหวะเล็กน้อยระหว่างรายการ — ไม่ให้ request รัวถี่เกิน
    // และคืน main thread ให้ UI ทำงานได้ระหว่างรอ (sync รัน background ลื่นขึ้น)
    if (i < pending.length - 1) {
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  autoSyncSuppress++;
  try {
    saveTrips();
  } finally {
    autoSyncSuppress--;
  }
  renderTrips();
  const result = { confirmedCount, unconfirmedCount, failedCount, pendingCount: pending.length };
  if (failedCount === 0 && unconfirmedCount === 0) {
    notify(`ส่งและยืนยันครบ ${confirmedCount} รายการใน Google Sheet แล้ว`);
  } else {
    notify(`ยืนยันสำเร็จ ${confirmedCount} • รอยืนยัน ${unconfirmedCount} • ล้มเหลว ${failedCount} รายการ`);
  }
  return result;
}

async function postToGas(trip) {
  const url = (localStorage.getItem(KEY_GAS) || '').trim();
  if (!url) throw new Error('ยังไม่ได้ตั้งค่า Google Apps Script URL');

  const body = buildGasPayload(trip);
  const headers = { 'Content-Type': 'text/plain;charset=utf-8' };

  // ลำดับที่ 1: ส่งแบบอ่าน response ได้ — Apps Script ContentService ส่ง JSON กลับมา
  // เฉพาะเมื่อ deploy เป็น Web app ปกติ จึงถือว่า confirmed=true เฉพาะ status:'success'
  try {
    const resp = await fetch(url, {
      method: 'POST',
      redirect: 'follow',
      headers,
      body
    });
    if (!resp.ok) throw new Error('HTTP ' + resp.status);

    let data = null;
    try { data = await resp.json(); } catch (_) { data = null; }
    if (data && typeof data === 'object') {
      if (data.status === 'error') {
        throw new Error(data.message || 'Apps Script ตอบกลับ error');
      }
      if (data.status === 'success') {
        return { sent: true, confirmed: true };
      }
    }
    // อ่าน response ได้แต่ไม่ใช่ JSON ของ GAS → ส่งแล้วแต่ยังยืนยันไม่ได้
    return { sent: true, confirmed: false };
  } catch (e) {
    // CORS block / network error → ลองส่งแบบ no-cors เพื่อให้ข้อมูลไปถึง Sheet
    // (GAS upsert ด้วย id เดิมอยู่แล้ว ส่งซ้ำได้ไม่เกิดแถวซ้ำ) แต่ต้องคงสถานะ pending
    const msg = String(e && e.message || e);
    const isNetworkOrCors = e instanceof TypeError || /failed to fetch|network|load failed/i.test(msg);
    if (!isNetworkOrCors) throw e;

    try {
      await fetch(url, {
        method: 'POST',
        mode: 'no-cors',
        redirect: 'follow',
        headers,
        body
      });
      return { sent: true, confirmed: false };
    } catch (_) {
      throw e;
    }
  }
}


function csvEscape(v) {
  const s = String(v ?? '');
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

function exportCSV() {
  const list = getFilteredTrips();
  if (!list.length) {
    showToast('ไม่มีข้อมูลสำหรับดาวน์โหลด');
    return;
  }

  const headers = ['ว/ด/ป', 'เที่ยว', 'ต้นทาง', 'หน่วยงาน', 'เลขบิล', 'เวลาออก', 'ไมล์ออก', 'เวลาถึง', 'ไมล์ถึง', 'ระยะทาง', 'เริ่มหมุน', 'เสร็จ', 'เวลากลับ', 'ไมล์กลับ', 'คิว', 'หมายเหตุ'];
  const rows = list.map(t => [
    t.date, t.tripNo, t.origin, t.destination, t.ticketNo,
    t.leaveTime, t.leaveOdo, t.arriveTime, t.arriveOdo, t.loadedDist,
    t.pourStart, t.pourEnd, t.returnTime, t.returnOdo, t.cubes, t.remark
  ]);

  const csv = '\uFEFF' + [headers, ...rows].map(r => r.map(csvEscape).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `mixer_logbook_${getTodayThai().replace(/\//g, '-')}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(a.href);
  showToast(`ดาวน์โหลด CSV ${list.length} รายการสำเร็จ`);
}

async function exportExcel() {
  const exportList = getFilteredTrips();
  if (!exportList.length) {
    showToast('ไม่มีข้อมูลสำหรับดาวน์โหลด');
    return;
  }
  try {
    await ensureXLSXLoaded();
  } catch (e) {
    showToast('โหลดไลบรารี Excel ไม่สำเร็จ — ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่');
    return;
  }

  const p = JSON.parse(localStorage.getItem(KEY_PROFILE) || '{}');
  const company = p.company || 'เสริมสิน';
  const plate = p.plate || '-';
  const driver = p.driver || '-';
  const month = p.month || '-';

  const data = [
    [`บริษัท: ${company} จำกัด`, '', '', '', '', '', '', '', '', '', '', '', '', '', ''],
    [`ทะเบียนรถ: ${plate} | คนขับ: ${driver} | ประจำเดือน: ${month}`, '', '', '', '', '', '', '', '', '', '', '', '', '', ''],
    [],
    ['ว/ด/ป', 'เที่ยว', 'ต้นทาง', 'หน่วยงาน', 'เลขบิล', 'เวลาออก', 'ไมล์ออก', 'เวลาถึง', 'ไมล์ถึง', 'ระยะทาง', 'เริ่มหมุน', 'เสร็จ', 'เวลากลับ', 'ไมล์กลับ', 'คิว']
  ];

  const sortedForExcel = sortTripsUnified(exportList);

  sortedForExcel.forEach(t => {
    data.push([
      t.date || '',
      t.tripNo || '',
      t.origin || '',
      t.destination || '',
      t.ticketNo || '',
      t.leaveTime || '',
      t.leaveOdo || '',
      t.arriveTime || '',
      t.arriveOdo || '',
      t.loadedDist || '',
      t.pourStart || '',
      t.pourEnd || '',
      t.returnTime || '',
      t.returnOdo || '',
      t.cubes || ''
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Logbook");

  XLSX.writeFile(wb, `mixer_logbook_${getTodayThai().replace(/\//g,'-')}.xlsx`);
  showToast('ดาวน์โหลดไฟล์ Excel (.xlsx) สำเร็จ');
}

// ==========================================
// 12. SETTINGS
// ==========================================

function loadSettings() {
  const gasEl = document.getElementById('settingGasUrl');
  const gasTokenEl = document.getElementById('settingGasToken');
  const gemEl = document.getElementById('settingGeminiKey');
  const autoSyncEl = document.getElementById('settingAutoSync');
  if (gasEl) gasEl.value = localStorage.getItem(KEY_GAS) || '';
  if (gasTokenEl) gasTokenEl.value = localStorage.getItem(KEY_GAS_TOKEN) || '';
  // แสดง key ที่บันทึกไว้เสมอ — อย่า clear ตาม scan mode เพราะ saveSettings() จะเขียนค่าว่างทับ key จริง
  if (gemEl) gemEl.value = localStorage.getItem(KEY_GEMINI) || '';
  if (autoSyncEl) autoSyncEl.checked = isAutoSyncEnabled();
  updateConnUI();
  if (typeof syncMapPlantUI === 'function') syncMapPlantUI();
}

function saveAutoSyncSetting() {
  const autoSyncEl = document.getElementById('settingAutoSync');
  if (!autoSyncEl) return;
  localStorage.setItem(KEY_AUTO_SYNC, autoSyncEl.checked ? '1' : '0');
  showToast(autoSyncEl.checked ? 'เปิด Auto-Sync อัตโนมัติแล้ว' : 'ปิด Auto-Sync อัตโนมัติแล้ว');
  if (autoSyncEl.checked) queueAutoSync(800, 'settings');
}

function saveSettings() {
  const gas = document.getElementById('settingGasUrl').value.trim();
  const gasTokenEl = document.getElementById('settingGasToken');
  const gasToken = gasTokenEl ? gasTokenEl.value.trim() : '';
  const gem = document.getElementById('settingGeminiKey').value.trim();
  const autoSyncEl = document.getElementById('settingAutoSync');
  localStorage.setItem(KEY_GAS, gas);
  localStorage.setItem(KEY_GAS_TOKEN, gasToken);
  localStorage.setItem(KEY_GEMINI, gem);
  if (autoSyncEl) localStorage.setItem(KEY_AUTO_SYNC, autoSyncEl.checked ? '1' : '0');
  updateConnUI();
  showToast('บันทึกการตั้งค่าแล้ว');
  if (autoSyncEl && autoSyncEl.checked) queueAutoSync(800, 'settings');
}

function exportTripsJSON() {
  try {
    const tripsData = localStorage.getItem(KEY_TRIPS) || '[]';
    const profileData = localStorage.getItem(KEY_PROFILE) || '{}';
    const backupObj = {
      version: '1.0',
      exportedAt: new Date().toISOString(),
      profile: JSON.parse(profileData),
      trips: JSON.parse(tripsData)
    };
    const blob = new Blob([JSON.stringify(backupObj, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const downloadAnchor = document.createElement('a');
    downloadAnchor.href = url;
    downloadAnchor.download = `fun-khomong-backup-${new Date().toISOString().slice(0,10)}.json`;
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    URL.revokeObjectURL(url);
    showToast('ส่งออกข้อมูล JSON สำเร็จแล้ว');
  } catch (e) {
    showToast('เกิดข้อผิดพลาดในการส่งออกข้อมูล');
  }
}

function restoreAutoBackup() {
  if (!checkOwner()) return;
  let snapshot = null;
  try {
    snapshot = JSON.parse(localStorage.getItem(KEY_AUTO_BACKUP) || 'null');
  } catch (e) {
    snapshot = null;
  }
  if (!snapshot || !Array.isArray(snapshot.trips)) {
    showToast('ยังไม่มีข้อมูล Auto-Backup ล่าสุด');
    return;
  }

  const { cleaned, errors } = validateImportTrips(snapshot.trips);
  if (errors.length) {
    showToast(`กู้คืนไม่สำเร็จ — Auto-Backup ไม่ผ่านการตรวจสอบ (${errors[0]})`);
    return;
  }

  const exportedAt = snapshot.exportedAt ? new Date(snapshot.exportedAt).toLocaleString('th-TH') : '-';
  askConfirm(
    'กู้คืน Auto-Backup ล่าสุด',
    `พบข้อมูลเที่ยววิ่ง ${cleaned.length} รายการ (บันทึกเมื่อ ${exportedAt}) — จะแทนที่ข้อมูลเดิมทั้งหมด ดำเนินการต่อ?`,
    'กู้คืน',
    () => {
      localStorage.setItem(KEY_TRIPS, JSON.stringify(cleaned));
      if (snapshot.profile && typeof snapshot.profile === 'object') {
        localStorage.setItem(KEY_PROFILE, JSON.stringify(snapshot.profile));
      }
      localStorage.setItem(KEY_RTDB_REPLACE, String(Date.now()));
      showToast('กู้คืน Auto-Backup แล้ว กำลังรีเฟรช...');
      setTimeout(() => location.reload(), 1000);
    },
    { skipHistory: true }
  );
}

// whitelist field ที่อนุญาตให้นำเข้า — กัน field แปลกปลอมหลุดเข้าระบบ
const IMPORT_SAFE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const IMPORT_SAFE_TICKET_RE = /^[0-9A-Za-z._-]{0,40}$/;
const IMPORT_STRING_FIELDS = ['date','tripNo','origin','destination','leaveTime','leaveOdo','arriveTime','arriveOdo','loadedDist','pourStart','pourEnd','returnTime','returnOdo','cubes','remark','plate','driver','mapDist'];

function sanitizeImportString(v, maxLen) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return String(v).replace(/[\u0000-\u001F\u007F]/g, ' ').slice(0, maxLen || 500).trim();
}

function validateImportTrips(list, options = {}) {
  const errors = [];
  const cleaned = [];
  const usedIds = new Set();
  list.forEach((item, idx) => {
    const tag = `รายการ #${idx + 1}`;
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      errors.push(`${tag}: ไม่ใช่วัตถุข้อมูล`);
      return;
    }
    const copy = {};
    // id: ต้องเป็น a-z A-Z 0-9 _ - เท่านั้น (กัน JS/HTML injection ผ่าน onclick)
    let id = item.id;
    if (id === undefined || id === null || String(id).trim() === '') {
      id = 'imp-' + Date.now() + '-' + idx;
    } else {
      id = String(id);
      if (!IMPORT_SAFE_ID_RE.test(id)) {
        errors.push(`${tag}: id "${String(id).slice(0, 40)}" มีอักขระที่ไม่อนุญาต`);
        return;
      }
    }
    if (usedIds.has(id)) {
      errors.push(`${tag}: id "${id}" ซ้ำกับรายการอื่น`);
      return;
    }
    usedIds.add(id);
    copy.id = id;
    // ticketNo: อนุญาตเฉพาะเลข/ตัวอักษรที่ใช้ในเลขเอกสารจริง
    if (item.ticketNo !== undefined && item.ticketNo !== null && String(item.ticketNo).trim() !== '') {
      const tk = String(item.ticketNo).trim();
      if (!IMPORT_SAFE_TICKET_RE.test(tk)) {
        errors.push(`${tag}: ticketNo "${tk.slice(0, 40)}" มีอักขระที่ไม่อนุญาต`);
        return;
      }
      copy.ticketNo = tk;
    } else {
      copy.ticketNo = '';
    }
    IMPORT_STRING_FIELDS.forEach(f => {
      if (item[f] !== undefined && item[f] !== null) {
        copy[f] = sanitizeImportString(item[f], f === 'remark' ? 2000 : 200);
      }
    });
    // เก็บ __odoAuto marker ไว้เฉพาะ field ที่เป็น true (ใช้กับ cascade ไมล์อัตโนมัติ)
    if (item.__odoAuto && typeof item.__odoAuto === 'object') {
      const keepAuto = {};
      ['leaveOdo', 'arriveOdo', 'returnOdo', 'loadedDist'].forEach(f => {
        if (item.__odoAuto[f] === true) keepAuto[f] = true;
      });
      if (Object.keys(keepAuto).length) copy.__odoAuto = keepAuto;
    }
    // import จากไฟล์ = ถือว่าเป็นข้อมูลใหม่ที่ยังไม่ยืนยันบน Sheet — บังคับ synced=false
    // (GAS upsert ด้วย id อยู่แล้ว ส่งซ้ำไม่เกิดแถวซ้ำ) ส่วน restoreAutoBackup ใช้ snapshot
    // ของเครื่องนี้ flag เดิมจึงยังถูกต้อง — คงค่า synced ตามต้นฉบับไว้
    copy.synced = options.forceUnsynced ? false : (item.synced === true);
    // import = ผู้ใช้ยืนยัน "แทนที่ข้อมูลเดิม" → ให้ชนะ conflict บน RTDB เสมอ
    copy.updatedAt = Date.now();
    cleaned.push(copy);
  });
  return { cleaned, errors };
}

function importTripsJSON(event) {
  if (!checkOwner()) return;
  const file = event.target.files[0];
  event.target.value = ''; // reset ให้เลือกไฟล์เดิมซ้ำได้
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function(e) {
    try {
      const parsed = JSON.parse(e.target.result);
      const trips = Array.isArray(parsed) ? parsed : (parsed && parsed.trips);
      if (!Array.isArray(trips) || trips.length === 0) {
        showToast('รูปแบบไฟล์ JSON ไม่ถูกต้อง');
        return;
      }
      const { cleaned, errors } = validateImportTrips(trips, { forceUnsynced: true });
      if (errors.length) {
        showToast(`นำเข้าไม่สำเร็จ — พบ ${errors.length} รายการไม่ผ่านการตรวจสอบ (${errors[0]})`);
        return;
      }
      askConfirm('นำเข้าข้อมูล JSON', `พบข้อมูลเที่ยววิ่ง ${cleaned.length} รายการ (ตรวจสอบแล้ว) — จะแทนที่ข้อมูลเดิมทั้งหมด ดำเนินการต่อ?`, 'นำเข้า', () => {
        localStorage.setItem(KEY_TRIPS, JSON.stringify(cleaned));
        if (parsed && parsed.profile && typeof parsed.profile === 'object') {
          localStorage.setItem(KEY_PROFILE, JSON.stringify(parsed.profile));
        }
        localStorage.setItem(KEY_RTDB_REPLACE, String(Date.now()));
        showToast('นำเข้าข้อมูลสำเร็จแล้ว กำลังรีเฟรช...');
        setTimeout(() => location.reload(), 1000);
      }, { skipHistory: true });
    } catch (err) {
      showToast('ไม่สามารถอ่านไฟล์ JSON ได้: ' + (err && err.message ? err.message : err));
    }
  };
  reader.readAsText(file);
}

// ==========================================
// IMPORT EXCEL (.xlsx/.xls) — แปลงชีตรายงานเที่ยวรถโม่ปูนเป็น trips
// ==========================================
const XLSX_HEADER_ALIASES = {
  date: ['ว/ด/ป', 'วันที่', 'date'],
  tripNo: ['เที่ยว', 'เที่ยวที่', 'trip'],
  origin: ['ต้นทาง', 'origin'],
  destination: ['หน่วยงาน / ลูกค้า', 'หน่วยงาน', 'ปลายทาง', 'สถานที่', 'destination'],
  ticketNo: ['เลขบิล', 'เลขที่บิล', 'เลขที่', 'ticket'],
  leaveTime: ['เวลาออก', 'leave time'],
  leaveOdo: ['ไมล์ออก', 'เลขไมล์ออก', 'odo ออก'],
  arriveTime: ['เวลาถึง', 'arrive time'],
  arriveOdo: ['ไมล์ถึง', 'เลขไมล์ถึง', 'odo ถึง'],
  loadedDist: ['ระยะทาง', 'ระยะทาง (กม.)', 'loaded dist'],
  pourStart: ['เริ่มหมุน', 'เริ่มเท', 'pour start'],
  pourEnd: ['เสร็จ', 'เสร็จสิ้น', 'pour end'],
  returnTime: ['เวลากลับ', 'return time'],
  returnOdo: ['ไมล์กลับ', 'เลขไมล์กลับ', 'odo กลับ'],
  cubes: ['ปริมาณ (คิว)', 'คิว (ลบ.ม.)', 'คิว', 'ปริมาณ', 'cubes']
};

function xlsxFindSheet(wb) {
  // ชีตที่มีหัวตาราง 'ว/ด/ป' — ลองชื่อมาตรฐานก่อน แล้วค่อยสแกนทุกชีต
  const preferred = ['ข้อมูลเต็ม (15 คอลัมน์)', 'ข้อมูลเต็ม', 'Sheet1'];
  for (const name of preferred) {
    if (wb.Sheets[name]) return { ws: wb.Sheets[name], name };
  }
  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null });
    const hit = aoa.slice(0, 15).some(r => Array.isArray(r) && r.some(c => String(c || '').trim() === 'ว/ด/ป'));
    if (hit) return { ws, name };
  }
  const name = wb.SheetNames[0];
  return wb.Sheets[name] ? { ws: wb.Sheets[name], name } : null;
}

function xlsxColMap(headerRow) {
  const norm = v => String(v || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const map = {};
  headerRow.forEach((cell, idx) => {
    const h = norm(cell);
    if (!h) return;
    for (const [field, aliases] of Object.entries(XLSX_HEADER_ALIASES)) {
      if (aliases.some(a => norm(a) === h)) { map[idx] = field; return; }
    }
  });
  return map;
}

function xlsxSerialToDate(v) {
  // Excel serial date -> dd/mm/yyyy (เฉพาะค่าที่เป็นเลขวันจริง)
  if (typeof v !== 'number' || v < 20000 || v > 80000) return null;
  const d = new Date(Math.round((v - 25569) * 86400 * 1000));
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${d.getUTCFullYear()}`;
}

function xlsxSerialToTime(v) {
  // Excel time fraction -> HH:MM
  if (typeof v !== 'number' || v <= 0 || v >= 1) return null;
  const mins = Math.round(v * 1440) % 1440;
  return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
}

function xlsxCellToStr(v, field) {
  if (v === null || v === undefined || v === '') return '';
  if (typeof v === 'number') {
    if (field === 'date') { const d = xlsxSerialToDate(v); if (d) return d; }
    if (['leaveTime', 'arriveTime', 'pourStart', 'pourEnd', 'returnTime'].includes(field)) {
      const t = xlsxSerialToTime(v); if (t) return t;
    }
    if (Number.isInteger(v)) return String(v);
    return String(parseFloat(v.toFixed(4)));
  }
  if (v instanceof Date) {
    if (field === 'date') {
      return `${String(v.getDate()).padStart(2, '0')}/${String(v.getMonth() + 1).padStart(2, '0')}/${v.getFullYear()}`;
    }
    return `${String(v.getHours()).padStart(2, '0')}:${String(v.getMinutes()).padStart(2, '0')}`;
  }
  return String(v).trim();
}

function importTripsExcel(event) {
  if (!checkOwner()) return;
  const file = event.target.files && event.target.files[0];
  event.target.value = '';
  if (!file) return;
  ensureXLSXLoaded().then(() => {
  const reader = new FileReader();
  reader.onload = function(e) {
    try {
      const wb = XLSX.read(e.target.result, { type: 'array' });
      const found = xlsxFindSheet(wb);
      if (!found) { showToast('ไม่พบชีตข้อมูลในไฟล์ Excel'); return; }
      const { ws, name: sheetName } = found;
      const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null });

      // หาบรรทัดหัวตาราง (มี 'ว/ด/ป')
      let headerIdx = -1;
      for (let i = 0; i < Math.min(aoa.length, 15); i++) {
        if (Array.isArray(aoa[i]) && aoa[i].some(c => String(c || '').trim() === 'ว/ด/ป')) { headerIdx = i; break; }
      }
      if (headerIdx === -1) { showToast('ไม่พบหัวตาราง "ว/ด/ป" ในไฟล์ Excel'); return; }

      const colMap = xlsxColMap(aoa[headerIdx]);
      if (!Object.values(colMap).includes('date') || !Object.values(colMap).includes('destination')) {
        showToast('โครงสร้างคอลัมน์ไม่ตรงกับรายงานเที่ยวรถโม่ปูน (ต้องมี ว/ด/ป และ หน่วยงาน)');
        return;
      }

      const trips = [];
      for (let i = headerIdx + 1; i < aoa.length; i++) {
        const row = aoa[i];
        if (!Array.isArray(row)) continue;
        const rec = {};
        Object.entries(colMap).forEach(([idx, field]) => {
          rec[field] = xlsxCellToStr(row[parseInt(idx, 10)], field);
        });
        if (!rec.date || rec.date.includes('รวม')) continue;
        rec.id = `imp-xlsx-${Date.now()}-${i}`;
        rec.origin = 'Plant';
        rec.tripNo = rec.tripNo || '';
        rec.synced = false;
        rec.remark = '';
        trips.push(rec);
      }
      if (!trips.length) { showToast('ไม่พบข้อมูลเที่ยววิ่งในไฟล์ Excel'); return; }

      const { cleaned, errors } = validateImportTrips(trips, { forceUnsynced: true });
      if (errors.length) {
        showToast(`นำเข้าไม่สำเร็จ — พบ ${errors.length} รายการไม่ผ่านการตรวจสอบ (${errors[0]})`);
        return;
      }
      askConfirm('นำเข้าไฟล์ Excel', `พบข้อมูลเที่ยววิ่ง ${cleaned.length} รายการจากชีต "${sheetName}" — จะแทนที่ข้อมูลเดิมทั้งหมด ดำเนินการต่อ?`, 'นำเข้า', () => {
        localStorage.setItem(KEY_TRIPS, JSON.stringify(cleaned));
        localStorage.setItem(KEY_RTDB_REPLACE, String(Date.now()));
        showToast('นำเข้าจาก Excel สำเร็จแล้ว กำลังรีเฟรช...');
        setTimeout(() => location.reload(), 1000);
      }, { skipHistory: true });
    } catch (err) {
      showToast('ไม่สามารถอ่านไฟล์ Excel ได้: ' + (err && err.message ? err.message : err));
    }
  };
  reader.readAsArrayBuffer(file);
  }).catch(() => showToast('โหลดไลบรารี Excel ไม่สำเร็จ — ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่'));
}

function updateConnUI() {
  const url = localStorage.getItem(KEY_GAS);
  const dot = document.getElementById('connDot');
  const txt = document.getElementById('connText');
  if (dot) dot.className = url
    ? 'w-2.5 h-2.5 rounded-full bg-emerald-400'
    : 'w-2.5 h-2.5 rounded-full bg-amber-400';
  if (txt) txt.textContent = url
    ? 'ตั้งค่า Google Sheet แล้ว (ตรวจสอบการบันทึกในชีต)'
    : 'ยังไม่เชื่อม Google Sheet';
}

function openSettingsModal() {
  if (!checkOwner()) return;
  loadSettings();
  document.getElementById('settingsModal').classList.remove('hidden');
  pushModalHistory('settingsModal');
}

function closeSettingsModal() {
  document.getElementById('settingsModal').classList.add('hidden');
  popModalHistoryIfNeeded();
}

async function copyAppsScript() {
  const box = document.getElementById('appsScriptBox');
  try {
    await navigator.clipboard.writeText(box.value);
    showToast('คัดลอกโค้ดแล้ว');
  } catch (err) {
    box.select();
    document.execCommand('copy');
    showToast('คัดลอกโค้ดแล้ว');
  }
}
