/**
 * ระบบบันทึกการปฏิบัติงานรถโม่ปูน (Enterprise Edition)
 * Reorganized & Cleaned Version: 2026-11-30
 */

// ==========================================
// 1. CONFIGURATION & CONSTANTS
// ==========================================

const firebaseConfig = {
  apiKey: "AIzaSyCyUIc4T3YKAJOCodvINhlqzVouxBHnbx8",
  authDomain: "classic-e8ab7.firebaseapp.com",
  databaseURL: "https://classic-e8ab7-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "classic-e8ab7",
  storageBucket: "classic-e8ab7.firebasestorage.app",
  messagingSenderId: "596308927760",
  appId: "1:596308927760:web:a12be9b2dffb5bc72cb195",
  measurementId: "G-PC2891EP7Z"
};

const KEY_TRIPS = 'mixer_trips_v2';
const KEY_PROFILE = 'mixer_profile_v2';
const KEY_GAS = 'mixer_gas_v2';
const KEY_GEMINI = 'mixer_gemini_v2';
const KEY_ROLE = 'mixer_role_v2';

const AUTHORIZED_OWNER_EMAIL = 'duy.kan1234@gmail.com';
const LOCKED_COMPANY_NAME = 'เสริมสิน';
const LOCKED_ORIGIN_NAME = 'Plant';

// ==========================================
// 2. GLOBAL STATE
// ==========================================

let trips = [];
let viewMode = 'table';
let currentRole = 'viewer'; // สิทธิ์เจ้าของต้องยืนยันผ่าน Firebase Auth ทุกครั้ง
let isSavingTrip = false;
let toastTimer = null;

// ==========================================
// 3. INITIALIZATION
// ==========================================

if (!firebase.apps.length) {
  firebase.initializeApp(firebaseConfig);
}

window.addEventListener('DOMContentLoaded', async () => {
  initApp();
  handleAuthRedirect();
});

async function initApp() {
  loadProfile();
  loadSettings();
  loadTrips();
  enforceLockedValues();
  updateRoleUI();
  renderTrips();

  // ไม่ใช้ค่า role จาก localStorage เป็นหลักฐานสิทธิ์
  try {
    firebase.auth().onAuthStateChanged((user) => {
      if (user) {
        validateUser(user);
      } else {
        currentRole = 'viewer';
        localStorage.setItem(KEY_ROLE, 'viewer');
        updateRoleUI();
        renderTrips();
      }
    });
  } catch (err) {
    console.error('Firebase Auth state error:', err);
    currentRole = 'viewer';
    updateRoleUI();
  }
}

async function handleAuthRedirect() {
  try {
    const result = await firebase.auth().getRedirectResult();
    if (result && result.user) {
      validateUser(result.user);
    }
  } catch (e) {
    console.error("Auth redirect error:", e);
  }
}

function enforceLockedValues() {
  // Enforce Company Name
  const hdrComp = document.getElementById('hdrCompany');
  if (hdrComp) {
    if (!hdrComp.value.trim()) hdrComp.value = LOCKED_COMPANY_NAME;
    hdrComp.addEventListener('input', () => {
      if (hdrComp.value !== LOCKED_COMPANY_NAME) hdrComp.value = LOCKED_COMPANY_NAME;
    });
  }

  // Enforce Origin in Forms
  ['sOrigin', 'fOrigin'].forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.value = LOCKED_ORIGIN_NAME;
      el.addEventListener('input', () => {
        if (el.value !== LOCKED_ORIGIN_NAME) el.value = LOCKED_ORIGIN_NAME;
      });
    }
  });
}

// ==========================================
// 4. AUTHENTICATION & ROLES
// ==========================================

async function toggleRole() {
  if (currentRole === 'owner') {
    logoutUser();
  } else {
    loginUser();
  }
}

async function loginUser() {
  try {
    showToast('กำลังเชื่อมต่อ Google Sign-In...');
    const provider = new firebase.auth.GoogleAuthProvider();
    let user = null;
    try {
      const result = await firebase.auth().signInWithPopup(provider);
      user = result.user;
    } catch (popupErr) {
      console.warn("Popup blocked, switching to redirect.");
      showToast('กำลังเปลี่ยนไปใช้ระบบล็อกอินแบบเปลี่ยนหน้า...');
      await firebase.auth().signInWithRedirect(provider);
      return;
    }
    validateUser(user);
  } catch (err) {
    console.error("Login error:", err);
    showToast(`Login Error: ${err.message}`);
  }
}

async function logoutUser() {
  currentRole = 'viewer';
  localStorage.setItem(KEY_ROLE, currentRole);
  try { await firebase.auth().signOut(); } catch (e) {}
  updateRoleUI();
  renderTrips();
  showToast('เปลี่ยนเป็น "โหมดผู้ชม" (View-Only)');
}

function validateUser(user) {
  if (user && user.email && user.email.toLowerCase() === AUTHORIZED_OWNER_EMAIL.toLowerCase()) {
    currentRole = 'owner';
    localStorage.setItem(KEY_ROLE, currentRole);
    showToast(`ยินดีต้อนรับเจ้าของระบบ: ${user.email}`);
  } else {
    currentRole = 'viewer';
    localStorage.setItem(KEY_ROLE, currentRole);
    if (user) {
      showToast(`อีเมล "${user.email}" ไม่มีสิทธิ์เจ้าของ`);
      firebase.auth().signOut();
    }
  }
  updateRoleUI();
  renderTrips();
}

function updateRoleUI() {
  const isOwner = currentRole === 'owner';
  
  // Update Buttons & Banner
  const roleBtn = document.getElementById('roleBtn');
  const roleIcon = document.getElementById('roleIcon');
  const roleText = document.getElementById('roleText');
  const viewerBanner = document.getElementById('viewerBanner');

  if (roleBtn) {
    roleBtn.className = isOwner 
      ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs px-3.5 py-2.5 rounded-xl flex items-center gap-1.5 shadow-md shadow-amber-500/20 transition-all'
      : 'bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs px-3.5 py-2.5 rounded-xl flex items-center gap-1.5 shadow-md shadow-blue-600/20 transition-all';
  }
  if (roleIcon) roleIcon.textContent = isOwner ? '👑' : '👁️';
  if (roleText) roleText.textContent = isOwner ? 'โหมดเจ้าของ' : 'โหมดผู้ชม';
  if (viewerBanner) viewerBanner.classList.toggle('hidden', isOwner);

  // Toggle Action Buttons
  ['scanBtn', 'addTripBtn', 'syncAllBtn'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = isOwner ? 'flex' : 'none';
  });
}

function checkOwner() {
  if (currentRole !== 'owner') {
    showToast('คุณอยู่ใน "โหมดผู้ชม" ไม่สามารถดำเนินการนี้ได้');
    return false;
  }
  return true;
}

// ==========================================
// 5. UI & VIEW MANAGEMENT
// ==========================================

function showToast(msg) {
  const box = document.getElementById('toastBox');
  if (!box) return;
  box.textContent = msg;
  box.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.add('hidden'), 2800);
}

function esc(v) {
  return String(v ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function setViewMode(mode) {
  viewMode = mode;
  const isTable = mode === 'table';
  document.getElementById('tableView').classList.toggle('hidden', !isTable);
  document.getElementById('cardsView').classList.toggle('hidden', isTable);
  
  const btnTable = document.getElementById('btnViewTable');
  const btnCards = document.getElementById('btnViewCards');
  const activeCls = 'px-4 py-2.5 rounded-xl text-xs font-bold bg-white text-slate-900 shadow-xs transition-all';
  const inactiveCls = 'px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 transition-all';
  
  if (btnTable) btnTable.className = isTable ? activeCls : inactiveCls;
  if (btnCards) btnCards.className = !isTable ? activeCls : inactiveCls;
}

// ==========================================
// 6. MODAL & HISTORY MANAGEMENT
// ==========================================

function pushModalHistory(modalId) {
  if (!history.state || history.state.modalId !== modalId) {
    history.pushState({ modalId }, "", "#" + modalId);
  }
}

function popModalHistoryIfNeeded() {
  if (history.state && history.state.modalId) {
    history.back();
  }
}

window.addEventListener("popstate", () => {
  const modalIds = ["tripModal", "scanModal", "settingsModal", "confirmModal"];
  let closed = false;
  modalIds.forEach(id => {
    const el = document.getElementById(id);
    if (el && !el.classList.contains("hidden")) {
      el.classList.add("hidden");
      closed = true;
    }
  });
  if (closed) {
    document.body.style.overflow = "";
    isSavingTrip = false;
  }
});

// ==========================================
// 7. DATA MANAGEMENT (LOCAL)
// ==========================================

function loadProfile() {
  try {
    const p = JSON.parse(localStorage.getItem(KEY_PROFILE) || '{}');
    document.getElementById('hdrCompany').value = p.company || LOCKED_COMPANY_NAME;
    document.getElementById('hdrPlate').value = p.plate || '';
    document.getElementById('hdrDriver').value = p.driver || '';
    document.getElementById('hdrPhone').value = p.phone || '';
    document.getElementById('hdrMonth').value = p.month || 'พฤศจิกายน 2569';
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
}

function loadTrips() {
  try {
    const raw = localStorage.getItem(KEY_TRIPS);
    const parsed = raw ? JSON.parse(raw) : [];
    trips = Array.isArray(parsed) ? parsed : [];
    // ไม่สร้างข้อมูลตัวอย่างอัตโนมัติ เพื่อป้องกันข้อมูลปลอมปะปนกับงานจริง
  } catch (e) {
    console.error('Load trips error:', e);
    trips = [];
  }
}

function saveTrips() {
  localStorage.setItem(KEY_TRIPS, JSON.stringify(trips));
}

function deleteTrip(id) {
  if (!checkOwner()) return;
  if (confirm('คุณต้องการลบรายการนี้ใช่หรือไม่?')) {
    trips = trips.filter(x => x.id !== id);
    saveTrips();
    renderTrips();
    showToast('ลบรายการแล้ว');
  }
}

function confirmClearAll() {
  if (!checkOwner()) return;
  document.getElementById('confirmModal').classList.remove('hidden');
}

function executeClearAll() {
  trips = [];
  saveTrips();
  renderTrips();
  document.getElementById('confirmModal').classList.add('hidden');
  showToast('ล้างรายการทั้งหมดแล้ว');
}

function closeConfirmModal() {
  document.getElementById('confirmModal').classList.add('hidden');
}

// ==========================================
// 8. RENDER LOGIC
// ==========================================

function renderTrips() {
  updateProjectAutocomplete();
  const filter = document.getElementById('filterDate').value;
  const today = getTodayThai();
  const filtered = filter === 'TODAY' ? trips.filter(t => t.date === today) : trips;
  const list = sortTripsByDateAndNo(filtered);
  const isOwner = currentRole === 'owner';

  // Stats calculation
  let cubesSum = 0, distSum = 0, pending = 0;
  trips.forEach(t => { if (!t.synced) pending++; });
  list.forEach(t => {
    cubesSum += parseFloat(t.cubes) || 0;
    distSum += parseFloat(t.loadedDist) || 0;
  });

  document.getElementById('statTrips').textContent = list.length;
  document.getElementById('statCubes').textContent = Number.isInteger(cubesSum) ? cubesSum : cubesSum.toFixed(2);
  document.getElementById('statDist').textContent = distSum;
  document.getElementById('pendingCount').textContent = pending;

  const tbody = document.getElementById('tripTableBody');
  const cardsContainer = document.getElementById('cardsView');

  if (list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="16" class="py-10 text-slate-400 font-semibold">ยังไม่มีรายการเที่ยววิ่ง</td></tr>`;
    cardsContainer.innerHTML = `<div class="bg-white rounded-3xl p-8 text-center text-slate-400 text-xs font-semibold border border-slate-200">ยังไม่มีรายการเที่ยววิ่ง</div>`;
    return;
  }

  // Group by date for stats
  const dayStats = {};
  list.forEach(t => {
    const key = (t.date || 'ไม่ระบุ').trim();
    if (!dayStats[key]) dayStats[key] = { count: 0, cubes: 0, dist: 0 };
    dayStats[key].count++;
    dayStats[key].cubes += parseFloat(t.cubes) || 0;
    dayStats[key].dist += parseFloat(t.loadedDist) || 0;
  });

  renderTableView(list, dayStats, isOwner);
  renderCardsView(list, dayStats, isOwner);
}

function renderTableView(list, dayStats, isOwner) {
  const tbody = document.getElementById('tripTableBody');
  let html = '';
  let lastDate = null;

  list.forEach(t => {
    const dKey = (t.date || 'ไม่ระบุ').trim();
    if (dKey !== lastDate) {
      lastDate = dKey;
      const st = dayStats[dKey];
      html += `<tr class="bg-slate-100/95 border-y border-slate-300">
        <td colspan="16" class="px-3.5 py-2 text-left text-xs font-bold text-slate-800">
          📅 วันที่ <span class="font-mono-num text-blue-900">${esc(dKey)}</span>
          <span class="ml-2 inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] bg-blue-700 text-white font-bold">${st.count} เที่ยว</span>
          <span class="ml-1.5 inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] bg-amber-100 text-amber-900 border border-amber-300 font-bold">รวม ${Number.isInteger(st.cubes) ? st.cubes : st.cubes.toFixed(2)} คิว</span>
        </td>
      </tr>`;
    }

    const next = getNextStep(t) || (!isTripComplete(t) ? { field: 'arriveTime', label: 'ตรวจข้อมูล/ไมล์', cls: 'bg-amber-600 text-white' } : null);
    const actions = isOwner ? `
      <div class="flex items-center justify-center gap-1.5">
        ${next ? `<button onclick="quickStamp('${t.id}','${next.field}')" class="${next.cls} px-2.5 py-1 rounded-xl text-[11px] font-bold shadow-xs transition-all">+ ${next.label}</button>` : '<span class="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-xl">✓ ครบ</span>'}
        ${t.synced ? '<span class="text-[10px] text-emerald-700 bg-emerald-50 border border-emerald-200 font-bold px-2 py-0.5 rounded-lg">✓ ส่งแล้ว</span>' : `<button onclick="syncSingle('${t.id}')" class="text-[10px] bg-slate-800 hover:bg-slate-700 text-white px-2 py-1 rounded-lg font-bold transition-all">ส่ง Sheet</button>`}
        <button onclick="openTripModal('${t.id}')" class="bg-slate-100 hover:bg-slate-200 text-slate-800 px-2.5 py-1 rounded-xl text-[11px] font-bold transition-all">แก้</button>
        <button onclick="deleteTrip('${t.id}')" class="bg-rose-50 hover:bg-rose-100 text-rose-700 px-2.5 py-1 rounded-xl text-[11px] font-bold transition-all">ลบ</button>
      </div>` : '<span class="text-[11px] text-slate-400">ผู้ชม</span>';

    html += `<tr class="hover:bg-slate-50/80 transition-colors">
      <td class="px-3 py-2.5 font-mono-num">${esc(t.date)}</td>
      <td class="px-2.5 py-2.5 font-bold text-blue-900">${esc(t.tripNo)}</td>
      <td class="px-3 py-2.5 font-semibold">${esc(t.origin)}</td>
      <td class="px-3.5 py-2.5 text-left font-semibold whitespace-normal min-w-[160px]">${esc(sanitizeThaiText(t.destination) || '-')}</td>
      <td class="px-3 py-2.5 font-mono-num font-bold text-slate-700">${esc(t.ticketNo || '-')}</td>
      <td class="px-2.5 py-2.5 font-mono-num bg-sky-50/40 font-bold text-sky-900">${esc(t.leaveTime || '-')}</td>
      <td class="px-2.5 py-2.5 font-mono-num bg-sky-50/40">${esc(t.leaveOdo || '-')}</td>
      <td class="px-2.5 py-2.5 font-mono-num bg-amber-50/40 font-bold text-amber-900">${esc(t.arriveTime || '-')}</td>
      <td class="px-2.5 py-2.5 font-mono-num bg-amber-50/40">${esc(t.arriveOdo || '-')}</td>
      <td class="px-3 py-2.5 font-mono-num font-bold text-blue-700">${esc(t.loadedDist || '-')}</td>
      <td class="px-2.5 py-2.5 font-mono-num bg-orange-50/40">${esc(t.pourStart || '-')}</td>
      <td class="px-2.5 py-2.5 font-mono-num bg-orange-50/40">${esc(t.pourEnd || '-')}</td>
      <td class="px-2.5 py-2.5 font-mono-num bg-emerald-50/40 font-bold text-emerald-900">${esc(t.returnTime || '-')}</td>
      <td class="px-2.5 py-2.5 font-mono-num bg-emerald-50/40">${esc(t.returnOdo || '-')}</td>
      <td class="px-3 py-2.5 font-mono-num font-bold text-amber-600">${esc(t.cubes || '-')}</td>
      <td class="px-3.5 py-2.5">${actions}</td>
    </tr>`;
  });
  tbody.innerHTML = html;
}

function renderCardsView(list, dayStats, isOwner) {
  const container = document.getElementById('cardsView');
  let html = '';
  let lastDate = null;

  list.forEach(t => {
    const dKey = (t.date || 'ไม่ระบุ').trim();
    if (dKey !== lastDate) {
      lastDate = dKey;
      const st = dayStats[dKey];
      html += `<div class="bg-slate-900 text-white px-4 py-2.5 rounded-2xl flex items-center justify-between text-xs font-bold shadow-xs mt-2">
        <span>📅 วันที่ ${esc(dKey)}</span>
        <div class="flex items-center gap-1.5">
          <span class="bg-blue-600 px-2.5 py-0.5 rounded-full">${st.count} เที่ยว</span>
          <span class="bg-amber-500 text-slate-950 px-2.5 py-0.5 rounded-full">${Number.isInteger(st.cubes) ? st.cubes : st.cubes.toFixed(2)} คิว</span>
        </div>
      </div>`;
    }

    const next = getNextStep(t) || (!isTripComplete(t) ? { field: 'arriveTime', label: 'ตรวจข้อมูล/ไมล์', cls: 'bg-amber-600 text-white' } : null);
    const actions = isOwner ? `
      <div class="flex items-center gap-2 pt-1">
        ${next ? `<button onclick="quickStamp('${t.id}','${next.field}')" class="flex-1 ${next.cls} py-3 rounded-2xl font-bold text-xs shadow-sm transition-all">${next.label}</button>` : '<div class="flex-1 text-center text-xs font-bold text-emerald-700 bg-emerald-50 py-2.5 rounded-2xl">✓ ครบขั้นตอน</div>'}
        <button onclick="syncSingle('${t.id}')" class="px-4 py-3 rounded-2xl text-xs font-bold shadow-sm transition-all ${t.synced ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-900 text-white'}">${t.synced ? '✓' : 'ส่ง Sheet'}</button>
      </div>` : '';

    html += `<div class="bg-white rounded-3xl border border-slate-200/90 p-4 shadow-xs space-y-3">
      <div class="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
        <div>
          <div class="flex items-center gap-2">
            <span class="bg-blue-900 text-white text-xs font-bold px-2.5 py-0.5 rounded-lg">เที่ยวที่ ${esc(t.tripNo)}</span>
            <span class="font-mono-num text-xs font-bold text-slate-600">${esc(t.date)}</span>
          </div>
          <div class="font-bold text-slate-900 text-sm mt-1.5">${esc(sanitizeThaiText(t.destination) || '-')}</div>
        </div>
        <div class="text-right shrink-0">
          <div class="text-base font-bold text-amber-600 font-mono-num">${esc(t.cubes || '0')} คิว</div>
          ${t.loadedDist ? `<div class="text-[11px] font-bold text-blue-700 font-mono-num">${esc(t.loadedDist)} กม.</div>` : ''}
        </div>
      </div>
      <div class="grid grid-cols-2 gap-2 text-xs">
        <div class="bg-sky-50/70 rounded-xl p-2">
          <div class="text-[10px] font-bold text-sky-800">ออก: ${esc(t.leaveTime || '-')}</div>
        </div>
        <div class="bg-amber-50/70 rounded-xl p-2">
          <div class="text-[10px] font-bold text-amber-800">ถึง: ${esc(t.arriveTime || '-')}</div>
        </div>
      </div>
      ${actions}
    </div>`;
  });
  container.innerHTML = html;
}

// ==========================================
// 9. FORM HANDLERS
// ==========================================

function openTripModal(editId = null) {
  if (!checkOwner()) return;
  const modal = document.getElementById('tripModal');
  const title = document.getElementById('tripModalTitle');
  const editIdEl = document.getElementById('editTripId');

  editIdEl.value = editId || '';
  if (editId) {
    const t = trips.find(x => x.id === editId);
    if (!t) return;
    title.textContent = `แก้ไขเที่ยววิ่งที่ ${t.tripNo}`;
    fillTripForm(t);
  } else {
    title.textContent = 'เพิ่มเที่ยววิ่งใหม่';
    resetTripForm();
  }

  autoCalcFormDist();
  modal.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  pushModalHistory('tripModal');
}

function fillTripForm(t) {
  document.getElementById('fDate').value = t.date;
  document.getElementById('fTripNo').value = t.tripNo;
  document.getElementById('fTicketNo').value = t.ticketNo || '';
  document.getElementById('fDestination').value = t.destination;
  document.getElementById('fLeaveTime').value = t.leaveTime || '';
  document.getElementById('fLeaveOdo').value = t.leaveOdo || '';
  document.getElementById('fArriveTime').value = t.arriveTime || '';
  document.getElementById('fArriveOdo').value = t.arriveOdo || '';
  document.getElementById('fPourStart').value = t.pourStart || '';
  document.getElementById('fPourEnd').value = t.pourEnd || '';
  document.getElementById('fReturnTime').value = t.returnTime || '';
  document.getElementById('fReturnOdo').value = t.returnOdo || '';
  document.getElementById('fCubes').value = t.cubes || '';
}

function resetTripForm() {
  const today = getTodayThai();
  const last = trips[0];
  document.getElementById('fDate').value = today;
  document.getElementById('fTripNo').value = getNextTripNoForDate(today);
  document.getElementById('fTicketNo').value = '';
  document.getElementById('fDestination').value = '';
  document.getElementById('fLeaveTime').value = getNowHHMM();
  document.getElementById('fLeaveOdo').value = (last && last.returnOdo) ? last.returnOdo : '';
  ['fArriveTime', 'fArriveOdo', 'fPourStart', 'fPourEnd', 'fReturnTime', 'fReturnOdo', 'fCubes'].forEach(id => {
    document.getElementById(id).value = '';
  });
}

function closeTripModal() {
  document.getElementById('tripModal').classList.add('hidden');
  document.body.style.overflow = '';
  popModalHistoryIfNeeded();
}

async function saveTripForm(e) {
  e.preventDefault();
  if (!checkOwner()) return;

  const mode = e.submitter ? e.submitter.value : 'save';
  const editId = document.getElementById('editTripId').value;
  const dist = autoCalcFormDist();

  const item = {
    id: editId || ('trip-' + Date.now()),
    date: document.getElementById('fDate').value.trim(),
    tripNo: parseInt(document.getElementById('fTripNo').value, 10) || 1,
    ticketNo: extractLastSixDocNo(document.getElementById('fTicketNo').value),
    origin: LOCKED_ORIGIN_NAME,
    destination: document.getElementById('fDestination').value.trim(),
    leaveTime: document.getElementById('fLeaveTime').value.trim(),
    leaveOdo: document.getElementById('fLeaveOdo').value.trim(),
    arriveTime: document.getElementById('fArriveTime').value.trim(),
    arriveOdo: document.getElementById('fArriveOdo').value.trim(),
    loadedDist: dist !== '' ? String(dist) : '',
    pourStart: document.getElementById('fPourStart').value.trim(),
    pourEnd: document.getElementById('fPourEnd').value.trim(),
    returnTime: document.getElementById('fReturnTime').value.trim(),
    returnOdo: document.getElementById('fReturnOdo').value.trim(),
    cubes: document.getElementById('fCubes').value.trim(),
    synced: false
  };

  if (editId) {
    const idx = trips.findIndex(x => x.id === editId);
    if (idx !== -1) trips[idx] = item;
  } else {
    trips.unshift(item);
  }

  saveTrips();
  renderTrips();
  closeTripModal();

  if (mode === 'sync') {
    await syncSingle(item.id);
  } else {
    showToast('บันทึกข้อมูลเรียบร้อย');
  }
}

function stampInput(id) {
  document.getElementById(id).value = getNowHHMM();
}

function autoCalcFormDist() {
  const a = parseFloat(document.getElementById('fLeaveOdo').value);
  const b = parseFloat(document.getElementById('fArriveOdo').value);
  const diff = (!isNaN(a) && !isNaN(b) && b >= a) ? (b - a) : '';
  const el = document.getElementById('fDistPreview');
  if (el) el.textContent = diff !== '' ? diff : '-';
  return diff;
}


function sanitizeThaiText(rawText) {
  if (typeof rawText !== "string") return "";
  let cleaned = rawText
    .normalize("NFC")
    .replace(/\u25CC/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned || cleaned === "-") return "";
  cleaned = cleaned.replace(/^[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]+/g, "").trim();
  const validChars = cleaned.match(/[ก-๙A-Za-z0-9]/g) || [];
  return validChars.length >= 2 ? cleaned : "";
}

function toSafeNum(val) {
  if (val === null || val === undefined || val === "" || val === "-") return null;
  const n = Number(String(val).replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : null;
}

function isTripComplete(t) {
  if (!t) return false;
  const dest = sanitizeThaiText(t.destination || "");
  const ticket = String(t.ticketNo || "").trim();
  const leaveTime = String(t.leaveTime || "").trim();
  const arriveTime = String(t.arriveTime || "").trim();
  const returnTime = String(t.returnTime || "").trim();
  const leaveOdo = toSafeNum(t.leaveOdo);
  const arriveOdo = toSafeNum(t.arriveOdo);
  const cubes = toSafeNum(t.cubes);

  const hasValidDest = dest.length > 0;
  const hasValidTicket = /^\d{6}$/.test(ticket);
  const hasTimes = leaveTime && leaveTime !== "-" && arriveTime && arriveTime !== "-" && returnTime && returnTime !== "-";
  const hasOdo = leaveOdo !== null && leaveOdo > 0 && arriveOdo !== null && arriveOdo >= leaveOdo;
  const hasCubes = cubes !== null && cubes > 0;

  return Boolean(hasValidDest && hasValidTicket && hasTimes && hasOdo && hasCubes);
}

function quickStamp(id, field) {
  if (!checkOwner()) return;
  const t = trips.find(x => x.id === id);
  if (!t) return;
  t[field] = getNowHHMM();
  t.synced = false;
  saveTrips();
  renderTrips();
  showToast(`ลงเวลา ${t[field]} สำเร็จ`);
}

// ==========================================
// 10. OCR & AI LOGIC
// ==========================================


let currentScanEngineMode = localStorage.getItem("mixer_scan_engine_mode") || "ai";

function syncScanEngineButtons() {
  const btnOcr = document.getElementById("btnModeOcr");
  const btnAi = document.getElementById("btnModeAi");
  const label = document.getElementById("scanModeLabel");
  const gemKey = (typeof KEY_GEMINI !== "undefined" ? ((currentScanEngineMode === 'ocr' ? '' : localStorage.getItem(KEY_GEMINI)) || "") : "").trim();

  if (btnOcr && btnAi) {
    if (currentScanEngineMode === "ocr") {
      btnOcr.className = "py-2.5 px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all bg-white text-slate-900 shadow-xs border border-slate-200";
      btnAi.className = "py-2.5 px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all text-slate-600 hover:text-slate-900";
    } else {
      btnAi.className = "py-2.5 px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-sm";
      btnOcr.className = "py-2.5 px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all text-slate-600 hover:text-slate-900";
    }
  }

  if (label) {
    if (currentScanEngineMode === "ocr") {
      label.textContent = "โหมด: สแกนปกติ (OCR ในเครื่อง - ประหยัดโควตา AI)";
    } else {
      label.textContent = gemKey
        ? "โหมด: สแกนด้วย AI (Gemini Vision - อ่านลายมือ/บิลยับแม่นยำ)"
        : "โหมด: สแกนด้วย AI (ยังไม่ได้ใส่ Gemini API Key - กด ตั้งค่าคีย์)";
    }
  }
}

function setScanEngineMode(mode) {
  currentScanEngineMode = (mode === "ocr") ? "ocr" : "ai";
  try { localStorage.setItem("mixer_scan_engine_mode", currentScanEngineMode); } catch (e) {}
  syncScanEngineButtons();
  if (typeof showToast === "function") {
    showToast(currentScanEngineMode === "ocr" ? "สลับเป็น: สแกนปกติ (OCR)" : "สลับเป็น: สแกนด้วย AI");
  }
}

function openScanModal() {
  if (!checkOwner()) return;
  
  // Close trip modal if open
  document.getElementById('tripModal').classList.add('hidden');
  
  const gemKey = (currentScanEngineMode === 'ocr' ? '' : localStorage.getItem(KEY_GEMINI)) || '';
  document.getElementById('scanModeLabel').textContent = gemKey 
    ? 'โหมด: Gemini AI Vision (ความแม่นยำสูง)' 
    : 'โหมด: OCR พื้นฐาน';
  if (typeof syncScanEngineButtons === "function") syncScanEngineButtons();

  resetScanFields();
  document.getElementById('scanModal').classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  pushModalHistory('scanModal');
}

function resetScanFields() {
  const today = getTodayThai();
  const orderedTrips = trips.length ? sortTripsByDateAndNo(trips) : [];
  const last = orderedTrips.length ? orderedTrips[orderedTrips.length - 1] : null;
  const set = (id, value) => {
    const el = document.getElementById(id);
    if (el) el.value = value == null ? '' : String(value);
  };

  set('sDate', today);
  set('sTripNo', getNextTripNoForDate(today));
  set('sTicketNo', '');
  set('sOrigin', LOCKED_ORIGIN_NAME);
  set('sDestination', '');
  set('sLeaveTime', getNowHHMM());
  set('sLeaveOdo', last && last.returnOdo ? last.returnOdo : '');
  set('sCubes', '');

  const modal = document.getElementById('scanModal');
  if (modal) modal.dataset.oneWayDist = '';

  const badge = document.getElementById('scanResultBadge');
  if (badge) {
    badge.textContent = 'รอรูปภาพ';
    badge.className = 'text-[11px] font-bold bg-slate-100 text-slate-700 px-2.5 py-0.5 rounded-full';
  }
  const raw = document.getElementById('scanRawText');
  if (raw) raw.textContent = '';
  const preview = document.getElementById('scanPreviewImg');
  if (preview) preview.classList.add('hidden');
  const placeholder = document.getElementById('scanPlaceholder');
  if (placeholder) placeholder.classList.remove('hidden');
  if (typeof setOcrProgress === 'function') setOcrProgress(0, '', false);
}

function closeScanModal() {
  document.getElementById('scanModal').classList.add('hidden');
  document.body.style.overflow = '';
  popModalHistoryIfNeeded();
}

async function onTicketSelected(e) {
  const file = e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = async (ev) => {
    const dataUrl = ev.target.result;
    document.getElementById('scanPreviewImg').src = dataUrl;
    document.getElementById('scanPreviewImg').classList.remove('hidden');
    document.getElementById('scanPlaceholder').classList.add('hidden');
    await analyzeTicketImage(dataUrl);
  };
  reader.readAsDataURL(file);
}

let activeOcrController = null;
let activeOcrTimer = null;

function cancelOcrScan() {
  if (activeOcrController) {
    activeOcrController.cancelled = true;
  }
  if (activeOcrTimer) {
    clearTimeout(activeOcrTimer);
    activeOcrTimer = null;
  }
  setOcrProgress(0, '', false);
  showToast('ยกเลิกการสแกนแล้ว');
}

function withTimeout(promise, ms, message) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message || 'OCR Timeout')), ms);
    promise.then(
      (val) => { clearTimeout(timer); resolve(val); },
      (err) => { clearTimeout(timer); reject(err); }
    );
  });
}

async function analyzeTicketImage(dataUrl) {
  const gemKey = (typeof KEY_GEMINI !== 'undefined' && (currentScanEngineMode === 'ocr' ? '' : localStorage.getItem(KEY_GEMINI))) || '';
  const ctrl = { cancelled: false };
  activeOcrController = ctrl;
  setOcrProgress(15, 'กำลังเตรียมรูปภาพ...');

  try {
    let imgData = dataUrl;
    if (typeof optimizeTicketImage === 'function') {
      try {
        imgData = await withTimeout(optimizeTicketImage(dataUrl, 720), 5000, 'ย่อรูปช้าเกินไป');
      } catch (_) {
        imgData = dataUrl;
      }
    }
    if (ctrl.cancelled) return;

    let result = null;

    if (gemKey) {
      setOcrProgress(45, 'ส่งให้ Gemini AI วิเคราะห์...');
      result = await withTimeout(callGeminiVision(imgData, gemKey), 20000, 'Gemini AI ใช้เวลานานเกินไป');
    } else {
      setOcrProgress(25, 'กำลังโหลดระบบ OCR...');
      const T = await withTimeout(ensureTesseractLoaded(), 12000, 'โหลดไลบรารี OCR ไม่สำเร็จ');
      if (ctrl.cancelled) return;

      setOcrProgress(35, 'กำลังอ่านข้อความ (OCR)...');
      const recognizePromise = T.recognize(imgData, 'tha+eng', {
        logger: (m) => {
          if (ctrl.cancelled) return;
          if (m && typeof m.progress === 'number') {
            const pct = Math.min(95, Math.max(35, Math.round(35 + m.progress * 60)));
            const statusText = m.status === 'recognizing text'
              ? 'กำลังอ่านตัวอักษรจากบิล...'
              : 'กำลังเตรียมโมเดลภาษา (OCR)...';
            setOcrProgress(pct, statusText);
          }
        }
      });

      const res = await withTimeout(recognizePromise, 18000, 'อ่านข้อความ OCR นานเกินกำหนด');
      if (ctrl.cancelled) return;
      const rawText = res && res.data ? (res.data.text || '') : '';
      const rawEl = document.getElementById('scanRawText');
      if (rawEl) rawEl.textContent = rawText.trim() || '(ไม่พบข้อความ)';
      result = (typeof parseTicketRegex === 'function') ? parseTicketRegex(rawText) : {};
    }

    if (ctrl.cancelled) return;
    if (typeof fillScannedFields === 'function') {
      fillScannedFields(result);
    }
    setOcrProgress(100, 'เสร็จสิ้น!', true);
    setTimeout(() => setOcrProgress(0, '', false), 700);
  } catch (err) {
    setOcrProgress(0, '', false);
    if (typeof showToast === 'function') {
      showToast('อ่านภาพไม่สำเร็จหรือใช้เวลานาน กรุณาลองใหม่หรือกรอกเอง');
    }
  } finally {
    if (activeOcrTimer) {
      clearTimeout(activeOcrTimer);
      activeOcrTimer = null;
    }
  }
}


function setOcrProgress(pct, text, show = true) {
  const wrap = document.getElementById('ocrProgressWrap');
  if (!wrap) return;
  wrap.classList.toggle('hidden', !show);
  if (show) {
    document.getElementById('ocrBar').style.width = `${pct}%`;
    document.getElementById('ocrPct').textContent = `${Math.round(pct)}%`;
    document.getElementById('ocrStatus').textContent = text;
  }
}

async function callGeminiVision(dataUrl, apiKey) {
  const parts = String(dataUrl || '').split(',');
  const header = parts[0] || '';
  const base64 = parts[1] || '';
  const mimeMatch = header.match(/data:(image\/[a-zA-Z0-9.+-]+);base64/);
  const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';

  const prompt = `คุณคือระบบอ่านใบส่งปูนคอนกรีต/ใบว่ายสินค้า (อาจถ่ายตะแคงอยู่ ให้อ่านให้ถูกต้อง)
ตอบกลับเป็น JSON Object เท่านั้น ห้ามมีข้อความอื่นหรือ markdown block:
{
  "date": "วันที่ส่งสินค้า ตามที่ปรากฏบนบิล เช่น 25/11/2026",
  "ticketNo": "เลขที่เอกสาร 6 ตัวท้าย ของเลขที่เอกสาร (No.) เช่น 125007",
  "origin": "หน่วยผลิต (Plant) เช่น SU32-สัตหีบ",
  "destination": "ชื่อลูกค้า/หน่วยงาน (Customer Name) เช่น บมจ.ผลิตภัณฑ์คอนกรีตชลบุรี สำนักงานใหญ่",
  "leaveTime": "เวลาที่ออก (Time) รูปแบบ HH:MM เช่น 10:32",
  "cubes": "จำนวน (ลบ.ม.) Quantity (m3) เฉพาะตัวเลข เช่น 5",
  "oneWayDist": "ระยะทางขาเดียวเป็นกิโลเมตร เฉพาะเมื่อมีพิมพ์อยู่บนบิล เช่น 12",
  "rawSummary": "สรุปข้อความสำคัญที่อ่านได้จากบิล"
}`;

  const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{
        parts: [
          { text: prompt },
          { inlineData: { mimeType, data: base64 } }
        ]
      }],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.1
      }
    })
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Gemini API error (${resp.status}): ${errText.slice(0, 180)}`);
  }

  const json = await resp.json();
  const rawContent = json?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
  const cleanedJson = String(rawContent).replace(/^```json\s*|```$/gi, '').trim();

  let parsed = {};
  try {
    parsed = JSON.parse(cleanedJson);
  } catch (_) {
    const m = cleanedJson.match(/\{[\s\S]*\}/);
    parsed = m ? JSON.parse(m[0]) : {};
  }

  const rawEl = document.getElementById('scanRawText');
  if (rawEl) {
    rawEl.textContent = parsed.rawSummary || JSON.stringify(parsed, null, 2);
  }

  return parsed;
}

function fillScannedFields(d) {
  const data = (d && typeof d === 'object') ? d : {};
  const get = (id) => document.getElementById(id);
  const setVal = (id, value) => {
    const el = get(id);
    if (!el || value === undefined || value === null || String(value).trim() === '') return false;
    el.value = String(value).trim();
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  };

  let count = 0;
  const dateVal = cleanSlipValue(data.date);
  const ticketVal = extractLastSixDocNo(data.ticketNo || '') || cleanSlipValue(data.ticketNo);
  const destVal = cleanSlipValue(data.destination);
  const timeVal = cleanSlipValue(data.leaveTime).replace('.', ':');
  const cubesVal = String(data.cubes || '').replace(/[^0-9.]/g, '');
  const oneWayDist = String(data.oneWayDist || '').replace(/[^0-9.]/g, '');

  if (dateVal) {
    if (setVal('sDate', dateVal)) count++;
    setVal('sTripNo', getNextTripNoForDate(dateVal));
  }
  if (ticketVal && setVal('sTicketNo', ticketVal)) count++;
  setVal('sOrigin', LOCKED_ORIGIN_NAME);
  if (destVal && setVal('sDestination', sanitizeThaiText(destVal))) count++;
  if (timeVal && setVal('sLeaveTime', timeVal)) count++;
  if (cubesVal && setVal('sCubes', cubesVal)) count++;

  const leaveOdoEl = get('sLeaveOdo');
  if (leaveOdoEl && !leaveOdoEl.value.trim()) {
    const orderedTrips = sortTripsByDateAndNo(trips);
    const latest = orderedTrips[orderedTrips.length - 1];
    if (latest && latest.returnOdo) leaveOdoEl.value = latest.returnOdo;
  }

  const modal = get('scanModal');
  if (modal) modal.dataset.oneWayDist = oneWayDist;
  if (oneWayDist) count++;

  const oneWayInput = get('sOneWayDist');
  if (oneWayInput && oneWayDist) {
    oneWayInput.value = oneWayDist;
    oneWayInput.dispatchEvent(new Event('input', { bubbles: true }));
  }

  const startOdoEl = get('sStartOdo');
  if (startOdoEl && leaveOdoEl && leaveOdoEl.value && !startOdoEl.value) {
    startOdoEl.value = leaveOdoEl.value;
    startOdoEl.dispatchEvent(new Event('input', { bubbles: true }));
  }

  if (typeof updateScanDistanceSummary === 'function') {
    updateScanDistanceSummary();
  }

  const calc = computeArriveOdoFromOneWay(leaveOdoEl ? leaveOdoEl.value : '', oneWayDist);
  const badge = get('scanResultBadge');
  if (badge) {
    badge.textContent = count > 0 ? `ดึงข้อมูลได้ ${count} ช่อง` : 'กรุณาตรวจสอบข้อมูล';
    badge.className = count > 0
      ? 'text-[11px] font-bold bg-emerald-100 text-emerald-800 px-2.5 py-0.5 rounded-full'
      : 'text-[11px] font-bold bg-amber-100 text-amber-800 px-2.5 py-0.5 rounded-full';
  }

  if (calc) {
    showToast(`อ่านระยะทางขาเดียว ${calc.oneWayDist} กม. • เลขไมล์ถึงหน้างานประมาณ ${calc.arriveOdo}`);
  } else if (oneWayDist) {
    showToast(`อ่านระยะทางขาเดียว ${oneWayDist} กม. • กรอกเลขไมล์ออกเพื่อคำนวณเลขไมล์ถึง`);
  } else {
    showToast(count > 0 ? `ดึงข้อมูลจากบิลได้ ${count} ช่อง` : 'อ่านข้อมูลได้น้อย กรุณาตรวจสอบ');
  }
}

function updateScanDistanceSummary() {
  const startEl = document.getElementById('sStartOdo');
  const distEl = document.getElementById('sOneWayDist');
  const leaveOdoEl = document.getElementById('sLeaveOdo');
  const summaryEl = document.getElementById('sDistSummary');
  if (!summaryEl) return;

  const startVal = parseFloat(String(startEl?.value ?? '').replace(/[^0-9.]/g, ''));
  const distVal = parseFloat(String(distEl?.value ?? '').replace(/[^0-9.]/g, ''));

  if (!isNaN(startVal) && leaveOdoEl && !leaveOdoEl.value) {
    leaveOdoEl.value = startVal;
    leaveOdoEl.dispatchEvent(new Event('input', { bubbles: true }));
  }

  const calc = computeArriveOdoFromOneWay(leaveOdoEl?.value || startEl?.value, distVal);
  const modal = document.getElementById('scanModal');
  if (modal && !isNaN(distVal)) modal.dataset.oneWayDist = distVal;

  if (calc) {
    summaryEl.textContent = `ไมล์เริ่มต้น: ${leaveOdoEl?.value || startVal} + ระยะทาง: ${calc.oneWayDist} = ไมล์ถึงหน้างาน: ${calc.arriveOdo}`;
    summaryEl.className = 'w-full px-3 py-2 rounded-xl border border-blue-200 bg-blue-50 text-xs font-bold text-blue-900 font-mono-num';
  } else if (!isNaN(distVal)) {
    summaryEl.textContent = `ระยะทางขาเดียว: ${distVal} กม. (กรุณากรอกเลขไมล์เริ่มต้น)`;
    summaryEl.className = 'w-full px-3 py-2 rounded-xl border border-amber-200 bg-amber-50 text-xs font-bold text-amber-900 font-mono-num';
  } else if (!isNaN(startVal)) {
    summaryEl.textContent = `ไมล์เริ่มต้น: ${startVal} (กรุณากรอกระยะทางขาเดียว)`;
    summaryEl.className = 'w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-100 text-xs font-bold text-slate-800 font-mono-num';
  } else {
    summaryEl.textContent = '-';
    summaryEl.className = 'w-full px-3 py-2 rounded-xl border border-blue-200 bg-blue-50 text-xs font-bold text-blue-900 font-mono-num';
  }
}

function computeArriveOdoFromOneWay(leaveOdoRaw, oneWayDistRaw) {
  const leaveVal = parseFloat(String(leaveOdoRaw ?? '').replace(/[^0-9.]/g, ''));
  const distVal = parseFloat(String(oneWayDistRaw ?? '').replace(/[^0-9.]/g, ''));
  if (!Number.isFinite(leaveVal) || !Number.isFinite(distVal) || distVal <= 0) return null;
  const arriveVal = leaveVal + distVal;
  return {
    oneWayDist: distVal,
    arriveOdo: Number.isInteger(arriveVal) ? String(arriveVal) : String(Number(arriveVal.toFixed(2)))
  };
}

async function saveScannedTrip(e) {
  e.preventDefault();
  if (!checkOwner()) return;

  const ticketCode = extractLastSixDocNo(document.getElementById('sTicketNo').value);
  if (ticketCode.length >= 4 && trips.some(t => String(t.ticketNo || '').trim() === ticketCode)) {
    showToast(`เลขที่เอกสาร ${ticketCode} ซ้ำกับข้อมูลที่มีอยู่แล้ว`);
    return;
  }

  const leaveOdoStr = document.getElementById('sLeaveOdo').value.trim() || document.getElementById('sStartOdo')?.value?.trim() || '';
  const oneWayRaw = document.getElementById('sOneWayDist')?.value?.trim() || document.getElementById('scanModal')?.dataset?.oneWayDist || '';
  const calc = computeArriveOdoFromOneWay(leaveOdoStr, oneWayRaw);
  const mode = e.submitter ? e.submitter.value : 'save';

  const item = {
    id: 'trip-' + Date.now(),
    date: document.getElementById('sDate').value.trim(),
    tripNo: parseInt(document.getElementById('sTripNo').value, 10) || 1,
    ticketNo: ticketCode,
    origin: LOCKED_ORIGIN_NAME,
    destination: sanitizeThaiText(document.getElementById('sDestination').value),
    leaveTime: document.getElementById('sLeaveTime').value.trim(),
    leaveOdo: leaveOdoStr,
    arriveTime: '',
    arriveOdo: calc ? calc.arriveOdo : '',
    loadedDist: calc ? String(calc.oneWayDist) : '',
    pourStart: '',
    pourEnd: '',
    returnTime: '',
    returnOdo: '',
    cubes: document.getElementById('sCubes').value.trim(),
    synced: false
  };

  trips.unshift(item);
  saveTrips();
  renderTrips();
  closeScanModal();

  if (mode === 'sync') {
    await syncSingle(item.id);
  } else if (calc) {
    showToast(`เพิ่มเที่ยววิ่งแล้ว • คำนวณเลขไมล์ถึงหน้างาน ${calc.arriveOdo}`);
  } else {
    showToast('เพิ่มเที่ยววิ่งใหม่เรียบร้อย');
  }
}

// ==========================================
// 11. SYNC & EXPORT
// ==========================================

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
    await postToGas(t);
    t.synced = true;
    saveTrips();
    renderTrips();
    showToast('ส่งคำขอแล้ว • กรุณาตรวจสอบข้อมูลใน Google Sheet');
  } catch (e) {
    showToast('ส่งไม่สำเร็จ ตรวจสอบ URL หรืออินเทอร์เน็ต');
  }
}

async function syncAllPending() {
  if (!checkOwner()) return;
  const url = localStorage.getItem(KEY_GAS);
  if (!url) return showToast('ยังไม่ตั้งค่า URL');
  
  const pending = trips.filter(x => !x.synced);
  if (pending.length === 0) return showToast('ไม่มีข้อมูลค้างส่ง');

  showToast(`กำลังส่ง ${pending.length} รายการ...`);
  for (const t of pending) {
    try {
      await postToGas(t);
      t.synced = true;
    } catch (e) {}
  }
  saveTrips();
  renderTrips();
  showToast('ส่งคำขอครบแล้ว • กรุณาตรวจสอบข้อมูลใน Google Sheet');
}

async function postToGas(trip) {
  const url = (localStorage.getItem(KEY_GAS) || '').trim();
  if (!url) throw new Error('ยังไม่ได้ตั้งค่า Google Apps Script URL');

  const profile = JSON.parse(localStorage.getItem(KEY_PROFILE) || '{}');
  const payload = { ...profile, ...trip, id: trip.id || ('trip-' + Date.now()) };

  // Apps Script Web App มัก redirect ไป googleusercontent; no-cors ส่งคำขอได้
  // แต่ browser จะอ่าน response ไม่ได้ จึงถือเป็น "ส่งคำขอแล้ว" ไม่ใช่ยืนยันการเขียนสำเร็จ
  await fetch(url, {
    method: 'POST',
    mode: 'no-cors',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload)
  });

  return { sent: true, confirmed: false };
}


function parseCsvDateKey(dStr) {
  if (!dStr) return 99999999;
  const raw = String(dStr).trim();
  let m = raw.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  if (m) {
    let y = parseInt(m[1], 10), mo = parseInt(m[2], 10), d = parseInt(m[3], 10);
    if (y > 2400) y -= 543;
    return y * 10000 + mo * 100 + d;
  }
  m = raw.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (m) {
    let p1 = parseInt(m[1], 10), p2 = parseInt(m[2], 10), y = parseInt(m[3], 10);
    if (y > 2400) y -= 543;
    let d = p1, mo = p2;
    if (p2 > 12 && p1 <= 12) { mo = p1; d = p2; }
    return y * 10000 + mo * 100 + d;
  }
  return 99999999;
}

function exportCSV() {
  const headers = ['ว/ด/ป','เที่ยว','ต้นทาง','หน่วยงาน','เลขบิล','เวลาออก','ไมล์ออก','เวลาถึง','ไมล์ถึง','ระยะทาง','เริ่มหมุน','เสร็จ','เวลากลับ','ไมล์กลับ','คิว'];
  const sortedForCsv = [...trips].sort((a, b) => {
    const ka = parseCsvDateKey(a && a.date);
    const kb = parseCsvDateKey(b && b.date);
    if (ka !== kb) return ka - kb;
    const ta = parseInt((a && a.tripNo) || 0, 10) || 0;
    const tb = parseInt((b && b.tripNo) || 0, 10) || 0;
    if (ta !== tb) return ta - tb;
    return String((a && a.leaveTime) || "").localeCompare(String((b && b.leaveTime) || ""));
  });
  const rows = sortedForCsv.map(t => [
    t.date, t.tripNo, t.origin, t.destination, t.ticketNo,
    t.leaveTime, t.leaveOdo, t.arriveTime, t.arriveOdo, t.loadedDist,
    t.pourStart, t.pourEnd, t.returnTime, t.returnOdo, t.cubes
  ].map(v => `"${String(v||'').replace(/"/g,'""')}"`).join(','));
  
  const csv = '\uFEFF' + [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `mixer_log_${getTodayThai().replace(/\//g,'-')}.csv`;
  a.click();
}

function exportExcel() {
  if (!trips || trips.length === 0) {
    showToast('ไม่มีข้อมูลสำหรับดาวน์โหลด');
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

  const sortedForExcel = [...trips].sort((a, b) => {
    const ka = parseCsvDateKey(a && a.date);
    const kb = parseCsvDateKey(b && b.date);
    if (ka !== kb) return ka - kb;
    const ta = parseInt((a && a.tripNo) || 0, 10) || 0;
    const tb = parseInt((b && b.tripNo) || 0, 10) || 0;
    if (ta !== tb) return ta - tb;
    return String((a && a.leaveTime) || "").localeCompare(String((b && b.leaveTime) || ""));
  });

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

  if (typeof XLSX === 'undefined') {
    showToast('กำลังโหลดไลบรารี Excel กรุณาลองใหม่อีกครั้ง');
    return;
  }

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
  const gemEl = document.getElementById('settingGeminiKey');
  if (gasEl) gasEl.value = localStorage.getItem(KEY_GAS) || '';
  if (gemEl) gemEl.value = (currentScanEngineMode === 'ocr' ? '' : localStorage.getItem(KEY_GEMINI)) || '';
  updateConnUI();
}

function saveSettings() {
  const gas = document.getElementById('settingGasUrl').value.trim();
  const gem = document.getElementById('settingGeminiKey').value.trim();
  localStorage.setItem(KEY_GAS, gas);
  localStorage.setItem(KEY_GEMINI, gem);
  updateConnUI();
  showToast('บันทึกการตั้งค่าแล้ว');
}

function exportTripsJSON() {
  try {
    const tripsData = localStorage.getItem(KEY_TRIPS) || '[]';
    const profileData = localStorage.getItem('mixer_profile_v1') || '{}';
    const backupObj = {
      version: '1.0',
      exportedAt: new Date().toISOString(),
      profile: JSON.parse(profileData),
      trips: JSON.parse(tripsData)
    };
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(backupObj, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `fun-khomong-backup-${new Date().toISOString().slice(0,10)}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    showToast('ส่งออกข้อมูล JSON สำเร็จแล้ว');
  } catch (e) {
    showToast('เกิดข้อผิดพลาดในการส่งออกข้อมูล');
  }
}

function importTripsJSON(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function(e) {
    try {
      const parsed = JSON.parse(e.target.result);
      const trips = parsed.trips || parsed;
      if (Array.isArray(trips)) {
        if (confirm(`พบข้อมูลเที่ยววิ่งจำนวน ${trips.length} รายการ ต้องการนำเข้าและแทนที่ข้อมูลเดิมใช่หรือไม่?`)) {
          localStorage.setItem(KEY_TRIPS, JSON.stringify(trips));
          if (parsed.profile) {
            localStorage.setItem('mixer_profile_v1', JSON.stringify(parsed.profile));
          }
          showToast('นำเข้าข้อมูลสำเร็จแล้ว กำลังรีเฟรช...');
          setTimeout(() => location.reload(), 1000);
        }
      } else {
        alert('รูปแบบไฟล์ JSON ไม่ถูกต้อง');
      }
    } catch (err) {
      alert('ไม่สามารถอ่านไฟล์ JSON ได้: ' + err.message);
    }
  };
  reader.readAsText(file);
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

// ==========================================
// 13. HELPERS & UTILITIES
// ==========================================

function getTodayThai() {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yy = String(d.getFullYear() + 543).slice(-2);
  return `${dd}/${mm}/${yy}`;
}

function getNowHHMM() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function extractLastSixDocNo(raw) {
  const str = String(raw ?? '').trim();
  const digits = str.replace(/\D/g, '');
  return digits.length >= 6 ? digits.slice(-6) : digits;
}

function sanitizeCleanText(v) {
  return String(v || '').replace(/\s+/g, ' ').trim();
}

function sortTripsByDateAndNo(arr) {
  return [...arr].sort((a, b) => {
    const da = parseThaiDateSortKey(a.date);
    const db = parseThaiDateSortKey(b.date);
    if (da !== db) return da - db;
    return (parseInt(a.tripNo) || 0) - (parseInt(b.tripNo) || 0);
  });
}

function parseThaiDateSortKey(dateStr) {
  const m = String(dateStr || '').match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (!m) return 99999999;
  let y = parseInt(m[3]);
  if (y < 100) y += 2500;
  return y * 10000 + parseInt(m[2]) * 100 + parseInt(m[1]);
}

function getNextTripNoForDate(dateStr) {
  const sameDay = trips.filter(t => t.date === dateStr);
  if (sameDay.length === 0) return 1;
  return Math.max(...sameDay.map(t => parseInt(t.tripNo) || 0)) + 1;
}

function getNextStep(t) {
  if (!t.leaveTime) return { field: 'leaveTime', label: 'ออกแพล้นท์', cls: 'bg-blue-600 text-white' };
  if (!t.arriveTime) return { field: 'arriveTime', label: 'ถึงหน้างาน', cls: 'bg-amber-600 text-white' };
  if (!t.pourStart) return { field: 'pourStart', label: 'เริ่มหมุน', cls: 'bg-orange-600 text-white' };
  if (!t.pourEnd) return { field: 'pourEnd', label: 'หมุนเสร็จ', cls: 'bg-orange-700 text-white' };
  if (!t.returnTime) return { field: 'returnTime', label: 'กลับแพล้นท์', cls: 'bg-emerald-600 text-white' };
  return null;
}

function ensureTesseractLoaded() {
  return new Promise((resolve, reject) => {
    if (window.Tesseract) return resolve(window.Tesseract);
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
    s.onload = () => resolve(window.Tesseract);
    s.onerror = () => reject(new Error('OCR Load Failed'));
    document.head.appendChild(s);
  });
}

function parseTicketRegex(text) {
  const clean = String(text || "").replace(/\r/g, "");
  const lines = clean.split(/\n+/).map(l => l.trim()).filter(Boolean);
  const res = {
    date: "",
    plant: "",
    destination: "",
    ticketNo: "",
    leaveTime: "",
    cubes: "",
    oneWayDist: ""
  };

  // 1. Date (DD/MM/YYYY or DD/MM/YY)
  const dm = clean.match(/(?:วันที่ออกสินค[้าา]|วันที่)?[^0-9\n]{0,12}(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
  if (dm) {
    res.date = `${dm[1].padStart(2, "0")}/${dm[2].padStart(2, "0")}/${dm[3].slice(-2)}`;
  }

  // 2. Ticket No (last 6 digits after เลขที่เอกสาร / No.)
  const docMatch = clean.match(/(?:เลขที่เอกสาร|เลขที่ใบส่ง|เลขที่บิล|เลขที่ตั๋ว|เลขที่|Doc(?:ument)?\s*(?:No\.?|#)?|No\.?)[^A-Za-z0-9\n]{0,15}([A-Za-z0-9\s-]{6,22})/i);
  if (docMatch && typeof extractLastSixDocNo === "function") {
    res.ticketNo = extractLastSixDocNo(docMatch[1]);
  }
  if (!/^\d{6}$/.test(res.ticketNo) && typeof extractLastSixDocNo === "function") {
    const seqs = clean.match(/\d{6,}/g) || [];
    const candidate = seqs.find(s => !/^\d{8}$/.test(s) && !/^0105540001175$/.test(s)) || "";
    if (candidate) res.ticketNo = extractLastSixDocNo(candidate);
  }

  // 3. Plant / หน่วยผลิต (e.g. SU32-สัตหีบ, 5087-บ่อวิน)
  const plantMatch = clean.match(/(?:หน่วยผลิต|ต้นทาง|แพลนท์|Plant)[^A-Za-z0-9ก-๙\n]{0,12}([A-Za-z0-9_-]{2,12}\s*[-–]?\s*[ก-๙A-Za-z0-9]+)/i);
  if (plantMatch && plantMatch[1]) {
    res.plant = typeof sanitizeThaiText === "function"
      ? sanitizeThaiText(plantMatch[1].replace(/(?:จำนวน|Quantity|หมายเหตุ|Remarks).*$/i, ""))
      : plantMatch[1].trim();
  }

  // 4. Destination / หน่วยงาน / โครงการ / นามผู้ซื้อ
  const destPatterns = [
    /(?:หน่วยงาน|ปลายทาง|สถานที่ส่ง|ส่งที่|หน้างาน)\s*[:：\-]?\s*([^\n]+)/i,
    /(?:โครงการ|Project)\s*[:：\-]?\s*([^\n]+)/i,
    /(?:นามผู้ซื้อ|Customer\s*Name)\s*[:：\-]?\s*([^\n]+)/i,
    /(?:Special\s*instruction)[^ก-๙A-Za-z0-9\n]{0,15}([^\n]+)/i
  ];
  for (const pat of destPatterns) {
    const m = clean.match(pat);
    if (m && m[1]) {
      const rawDest = m[1].replace(/(?:เลขที่|วันที่|คิว|Quantity|เวลา|ชื่อผู้ติดต่อ|เบอร์โทร).*$/i, "");
      const cleaned = typeof sanitizeThaiText === "function" ? sanitizeThaiText(rawDest) : rawDest.trim();
      if (cleaned && cleaned.length >= 2) {
        res.destination = cleaned;
        break;
      }
    }
  }
  if (!res.destination) {
    const fallbackLine = lines.find(l =>
      /(?:บ\.|บมจ\.|บจก\.|บริษัท|หจก\.|โครงการ|Motorway|ก่อสร้าง|จุดส่ง)/i.test(l) &&
      !/เอเชียผลิตภัณฑ์ซีเมนต์|Asia\s*Cement\s*Products|ถนนสาทรใต้/i.test(l)
    );
    if (fallbackLine) {
      res.destination = typeof sanitizeThaiText === "function" ? sanitizeThaiText(fallbackLine) : fallbackLine;
    }
  }

  // 5. Cubes / จำนวน (ลบ.ม.) / Quantity (m3)
  const qm = clean.match(/(?:จำนวน\s*\(?ลบ\.?ม\.?\)?|Quantity\s*\(?m3\)?|จำนวนคิว|คิว)\s*[:：\-]?\s*(\d+(?:\.\d+)?)/i);
  if (qm) {
    res.cubes = qm[1];
  } else {
    const rowQty = clean.match(/\b\d{5,8}\b[^\n]{0,60}\b(\d+(?:\.\d+)?)\b/);
    if (rowQty && parseFloat(rowQty[1]) > 0 && parseFloat(rowQty[1]) <= 30) {
      res.cubes = rowQty[1];
    }
  }

  // 6. One-way distance / ระยะทางขาเดียว (เฉพาะค่าที่ระบุบนบิล)
  const oneWayMatch = clean.match(/(?:ระยะทาง(?:\s*\(ขาเดียว\))?|ระยะทางขาเดียว|One[- ]?way\s*distance)\s*[:：\-]?\s*(\d+(?:\.\d+)?)\s*(?:กม\.?|km)?/i);
  if (oneWayMatch) res.oneWayDist = oneWayMatch[1];

  // 7. Leave Time / เวลาที่ออก (HH:MM)
  const tm = clean.match(/(?:เวลาที่ออก|เวลาออก|ออกรถ|เวลา)\s*(?:\(Time\))?\s*[:：\-]?\s*(\d{1,2})[:.](\d{2})/i);
  if (tm) {
    const hh = parseInt(tm[1], 10);
    const mm = parseInt(tm[2], 10);
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      res.leaveTime = `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
    }
  }

  return res;
}

function enforceLastSixInput(el) {
  if (!el) return;
  el.value = extractLastSixDocNo(el.value);
}

function handleDocNoPaste(e, el) {
  if (!e || !el) return;
  e.preventDefault();
  const pasted = (e.clipboardData || window.clipboardData)?.getData('text') || '';
  el.value = extractLastSixDocNo(pasted);
}

function runSampleTicket() {
  const sample = {
    date: typeof getTodayThai === "function" ? getTodayThai() : "",
    ticketNo: "082016",
    destination: "บ.คอนกรีตมิกซ์ จุดทดสอบ",
    leaveTime: typeof getNowHHMM === "function" ? getNowHHMM() : "",
    cubes: "5"
  };
  const candidates = ["fillTripForm","resetScanFields","fillScannedFields"];
  let filled = false;
  for (const name of candidates) {
    if (typeof window[name] === "function") {
      window[name](sample);
      filled = true;
      break;
    }
  }
  if (!filled) {
    const map = {
      date: ["ocrDate", "scanDate", "ticketDate", "docDate"],
      ticketNo: ["ocrDocNo", "scanDocNo", "ticketNo", "docNo"],
      destination: ["ocrDest", "scanDest", "destination", "destInput"],
      leaveTime: ["ocrTime", "scanTime", "leaveTime", "timeInput"],
      cubes: ["ocrCubes", "scanCubes", "cubes", "qtyInput"]
    };
    Object.entries(map).forEach(([k, ids]) => {
      ids.forEach(id => {
        const el = document.getElementById(id);
        if (el && sample[k]) el.value = sample[k];
      });
    });
  }
  if (typeof showToast === "function") showToast("โหลดข้อมูลบิลตัวอย่างแล้ว");
}

function cleanSlipValue(v) {
  return String(v || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function extractPlantFromRaw(rawText = '', fallback = '') {
  const m = String(rawText || '').match(/Plant\s*[:\-]?\s*([^\n]+)/i);
  return cleanSlipValue((m ? m[1] : fallback) || '');
}

function extractBuyerFromText(rawText = '') {
  const m = String(rawText || '').match(/(?:Site|หน่วยงาน|ลูกค้า|โครงการ|นามผู้ซื้อ|Customer Name)\s*[:\-]?\s*([^\n]+)/i);
  return m ? cleanSlipValue(m[1]) : '';
}

function extractCombinedBuyerAndProject(rawText = '', fallback = '') {
  const cleanFb = cleanSlipValue(fallback);
  if (cleanFb) return cleanFb;
  return extractBuyerFromText(rawText);
}


// __DUYDODEE_ENHANCEMENTS_V1__
// 1) เรียงลำดับวันที่จาก 1 -> 31
function parseThaiDateToSortableNum(dateStr) {
  if (!dateStr) return 99999999;
  const s = String(dateStr).trim();
  // รองรับ DD/MM/YYYY หรือ D/M/YYYY
  let m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (m) {
    let day = parseInt(m[1], 10);
    let month = parseInt(m[2], 10);
    let year = parseInt(m[3], 10);
    if (year > 2400) year -= 543;
    return year * 10000 + month * 100 + day;
  }
  // รองรับ YYYY-MM-DD
  m = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  if (m) {
    let year = parseInt(m[1], 10);
    let month = parseInt(m[2], 10);
    let day = parseInt(m[3], 10);
    if (year > 2400) year -= 543;
    return year * 10000 + month * 100 + day;
  }
  return 99999999;
}

function sortTripsAscByDay(list) {
  if (!Array.isArray(list)) return list;
  return list.sort((a, b) => {
    const da = parseThaiDateToSortableNum(a && a.date);
    const db = parseThaiDateToSortableNum(b && b.date);
    if (da !== db) return da - db; // เรียงวันที่ 1 -> 31
    const ta = parseInt((a && a.tripNo) || 0, 10) || 0;
    const tb = parseInt((b && b.tripNo) || 0, 10) || 0;
    return ta - tb;
  });
}

// 2) ตรวจสอบเลขตั๋วซ้ำ
function findDuplicateTicketTrip(ticketNo, ignoreId = null) {
  const clean = String(ticketNo || "").trim().toLowerCase();
  if (!clean || typeof trips === "undefined" || !Array.isArray(trips)) return null;
  return trips.find((t) => {
    if (!t) return false;
    if (ignoreId && String(t.id) === String(ignoreId)) return false;
    const existing = String(t.ticketNo || t.docNo || "").trim().toLowerCase();
    return existing && existing === clean;
  }) || null;
}

function validateTicketNoField(inputEl, ignoreId = null) {
  if (!inputEl) return true;
  const dup = findDuplicateTicketTrip(inputEl.value, ignoreId);
  if (dup) {
    inputEl.classList.add("border-rose-500", "bg-rose-50");
    if (typeof showToast === "function") {
      showToast(`เลขตั๋ว "${inputEl.value.trim()}" ซ้ำกับเที่ยวที่ ${dup.tripNo || "-"} (${dup.date || ""})`);
    }
    return false;
  } else {
    inputEl.classList.remove("border-rose-500", "bg-rose-50");
    return true;
  }
}

// 3) เคอร์เซอร์เด้งอัตโนมัติตามลำดับช่องกรอก
const AUTO_ADVANCE_ORDER = [
  "fTicketNo",
  "fOrigin",
  "fDestination",
  "fLeaveTime",
  "fLeaveOdo",
  "fArriveTime",
  "fArriveOdo",
  "fPourStart",
  "fPourEnd",
  "fReturnTime",
  "fReturnOdo",
  "fCubes"
];

function focusNextFieldInOrder(currentId) {
  const idx = AUTO_ADVANCE_ORDER.indexOf(currentId);
  if (idx === -1) return;
  for (let i = idx + 1; i < AUTO_ADVANCE_ORDER.length; i++) {
    const nextEl = document.getElementById(AUTO_ADVANCE_ORDER[i]);
    if (nextEl && !nextEl.disabled && nextEl.offsetParent !== null) {
      nextEl.focus();
      if (typeof nextEl.select === "function" && nextEl.type !== "number") {
        try { nextEl.select(); } catch (e) {}
      }
      break;
    }
  }
}

function bindSequentialAutoFocus() {
  if (window.__duydodeeAutoFocusBound) return;
  window.__duydodeeAutoFocusBound = true;

  const ticketEl = document.getElementById("fTicketNo");
  if (ticketEl) {
    ticketEl.addEventListener("input", () => {
      const editId = (document.getElementById("editTripId") && document.getElementById("editTripId").value) || null;
      validateTicketNoField(ticketEl, editId);
      const maxLen = parseInt(ticketEl.getAttribute("maxlength") || "6", 10);
      if (ticketEl.value.trim().length >= maxLen) {
        focusNextFieldInOrder("fTicketNo");
      }
    });
    ticketEl.addEventListener("blur", () => {
      const editId = (document.getElementById("editTripId") && document.getElementById("editTripId").value) || null;
      validateTicketNoField(ticketEl, editId);
    });
  }

  AUTO_ADVANCE_ORDER.forEach((id) => {
    if (id === "fTicketNo") return;
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") {
        ev.preventDefault();
        focusNextFieldInOrder(id);
      }
    });
  });
}

// ผูกครอบ renderTrips ให้เรียงวันที่ 1 -> 31 เสมอ
if (typeof renderTrips === "function" && !window.__duydodeeRenderWrapped) {
  window.__duydodeeRenderWrapped = true;
  const origRenderTrips = renderTrips;
  window.renderTrips = function(...args) {
    if (typeof trips !== "undefined" && Array.isArray(trips)) {
      sortTripsAscByDay(trips);
    }
    return origRenderTrips.apply(this, args);
  };
  renderTrips = window.renderTrips;
}

// ผูกครอบ openTripModal ให้เคอร์เซอร์เด้งไปช่องแรกตามลำดับเมื่อเปิดเพิ่มเที่ยวใหม่
if (typeof openTripModal === "function" && !window.__duydodeeOpenTripWrapped) {
  window.__duydodeeOpenTripWrapped = true;
  const origOpenTripModal = openTripModal;
  window.openTripModal = function(editId = null) {
    const res = origOpenTripModal.apply(this, arguments);
    bindSequentialAutoFocus();
    setTimeout(() => {
      const firstTarget = !editId
        ? (document.getElementById("fTicketNo") || document.getElementById("fDestination"))
        : document.getElementById("fDestination");
      if (firstTarget && firstTarget.offsetParent !== null) {
        firstTarget.focus();
      }
    }, 60);
    return res;
  };
  openTripModal = window.openTripModal;
}

// ดักตรวจสอบเลขตั๋วซ้ำก่อน submit ฟอร์มเที่ยววิ่ง
document.addEventListener("DOMContentLoaded", () => {
  bindSequentialAutoFocus();
  if (typeof trips !== "undefined" && Array.isArray(trips) && typeof renderTrips === "function") {
    sortTripsAscByDay(trips);
    renderTrips();
  }
  const tripForm = document.getElementById("tripForm");
  if (tripForm && !tripForm.dataset.dupGuardBound) {
    tripForm.dataset.dupGuardBound = "1";
    tripForm.addEventListener("submit", (ev) => {
      const ticketEl = document.getElementById("fTicketNo");
      const editId = (document.getElementById("editTripId") && document.getElementById("editTripId").value) || null;
      if (ticketEl && !validateTicketNoField(ticketEl, editId)) {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        ticketEl.focus();
      }
    }, true);
  }
});


window.currentScanEngineMode = window.currentScanEngineMode || localStorage.getItem("mixer_scan_engine_mode") || "ai";

window.syncScanEngineButtons = function() {
  const mode = window.currentScanEngineMode === "ocr" ? "ocr" : "ai";
  const btnOcr = document.getElementById("btnModeOcr");
  const btnAi = document.getElementById("btnModeAi");
  const label = document.getElementById("scanModeLabel");
  const gemKey = (typeof KEY_GEMINI !== "undefined" ? (localStorage.getItem(KEY_GEMINI) || "") : "").trim();

  if (btnOcr && btnAi) {
    if (mode === "ocr") {
      btnOcr.className = "py-2.5 px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all bg-white text-slate-900 shadow-xs border border-slate-200 cursor-pointer";
      btnAi.className = "py-2.5 px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all text-slate-700 hover:text-slate-900 cursor-pointer";
    } else {
      btnAi.className = "py-2.5 px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-sm cursor-pointer";
      btnOcr.className = "py-2.5 px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all text-slate-700 hover:text-slate-900 cursor-pointer";
    }
  }

  if (label) {
    label.textContent = mode === "ocr"
      ? "โหมด: สแกนปกติ (OCR ในเครื่อง - ประหยัดโควตา AI)"
      : (gemKey
          ? "โหมด: สแกนด้วย AI (Gemini Vision - อ่านลายมือ/บิลยับแม่นยำ)"
          : "โหมด: สแกนด้วย AI (ยังไม่ได้ใส่ Gemini API Key - กด ตั้งค่าคีย์)");
  }
};

window.setScanEngineMode = function(mode) {
  window.currentScanEngineMode = mode === "ocr" ? "ocr" : "ai";
  try { localStorage.setItem("mixer_scan_engine_mode", window.currentScanEngineMode); } catch (e) {}
  window.syncScanEngineButtons();
  if (typeof showToast === "function") {
    showToast(window.currentScanEngineMode === "ocr" ? "สลับเป็น: สแกนปกติ (OCR)" : "สลับเป็น: สแกนด้วย AI");
  }
};

document.addEventListener("click", function(ev) {
  const target = ev.target && ev.target.closest ? ev.target : null;
  if (!target) return;
  if (target.closest("#btnModeOcr")) {
    ev.preventDefault();
    ev.stopPropagation();
    window.setScanEngineMode("ocr");
  } else if (target.closest("#btnModeAi")) {
    ev.preventDefault();
    ev.stopPropagation();
    window.setScanEngineMode("ai");
  } else if (target.closest("#btnOpenKeySettingsFromScan")) {
    ev.preventDefault();
    ev.stopPropagation();
    if (typeof closeScanModal === "function") closeScanModal();
    if (typeof openSettingsModal === "function") openSettingsModal();
  }
}, true);

setTimeout(() => {
  if (typeof window.syncScanEngineButtons === "function") window.syncScanEngineButtons();
}, 100);


window.syncScanEngineButtons = function() {
  const mode = window.currentScanEngineMode === "ocr" ? "ocr" : "ai";
  const btnOcr = document.getElementById("btnModeOcr");
  const btnAi = document.getElementById("btnModeAi");
  const label = document.getElementById("scanModeLabel");
  const badge = document.getElementById("scanResultBadge");
  const gemKey = (typeof KEY_GEMINI !== "undefined" ? (localStorage.getItem(KEY_GEMINI) || "") : "").trim();

  if (btnOcr && btnAi) {
    if (mode === "ocr") {
      btnOcr.className = "py-2.5 px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all duration-200 bg-gradient-to-r from-amber-400 to-orange-400 text-slate-950 shadow-md shadow-amber-400/30 scale-[1.01] cursor-pointer";
      btnAi.className = "py-2.5 px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all duration-200 bg-slate-800/90 text-slate-300 hover:text-cyan-200 hover:bg-slate-700 cursor-pointer";
    } else {
      btnAi.className = "py-2.5 px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all duration-200 bg-gradient-to-r from-fuchsia-500 via-indigo-500 to-cyan-500 text-white shadow-md shadow-indigo-500/35 scale-[1.01] cursor-pointer";
      btnOcr.className = "py-2.5 px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all duration-200 bg-slate-800/90 text-slate-300 hover:text-amber-300 hover:bg-slate-700 cursor-pointer";
    }
  }

  if (label) {
    if (mode === "ocr") {
      label.className = "text-[11px] text-amber-300 font-semibold";
      label.textContent = "โหมด: สแกนปกติ (OCR ในเครื่อง • เร็ว & ประหยัดโควตา AI)";
    } else {
      label.className = gemKey ? "text-[11px] text-cyan-300 font-semibold" : "text-[11px] text-rose-300 font-semibold";
      label.textContent = gemKey
        ? "โหมด: สแกนด้วย AI (Gemini Vision • อ่านลายมือ/บิลยับแม่นยำ)"
        : "โหมด: สแกนด้วย AI (ยังไม่ได้ใส่ Gemini API Key • กด 🔑 ตั้งค่าคีย์)";
    }
  }

  if (badge && badge.textContent === "รอรูปภาพ") {
    badge.className = mode === "ocr"
      ? "px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-300"
      : "px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-300";
  }
};

setTimeout(() => {
  if (typeof window.syncScanEngineButtons === "function") window.syncScanEngineButtons();
}, 120);


window.currentScanEngineMode = window.currentScanEngineMode || localStorage.getItem("mixer_scan_engine_mode") || "ai";

window.syncScanEngineButtons = function() {
  const mode = window.currentScanEngineMode === "ocr" ? "ocr" : "ai";
  const btnOcr = document.getElementById("btnModeOcr");
  const btnAi = document.getElementById("btnModeAi");
  const label = document.getElementById("scanModeLabel");
  const badge = document.getElementById("scanResultBadge");
  const gemKey = (typeof KEY_GEMINI !== "undefined" ? (localStorage.getItem(KEY_GEMINI) || "") : "").trim();

  if (btnOcr && btnAi) {
    if (mode === "ocr") {
      btnOcr.className = "py-2.5 px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all duration-200 bg-gradient-to-r from-amber-400 to-orange-400 text-slate-950 shadow-md shadow-amber-400/30 scale-[1.01] cursor-pointer";
      btnAi.className = "py-2.5 px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all duration-200 bg-slate-800 text-slate-300 hover:text-cyan-200 hover:bg-slate-700 cursor-pointer";
    } else {
      btnAi.className = "py-2.5 px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all duration-200 bg-gradient-to-r from-fuchsia-500 via-indigo-500 to-cyan-500 text-white shadow-md shadow-indigo-500/35 scale-[1.01] cursor-pointer";
      btnOcr.className = "py-2.5 px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all duration-200 bg-slate-800 text-slate-300 hover:text-amber-300 hover:bg-slate-700 cursor-pointer";
    }
  }

  if (label) {
    if (mode === "ocr") {
      label.className = "text-[11px] text-amber-300 font-semibold";
      label.textContent = "โหมด: สแกนปกติ (OCR ในเครื่อง • เร็ว & ประหยัดโควตา AI)";
    } else {
      label.className = gemKey ? "text-[11px] text-cyan-300 font-semibold" : "text-[11px] text-rose-300 font-semibold";
      label.textContent = gemKey
        ? "โหมด: สแกนด้วย AI (Gemini Vision • อ่านลายมือ/บิลยับแม่นยำ)"
        : "โหมด: สแกนด้วย AI (ยังไม่ได้ใส่ Gemini API Key • กด 🔑 ตั้งค่าคีย์)";
    }
  }

  if (badge && badge.textContent === "รอรูปภาพ") {
    badge.className = mode === "ocr"
      ? "px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-300"
      : "px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-300";
  }
};

window.setScanEngineMode = function(mode) {
  window.currentScanEngineMode = mode === "ocr" ? "ocr" : "ai";
  try { localStorage.setItem("mixer_scan_engine_mode", window.currentScanEngineMode); } catch (e) {}
  window.syncScanEngineButtons();
  if (typeof showToast === "function") {
    showToast(window.currentScanEngineMode === "ocr" ? "สลับเป็น: สแกนปกติ (OCR)" : "สลับเป็น: สแกนด้วย AI");
  }
};

document.addEventListener("click", function(ev) {
  const t = ev.target && ev.target.closest ? ev.target : null;
  if (!t) return;
  if (t.closest("#btnModeOcr")) {
    ev.preventDefault();
    ev.stopPropagation();
    window.setScanEngineMode("ocr");
  } else if (t.closest("#btnModeAi")) {
    ev.preventDefault();
    ev.stopPropagation();
    window.setScanEngineMode("ai");
  } else if (t.closest("#btnOpenKeySettingsFromScan")) {
    ev.preventDefault();
    ev.stopPropagation();
    if (typeof closeScanModal === "function") closeScanModal();
    if (typeof openSettingsModal === "function") openSettingsModal();
  }
}, true);

setTimeout(() => {
  if (typeof window.syncScanEngineButtons === "function") window.syncScanEngineButtons();
}, 150);


// __ANALYZE_MODE_STRICT_ROUTER_V1__
(function() {
  function readSelectedScanMode() {
    var m = "";
    try { m = window.__scanMode || window.currentScanEngineMode || localStorage.getItem("mixer_scan_engine_mode") || ""; } catch (e) {}
    return m === "ocr" ? "ocr" : "ai";
  }

  function readGeminiKey() {
    try { return (localStorage.getItem("mixer_gemini_v2") || "").trim(); } catch (e) { return ""; }
  }

  // ดักเรียกสแกนอัตโนมัติทันทีหลังรูปพรีวิวขึ้นเมื่อเลือกไฟล์ใน scanModal
  document.addEventListener("change", function(ev) {
    var inp = ev.target;
    if (!inp || inp.type !== "file" || !inp.closest || !inp.closest("#scanModal")) return;
    var file = inp.files && inp.files[0];
    if (!file) return;

    var mode = readSelectedScanMode();
    var gemKey = readGeminiKey();
    var badge = document.getElementById("scanResultBadge");

    if (mode === "ai" && !gemKey) {
      if (typeof setOcrProgress === "function") {
        setOcrProgress(0, "ยังไม่ได้ใส่ Gemini API Key • กดปุ่ม 🔑 ตั้งค่าคีย์", true);
      }
      if (badge) badge.textContent = "รอตั้งค่าคีย์ AI";
      if (typeof showToast === "function") {
        showToast("โหมด AI ต้องใส่ Gemini API Key ก่อน หรือกดสลับเป็น สแกนปกติ (OCR)");
      }
      return;
    }

    if (badge) {
      badge.textContent = mode === "ai" ? "AI กำลังอ่านบิล..." : "OCR กำลังอ่านบิล...";
    }

    var reader = new FileReader();
    reader.onload = function(rEv) {
      var dataUrl = rEv.target && rEv.target.result;
      if (!dataUrl) return;
      var img = document.getElementById("scanPreviewImg");
      var ph = document.getElementById("scanPlaceholder");
      if (img) { img.src = dataUrl; img.classList.remove("hidden"); img.style.display = "block"; }
      if (ph) { ph.classList.add("hidden"); ph.style.display = "none"; }

      if (mode === "ai" && typeof callGeminiVision === "function") {
        if (typeof setOcrProgress === "function") setOcrProgress(40, "กำลังส่งภาพให้ Gemini AI อ่าน...", true);
        Promise.resolve(callGeminiVision(dataUrl, gemKey))
          .then(function(res) {
            if (res && typeof fillScannedFields === "function") fillScannedFields(res);
            if (badge) badge.textContent = "AI อ่านเสร็จแล้ว";
            if (typeof setOcrProgress === "function") setOcrProgress(100, "สแกนด้วย AI สำเร็จ", false);
          })
          .catch(function(err) {
            if (badge) badge.textContent = "AI อ่านไม่สำเร็จ";
            if (typeof setOcrProgress === "function") setOcrProgress(0, "AI ผิดพลาด: " + (err && err.message ? err.message : "ลองใหม่อีกครั้ง"), true);
          });
      } else if (typeof ensureTesseractLoaded === "function") {
        if (typeof setOcrProgress === "function") setOcrProgress(20, "กำลังโหลดระบบ OCR...", true);
        Promise.resolve(ensureTesseractLoaded())
          .then(function(T) {
            if (!T || typeof T.recognize !== "function") throw new Error("ไม่พบ Tesseract");
            if (typeof setOcrProgress === "function") setOcrProgress(45, "กำลังอ่านตัวอักษรจากบิล (OCR)...", true);
            return T.recognize(dataUrl, "tha+eng");
          })
          .then(function(ocrRes) {
            var rawText = (ocrRes && ocrRes.data && ocrRes.data.text) ? ocrRes.data.text : "";
            var rawEl = document.getElementById("scanRawText");
            if (rawEl) rawEl.textContent = rawText.trim() || "(ไม่พบข้อความ)";
            var parsed = (typeof parseTicketRegex === "function") ? parseTicketRegex(rawText) : {};
            if (typeof fillScannedFields === "function") fillScannedFields(parsed);
            if (badge) badge.textContent = "OCR อ่านเสร็จแล้ว";
            if (typeof setOcrProgress === "function") setOcrProgress(100, "สแกน OCR สำเร็จ", false);
          })
          .catch(function(err) {
            if (badge) badge.textContent = "OCR อ่านไม่สำเร็จ";
            if (typeof setOcrProgress === "function") setOcrProgress(0, "OCR ผิดพลาด: " + (err && err.message ? err.message : "ลองใหม่อีกครั้ง"), true);
          });
      }
    };
    reader.readAsDataURL(file);
  }, true);
})();


// __UNIFY_DATES_SYSTEM_V1__
(function() {
  // 1) แปลงสตริงวันที่ทุกรูปแบบ -> { d, m, yAd, yBe, adKey, display }
  window.parseUnifiedDate = function(input) {
    if (!input) return null;
    var raw = String(input).trim();
    if (!raw) return null;

    var d, m, yRaw;
    var m1 = raw.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
    var m2 = raw.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);

    if (m1) {
      d = parseInt(m1[1], 10);
      m = parseInt(m1[2], 10);
      yRaw = parseInt(m1[3], 10);
      if (m > 12 && d <= 12) {
        var tmp = d;
        d = m;
        m = tmp;
      }
    } else if (m2) {
      yRaw = parseInt(m2[1], 10);
      m = parseInt(m2[2], 10);
      d = parseInt(m2[3], 10);
    } else {
      return null;
    }

    if (d < 1 || d > 31 || m < 1 || m > 12 || isNaN(yRaw)) return null;

    var yAd;
    if (yRaw >= 2400) {
      yAd = yRaw - 543;
    } else if (yRaw >= 1900) {
      yAd = yRaw;
    } else if (yRaw >= 60 && yRaw <= 99) {
      // เลขปี 2 หลักโซน 60-99 ในบริบทบิลไทยมักเป็น พ.ศ. เช่น 69 -> 2569 -> 2026
      yAd = (2500 + yRaw) - 543;
    } else {
      // เลขปี 2 หลักโซน 00-59 เช่น 26 -> 2026
      yAd = 2000 + yRaw;
    }

    var dd = String(d).padStart(2, "0");
    var mm = String(m).padStart(2, "0");
    var yyyy = String(yAd);

    return {
      day: d,
      month: m,
      yearAd: yAd,
      yearBe: yAd + 543,
      adKey: yAd * 10000 + m * 100 + d,
      display: dd + "/" + mm + "/" + yyyy
    };
  };

  // 2) ฟังก์ชันมาตรฐานกลางสำหรับคีย์เรียงวันที่และจัดรูปแบบวันที่แสดงผล
  window.getUnifiedDateSortKey = function(input) {
    var info = window.parseUnifiedDate(input);
    return info ? info.adKey : 99999999;
  };

  window.formatUnifiedDate = function(input) {
    var info = window.parseUnifiedDate(input);
    return info ? info.display : String(input || "").trim();
  };

  // ทับฟังก์ชันแปลงวันที่เดิมทุกตัวให้ชี้มาที่ตัวกลางตัวเดียวกัน
  window.parseThaiDateToSortableNum = window.getUnifiedDateSortKey;
  window.parseThaiDateSortKey = window.getUnifiedDateSortKey;
  window.normalizeDateToAdKey = window.getUnifiedDateSortKey;

  // 3) ตัวเรียงลำดับเที่ยวมาตรฐานเดียวทั้งระบบ: วันที่ (เก่า->ใหม่) -> ลำดับเที่ยว (1,2,3...) -> เวลาออก
  window.sortTripsUnified = function(arr) {
    if (!Array.isArray(arr)) return [];
    return arr.slice().sort(function(a, b) {
      var da = window.getUnifiedDateSortKey(a && a.date);
      var db = window.getUnifiedDateSortKey(b && b.date);
      if (da !== db) return da - db;

      var ta = parseInt((a && a.tripNo) || 0, 10) || 0;
      var tb = parseInt((b && b.tripNo) || 0, 10) || 0;
      if (ta !== tb) return ta - tb;

      var la = String((a && a.leaveTime) || "");
      var lb = String((b && b.leaveTime) || "");
      return la.localeCompare(lb);
    });
  };

  window.sortTripsByDateAndNo = function(arr) {
    return window.sortTripsUnified(arr);
  };

  window.sortTripsAscByDay = function(list) {
    if (!Array.isArray(list)) return list;
    var sorted = window.sortTripsUnified(list);
    list.length = 0;
    for (var i = 0; i < sorted.length; i++) list.push(sorted[i]);
    return list;
  };

  // 4) ปรับวันที่ในรายการให้เป็นรูปแบบเดียวกันก่อนบันทึก / เรนเดอร์ / ส่งออก
  function normalizeTripsArrayInPlace() {
    var target = (typeof trips !== "undefined" && Array.isArray(trips))
      ? trips
      : (Array.isArray(window.trips) ? window.trips : null);
    if (!target) return null;

    for (var i = 0; i < target.length; i++) {
      if (target[i] && target[i].date) {
        target[i].date = window.formatUnifiedDate(target[i].date);
      }
    }
    var sorted = window.sortTripsUnified(target);
    target.length = 0;
    for (var j = 0; j < sorted.length; j++) target.push(sorted[j]);
    window.trips = target;
    return target;
  }

  if (typeof window.getNextTripNoForDate === "function") {
    window.getNextTripNoForDate = function(dateStr) {
      var key = window.getUnifiedDateSortKey(dateStr);
      var list = normalizeTripsArrayInPlace() || [];
      var sameDay = list.filter(function(t) {
        return t && window.getUnifiedDateSortKey(t.date) === key;
      });
      if (!sameDay.length) return 1;
      var maxNo = sameDay.reduce(function(mx, t) {
        var n = parseInt((t && t.tripNo) || 0, 10) || 0;
        return n > mx ? n : mx;
      }, 0);
      return maxNo + 1;
    };
  }

  if (typeof window.saveTrips === "function" && !window.saveTrips.__unifiedWrapped) {
    var origSaveTrips = window.saveTrips;
    window.saveTrips = function() {
      normalizeTripsArrayInPlace();
      return origSaveTrips.apply(this, arguments);
    };
    window.saveTrips.__unifiedWrapped = true;
  }

  if (typeof window.renderTrips === "function" && !window.renderTrips.__unifiedWrapped) {
    var origRenderTrips = window.renderTrips;
    window.renderTrips = function() {
      normalizeTripsArrayInPlace();
      return origRenderTrips.apply(this, arguments);
    };
    window.renderTrips.__unifiedWrapped = true;
  }

  if (typeof window.exportCSV === "function" && !window.exportCSV.__unifiedWrapped) {
    var origExportCsv = window.exportCSV;
    window.exportCSV = function() {
      normalizeTripsArrayInPlace();
      return origExportCsv.apply(this, arguments);
    };
    window.exportCSV.__unifiedWrapped = true;
  }

  // จัดระเบียบทันทีเมื่อโหลดสคริปต์
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function() {
      normalizeTripsArrayInPlace();
      if (typeof window.renderTrips === "function") window.renderTrips();
    });
  } else {
    normalizeTripsArrayInPlace();
  }
})();


// __LONGTERM_DATA_HYGIENE_V1__
(function() {
  var DEFAULT_AD_YEAR = 2026;

  function repairDateString(rawDate) {
    if (!rawDate) return "";
    var s = String(rawDate).trim();
    var m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
    if (!m) return s;

    var d = parseInt(m[1], 10);
    var mo = parseInt(m[2], 10);
    var y = parseInt(m[3], 10);
    if (d < 1 || d > 31 || mo < 1 || mo > 12 || isNaN(y)) return s;

    if (m[3].length === 2) {
      if (y >= 60 && y <= 99) y = (2500 + y) - 543;
      else if (y <= 35) y = 2000 + y;
      else y = 1900 + y;
    } else if (y > 2400) {
      y = y - 543;
    }

    // ถ้าได้ปีเก่าหลุดผิดปกติ (เช่น 2006) ให้ดึงกลับมาเป็นปีปัจจุบันของระบบ (2026)
    if (y < 2020 || y > 2035) {
      y = DEFAULT_AD_YEAR;
    }

    var dd = String(d).padStart(2, "0");
    var mm = String(mo).padStart(2, "0");
    return dd + "/" + mm + "/" + String(y);
  }

  function normTicketCode(v) {
    return String(v || "").replace(/[^0-9A-Za-z]/g, "").trim().toLowerCase();
  }

  function timeToMinutes(tStr) {
    if (!tStr) return 999999;
    var m = String(tStr).trim().match(/^(\d{1,2})[:.](\d{2})$/);
    if (!m) return 999999;
    return (parseInt(m[1], 10) * 60) + parseInt(m[2], 10);
  }

  // ทำความสะอาดรายการทั้งหมด: แก้วันที่ -> ตัดเลขบิลซ้ำ -> เรียงวัน -> รันเลขเที่ยว 1,2,3... ต่อวัน
  window.sanitizeAndSequenceTrips = function(arr) {
    if (!Array.isArray(arr)) return [];

    // 1. ปรับวันที่ให้เป็น DD/MM/YYYY ที่ถูกต้อง
    var cleaned = arr.filter(Boolean).map(function(item) {
      var copy = Object.assign({}, item);
      if (copy.date) copy.date = repairDateString(copy.date);
      return copy;
    });

    // 2. ตัดรายการที่เลขที่เอกสาร (ticketNo) ซ้ำกัน (เก็บตัวแรกไว้)
    var seenTickets = new Set();
    var deduped = [];
    for (var i = 0; i < cleaned.length; i++) {
      var row = cleaned[i];
      var code = normTicketCode(row.ticketNo || row.docNo);
      if (code && code.length >= 4) {
        if (seenTickets.has(code)) continue;
        seenTickets.add(code);
      }
      deduped.push(row);
    }

    // 3. เรียงตามวันก่อน แล้วค่อยเรียงตามเวลาออกและลำดับเที่ยวเดิม
    deduped.sort(function(a, b) {
      var ka = (typeof window.getUnifiedDateSortKey === "function") ? window.getUnifiedDateSortKey(a.date) : 99999999;
      var kb = (typeof window.getUnifiedDateSortKey === "function") ? window.getUnifiedDateSortKey(b.date) : 99999999;
      if (ka !== kb) return ka - kb;

      var ma = timeToMinutes(a.leaveTime);
      var mb = timeToMinutes(b.leaveTime);
      if (ma !== mb) return ma - mb;

      var ta = parseInt(a.tripNo || 0, 10) || 0;
      var tb = parseInt(b.tripNo || 0, 10) || 0;
      return ta - tb;
    });

    // 4. รันลำดับเที่ยว (tripNo) ในแต่ละวันให้เป็น 1, 2, 3... ไม่ซ้ำและไม่ขาด
    var dayCounter = {};
    for (var j = 0; j < deduped.length; j++) {
      var r = deduped[j];
      var dayKey = String(r.date || "");
      dayCounter[dayKey] = (dayCounter[dayKey] || 0) + 1;
      r.tripNo = String(dayCounter[dayKey]);
    }

    return deduped;
  };

  function applyHygieneToGlobalTrips() {
    var target = (typeof trips !== "undefined" && Array.isArray(trips))
      ? trips
      : (Array.isArray(window.trips) ? window.trips : null);
    if (!target) return null;

    var fixed = window.sanitizeAndSequenceTrips(target);
    target.length = 0;
    for (var i = 0; i < fixed.length; i++) target.push(fixed[i]);
    window.trips = target;
    return target;
  }

  if (typeof window.renderTrips === "function" && !window.renderTrips.__hygieneWrapped) {
    var origRender = window.renderTrips;
    window.renderTrips = function() {
      applyHygieneToGlobalTrips();
      return origRender.apply(this, arguments);
    };
    window.renderTrips.__hygieneWrapped = true;
  }

  if (typeof window.saveTrips === "function" && !window.saveTrips.__hygieneWrapped) {
    var origSave = window.saveTrips;
    window.saveTrips = function() {
      applyHygieneToGlobalTrips();
      return origSave.apply(this, arguments);
    };
    window.saveTrips.__hygieneWrapped = true;
  }

  if (typeof window.exportCSV === "function" && !window.exportCSV.__hygieneWrapped) {
    var origCsv = window.exportCSV;
    window.exportCSV = function() {
      applyHygieneToGlobalTrips();
      return origCsv.apply(this, arguments);
    };
    window.exportCSV.__hygieneWrapped = true;
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function() {
      applyHygieneToGlobalTrips();
      if (typeof window.renderTrips === "function") window.renderTrips();
    });
  } else {
    applyHygieneToGlobalTrips();
  }
})();


// __DEDUP_LOCALSTORAGE_TRIPS_V1__
(function() {
  function normTicket(v) {
    return String(v || "").replace(/[^0-9A-Za-z]/g, "").trim().toLowerCase();
  }

  function timeToMins(t) {
    var m = String(t || "").trim().match(/^(\d{1,2})[:.](\d{2})$/);
    return m ? (parseInt(m[1], 10) * 60 + parseInt(m[2], 10)) : 999999;
  }

  window.dedupAndSequenceLocalStorageTrips = function() {
    var totalRemoved = 0;
    var latestList = null;

    for (var i = 0; i < localStorage.length; i++) {
      var key = localStorage.key(i);
      if (!key) continue;
      try {
        var raw = localStorage.getItem(key);
        var parsed = JSON.parse(raw);
        if (!Array.isArray(parsed) || !parsed.some(function(x) {
          return x && ("ticketNo" in x || "docNo" in x || "tripNo" in x);
        })) continue;

        var seen = new Set();
        var deduped = [];
        for (var j = 0; j < parsed.length; j++) {
          var item = parsed[j];
          if (!item || typeof item !== "object") continue;
          var copy = Object.assign({}, item);
          if (copy.date && typeof window.formatUnifiedDate === "function") {
            copy.date = window.formatUnifiedDate(copy.date);
          }
          var code = normTicket(copy.ticketNo || copy.docNo);
          if (code && code.length >= 4) {
            if (seen.has(code)) {
              totalRemoved++;
              continue;
            }
            seen.add(code);
          }
          deduped.push(copy);
        }

        deduped.sort(function(a, b) {
          var ka = (typeof window.getUnifiedDateSortKey === "function") ? window.getUnifiedDateSortKey(a.date) : 99999999;
          var kb = (typeof window.getUnifiedDateSortKey === "function") ? window.getUnifiedDateSortKey(b.date) : 99999999;
          if (ka !== kb) return ka - kb;
          var ma = timeToMins(a.leaveTime);
          var mb = timeToMins(b.leaveTime);
          if (ma !== mb) return ma - mb;
          return (parseInt(a.tripNo, 10) || 0) - (parseInt(b.tripNo, 10) || 0);
        });

        var dayCount = {};
        for (var k = 0; k < deduped.length; k++) {
          var dk = deduped[k].date || "";
          dayCount[dk] = (dayCount[dk] || 0) + 1;
          deduped[k].tripNo = String(dayCount[dk]);
        }

        localStorage.setItem(key, JSON.stringify(deduped));
        latestList = deduped;
      } catch (e) {}
    }

    if (latestList) {
      if (typeof trips !== "undefined" && Array.isArray(trips)) {
        trips.length = 0;
        for (var x = 0; x < latestList.length; x++) trips.push(latestList[x]);
      }
      window.trips = latestList;
    }

    if (typeof window.renderTrips === "function") window.renderTrips();
    if (typeof window.showToast === "function") {
      window.showToast("ล้างเลขที่เอกสารซ้ำแล้ว " + totalRemoved + " รายการ และเรียงเที่ยวใหม่เรียบร้อย");
    }
    return { removed: totalRemoved, count: latestList ? latestList.length : 0 };
  };
})();


// __TRIP_MODAL_ENHANCE_V1__
(function() {
  function normTicket(v) {
    return String(v || "").replace(/[^0-9A-Za-z]/g, "").trim().toLowerCase();
  }

  function sameDayKey(dStr) {
    if (!dStr) return "";
    if (typeof window.getUnifiedDateSortKey === "function") {
      var k = window.getUnifiedDateSortKey(dStr);
      if (k && k !== 99999999) return String(k);
    }
    return String(dStr).trim();
  }

  function getTripsSource() {
    if (typeof trips !== "undefined" && Array.isArray(trips)) return trips;
    if (Array.isArray(window.trips)) return window.trips;
    return [];
  }

  function computeNextTripNo(dateVal, excludeId) {
    var dk = sameDayKey(dateVal);
    if (!dk) return 1;
    var list = getTripsSource();
    var maxNo = 0;
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (!item) continue;
      if (excludeId && item.id && String(item.id) === String(excludeId)) continue;
      if (sameDayKey(item.date) === dk) {
        var n = parseInt(item.tripNo, 10) || 0;
        if (n > maxNo) maxNo = n;
      }
    }
    return maxNo + 1;
  }

  function findDuplicateTicket(ticketVal, excludeId) {
    var code = normTicket(ticketVal);
    if (!code || code.length < 4) return null;
    var list = getTripsSource();
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (!item) continue;
      if (excludeId && item.id && String(item.id) === String(excludeId)) continue;
      var other = normTicket(item.ticketNo || item.docNo);
      if (other && other === code) return item;
    }
    return null;
  }

  function ensureTicketWarningEl(ticketInput) {
    if (!ticketInput || !ticketInput.parentNode) return null;
    var warn = document.getElementById("khomongTicketDupWarn");
    if (!warn) {
      warn = document.createElement("div");
      warn.id = "khomongTicketDupWarn";
      warn.className = "hidden mt-1 text-xs font-bold text-red-600";
      ticketInput.parentNode.appendChild(warn);
    }
    return warn;
  }

  function validateTicketInModal() {
    var inp = document.getElementById("sTicketNo");
    if (!inp) return true;
    var editIdEl = document.getElementById("sEditId") || document.getElementById("tripEditId");
    var excludeId = editIdEl ? editIdEl.value : "";
    var dup = findDuplicateTicket(inp.value, excludeId);
    var warn = ensureTicketWarningEl(inp);

    if (dup) {
      inp.classList.add("border-red-500", "ring-2", "ring-red-300");
      if (warn) {
        warn.textContent = "เลขที่เอกสารนี้ซ้ำกับรายการวันที่ " + (dup.date || "-") + " เที่ยวที่ " + (dup.tripNo || "-");
        warn.classList.remove("hidden");
      }
      if (typeof window.showKhomongStatus === "function") {
        window.showKhomongStatus("แจ้งเตือน: เลขที่เอกสาร " + inp.value.trim() + " ซ้ำกับข้อมูลในระบบ", {
          type: "warn",
          badge: "ซ้ำ",
          autoHideMs: 2600
        });
      }
      return false;
    } else {
      inp.classList.remove("border-red-500", "ring-2", "ring-red-300");
      if (warn) {
        warn.textContent = "";
        warn.classList.add("hidden");
      }
      return true;
    }
  }

  function cleanPlaceholderPlantInModal() {
    var plantEl = document.getElementById("sPlant");
    if (!plantEl) return;
    if (String(plantEl.value || "").trim().toLowerCase() === "plant") {
      plantEl.value = "";
    }
  }

  function syncTripNoFromDate(forceUpdate) {
    var dateEl = document.getElementById("sDate");
    var tripEl = document.getElementById("sTripNo");
    if (!dateEl || !tripEl) return;
    if (!forceUpdate && tripEl.dataset.userEdited === "1") return;
    var editIdEl = document.getElementById("sEditId") || document.getElementById("tripEditId");
    var excludeId = editIdEl ? editIdEl.value : "";
    var nextNo = computeNextTripNo(dateEl.value, excludeId);
    tripEl.value = String(nextNo);
  }

  function recalcModalMetrics() {
    var odoOutEl = document.getElementById("sOdoOut");
    var odoArriveEl = document.getElementById("sOdoArrive");
    var heavyDistEl = document.getElementById("sHeavyDistance");
    if (odoOutEl && odoArriveEl && heavyDistEl) {
      var a = parseFloat(odoOutEl.value);
      var b = parseFloat(odoArriveEl.value);
      if (!isNaN(a) && !isNaN(b) && b >= a) {
        heavyDistEl.value = String(Math.round((b - a) * 10) / 10);
      }
    }
  }

  function nowHHMM() {
    var now = new Date();
    return String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0");
  }

  document.addEventListener("input", function(ev) {
    var t = ev.target;
    if (!t || !t.id) return;
    if (t.id === "sTripNo") {
      t.dataset.userEdited = "1";
    } else if (t.id === "sTicketNo") {
      validateTicketInModal();
    } else if (t.id === "sOdoOut" || t.id === "sOdoArrive") {
      recalcModalMetrics();
    }
  }, true);

  document.addEventListener("change", function(ev) {
    var t = ev.target;
    if (!t || !t.id) return;
    if (t.id === "sDate") {
      if (typeof window.formatUnifiedDate === "function" && t.value) {
        t.value = window.formatUnifiedDate(t.value);
      }
      syncTripNoFromDate(false);
    } else if (t.id === "sTicketNo") {
      validateTicketInModal();
    } else if (t.id === "sPlant") {
      if (String(t.value || "").trim().toLowerCase() === "plant") t.value = "";
    }
  }, true);

  document.addEventListener("click", function(ev) {
    var btn = ev.target && ev.target.closest ? ev.target.closest("button") : null;
    if (!btn) return;
    var modal = btn.closest ? btn.closest("#tripModal") : null;
    if (!modal) return;
    var label = (btn.textContent || "").trim();

    if (label === "ตอนนี้") {
      var leaveEl = document.getElementById("sLeaveTime");
      var arriveEl = document.getElementById("sArriveTime");
      if (leaveEl && !leaveEl.value) leaveEl.value = nowHHMM();
      else if (arriveEl && !arriveEl.value) arriveEl.value = nowHHMM();
      recalcModalMetrics();
    } else if (label === "เริ่ม") {
      var ms = document.getElementById("sMixStart");
      if (ms && !ms.value) ms.value = nowHHMM();
    } else if (label === "เสร็จ") {
      var me = document.getElementById("sMixEnd");
      if (me && !me.value) me.value = nowHHMM();
    } else if (label === "กลับ") {
      var rt = document.getElementById("sReturnTime");
      if (rt && !rt.value) rt.value = nowHHMM();
    }
  }, true);

  // Hook ตอนเปิด #tripModal ถ้ามีฟังก์ชันเปิด modal ในระบบ
  ["openTripModal", "showTripModal", "openAddTripModal"].forEach(function(fnName) {
    if (typeof window[fnName] === "function" && !window[fnName].__tripModalEnhanced) {
      var origFn = window[fnName];
      window[fnName] = function() {
        var res = origFn.apply(this, arguments);
        setTimeout(function() {
          var tripEl = document.getElementById("sTripNo");
          if (tripEl) tripEl.dataset.userEdited = "0";
          cleanPlaceholderPlantInModal();
          syncTripNoFromDate(false);
          validateTicketInModal();
        }, 30);
        return res;
      };
      window[fnName].__tripModalEnhanced = true;
    }
  });
})();




// __KHOMONG_UPGRADE_V2_JS__
(function() {
  var dupOnlyFilterActive = false;

  function normTicketCode(v) {
    return String(v || "").replace(/[^0-9A-Za-z]/g, "").trim().toLowerCase();
  }

  function parseDateDDMMYYYY(dStr) {
    var parts = String(dStr || "").trim().split("/");
    if (parts.length !== 3) return 99999999;
    var dd = parseInt(parts[0], 10);
    var mm = parseInt(parts[1], 10);
    var yyyy = parseInt(parts[2], 10);
    if (!dd || !mm || !yyyy) return 99999999;
    return yyyy * 10000 + mm * 100 + dd;
  }

  function parseTimeMinutes(tStr) {
    var m = String(tStr || "").trim().match(/^(d{1,2}):(d{1,2})/);
    if (!m) return 999999;
    return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
  }

  function getTripsArray() {
    if (typeof trips !== "undefined" && Array.isArray(trips)) return trips;
    if (Array.isArray(window.trips)) return window.trips;
    return [];
  }

  function setTripsArray(nextList) {
    if (typeof trips !== "undefined" && Array.isArray(trips)) {
      trips.length = 0;
      for (var i = 0; i < nextList.length; i++) trips.push(nextList[i]);
    }
    window.trips = nextList;
    try {
      var keyName = (typeof KEY_TRIPS !== "undefined" && KEY_TRIPS) ? KEY_TRIPS : "mixer_trips_v2";
      localStorage.setItem(keyName, JSON.stringify(nextList));
    } catch (e) {}
  }

  // เรียงลำดับตามวัน -> เวลาออก และรันเลขเที่ยว 1, 2, 3... ต่อวันใหม่
  window.resequenceDailyTrips = function(shouldSave) {
    try {
      var list = getTripsArray().slice();
      list.sort(function(a, b) {
        var da = parseDateDDMMYYYY(a && (a.date || a["ว/ด/ป"]));
        var db = parseDateDDMMYYYY(b && (b.date || b["ว/ด/ป"]));
        if (da !== db) return da - db;
        var ta = parseTimeMinutes(a && (a.timeOut || a.time || a["เวลาออก"]));
        var tb = parseTimeMinutes(b && (b.timeOut || b.time || a["เวลาออก"]));
        if (ta !== tb) return ta - tb;
        return 0;
      });

      var dayCounter = {};
      for (var i = 0; i < list.length; i++) {
        var item = list[i];
        if (!item) continue;
        var dk = String(item.date || item["ว/ด/ป"] || "").trim();
        dayCounter[dk] = (dayCounter[dk] || 0) + 1;
        item.tripNo = dayCounter[dk];
      }

      if (shouldSave) {
        setTripsArray(list);
      }
      return list;
    } catch (e) {
      return getTripsArray();
    }
  };

  // ค้นหาเลขที่เอกสารซ้ำทั้งหมด
  window.findDuplicateTickets = function() {
    var list = getTripsArray();
    var map = {};

    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (!item) continue;
      var rawTicket = String(item.ticketNo || item.docNo || item["เลขบิล"] || "").trim();
      var normKey = normTicketCode(rawTicket);
      if (!normKey || normKey.length < 3) continue;
      if (!map[normKey]) {
        map[normKey] = {
          key: normKey,
          ticketNo: rawTicket,
          count: 0,
          cubes: 0,
          items: []
        };
      }
      map[normKey].count += 1;
      var q = parseFloat(item.cubes != null ? item.cubes : item["คิว"]);
      if (!isNaN(q)) map[normKey].cubes += q;
      map[normKey].items.push(item);
    }

    var dupKeys = new Set();
    var groups = [];
    Object.keys(map).forEach(function(k) {
      if (map[k].count > 1) {
        dupKeys.add(k);
        groups.push(map[k]);
      }
    });

    return {
      dupKeys: dupKeys,
      groups: groups,
      totalDupRows: groups.reduce(function(acc, g) { return acc + g.count; }, 0)
    };
  };

  function ensureDupBanner() {
    var el = document.getElementById("khomongDupBanner");
    if (el) return el;

    el = document.createElement("div");
    el.id = "khomongDupBanner";
    el.className = "hidden mx-auto my-3 w-full max-w-5xl rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-red-900 shadow-sm flex flex-wrap items-center justify-between gap-2";

    var tableEl = document.querySelector("table");
    if (tableEl && tableEl.parentNode) {
      tableEl.parentNode.insertBefore(el, tableEl);
    } else if (document.body) {
      document.body.insertBefore(el, document.body.firstChild);
    }
    return el;
  }

  function applyDomDuplicateHighlight(info) {
    document.querySelectorAll(".khomong-dup-row, .khomong-dup-card").forEach(function(node) {
      node.classList.remove("khomong-dup-row", "khomong-dup-card");
    });
    document.querySelectorAll(".khomong-dup-badge").forEach(function(badge) {
      badge.remove();
    });
    document.querySelectorAll(".khomong-hidden-by-dup").forEach(function(node) {
      node.classList.remove("khomong-hidden-by-dup");
    });

    if (!info || !info.dupKeys || info.dupKeys.size === 0) return;

    var rowsAndCards = document.querySelectorAll("table tbody tr, [data-trip-id], .trip-card");
    rowsAndCards.forEach(function(node) {
      var compactText = normTicketCode(node.textContent || "");
      var matched = false;
      info.dupKeys.forEach(function(dk) {
        if (compactText.indexOf(dk) !== -1) matched = true;
      });

      if (matched) {
        node.classList.add(node.tagName === "TR" ? "khomong-dup-row" : "khomong-dup-card");
        var badge = document.createElement("span");
        badge.className = "khomong-dup-badge";
        badge.textContent = "เลขซ้ำ";
        var targetCell = node.querySelector("td") || node.firstElementChild;
        if (targetCell) targetCell.appendChild(badge);
      } else if (dupOnlyFilterActive) {
        node.classList.add("khomong-hidden-by-dup");
      }
    });
  }

  window.toggleDuplicateFilter = function() {
    dupOnlyFilterActive = !dupOnlyFilterActive;
    refreshHomeDuplicateUI();
  };

  function refreshHomeDuplicateUI() {
    try {
      var info = window.findDuplicateTickets();
      var banner = ensureDupBanner();
      if (!banner) return;

      if (!info.groups.length) {
        dupOnlyFilterActive = false;
        banner.classList.add("hidden");
        applyDomDuplicateHighlight(info);
        return;
      }

      var summaryText = info.groups.map(function(g) {
        return g.ticketNo + " (" + g.count + " แถว)";
      }).join(", ");

      banner.classList.remove("hidden");
      banner.innerHTML =
        '<div class="text-xs sm:text-sm font-bold leading-snug">' +
          '⚠️ แจ้งเตือนเลขที่เอกสารซ้ำ ' + info.groups.length + ' ชุด (' + info.totalDupRows + ' รายการ): ' +
          '<span class="underline">' + summaryText + '</span>' +
        '</div>' +
        '<div class="flex items-center gap-2">' +
          '<button type="button" id="khomongToggleDupBtn" class="px-3 py-1.5 rounded-xl text-xs font-bold transition ' +
            (dupOnlyFilterActive
              ? 'bg-red-700 text-white shadow'
              : 'bg-white text-red-700 border border-red-300 hover:bg-red-100') +
          '">' +
            (dupOnlyFilterActive ? 'แสดงทั้งหมด' : 'ดูเฉพาะเลขซ้ำ') +
          '</button>' +
        '</div>';

      var btn = document.getElementById("khomongToggleDupBtn");
      if (btn) {
        btn.onclick = function() {
          window.toggleDuplicateFilter();
        };
      }

      applyDomDuplicateHighlight(info);
    } catch (e) {
      console.warn("Duplicate UI refresh skipped:", e);
    }
  }

  // ป้องกันหน้าจอขาวค้างหากมี Runtime Error ใน renderTrips
  if (typeof window.renderTrips === "function" && !window.renderTrips.__khomongSafeV2) {
    var rawRenderTrips = window.renderTrips;
    window.renderTrips = function() {
      try {
        var result = rawRenderTrips.apply(this, arguments);
        setTimeout(refreshHomeDuplicateUI, 30);
        return result;
      } catch (err) {
        console.error("renderTrips caught safely:", err);
        if (document.body && !document.getElementById("khomongSafeFallback")) {
          var fb = document.createElement("div");
          fb.id = "khomongSafeFallback";
          fb.className = "m-4 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950";
          fb.innerHTML =
            '<div class="font-bold mb-1">พบข้อผิดพลาดระหว่างแสดงผลตาราง</div>' +
            '<div class="text-xs mb-3">' + String(err && err.message ? err.message : err) + '</div>' +
            '<button type="button" onclick="location.reload()" class="px-3 py-1.5 rounded-xl bg-amber-700 text-white text-xs font-bold">รีเฟรชหน้าเว็บ</button>';
          document.body.prepend(fb);
        }
      }
    };
    window.renderTrips.__khomongSafeV2 = true;
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function() {
      setTimeout(refreshHomeDuplicateUI, 80);
    });
  } else {
    setTimeout(refreshHomeDuplicateUI, 80);
  }
})();


// __MODAL_BTN_FIX_V2__
(function() {
  // รองรับปุ่ม "สแกนรูปบิล" ใน tripModal ให้สลับไป scanModal ลื่นๆ ไม่ค้าง
  var origCloseTripModal = window.closeTripModal;
  if (typeof origCloseTripModal === "function" && !origCloseTripModal.__wrappedV2) {
    window.closeTripModal = function(force, skipAlert) {
      try {
        return origCloseTripModal.apply(this, arguments);
      } catch (e) {
        var m = document.getElementById("tripModal");
        if (m) m.classList.add("hidden");
      }
    };
    window.closeTripModal.__wrappedV2 = true;
  }

  // เช็กว่าฟังก์ชันปุ่มกดทุกตัวใน tripModal มีอยู่จริง (กันกดแล้วเงียบ)
  var requiredFns = ["stampInput", "autoCalcFormDist", "enforceLastSixInput", "handleDocNoPaste", "closeTripModal", "openScanModal", "saveTripForm"];
  requiredFns.forEach(function(fnName) {
    if (typeof window[fnName] !== "function") {
      console.warn("[tripModal] Missing function:", fnName);
    }
  });

  // ตรวจสอบปุ่มทั้งหมดใน #tripModal ว่าไม่โดนบังและมี type ถูกต้อง
  function auditAndFixTripModalButtons() {
    var modal = document.getElementById("tripModal");
    if (!modal) return;
    var btns = modal.querySelectorAll("button");
    btns.forEach(function(b) {
      var t = (b.getAttribute("type") || "").toLowerCase();
      if (!t) b.setAttribute("type", "button");
      b.style.pointerEvents = "auto";
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", auditAndFixTripModalButtons);
  } else {
    auditAndFixTripModalButtons();
  }
})();

// ==========================================
// 13. ANALYTICS & PROJECT AUTOCOMPLETE
// ==========================================

function updateProjectAutocomplete() {
  const datalist = document.getElementById('projectList');
  if (!datalist) return;
  const destinations = [...new Set(trips.map(t => t.destination).filter(Boolean))];
  datalist.innerHTML = destinations.map(d => `<option value="${d}">`).join('');
}

function openAnalyticsModal() {
  const modal = document.getElementById('analyticsModal');
  if (modal) {
    modal.classList.remove('hidden');
    renderAnalytics();
  }
}

function closeAnalyticsModal() {
  const modal = document.getElementById('analyticsModal');
  if (modal) modal.classList.add('hidden');
}

function renderAnalytics() {
  const totalTrips = trips.length;
  const totalCubes = trips.reduce((sum, t) => sum + (parseFloat(t.cubes) || 0), 0);
  const totalDist = trips.reduce((sum, t) => sum + (parseFloat(t.loadedDist) || 0), 0);
  const avgCubes = totalTrips > 0 ? (totalCubes / totalTrips).toFixed(2) : 0;

  const tTrips = document.getElementById('anaTotalTrips');
  const tCubes = document.getElementById('anaTotalCubes');
  const tDist = document.getElementById('anaTotalDist');
  const aCubes = document.getElementById('anaAvgCubes');

  if (tTrips) tTrips.textContent = totalTrips;
  if (tCubes) tCubes.textContent = Number.isInteger(totalCubes) ? totalCubes : totalCubes.toFixed(2);
  if (tDist) tDist.textContent = totalDist.toFixed(1);
  if (aCubes) aCubes.textContent = avgCubes;

  const statsMap = {};
  trips.forEach(t => {
    const dest = (t.destination || 'ไม่ระบุ').trim();
    if (!statsMap[dest]) {
      statsMap[dest] = { tripsCount: 0, totalCubes: 0 };
    }
    statsMap[dest].tripsCount += 1;
    statsMap[dest].totalCubes += (parseFloat(t.cubes) || 0);
  });

  const sortedProjects = Object.entries(statsMap).sort((a, b) => b[1].totalCubes - a[1].totalCubes);
  const tbody = document.getElementById('anaProjectTableBody');
  if (!tbody) return;

  if (sortedProjects.length === 0) {
    tbody.innerHTML = '<tr><td colspan="3" class="p-3 text-center text-slate-500">ยังไม่มีข้อมูล</td></tr>';
    return;
  }

  tbody.innerHTML = sortedProjects.map(([proj, data]) => `
    <tr class="hover:bg-slate-100 transition-colors">
      <td class="p-2.5 font-bold text-slate-800">${proj}</td>
      <td class="p-2.5 text-center font-mono-num font-semibold">${data.tripsCount} เที่ยว</td>
      <td class="p-2.5 text-right font-mono-num font-bold text-amber-600">${data.totalCubes.toFixed(2)} คิว</td>
    </tr>
  `).join('');
}


// --- GTM / GA4 Event Tracker ---
function trackEvent(eventName, params = {}) {
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({ event: eventName, ...params });
}
document.addEventListener('click', (e) => {
  const btn = e.target.closest('button, a');
  if (!btn) return;
  const label = (btn.getAttribute('data-track') || btn.id || btn.innerText || '').trim().slice(0, 40);
  if (label) trackEvent('ui_click', { label, page_path: window.location.pathname });
});
