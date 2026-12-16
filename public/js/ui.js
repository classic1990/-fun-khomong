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

// Haptic-like feedback: สั่นเบา ๆ ทุกครั้งที่แตะปุ่ม/ลิงก์
// (Vibration API ใช้ได้บน Android Chrome — อุปกรณ์ที่ไม่รองรับจะข้ามเงียบ ๆ)
let lastHapticAt = 0;
window.addEventListener('pointerdown', (e) => {
  const t = e.target;
  const el = t && t.closest ? t.closest('button, [role="button"], a, label') : null;
  if (!el) return;
  const now = Date.now();
  if (now - lastHapticAt < 90) return; // กันสั่นรัวตอนกดถี่
  lastHapticAt = now;
  triggerHaptic(6);
}, { passive: true });

// ==========================================
// SCROLL TO TOP — ปุ่มลอยโผล่เมื่อเลื่อนลงลึก (ตารางยาว)
// ==========================================
function scrollToTop() {
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function initScrollTopBtn() {
  const btn = document.getElementById('scrollTopBtn');
  if (!btn) return;
  let ticking = false;
  window.addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      btn.classList.toggle('hidden', window.scrollY < 500);
    });
  }, { passive: true });
}
window.addEventListener('DOMContentLoaded', initScrollTopBtn);

// ==========================================
// PULL TO REFRESH — ดึงลงที่ด้านบนของหน้าเพื่อรีเฟรชข้อมูล (มือถือ)
// ==========================================
function initPullToRefresh() {
  if (!('ontouchstart' in window)) return;
  const THRESHOLD = 72;
  let startY = 0, active = false, dist = 0;

  const indicator = document.createElement('div');
  indicator.id = 'fkPullIndicator';
  indicator.className = 'fk-ptr hidden fixed left-1/2 top-2 -translate-x-1/2 z-40 px-4 py-2 rounded-full bg-slate-900/90 text-white text-[11px] font-bold shadow-lg flex items-center gap-1.5 pointer-events-none';
  indicator.innerHTML = '<span class="fk-ptr-arrow inline-block transition-transform">↓</span><span class="fk-ptr-text">ดึงเพื่อรีเฟรช</span>';
  document.body.appendChild(indicator);
  const arrow = indicator.querySelector('.fk-ptr-arrow');
  const textEl = indicator.querySelector('.fk-ptr-text');

  function modalOpen() {
    return ['tripModal', 'scanModal', 'settingsModal', 'confirmModal', 'analyticsModal']
      .some(id => { const el = document.getElementById(id); return el && !el.classList.contains('hidden'); });
  }

  document.addEventListener('touchstart', (e) => {
    if (modalOpen() || window.scrollY > 0 || e.touches.length !== 1) { active = false; return; }
    startY = e.touches[0].clientY;
    active = true;
    dist = 0;
  }, { passive: true });

  document.addEventListener('touchmove', (e) => {
    if (!active) return;
    const dy = e.touches[0].clientY - startY;
    if (dy <= 0 || window.scrollY > 0) { dist = 0; indicator.classList.add('hidden'); return; }
    dist = Math.min(dy * 0.5, 110);
    indicator.classList.remove('hidden');
    indicator.style.transform = `translateX(-50%) translateY(${Math.min(dist, 64)}px)`;
    arrow.style.transform = dist >= THRESHOLD ? 'rotate(180deg)' : '';
    textEl.textContent = dist >= THRESHOLD ? 'ปล่อยเพื่อรีเฟรช' : 'ดึงเพื่อรีเฟรช';
    if (dy > 8) e.preventDefault(); // กัน overscroll ของเบราว์เซอร์ขณะดึง
  }, { passive: false });

  document.addEventListener('touchend', () => {
    if (!active) return;
    active = false;
    indicator.classList.add('hidden');
    indicator.style.transform = '';
    if (dist >= THRESHOLD) {
      showToast('กำลังรีเฟรชข้อมูล...');
      renderTrips();
      queueAutoSync(300, 'pull-refresh');
    }
    dist = 0;
  }, { passive: true });
}
window.addEventListener('DOMContentLoaded', initPullToRefresh);

function esc(v) {
  return String(v ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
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

function pushModalHistory(modalId, data) {
  if (!history.state || history.state.modalId !== modalId) {
    history.pushState({ modalId, data: data || null }, "", "#" + modalId);
  }
}

function popModalHistoryIfNeeded() {
  if (history.state && history.state.modalId) {
    historyPopPending = true;
    history.back();
  }
}

// เรียก callback หลังปิด modal — history.back() ทำ traversal แบบ async
// ต้องรอ popstate จริงก่อนค่อยเปิด modal ใหม่ ไม่งั้น popstate ที่มาทีหลัง
// จะไปปิด modal ใหม่ทิ้ง (อาการเด้งกลับหน้าแรก/วนเปิด-ปิด)
const afterCloseQueue = [];
let historyPopPending = false;
let historyPopFallbackTimer = null;

function flushAfterCloseQueue() {
  if (historyPopFallbackTimer) {
    clearTimeout(historyPopFallbackTimer);
    historyPopFallbackTimer = null;
  }
  historyPopPending = false;
  const q = afterCloseQueue.splice(0);
  q.forEach(fn => { try { fn(); } catch (e) { console.error(e); } });
}

function runAfterModalClose(afterClose) {
  if (typeof afterClose !== 'function') return;
  if (historyPopPending) {
    afterCloseQueue.push(afterClose);
    // fallback: ถ้า popstate ไม่มาใน 150ms (เช่น history.back() ไม่เปลี่ยน state) ให้รันต่อ
    if (!historyPopFallbackTimer) {
      historyPopFallbackTimer = setTimeout(flushAfterCloseQueue, 150);
    }
    return;
  }
  setTimeout(afterClose, 0);
}

// เปิด modal คืนตาม history.state — ใช้ตอน popstate (back/forward) และตอน refresh
const MODAL_REOPENERS = {
  tripModal: (d) => {
    if (typeof openTripModal !== 'function') return;
    const editId = d && d.editId;
    if (editId && !(typeof trips !== 'undefined' && trips.some(t => t.id === editId))) {
      // เที่ยวที่กำลังแก้ถูกลบไปแล้ว — ไม่เปิด modal คืน และล้าง URL ที่ค้าง
      history.replaceState(null, '', location.pathname);
      return;
    }
    openTripModal(editId || null);
  },
  scanModal: () => { if (typeof openScanModal === 'function') openScanModal(); },
  settingsModal: () => { if (typeof openSettingsModal === 'function') openSettingsModal(); },
  analyticsModal: () => { if (typeof openAnalyticsModal === 'function') openAnalyticsModal(); },
};

function restoreModalFromState() {
  const st = history.state;
  // history.state อาจเป็น null (เปิดลิงก์ #modalId ตรงๆ) — fallback ไปอ่านจาก URL hash
  const hashId = (location.hash || '').replace('#', '');
  const modalId = (st && st.modalId) || (MODAL_REOPENERS[hashId] ? hashId : null);
  if (!modalId) return;
  if (MODAL_REOPENERS[modalId]) {
    if (!st || st.modalId !== modalId) {
      // ไม่มี state ที่ตรงกัน — สร้าง state ให้ตรงกับที่ modal จะเปิด
      history.replaceState({ modalId, data: null }, '', '#' + modalId);
    }
    MODAL_REOPENERS[modalId](st && st.modalId === modalId ? st.data : null);
  } else {
    // confirmModal ไม่มี opener (เป็น transient) — ล้าง state/URL ที่ค้างให้ตรงกับ UI
    history.replaceState(null, '', location.pathname);
  }
}

window.addEventListener("popstate", () => {
  // sync UI ให้ตรง history.state: ปิด modal ที่ไม่ใช่ active + เปิดคืน modal ที่ active
  // แต่ยังปิดอยู่ (เช่น กด Forward กลับไปหน้า modal) — modal ที่เพิ่งเปิดและ pushState
  // ไว้แล้วจะไม่โดน popstate ที่มาช้า (จาก history.back() ก่อนหน้า) มาปิดทิ้ง
  const st = history.state || {};
  const activeModalId = st.modalId || null;
  const modalIds = ["tripModal", "scanModal", "settingsModal", "confirmModal", "analyticsModal"];
  let closed = false;
  modalIds.forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    if (id === activeModalId) {
      if (el.classList.contains("hidden") && MODAL_REOPENERS[id]) {
        MODAL_REOPENERS[id](st.data);
      }
      return;
    }
    if (!el.classList.contains("hidden")) {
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
  flushAfterCloseQueue();
});

// sync modal ให้ตรง URL hash (#tripModal ฯลฯ) ทั้งตอนโหลดหน้าและ back/forward
window.addEventListener('DOMContentLoaded', restoreModalFromState);
