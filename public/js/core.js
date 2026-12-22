// ===== core — split from app.js (load order matters) =====

/**
 * ระบบบันทึกการปฏิบัติงานรถโม่ปูน (Enterprise Edition)
 * Reorganized & Cleaned Version: 2026-11-30
 */

// ==========================================
// 1. CONFIGURATION & CONSTANTS
// ==========================================

const firebaseConfig = {
  apiKey: "AIzaSyChp77kc0yC4nWqIhDdvfeiC2oOJRlmSkk",
  authDomain: "gen-lang-client-0835325637.firebaseapp.com",
  databaseURL: "https://gen-lang-client-0835325637-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "gen-lang-client-0835325637",
  storageBucket: "gen-lang-client-0835325637.firebasestorage.app",
  messagingSenderId: "1027736809765",
  appId: "1:1027736809765:web:154436a0abb5f2e274aacc",
  measurementId: "G-GPRZ8TMBL6"
};

const KEY_TRIPS = 'mixer_trips_v2';
const KEY_PROFILE = 'mixer_profile_v2';
const KEY_GAS = 'mixer_gas_v2';
const KEY_GAS_TOKEN = 'mixer_gas_token_v1';
const KEY_GEMINI = 'mixer_gemini_v2';
const KEY_MAP_PLANT = 'mixer_map_plant_v1';
const KEY_ROLE = 'mixer_role_v2';
const KEY_AUTO_BACKUP = 'mixer_auto_backup_v1';
const KEY_AUTO_SYNC = 'mixer_auto_sync_v1';
const KEY_TRIP_DRAFT = 'mixer_trip_draft_v1';
const KEY_FILTER_MONTH = 'mixer_filter_month';
const KEY_FILTER_DATE = 'mixer_filter_date';
const KEY_FILTER_VEHICLE = 'mixer_filter_vehicle';
const KEY_RTDB_REPLACE = 'mixer_rtdb_replace_v1';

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
let autoSyncTimer = null;
let autoBackupTimer = null;
let autoSyncSuppress = 0;
let autoSyncRunning = false;
let autoSyncRerun = false;
let tripFormDirty = false;
let tripModalSkipCloseConfirm = false;
let scanFormDirty = false;
let scanModalSkipCloseConfirm = false;
let dateFilterRestored = false;

// ==========================================
// 3. INITIALIZATION
// ==========================================

try {
  if (typeof firebase !== 'undefined' && firebase.apps && !firebase.apps.length) {
    firebase.initializeApp(firebaseConfig);
  }
} catch (e) {
  console.warn("Firebase initialization warning:", e);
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
  initRTDBSync();
  initFormDraftTracking();
  bindSequentialAutoFocus();
  bindTripFormDuplicateGuard();
  syncScanEngineButtons();
  persistAutoBackup('init');
  initPWAInstall();
  initDarkMode();
  initDesktopMode();
  updateNetBanner();
  initPrivacyBanner();
  // มุมมองเริ่มต้นเป็นตารางทุกขนาดจอ (ผู้ใช้สลับเป็นการ์ดได้ตลอด)

  // 1. Offline & Online Sync Queue Listener
  window.addEventListener('online', () => {
    updateNetBanner();
    showToast('📶 อินเทอร์เน็ตกลับมาแล้ว กำลังซิงค์ข้อมูลค้างส่ง...');
    queueAutoSync(600, 'online');
  });
  window.addEventListener('offline', () => {
    updateNetBanner();
    showToast('📴 ออฟไลน์: บันทึกข้อมูลในเครื่องเรียบร้อย จะซิงค์เมื่อออนไลน์');
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      persistAutoBackup('visibility-hidden');
    } else if (document.visibilityState === 'visible') {
      queueAutoSync(800, 'visible');
    }
  });
  window.addEventListener('pagehide', () => {
    persistAutoBackup('pagehide');
    flushPendingOnHide();
  });

  // 3. Weekly Backup Reminder
  const lastReminder = parseInt(localStorage.getItem('mixer_last_backup_reminder') || '0', 10);
  const now = Date.now();
  if (!lastReminder || (now - lastReminder > 7 * 24 * 60 * 60 * 1000)) {
    setTimeout(() => {
      showToast('💡 แนะนำ: อย่าลืมสำรองข้อมูล JSON ประจำสัปดาห์เพื่อความปลอดภัย');
      localStorage.setItem('mixer_last_backup_reminder', String(now));
    }, 3500);
  }

  // ไม่ใช้ค่า role จาก localStorage เป็นหลักฐานสิทธิ์
  if (typeof firebase !== 'undefined' && firebase.auth) {
    try {
      firebase.auth().onAuthStateChanged((user) => {
        if (user) {
          validateUser(user);
        } else {
          currentRole = 'viewer';
          localStorage.setItem(KEY_ROLE, 'viewer');
          updateRoleUI();
          renderTrips();
          initRTDBSync(); // viewer ยังอ่าน remote ได้ (read-only)
        }
      });
    } catch (err) {
      console.error('Firebase Auth state error:', err);
      currentRole = 'viewer';
      updateRoleUI();
    }
  } else {
    currentRole = 'viewer';
    updateRoleUI();
  }
}

async function handleAuthRedirect() {
  if (typeof firebase === 'undefined' || !firebase.auth) return;
  try {
    const result = await firebase.auth().getRedirectResult();
    if (result && result.user) {
      validateUser(result.user);
    }
  } catch (e) {
    const msg = String(e && e.message || '');
    if (/missing initial state/i.test(msg)) {
      showToast('เข้าสู่ระบบไม่สำเร็จ — ข้อมูลสถานะหายไประหว่างเปลี่ยนหน้า กรุณากดเข้าสู่ระบบอีกครั้ง');
    } else {
      console.error("Auth redirect error:", e);
    }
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
