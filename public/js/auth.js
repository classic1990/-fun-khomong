// ===== auth — split from app.js (load order matters) =====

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

function friendlyAuthError(err) {
  const code = String(err && err.code || '').trim().toLowerCase().replace(/\.+$/, '');
  const msg = String(err && err.message || '');
  // redirect กลับมาแล้ว sessionStorage หาย (เบราว์เซอร์ in-app / storage partitioning / ล้างข้อมูล) — แนะนำให้ login ใหม่ผ่าน popup
  if (/missing initial state/i.test(msg) || code === 'auth/missing-initial-state') {
    return 'เข้าสู่ระบบไม่สำเร็จ — เบราว์เซอร์ลบข้อมูลสถานะระหว่างเปลี่ยนหน้า กรุณากดเข้าสู่ระบบอีกครั้ง (แนะนำใช้ Chrome/Safari ปกติ ไม่ใช่เบราว์เซอร์ในแอปอื่น)';
  }
  const map = {
    'auth/permission-denied-on-the-service': 'Firebase ปฏิเสธการให้บริการ — ตรวจสอบว่าเปิด Google Sign-In provider ใน Firebase Console และ API key ไม่ได้จำกัด referrer',
    'auth/operation-not-allowed': 'ยังไม่ได้เปิดใช้งาน Google Sign-In ใน Firebase Console (Authentication > Sign-in method)',
    'auth/unauthorized-domain': 'โดเมนนี้ยังไม่ได้รับอนุญาต — เพิ่มใน Firebase Console > Authentication > Settings > Authorized domains',
    'auth/popup-blocked': 'เบราว์เซอร์บล็อก popup กรุณาอนุญาต popup แล้วลองใหม่',
    'auth/network-request-failed': 'การเชื่อมต่อมีปัญหา กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่',
    'auth/web-storage-unsupported': 'เบราว์เซอร์ปิดกั้นพื้นที่จัดเก็บ (storage) กรุณาอนุญาตแล้วลองใหม่',
    'auth/internal-error': 'เกิดข้อผิดพลาดภายใน Firebase กรุณาลองใหม่อีกครั้ง'
  };
  if (map[code]) return map[code];
  return (err && err.message) || 'เข้าสู่ระบบไม่สำเร็จ กรุณาลองใหม่';
}

async function loginUser() {
  try {
    showToast('กำลังเชื่อมต่อ Google Sign-In...');
    const provider = new firebase.auth.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    let user = null;
    try {
      const result = await firebase.auth().signInWithPopup(provider);
      user = result.user;
    } catch (popupErr) {
      const code = popupErr && popupErr.code;
      // ผู้ใช้กดยกเลิก popup → ไม่ต้องแจ้ง error และไม่ต้อง redirect
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      // error ด้าน config/permission ไม่สามารถแก้ด้วย redirect → โยนออกให้แจ้งตรงๆ
      const redirectable = !code || ['auth/popup-blocked', 'auth/network-request-failed', 'auth/internal-error', 'auth/web-storage-unsupported'].includes(code);
      if (!redirectable) throw popupErr;
      console.warn("Popup blocked, switching to redirect.");
      showToast('กำลังเปลี่ยนไปใช้ระบบล็อกอินแบบเปลี่ยนหน้า...');
      await firebase.auth().signInWithRedirect(provider);
      return;
    }
    validateUser(user);
  } catch (err) {
    console.error("Login error:", err);
    showToast(friendlyAuthError(err));
  }
}

async function logoutUser() {
  currentRole = 'viewer';
  localStorage.setItem(KEY_ROLE, currentRole);
  detachRTDBSync();
  try { await firebase.auth().signOut(); } catch (e) {}
  updateRoleUI();
  renderTrips();
  showToast('เปลี่ยนเป็น "โหมดผู้ชม" (View-Only)');
}

function validateUser(user) {
  // เจ้าของต้องเป็น Google account ที่ยืนยันอีเมลแล้วเท่านั้น — กันบัญชีที่ยังไม่ verify
  // หลุดเข้โหมดเจ้าของฝั่ง client (การเขียนจริงถูกบังคับซ้ำที่ RTDB rules อยูแล้ว)
  if (user && user.email && user.email.toLowerCase() === AUTHORIZED_OWNER_EMAIL.toLowerCase() && user.emailVerified !== false) {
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
  queueTripsPush();
  if (currentRole === 'owner') {
    initRTDBSync();
    queueAutoSync(900, 'auth');
  } else {
    // viewer (รวมถึง Google account ที่ไม่ใช่เจ้าของ) ยังต้องอ่าน remote ได้เหมือน anonymous
    initRTDBSync();
  }
}

function updateRoleUI() {
  const isOwner = currentRole === 'owner';
  
  // Update Buttons & Banner
  const roleBtn = document.getElementById('roleBtn');
  const roleIcon = document.getElementById('roleIcon');
  const roleText = document.getElementById('roleText');
  const roleDot = document.getElementById('roleDot');
  const viewerBanner = document.getElementById('viewerBanner');

  if (roleBtn) {
    roleBtn.className = isOwner
      ? 'bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 active:scale-95 text-slate-950 font-bold text-xs pl-3 pr-3.5 py-2.5 rounded-full flex items-center gap-1.5 shadow-lg shadow-amber-500/25 ring-1 ring-amber-300/60 transition-all'
      : 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 active:scale-95 text-white font-bold text-xs pl-3 pr-3.5 py-2.5 rounded-full flex items-center gap-1.5 shadow-lg shadow-blue-600/25 ring-1 ring-blue-400/40 transition-all';
  }
  if (roleDot) {
    roleDot.className = isOwner
      ? 'w-2 h-2 rounded-full bg-emerald-300 ring-2 ring-emerald-500/30'
      : 'w-2 h-2 rounded-full bg-sky-300 ring-2 ring-sky-500/30';
  }
  if (roleIcon) roleIcon.textContent = isOwner ? '👑' : '🔑';
  if (roleText) roleText.textContent = isOwner ? 'โหมดเจ้าของ' : 'เข้าสู่ระบบ';
  if (roleBtn) roleBtn.title = isOwner ? 'ออกจากระบบ / สลับเป็นโหมดผู้ชม' : 'เข้าสู่ระบบด้วย Google (เจ้าของระบบ)';
  if (viewerBanner) viewerBanner.classList.toggle('hidden', isOwner);

  // Toggle Action Buttons & Backend Tools
  ['scanBtn', 'addTripBtn', 'syncAllBtn', 'settingsBtn'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = isOwner ? 'flex' : 'none';
  });

  const ownerGroup = document.getElementById('ownerActionsGroup');
  if (ownerGroup) {
    ownerGroup.style.display = isOwner ? 'contents' : 'none';
  }

  // ล็อกช่องหัวกระดาษ (ทะเบียน/คนขับ/เบอร์/เดือน) สำหรับ viewer — ดูได้อย่างเดียว
  ['hdrPlate', 'hdrDriver', 'hdrPhone', 'hdrMonth'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.disabled = !isOwner;
  });
}

function checkOwner() {
  if (currentRole !== 'owner') {
    showToast('คุณอยู่ใน "โหมดผู้ชม" ไม่สามารถดำเนินการนี้ได้');
    return false;
  }
  return true;
}
