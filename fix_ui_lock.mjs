import fs from 'node:fs';
import path from 'node:path';

const targetDir = fs.existsSync('public') ? 'public' : '.';
const appPath = path.join(targetDir, 'app.js');
const swPath = path.join(targetDir, 'sw.js');

if (fs.existsSync(appPath)) {
  let code = fs.readFileSync(appPath, 'utf8');
  if (!code.includes('__KHOMONG_UNLOCK_GUARD_V1__')) {
    code += `

/* =========================================================
   PREVENT STUCK BACKDROP / OVERLAY BLOCKING CLICKS
   ========================================================= */
(function initStuckOverlayGuard() {
  if (window.__KHOMONG_UNLOCK_GUARD_V1__) return;
  window.__KHOMONG_UNLOCK_GUARD_V1__ = true;

  function clearStuckOverlays() {
    document.querySelectorAll('.modal-backdrop, .swal2-container').forEach((el) => {
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.opacity === '0') {
        el.style.pointerEvents = 'none';
      }
    });
    if (document.body) {
      document.body.style.pointerEvents = 'auto';
      if (!document.querySelector('.modal.show, [data-modal-open="true"]')) {
        document.body.style.overflow = '';
      }
    }
  }

  window.addEventListener('DOMContentLoaded', clearStuckOverlays);
  window.addEventListener('load', () => {
    clearStuckOverlays();
    setTimeout(clearStuckOverlays, 500);
  });
})();
`;
    fs.writeFileSync(appPath, code, 'utf8');
    console.log(`✅ เพิ่มตัวกันเลเยอร์ค้างใน ${appPath} สำเร็จ`);
  }
}

if (fs.existsSync(swPath)) {
  let swCode = fs.readFileSync(swPath, 'utf8');
  swCode = swCode.replace(/const CACHE_NAME = 'mixer-logbook-v\d+';/, "const CACHE_NAME = 'mixer-logbook-v12';");
  fs.writeFileSync(swPath, swCode, 'utf8');
  console.log(`✅ อัปเดต CACHE_NAME ใน ${swPath} เป็น v12 สำเร็จ`);
}
