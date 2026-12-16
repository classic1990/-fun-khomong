// ===== scan-mode — split from app.js (load order matters) =====

// ==========================================
// 15. SCAN ENGINE MODE (OCR / Gemini AI)
// ==========================================

let currentScanEngineMode = localStorage.getItem('mixer_scan_engine_mode') || 'ai';
window.currentScanEngineMode = currentScanEngineMode;

function syncScanEngineButtons() {
  const mode = currentScanEngineMode === 'ocr' ? 'ocr' : 'ai';
  const btnOcr = document.getElementById('btnModeOcr');
  const btnAi = document.getElementById('btnModeAi');
  const label = document.getElementById('scanModeLabel');
  const badge = document.getElementById('scanResultBadge');
  const gemKey = (localStorage.getItem(KEY_GEMINI) || '').trim();

  if (btnOcr && btnAi) {
    if (mode === 'ocr') {
      btnOcr.className = 'py-2.5 px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all duration-200 bg-gradient-to-r from-amber-400 to-orange-400 text-slate-950 shadow-md shadow-amber-400/30 scale-[1.01] cursor-pointer';
      btnAi.className = 'py-2.5 px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all duration-200 bg-slate-800 text-slate-300 hover:text-teal-200 hover:bg-slate-700 cursor-pointer';
    } else {
      btnAi.className = 'py-2.5 px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all duration-200 bg-gradient-to-r from-emerald-500 via-green-600 to-teal-600 text-white shadow-md shadow-green-600/35 scale-[1.01] cursor-pointer';
      btnOcr.className = 'py-2.5 px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all duration-200 bg-slate-800 text-slate-300 hover:text-emerald-200 hover:bg-slate-700 cursor-pointer';
    }
  }

  if (label) {
    if (mode === 'ocr') {
      label.className = 'text-[11px] text-amber-300 font-semibold';
      label.textContent = 'โหมด: สแกนปกติ (OCR ในเครื่อง • เร็ว & ประหยัดโควตา AI)';
    } else {
      label.className = gemKey ? 'text-[11px] text-teal-300 font-semibold' : 'text-[11px] text-rose-300 font-semibold';
      label.textContent = gemKey
        ? 'โหมด: สแกนด้วย AI (Gemini Vision • อ่านลายมือ/บิลยับแม่นยำ)'
        : 'โหมด: สแกนด้วย AI (ยังไม่ได้ใส่ Gemini API Key • กด 🔑 ตั้งค่าคีย์)';
    }
  }

  if (badge && badge.textContent === 'รอรูปภาพ') {
    badge.className = mode === 'ocr'
      ? 'px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-300'
      : 'px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-300';
  }
}

function setScanEngineMode(mode) {
  currentScanEngineMode = mode === 'ocr' ? 'ocr' : 'ai';
  window.currentScanEngineMode = currentScanEngineMode;
  try { localStorage.setItem('mixer_scan_engine_mode', currentScanEngineMode); } catch (e) {}
  syncScanEngineButtons();
  if (typeof showToast === 'function') {
    showToast(currentScanEngineMode === 'ocr' ? 'สลับเป็น: สแกนปกติ (OCR)' : 'สลับเป็น: สแกนด้วย AI');
  }
}

// รองรับการคลิกปุ่มสลับโหมดและปุ่มตั้งค่า API key ใน scan modal
document.addEventListener('click', function(ev) {
  const t = ev.target && ev.target.closest ? ev.target : null;
  if (!t) return;
  if (t.closest('#btnModeOcr')) {
    ev.preventDefault();
    ev.stopPropagation();
    setScanEngineMode('ocr');
  } else if (t.closest('#btnModeAi')) {
    ev.preventDefault();
    ev.stopPropagation();
    setScanEngineMode('ai');
  } else if (t.closest('#btnOpenKeySettingsFromScan')) {
    ev.preventDefault();
    ev.stopPropagation();
    if (typeof requestCloseScanModal === 'function') {
      requestCloseScanModal(function() {
        if (typeof openSettingsModal === 'function') openSettingsModal();
      });
    } else if (typeof closeScanModal === 'function') {
      closeScanModal();
      runAfterModalClose(function() {
        if (typeof openSettingsModal === 'function') openSettingsModal();
      });
    }
  }
}, true);

// ==========================================
// 16. SCAN MODAL DATE & TICKET SYNC
// ==========================================

function normalizeTicketKey(v) {
  return String(v || '').replace(/[^0-9A-Za-z]/g, '').trim().toLowerCase();
}

function scanDayKey(dStr) {
  if (!dStr) return '';
  const k = getUnifiedDateSortKey(dStr);
  if (k && k !== 99999999) return String(k);
  return String(dStr).trim();
}

function computeNextScanTripNo(dateVal, excludeId) {
  const dk = scanDayKey(dateVal);
  if (!dk) return 1;
  let maxNo = 0;
  for (const item of trips) {
    if (!item) continue;
    if (excludeId && item.id && String(item.id) === String(excludeId)) continue;
    if (scanDayKey(item.date) === dk) {
      const n = parseInt(item.tripNo, 10) || 0;
      if (n > maxNo) maxNo = n;
    }
  }
  return maxNo + 1;
}

function findDuplicateScanTicket(ticketVal, excludeId) {
  const code = normalizeTicketKey(ticketVal);
  if (!code || code.length < 4) return null;
  for (const item of trips) {
    if (!item) continue;
    if (excludeId && item.id && String(item.id) === String(excludeId)) continue;
    const other = normalizeTicketKey(item.ticketNo || item.docNo);
    if (other && other === code) return item;
  }
  return null;
}

function ensureScanTicketWarningEl(ticketInput) {
  if (!ticketInput || !ticketInput.parentNode) return null;
  let warn = document.getElementById('khomongTicketDupWarn');
  if (!warn) {
    warn = document.createElement('div');
    warn.id = 'khomongTicketDupWarn';
    warn.className = 'hidden mt-1 text-xs font-bold text-red-600';
    warn.textContent = '';
    ticketInput.parentNode.appendChild(warn);
  }
  return warn;
}

function validateScanTicketInModal() {
  const inp = document.getElementById('sTicketNo');
  if (!inp) return true;
  const dup = findDuplicateScanTicket(inp.value, '');
  const warn = ensureScanTicketWarningEl(inp);

  if (dup) {
    inp.classList.add('border-red-500', 'ring-2', 'ring-red-300');
    if (warn) {
      warn.textContent = `เลขที่เอกสารนี้ซ้ำกับรายการวันที่ ${dup.date || '-'} เที่ยวที่ ${dup.tripNo || '-'}`;
      warn.classList.remove('hidden');
    }
    if (typeof window.showKhomongStatus === 'function') {
      window.showKhomongStatus(`แจ้งเตือน: เลขที่เอกสาร ${inp.value.trim()} ซ้ำกับข้อมูลในระบบ`, {
        type: 'warn',
        badge: 'ซ้ำ',
        autoHideMs: 2600
      });
    }
    return false;
  }
  inp.classList.remove('border-red-500', 'ring-2', 'ring-red-300');
  if (warn) {
    warn.textContent = '';
    warn.classList.add('hidden');
  }
  return true;
}

function syncScanTripNoFromDate(forceUpdate) {
  const dateEl = document.getElementById('sDate');
  const tripEl = document.getElementById('sTripNo');
  if (!dateEl || !tripEl) return;
  if (!forceUpdate && tripEl.dataset.userEdited === '1') return;
  tripEl.value = String(computeNextScanTripNo(dateEl.value, ''));
}

document.addEventListener('input', function(ev) {
  const t = ev.target;
  if (!t || !t.id) return;
  // ev.isTrusted=false = programmatic fill (เช่น fillScannedFields จาก OCR)
  // ไม่ให้ mark ว่า user แก้เอง ไม่งั้นเปลี่ยนวันที่ทีหลังแล้วเลขเที่ยวจะไม่ recompute
  if (t.id === 'sTripNo') {
    if (ev.isTrusted) t.dataset.userEdited = '1';
  } else if (t.id === 'sTicketNo') {
    validateScanTicketInModal();
  }
}, true);

document.addEventListener('change', function(ev) {
  const t = ev.target;
  if (!t || !t.id) return;
  if (t.id === 'sDate') {
    if (t.value) t.value = formatUnifiedDate(t.value);
    syncScanTripNoFromDate(false);
  } else if (t.id === 'sTicketNo') {
    validateScanTicketInModal();
  }
}, true);
