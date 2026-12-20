// ===== pwa — split from app.js (load order matters) =====

// ==========================================
// PWA INSTALL PROMPT
// ==========================================
let deferredInstallPrompt = null;

function isStandalonePWA() {
  return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
}
function isIOSDevice() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function isInstallDismissed() {
  const t = parseInt(localStorage.getItem('mixer_install_dismissed') || '0', 10);
  return t && Date.now() - t < 7 * 24 * 60 * 60 * 1000;
}

function initPWAInstall() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    if (!isInstallDismissed()) showInstallBanner(false);
  });
  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    hideInstallBanner();
    showToast('ติดตั้งแอปลงอุปกรณ์เรียบร้อยแล้ว');
  });
  // iOS ไม่มี beforeinstallprompt — แนะนำ Add to Home Screen แทน (จำกัด 3 วัน/ครั้ง)
  if (isIOSDevice() && !isStandalonePWA()) {
    const last = parseInt(localStorage.getItem('mixer_ios_install_hint') || '0', 10);
    if ((!last || Date.now() - last > 3 * 24 * 60 * 60 * 1000) && !isInstallDismissed()) {
      setTimeout(() => showInstallBanner(true), 4000);
    }
  }
}

function showInstallBanner(isIOS) {
  const banner = document.getElementById('installBanner');
  if (!banner || isStandalonePWA()) return;
  banner.dataset.ios = isIOS ? '1' : '0';
  const hint = document.getElementById('installHint');
  const btn = document.getElementById('installBtn');
  if (isIOS) {
    if (hint) hint.textContent = 'บน iPhone/iPad: แตะปุ่ม Share แล้วเลือก "เพิ่มไปยังหน้าจอโฮม"';
    if (btn) btn.textContent = 'ดูวิธี';
  } else {
    if (hint) hint.textContent = 'ใช้งานเร็วขึ้น เหมือนแอปจริง เปิดได้แม้ไม่มีอินเทอร์เน็ต';
    if (btn) btn.textContent = 'ติดตั้ง';
  }
  banner.classList.remove('hidden');
}

function hideInstallBanner() {
  const banner = document.getElementById('installBanner');
  if (banner) banner.classList.add('hidden');
}

async function installPWA() {
  const banner = document.getElementById('installBanner');
  const isIOS = banner && banner.dataset.ios === '1';
  if (isIOS || isIOSDevice()) {
    localStorage.setItem('mixer_ios_install_hint', String(Date.now()));
    hideInstallBanner();
    showToast('แตะปุ่ม Share (⎋) → "เพิ่มไปยังหน้าจอโฮม"');
    return;
  }
  if (!deferredInstallPrompt) {
    hideInstallBanner();
    showToast('เบราว์เซอร์นี้ไม่รองรับการติดตั้งอัตโนมัติ');
    return;
  }
  deferredInstallPrompt.prompt();
  try { await deferredInstallPrompt.userChoice; } catch (e) {}
  deferredInstallPrompt = null;
  hideInstallBanner();
}

function dismissInstallBanner() {
  hideInstallBanner();
  // ไม่เด้งซ้ำภายใน 7 วัน
  localStorage.setItem('mixer_install_dismissed', String(Date.now()));
}

// ==========================================
// PRIVACY NOTICE (PDPA)
// ==========================================
function initPrivacyBanner() {
  const banner = document.getElementById('privacyBanner');
  if (!banner) return;
  try {
    if (localStorage.getItem('mixer_privacy_notice_v1') === '1') return;
  } catch (e) {}
  banner.classList.remove('hidden');
}

function dismissPrivacyBanner() {
  const banner = document.getElementById('privacyBanner');
  if (banner) banner.classList.add('hidden');
  try { localStorage.setItem('mixer_privacy_notice_v1', '1'); } catch (e) {}
}

// ==========================================
// OFFLINE / ONLINE STATUS BANNER
// ==========================================
function updateNetBanner() {
  const banner = document.getElementById('netBanner');
  if (!banner) return;
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  banner.classList.toggle('hidden', !offline);
}

// ==========================================
// DARK MODE
// ==========================================
const KEY_DARK = 'mixer_dark_v1';

function isDarkMode() {
  return document.documentElement.classList.contains('dark');
}

function updateDarkModeBtn() {
  const btn = document.getElementById('darkModeBtn');
  if (!btn) return;
  const dark = isDarkMode();
  btn.innerHTML = dark
    ? '<svg class="w-4 h-4 text-amber-300" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path stroke-linecap="round" stroke-linejoin="round" d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg><span class="hidden sm:inline">โหมดสว่าง</span>'
    : '<svg class="w-4 h-4 text-indigo-300" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z"/></svg><span class="hidden sm:inline">โหมดมืด</span>';
  btn.title = dark ? 'สลับเป็นโหมดสว่าง' : 'สลับเป็นโหมดมืด';
}

function toggleDarkMode() {
  const on = !isDarkMode();
  document.documentElement.classList.toggle('dark', on);
  try { localStorage.setItem(KEY_DARK, on ? '1' : '0'); } catch (e) {}
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', on ? '#11200b' : '#57b32a');
  updateDarkModeBtn();
  showToast(on ? 'เปิดโหมดมืดแล้ว' : 'ปิดโหมดมืดแล้ว');
}

function initDarkMode() {
  try {
    if (localStorage.getItem(KEY_DARK) === '1') {
      document.documentElement.classList.add('dark');
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', '#11200b');
    }
  } catch (e) {}
  updateDarkModeBtn();
}

// ==========================================
// PRINT DAILY REPORT (หน้าต่างใหม่ — ไม่กระทบหน้าเว็บ)
// ==========================================
function printDailyReport() {
  const list = getFilteredTrips();
  if (!list || !list.length) {
    showToast('ไม่มีรายการให้พิมพ์ — ลองปรับตัวกรองก่อน');
    return;
  }
  const profile = JSON.parse(localStorage.getItem(KEY_PROFILE) || '{}');
  const company = (profile.company || LOCKED_COMPANY_NAME || 'เสริมสิน') + ' จำกัด';
  const fd = document.getElementById('filterDate');
  const fm = document.getElementById('filterMonth');
  const monthName = fm && fm.value !== 'ALL' ? (fm.options[fm.selectedIndex] ? fm.options[fm.selectedIndex].text : '') : '';
  const periodLabel = (fd && fd.value === 'TODAY')
    ? `เฉพาะวันที่ ${formatUnifiedDate(getTodayInputDate())}`
    : 'ทุกรายการที่แสดง';
  const vehSel = document.getElementById('filterVehicle');
  const vehName = vehSel && vehSel.value !== 'ALL' ? vehSel.value : '';
  const filterNote = (monthName ? ` • ${monthName}` : '') + (vehName ? ` • รถ ${esc(vehName)}` : '');

  const hasMap = list.some(t => t && t.mapDist);
  let cubesSum = 0, distSum = 0;
  const rows = list.map((t, i) => {
    cubesSum += parseFloat(t.cubes) || 0;
    distSum += parseFloat(t.loadedDist) || 0;
    return `<tr>
      <td class="c">${i + 1}</td>
      <td class="c">${esc(t.date || '-')}</td>
      <td class="c">${esc(getTripPlate(t) || '-')}</td>
      <td class="c">${esc(t.tripNo || '-')}</td>
      <td class="c">${esc(t.ticketNo || '-')}</td>
      <td class="l">${esc(t.origin || '-')}</td>
      <td class="l">${esc(sanitizeThaiText(t.destination) || '-')}</td>
      <td class="c">${esc(t.leaveTime || '-')}</td>
      <td class="c">${esc(t.leaveOdo || '-')}</td>
      <td class="c">${esc(t.arriveTime || '-')}</td>
      <td class="c">${esc(t.arriveOdo || '-')}</td>
      <td class="c">${esc(t.loadedDist || '-')}</td>
      ${hasMap ? `<td class="c">${esc(t.mapDist || '-')}</td>` : ''}
      <td class="c">${esc(t.pourStart || '-')}</td>
      <td class="c">${esc(t.pourEnd || '-')}</td>
      <td class="c">${esc(t.returnTime || '-')}</td>
      <td class="c">${esc(t.returnOdo || '-')}</td>
      <td class="c strong">${esc(t.cubes || '-')}</td>
      <td class="l">${esc(t.remark || '')}</td>
    </tr>`;
  }).join('');

  const logoUrl = location.origin + '/logo.svg';
  const html = `<!DOCTYPE html>
<html lang="th"><head><meta charset="UTF-8">
<title>รายงานการปฏิบัติงานรถโม่ปูน — ${esc(company)}</title>
<style>
  @page { size: A4 landscape; margin: 10mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Sarabun','IBM Plex Sans Thai',Tahoma,sans-serif; color:#111111; margin:0; font-size:11px; }
  .masthead { text-align:center; border-top:4px double #417e2a; border-bottom:4px double #417e2a; padding:10px 0; margin-bottom:10px; }
  .masthead img { width:64px; height:64px; }
  .company { font-size:20px; font-weight:700; color:#111111; }
  .company small { font-size:13px; font-weight:600; color:#444444; }
  .doc-title { font-size:12px; font-weight:700; letter-spacing:2px; color:#417e2a; margin-top:4px; }
  .meta { display:flex; justify-content:space-between; font-size:10.5px; color:#333333; margin:8px 0; }
  table { width:100%; border-collapse:collapse; }
  th, td { border:1px solid #333333; padding:3px 4px; text-align:center; white-space:nowrap; }
  th { background:#417e2a; color:#ffffff; font-size:10px; }
  td.l { text-align:left; }
  td.c { text-align:center; }
  td.strong { font-weight:700; color:#b91c1c; }
  tr:nth-child(even) td { background:#f6fbf4; }
  .summary { margin-top:10px; display:flex; gap:18px; font-size:12px; font-weight:700; }
  .summary span { border:1px solid #417e2a; border-radius:6px; padding:4px 10px; color:#417e2a; }
  .foot { margin-top:14px; display:flex; justify-content:space-between; font-size:10.5px; color:#555555; }
</style></head><body>
  <div class="masthead">
    <img src="${logoUrl}" alt="">
    <div class="company">${esc(company)}</div>
    <div class="doc-title">แบบบันทึกการปฏิบัติงานรถโม่ปูนประจำวัน</div>
  </div>
  <div class="meta">
    <span>ช่วงข้อมูล: ${periodLabel}${filterNote}</span>
    <span>พิมพ์เมื่อ: ${new Date().toLocaleString('th-TH')}</span>
    <span>จำนวน ${list.length} เที่ยว</span>
  </div>
  <table>
    <thead><tr>
      <th>ลำดับ</th><th>วันที่</th><th>ทะเบียน</th><th>เที่ยว</th><th>เลขที่เอกสาร</th><th>ต้นทาง</th><th>หน่วยงาน</th>
      <th>ออก</th><th>ไมล์ออก</th><th>ถึง</th><th>ไมล์ถึง</th><th>กม.บรรทุก</th>${hasMap ? '<th>กม.แผนที่</th>' : ''}
      <th>เริ่มเท</th><th>เทเสร็จ</th><th>กลับ</th><th>ไมล์กลับ</th><th>คิว</th><th>หมายเหตุ</th>
    </tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="summary">
    <span>รวม ${list.length} เที่ยว</span>
    <span>ระยะทางบรรทุก ${distSum.toFixed(1)} กม.</span>
    <span>ปริมาตรคอนกรีต ${Number.isInteger(cubesSum) ? cubesSum : cubesSum.toFixed(2)} คิว</span>
  </div>
  <div class="foot">
    <span>ลงชื่อ ................................................ ผู้จัดทำ</span>
    <span>ลงชื่อ ................................................ ผู้ตรวจสอบ</span>
  </div>
  <script>window.onload = function(){ setTimeout(function(){ window.print(); }, 300); };</script>
</body></html>`;

  const w = window.open('', '_blank', 'width=1150,height=800');
  if (!w) {
    showToast('เบราว์เซอร์บล็อกหน้าต่างใหม่ — กรุณาอนุญาต pop-up แล้วลองใหม่');
    return;
  }
  w.document.write(html);
  w.document.close();
}
/* ==========================================
   SERVICE WORKER REGISTRATION
   ========================================== */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js')
      .then(reg => console.log('ServiceWorker registered: ', reg.scope))
      .catch(err => console.log('ServiceWorker registration failed: ', err));
  });
}
