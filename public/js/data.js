// ===== data — split from app.js (load order matters) =====

// ==========================================
// 7. DATA MANAGEMENT (LOCAL)
// ==========================================

const KEY_FLEET = 'mixer_fleet_v1';

function loadFleet() {
  try {
    const raw = localStorage.getItem(KEY_FLEET);
    return raw ? JSON.parse(raw) : [];
  } catch (e) { return []; }
}

function saveFleet(fleet) {
  localStorage.setItem(KEY_FLEET, JSON.stringify(fleet));
  renderFleetList();
}

function renderFleetList() {
  const fleet = loadFleet();
  const list = document.getElementById('fleetList');
  if (!list) return;
  
  const current = JSON.parse(localStorage.getItem(KEY_PROFILE) || '{}');
  
  if (fleet.length === 0) {
    list.innerHTML = '<div class="text-center py-2 text-slate-400 text-[10px]">ยังไม่มีรถใน Fleet</div>';
    return;
  }
  
  list.innerHTML = fleet.map((t, i) => `
    <div class="flex items-center justify-between p-2 rounded-xl border ${t.plate === current.plate ? 'border-blue-500 bg-blue-50' : 'border-slate-200 bg-white shadow-sm'}">
      <div class="flex-1 min-w-0 cursor-pointer" onclick="selectTruckFromFleet(${i})" title="แตะเพื่อสลับเป็นคันนี้">
        <div class="font-bold text-slate-800 text-xs">${esc(t.plate)}${t.plate === current.plate ? ' <span class="text-[9px] font-bold text-blue-600">(กำลังใช้)</span>' : ''}</div>
        <div class="text-[10px] text-slate-500 truncate">${esc(t.driver)}${t.phone ? ' • ' + esc(t.phone) : ''}</div>
      </div>
      <button onclick="deleteTruckFromFleet(${i})" class="p-1.5 text-slate-400 hover:text-rose-500 transition-colors" title="ลบออกจาก Fleet">✕</button>
    </div>
  `).join('');
}

function addTruckToFleet() {
  const plateEl = document.getElementById('fleetPlateInput');
  const driverEl = document.getElementById('fleetDriverInput');
  const phoneEl = document.getElementById('fleetPhoneInput');
  const plate = (plateEl && plateEl.value || '').trim();
  const driver = (driverEl && driverEl.value || '').trim();
  const phone = (phoneEl && phoneEl.value || '').trim();
  if (!plate) {
    showToast('กรุณาระบุทะเบียนรถก่อน');
    if (plateEl) plateEl.focus();
    return;
  }

  const fleet = loadFleet();
  const idx = fleet.findIndex(t => String(t.plate || '').trim() === plate);
  if (idx !== -1) {
    fleet[idx].driver = driver || fleet[idx].driver;
    fleet[idx].phone = phone || fleet[idx].phone;
    saveFleet(fleet);
    showToast(`อัปเดตรถทะเบียน ${plate} แล้ว`);
  } else {
    fleet.push({ plate, driver, phone });
    saveFleet(fleet);
    showToast(`เพิ่มรถทะเบียน ${plate} เข้า Fleet แล้ว`);
  }
  if (plateEl) plateEl.value = '';
  if (driverEl) driverEl.value = '';
  if (phoneEl) phoneEl.value = '';
  if (plateEl) plateEl.focus();
}

function deleteTruckFromFleet(index) {
  const fleet = loadFleet();
  const t = fleet[index];
  if (!t) return;
  askConfirm(`ลบรถทะเบียน ${t.plate}?`, 'รถคันนี้จะถูกลบออกจากรายการ Fleet (เที่ยวที่บันทึกไว้แล้วไม่หาย)', 'ลบ', () => {
    const fresh = loadFleet();
    const idx = fresh.findIndex(x => String(x.plate || '').trim() === String(t.plate || '').trim());
    if (idx !== -1) {
      fresh.splice(idx, 1);
      saveFleet(fresh);
    }
  });
}

function selectTruckFromFleet(index) {
  const fleet = loadFleet();
  const t = fleet[index];
  if (!t) return;
  
  const p = JSON.parse(localStorage.getItem(KEY_PROFILE) || '{}');
  p.plate = t.plate;
  p.driver = t.driver;
  p.phone = t.phone || '';
  
  localStorage.setItem(KEY_PROFILE, JSON.stringify(p));
  scheduleAutoBackup('profile');
  loadProfile();
  renderFleetList();
  showToast(`สลับเป็นรถทะเบียน ${t.plate} แล้ว`);
}

function getCurrentThaiMonthBE() {
  const d = new Date();
  const names = ['', 'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
    'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  return `${names[d.getMonth() + 1]} ${d.getFullYear() + 543}`;
}

function loadProfile() {
  try {
    const p = JSON.parse(localStorage.getItem(KEY_PROFILE) || '{}');
    document.getElementById('hdrCompany').value = p.company || LOCKED_COMPANY_NAME;
    document.getElementById('hdrPlate').value = p.plate || '';
    document.getElementById('hdrDriver').value = p.driver || '';
    document.getElementById('hdrPhone').value = p.phone || '';
    document.getElementById('hdrMonth').value = p.month || getCurrentThaiMonthBE();
    renderFleetList();
  } catch (e) { console.error("Load profile error:", e); }
}

function saveProfile() {
  const p = {
    company: document.getElementById('hdrCompany').value.trim() || LOCKED_COMPANY_NAME,
    plate: document.getElementById('hdrPlate').value.trim(),
    driver: document.getElementById('hdrDriver').value.trim(),
    phone: document.getElementById('hdrPhone').value.trim(),
    month: document.getElementById('hdrMonth').value.trim()
  };
  localStorage.setItem(KEY_PROFILE, JSON.stringify(p));
  
  // Auto-update fleet if this truck exists
  const fleet = loadFleet();
  const idx = fleet.findIndex(t => t.plate === p.plate);
  if (idx !== -1) {
    fleet[idx].driver = p.driver;
    fleet[idx].phone = p.phone;
    saveFleet(fleet);
  }
  
  scheduleAutoBackup('profile');
}

function loadTrips() {
  try {
    const raw = localStorage.getItem(KEY_TRIPS);
    const parsed = raw ? JSON.parse(raw) : [];
    trips = Array.isArray(parsed) ? parsed : [];
    window.trips = trips;
    // ไม่สร้างข้อมูลตัวอย่างอัตโนมัติ เพื่อป้องกันข้อมูลปลอมปะปนกับงานจริง
  } catch (e) {
    console.error('Load trips error:', e);
    trips = [];
    window.trips = trips;
  }
}

let storageFullToastAt = 0;
function saveTrips() {
  sanitizeTripsInPlace();
  try {
    localStorage.setItem(KEY_TRIPS, JSON.stringify(trips));
  } catch (e) {
    // localStorage เต็ม (quota) — ห้ามให้ throw ทะลุ flow การบันทึก
    // แจ้งเตือนไม่เกินครั้งละ 10 วินาที กัน toast รัวตอน autosave ถี่ๆ
    console.error('Save trips failed (storage full?):', e);
    const now = Date.now();
    if (now - storageFullToastAt > 10000 && typeof showToast === 'function') {
      storageFullToastAt = now;
      showToast('พื้นที่จัดเก็บในเครื่องเต็ม — สำรองข้อมูล JSON ก่อนแล้วลบรายการเก่า');
    }
  }
  scheduleAutoBackup('trips');
  queueAutoSync(1200, 'save');
  queueTripsPush();
}

function scheduleAutoBackup(reason = 'change', delay = 600) {
  clearTimeout(autoBackupTimer);
  autoBackupTimer = setTimeout(() => persistAutoBackup(reason), delay);
}

function persistAutoBackup(reason = 'manual') {
  clearTimeout(autoBackupTimer);
  try {
    const profile = JSON.parse(localStorage.getItem(KEY_PROFILE) || '{}');
    const storedTrips = JSON.parse(localStorage.getItem(KEY_TRIPS) || '[]');
    const snapshot = {
      version: 'auto-backup-v1',
      exportedAt: new Date().toISOString(),
      reason: String(reason || 'manual').slice(0, 40),
      profile: profile && typeof profile === 'object' ? profile : {},
      trips: Array.isArray(storedTrips) ? storedTrips : []
    };
    localStorage.setItem(KEY_AUTO_BACKUP, JSON.stringify(snapshot));
  } catch (e) {
    console.warn('Auto backup skipped:', e);
  }
}

let confirmModalCallback = null;
let confirmModalPushedHistory = false;

function askConfirm(title, msg, okLabel, cb, options = {}) {
  const titleEl = document.getElementById('confirmModalTitle');
  const msgEl = document.getElementById('confirmModalMsg');
  const okBtn = document.getElementById('confirmModalOkBtn');
  if (titleEl) titleEl.textContent = title;
  if (msgEl) msgEl.textContent = msg;
  if (okBtn && okLabel) okBtn.textContent = okLabel;
  confirmModalCallback = cb || null;
  confirmModalPushedHistory = !(options && options.skipHistory);
  document.getElementById('confirmModal').classList.remove('hidden');
  if (confirmModalPushedHistory) pushModalHistory('confirmModal');
}

function confirmModalOk() {
  const cb = confirmModalCallback;
  closeConfirmModal();
  if (cb) cb();
}

function deleteTrip(id) {
  if (!checkOwner()) return;
  askConfirm('ลบรายการเที่ยววิ่งนี้?', 'รายการนี้จะถูกลบออกจากเครื่อง (กด "เลิกทำ" ในกล่องข้อความเพื่อกู้คืนได้)', 'ลบ', () => {
    const idx = trips.findIndex(x => x.id === id);
    if (idx === -1) return;
    const removed = trips[idx];
    const nextId = trips[idx + 1] ? trips[idx + 1].id : null;
    trips.splice(idx, 1);
    saveTrips();
    renderTrips();
    showUndoToast(removed, nextId);
  });
}

// Toast พร้อมปุ่ม "เลิกทำ" สำหรับ undo การลบ (แสดง 6 วินาที)
function showUndoToast(trip, nextId) {
  const box = document.getElementById('toastBox');
  if (!box) { showToast('ลบรายการแล้ว'); return; }
  box.innerHTML = `<span class="inline-flex items-center gap-3">ลบรายการแล้ว
    <button type="button" id="toastUndoBtn" class="px-3 py-1 rounded-lg bg-white/15 hover:bg-white/30 font-bold text-[11px] border border-white/25 transition-colors">เลิกทำ</button>
  </span>`;
  box.classList.remove('hidden');
  clearTimeout(toastTimer);
  const btn = document.getElementById('toastUndoBtn');
  if (btn) {
    btn.onclick = () => {
      const pos = nextId ? trips.findIndex(x => x.id === nextId) : -1;
      trip.updatedAt = Date.now(); // กัน remote tombstone มาลบซ้ำระหว่าง undo
      if (pos === -1) trips.push(trip); else trips.splice(pos, 0, trip);
      saveTrips();
      renderTrips();
      showToast('กู้คืนรายการแล้ว');
    };
  }
  toastTimer = setTimeout(() => box.classList.add('hidden'), 6000);
}

function confirmClearAll() {
  if (!checkOwner()) return;
  askConfirm('ยืนยันการล้างข้อมูลทั้งหมด?', 'รายการเที่ยววิ่งทั้งหมดที่เก็บไว้ในเครื่องนี้จะถูกลบออก', 'ลบทั้งหมด', executeClearAll);
}

function executeClearAll() {
  trips = [];
  saveTrips();
  renderTrips();
  showToast('ล้างรายการทั้งหมดแล้ว');
}

function closeConfirmModal() {
  document.getElementById('confirmModal').classList.add('hidden');
  confirmModalCallback = null;
  if (confirmModalPushedHistory) {
    confirmModalPushedHistory = false;
    popModalHistoryIfNeeded();
  }
}
