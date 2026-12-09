// ===== ui — split from app.js (load order matters) =====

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

function triggerHaptic(ms = 8) {
  try {
    if (navigator.vibrate) navigator.vibrate(ms);
  } catch (e) {}
}

function esc(v) {
  return String(v ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// id ที่ปลอดภัยสำหรับฝังใน HTML attribute/JS string — นอก whitelist ให้เป็นค่าว่าง
function jsId(v) {
  const s = String(v ?? '');
  return /^[A-Za-z0-9_-]{1,64}$/.test(s) ? s : '';
}

// ==========================================
// DESKTOP MODE — ล็อก layout 1280px (มือถือเห็นแบบเดสก์ท็อป)
// ==========================================
const KEY_DESKTOP_MODE = 'mixer_desktop_mode_v1';
const DESKTOP_MIN_WIDTH = 760;
const DESKTOP_MAX_WIDTH = 1280;
const DESKTOP_TARGET_SCALE = 0.55;
const MOBILE_VIEWPORT = 'width=device-width, initial-scale=1.0';

function isDesktopMode() {
  return document.documentElement.classList.contains('fk-desktop');
}

// คำนวณความกว้าง layout จากจอจริง — scale ~0.55 ไม่เล็กจนเกิน อ่านง่ายพอดี
function getDesktopViewport() {
  const w = Math.max(320, window.innerWidth || 390);
  const layoutW = Math.min(DESKTOP_MAX_WIDTH, Math.max(DESKTOP_MIN_WIDTH, Math.round(w / DESKTOP_TARGET_SCALE)));
  const scale = Math.min(1, w / layoutW);
  return `width=${layoutW}, initial-scale=${scale.toFixed(3)}`;
}

function updateDesktopModeBtn() {
  const btn = document.getElementById('desktopModeBtn');
  const icon = document.getElementById('desktopModeIcon');
  const label = document.getElementById('desktopModeLabel');
  if (!btn) return;
  const on = isDesktopMode();
  const layout = 'absolute right-2 sm:right-5 top-1/2 -translate-y-1/2 z-10 px-4 py-2.5 sm:px-5 sm:py-3 rounded-2xl flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm font-extrabold shadow-xl ring-2 transition-all whitespace-nowrap';
  btn.className = on
    ? `${layout} bg-gradient-to-r from-green-400 via-emerald-400 to-teal-500 hover:from-green-300 hover:to-teal-400 active:scale-95 text-white shadow-green-500/50 ring-green-200/80`
    : `${layout} bg-gradient-to-r from-slate-500 via-slate-600 to-slate-700 hover:from-slate-400 hover:to-slate-600 active:scale-95 text-slate-100 shadow-slate-600/40 ring-slate-300/50`;
  if (icon) icon.textContent = on ? '🖥️' : '📱';
  if (label) label.textContent = on ? 'เดสก์ท็อป' : 'มือถือ';
  btn.title = on ? 'โหมดเดสก์ท็อปอยู่ — กดเพื่อกลับเป็นมือถือ' : 'โหมดมือถืออยู่ — กดเพื่อดูแบบเดสก์ท็อป';
}

function initDesktopMode() {
  let on = false;
  try { on = localStorage.getItem(KEY_DESKTOP_MODE) === '1'; } catch (e) {}
  document.documentElement.classList.toggle('fk-desktop', on);
  const vp = document.getElementById('viewportMeta');
  if (vp) vp.setAttribute('content', on ? getDesktopViewport() : MOBILE_VIEWPORT);
  updateDesktopModeBtn();
  // แจ้งผลหลัง reload (viewport meta มีผลชัวร์สุดตอนโหลดหน้าใหม่)
  try {
    const msg = sessionStorage.getItem('mixer_view_toast');
    if (msg) {
      sessionStorage.removeItem('mixer_view_toast');
      setTimeout(() => showToast(msg), 500);
    }
  } catch (e) {}
}

function toggleDesktopMode() {
  const on = !isDesktopMode();
  try { localStorage.setItem(KEY_DESKTOP_MODE, on ? '1' : '0'); } catch (e) {}
  try {
    sessionStorage.setItem('mixer_view_toast', on
      ? '🖥️ สลับเป็นโหมดเดสก์ท็อป (ขนาดพอดีจอ อ่านง่าย)'
      : '📱 สลับกลับเป็นโหมดมือถือ/ปกติ');
  } catch (e) {}
  location.reload();
}

const VIEW_MODE_ACTIVE = 'px-4 py-2.5 rounded-xl text-xs font-bold bg-white text-slate-900 shadow-xs transition-all';
const VIEW_MODE_IDLE = 'px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 transition-all';

function setViewMode(mode) {
  viewMode = (mode === 'cards') ? 'cards' : 'table';
  const isTable = viewMode === 'table';

  const tableView = document.getElementById('tableView');
  const cardsView = document.getElementById('cardsView');
  if (tableView) tableView.classList.toggle('hidden', !isTable);
  if (cardsView) cardsView.classList.toggle('hidden', isTable);

  // เล่นแอนิเมชัน fade-in เฉพาะตอนสลับมุมมอง (ไม่ให้ replay ตอน render ข้อมูล)
  const shown = isTable ? tableView : cardsView;
  if (shown) {
    shown.classList.remove('fk-view-in');
    requestAnimationFrame(() => {
      shown.classList.add('fk-view-in');
      setTimeout(() => shown.classList.remove('fk-view-in'), 700);
    });
  }

  const btnTable = document.getElementById('btnViewTable');
  const btnCards = document.getElementById('btnViewCards');
  if (btnTable) btnTable.className = isTable ? VIEW_MODE_ACTIVE : VIEW_MODE_IDLE;
  if (btnCards) btnCards.className = isTable ? VIEW_MODE_IDLE : VIEW_MODE_ACTIVE;

  if (isTable) requestAnimationFrame(updateStickyHeaderOffsets);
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
  const modalIds = ["tripModal", "scanModal", "settingsModal", "confirmModal", "analyticsModal"];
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
    const confirmModal = document.getElementById("confirmModal");
    if (confirmModal && confirmModal.classList.contains("hidden")) {
      confirmModalCallback = null;
      confirmModalPushedHistory = false;
    }
  }
});
