import fs from 'node:fs';
import path from 'node:path';

const targetDir = fs.existsSync('public') ? 'public' : '.';
const appPath = path.join(targetDir, 'app.js');
const swPath = path.join(targetDir, 'sw.js');

if (!fs.existsSync(appPath)) {
  throw new Error(`ไม่พบไฟล์ ${appPath}`);
}

const backupDir = path.join(targetDir, `.backup_step3_${new Date().toISOString().replace(/[:.]/g, '-')}`);
fs.mkdirSync(backupDir, { recursive: true });
fs.copyFileSync(appPath, path.join(backupDir, 'app.js'));
console.log(`✅ สำรอง ${appPath} ไว้ที่ ${backupDir}/`);

let code = fs.readFileSync(appPath, 'utf8');

const step3Addon = `

/* =========================================================
   STEP 3: UNIFIED DUPLICATE TICKET GUARD & SCAN REFINEMENT
   ========================================================= */
(function initStep3TicketAndScanGuard() {
  if (window.__KHOMONG_STEP3_GUARD_V1__) return;
  window.__KHOMONG_STEP3_GUARD_V1__ = true;

  window.normalizeTicketKey = function normalizeTicketKey(raw) {
    let s = String(raw == null ? '' : raw).trim().toUpperCase();
    if (!s) return '';
    s = s.replace(/^(บิล|เลขที่|เลขที่บิล|ใบส่งของ|DO|BILL|NO\.?|#)\s*[:#-]?\s*/i, '');
    s = s.replace(/[^0-9A-Zก-๙-]/g, '');
    return s;
  };

  window.findDuplicateTicketRecord = function findDuplicateTicketRecord(ticketVal, excludeId) {
    const key = window.normalizeTicketKey(ticketVal);
    if (!key || typeof trips === 'undefined' || !Array.isArray(trips)) return null;
    const targetExclude = String(excludeId || '').trim();
    for (let i = 0; i < trips.length; i++) {
      const item = trips[i];
      if (!item) continue;
      if (targetExclude && String(item.id || '') === targetExclude) continue;
      const itemKey = window.normalizeTicketKey(item.ticketNo);
      if (itemKey && itemKey === key) {
        return item;
      }
    }
    return null;
  };

  // ปรับการตรวจเลขบิลซ้ำบนหน้าจอให้แม่นยำขึ้น ไม่เด้งมั่วจากตัวเลขอื่นในแถว
  if (typeof window.findDuplicateTickets === 'function') {
    window.findDuplicateTickets = function refinedFindDuplicateTickets() {
      const map = new Map();
      const list = (typeof trips !== 'undefined' && Array.isArray(trips)) ? trips : [];
      list.forEach((t) => {
        const key = window.normalizeTicketKey(t && t.ticketNo);
        if (!key) return;
        if (!map.has(key)) map.set(key, []);
        map.get(key).push(t);
      });

      const dupKeys = new Set();
      map.forEach((items, key) => {
        if (items.length > 1) dupKeys.add(key);
      });

      const banner = document.getElementById('dupBanner');
      if (banner) {
        if (dupKeys.size > 0) {
          const sample = Array.from(dupKeys).slice(0, 5).join(', ');
          banner.classList.remove('hidden');
          banner.innerHTML = \`⚠️ พบเลขที่บิลซ้ำ <strong>\${dupKeys.size}</strong> เลขในระบบ: <span class="font-mono">\${sample}</span>\`;
        } else {
          banner.classList.add('hidden');
          banner.innerHTML = '';
        }
      }

      document.querySelectorAll('.dup-row-highlight').forEach((el) => {
        el.classList.remove('dup-row-highlight');
      });

      if (dupKeys.size > 0) {
        document.querySelectorAll('#tripsTableBody tr, #tripsCardList [data-id]').forEach((node) => {
          const rawNo = node.getAttribute('data-ticket-no') || '';
          const k = window.normalizeTicketKey(rawNo);
          if (k && dupKeys.has(k)) {
            node.classList.add('dup-row-highlight');
          }
        });
      }

      return Array.from(dupKeys);
    };
  }
})();
`;

if (!code.includes('__KHOMONG_STEP3_GUARD_V1__')) {
  code = code + step3Addon;
}

fs.writeFileSync(appPath, code, 'utf8');
console.log(`✅ อัปเดตระบบดักเลขบิลซ้ำและสแกนใน ${appPath} สำเร็จ`);

if (fs.existsSync(swPath)) {
  let swCode = fs.readFileSync(swPath, 'utf8');
  swCode = swCode.replace(/const CACHE_NAME = 'mixer-logbook-v\d+';/, "const CACHE_NAME = 'mixer-logbook-v10';");
  fs.writeFileSync(swPath, swCode, 'utf8');
  console.log(`✅ อัปเดต CACHE_NAME ใน ${swPath} เป็น v10 สำเร็จ`);
}
