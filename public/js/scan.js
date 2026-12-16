// ===== scan — split from app.js (load order matters) =====

// ==========================================
// 10. OCR & AI LOGIC
// ==========================================


function openScanModal() {
  if (!checkOwner()) return;

  // ถ้าฟอร์มเที่ยวยังเปิดอยู่ ให้ปิดอย่างถูกต้องก่อน (confirm ถ้ามีข้อมูลค้าง + history)
  // — เรียกจากที่ไหนก็ได้โดยไม่ต้องปิดเองก่อน กัน popstate ไปปิด scan modal ทีหลัง
  const tripModalEl = document.getElementById('tripModal');
  if (tripModalEl && !tripModalEl.classList.contains('hidden')) {
    requestCloseTripModal(() => openScanModal());
    return;
  }
  
  const scanMode = window.currentScanEngineMode || currentScanEngineMode;
  const gemKey = (scanMode === 'ocr' ? '' : localStorage.getItem(KEY_GEMINI)) || '';
  document.getElementById('scanModeLabel').textContent = gemKey 
    ? 'โหมด: Gemini AI Vision (ความแม่นยำสูง)' 
    : 'โหมด: OCR พื้นฐาน';
  if (typeof syncScanEngineButtons === "function") syncScanEngineButtons();

  resetScanFields();
  scanFormDirty = false;
  scanModalSkipCloseConfirm = false;
  document.getElementById('scanModal').classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  pushModalHistory('scanModal');
}

function resetScanFields() {
  const today = getTodayInputDate();
  const orderedTrips = trips.length ? sortTripsUnified(trips) : [];
  const last = orderedTrips.length ? orderedTrips[orderedTrips.length - 1] : null;
  const set = (id, value) => {
    const el = document.getElementById(id);
    if (el) el.value = value == null ? '' : String(value);
  };

  set('sDate', today);
  set('sTripNo', getNextTripNoForDate(today));
  const sTripNoEl = document.getElementById('sTripNo');
  if (sTripNoEl) sTripNoEl.dataset.userEdited = '0';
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
  if (placeholder) {
    if (!placeholder.dataset.defaultHtml) placeholder.dataset.defaultHtml = placeholder.innerHTML;
    placeholder.innerHTML = placeholder.dataset.defaultHtml;
    placeholder.classList.remove('hidden');
  }
  if (typeof setOcrProgress === 'function') setOcrProgress(0, '', false);
}

function closeScanModal() {
  const modal = document.getElementById('scanModal');
  modal.classList.add('hidden');
  document.body.style.overflow = '';
  popModalHistoryIfNeeded();
  scanFormDirty = false;
  scanModalSkipCloseConfirm = false;
}

function requestCloseScanModal(afterClose) {
  const modal = document.getElementById('scanModal');
  if (!modal || modal.classList.contains('hidden')) {
    runAfterModalClose(afterClose);
    return;
  }
  if (!scanFormDirty || scanModalSkipCloseConfirm) {
    closeScanModal();
    runAfterModalClose(afterClose);
    return;
  }
  askConfirm(
    'มีข้อมูลสแกนที่ยังไม่ได้บันทึก',
    'ต้องการปิดแบบไม่บันทึกข้อมูลหรือไม่?',
    'ปิดโดยไม่บันทึก',
    () => {
      scanFormDirty = false;
      closeScanModal();
      runAfterModalClose(afterClose);
    },
    { skipHistory: true }
  );
}

async function onTicketSelected(e) {
  const file = e.target.files[0];
  e.target.value = ''; // reset ให้เลือกไฟล์เดิมซ้ำได้
  if (!file) return;

  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  const reader = new FileReader();
  reader.onload = async (ev) => {
    const dataUrl = ev.target.result;
    const previewImg = document.getElementById('scanPreviewImg');
    const placeholder = document.getElementById('scanPlaceholder');

    if (isPdf) {
      if (previewImg) previewImg.classList.add('hidden');
      if (placeholder) {
        placeholder.classList.remove('hidden');
        placeholder.innerHTML = `<div class="flex flex-col items-center justify-center gap-2 text-blue-700 py-6"><svg class="w-12 h-12" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z"/></svg><span class="font-bold text-sm">ไฟล์เอกสาร PDF: ${esc(file.name)}</span><span class="text-xs text-slate-500">พร้อมประมวลผลข้อมูลบิล</span></div>`;
      }
    } else {
      if (previewImg) {
        previewImg.src = dataUrl;
        previewImg.classList.remove('hidden');
      }
      if (placeholder) placeholder.classList.add('hidden');
    }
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
  if (typeof cancelActivePdfRender === 'function') cancelActivePdfRender();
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
  const scanMode = window.currentScanEngineMode || currentScanEngineMode;
  const gemKey = (typeof KEY_GEMINI !== 'undefined' && (scanMode === 'ocr' ? '' : localStorage.getItem(KEY_GEMINI))) || '';
  // ยกเลิก scan ที่ยังค้างอยู่ก่อนเริ่มตัวใหม่ — กันผล OCR เก่าทับ field ของ scan ล่าสุด
  if (activeOcrController) activeOcrController.cancelled = true;
  if (typeof cancelActivePdfRender === 'function') cancelActivePdfRender();
  if (activeOcrTimer) {
    clearTimeout(activeOcrTimer);
    activeOcrTimer = null;
  }
  const ctrl = { cancelled: false };
  activeOcrController = ctrl;
  setOcrProgress(15, 'กำลังเตรียมรูปภาพ...');

  try {
    let imgData = dataUrl;
    const isPdfInput = /^data:application\/pdf/i.test(String(dataUrl || ''));
    if (isPdfInput && !gemKey) {
      setOcrProgress(30, 'กำลังแปลงหน้า PDF เป็นรูปภาพ...');
      imgData = await withTimeout(pdfFirstPageToImage(dataUrl), 25000, 'แปลง PDF ไม่สำเร็จ');
    }
    if (!isPdfInput) {
      try {
        imgData = await withTimeout(optimizeTicketImage(dataUrl, 1600), 8000, 'ย่อรูปช้าเกินไป');
      } catch (optErr) {
        throw new Error('ไม่สามารถประมวลผลไฟล์รูปภาพได้ — โปรดแปลงเป็น JPG/PNG ก่อน (เช่น HEIC จาก iPhone)');
      }
    }
    if (ctrl.cancelled) return;

    let result = null;
    let ocrRawText = '';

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
      ocrRawText = res && res.data ? (res.data.text || '') : '';
      const rawEl = document.getElementById('scanRawText');
      if (rawEl) rawEl.textContent = ocrRawText.trim() || '(ไม่พบข้อความ)';
      result = (typeof parseTicketRegex === 'function') ? parseTicketRegex(ocrRawText) : {};
    }

    if (ctrl.cancelled) return;

    // ส่งข้อความดิบให้ odo-auto ดึงระยะทางขาเดียวมาเติมช่อง (ทำก่อน fillScannedFields
    // เพื่อให้ค่าจาก structured field ของ Gemini/regex ชนะเมื่อมีทั้งคู่)
    try {
      if (typeof window.khomongNoteScannedText === 'function') {
        const scanText = [result && result.rawSummary, ocrRawText].filter(Boolean).join('\n');
        window.khomongNoteScannedText(scanText || JSON.stringify(result || {}));
      }
    } catch (e) {}

    if (typeof fillScannedFields === 'function') {
      fillScannedFields(result);
    }
    setOcrProgress(100, 'เสร็จสิ้น!', true);
    setTimeout(() => setOcrProgress(0, '', false), 700);
  } catch (err) {
    // ถ้า scan นี้ถูกยกเลิกไปแล้ว (มีตัวใหม่เริ่มแทน) อย่าแสดง error/progress ทับของตัวใหม่
    if (typeof cancelActivePdfRender === 'function') cancelActivePdfRender();
    if (activeOcrController === ctrl) {
      setOcrProgress(0, '', false);
      if (typeof showToast === 'function') {
        showToast((err && err.message) || 'อ่านภาพไม่สำเร็จหรือใช้เวลานาน กรุณาลองใหม่หรือกรอกเอง');
      }
    }
  } finally {
    if (activeOcrController === ctrl) {
      activeOcrController = null;
      if (activeOcrTimer) {
        clearTimeout(activeOcrTimer);
        activeOcrTimer = null;
      }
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
  const mimeMatch = header.match(/data:(image\/[a-zA-Z0-9.+-]+|application\/pdf);base64/);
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
    const orderedTrips = sortTripsUnified(trips);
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
  const leaveClean = String(leaveOdoRaw ?? '').replace(/,/g, '').trim();
  const distClean = String(oneWayDistRaw ?? '').replace(/,/g, '').trim();
  // ปฏิเสธค่าติดลบก่อนล้างอักขระ — กัน "-5" กลายเป็น 5
  if (/^[-−]/.test(leaveClean) || /^[-−]/.test(distClean)) return null;
  const leaveVal = parseFloat(leaveClean.replace(/[^0-9.]/g, ''));
  const distVal = parseFloat(distClean.replace(/[^0-9.]/g, ''));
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
  const dupTicket = ticketCode.length >= 4 ? findDuplicateScanTicket(ticketCode, '') : null;
  if (dupTicket) {
    showToast(`เลขที่เอกสาร ${ticketCode} ซ้ำกับรายการวันที่ ${dupTicket.date || '-'} เที่ยวที่ ${dupTicket.tripNo || '-'}`);
    return;
  }

  const leaveOdoStr = document.getElementById('sLeaveOdo').value.trim() || document.getElementById('sStartOdo')?.value?.trim() || '';
  const oneWayRaw = document.getElementById('sOneWayDist')?.value?.trim() || document.getElementById('scanModal')?.dataset?.oneWayDist || '';
  const calc = computeArriveOdoFromOneWay(leaveOdoStr, oneWayRaw);
  const mode = e.submitter ? e.submitter.value : 'save';
  const vehProfile = getTripProfile();

  const item = {
    id: 'trip-' + Date.now(),
    date: document.getElementById('sDate').value.trim(),
    tripNo: parseInt(document.getElementById('sTripNo').value, 10) || 1,
    ticketNo: ticketCode,
    plate: String(vehProfile.plate || '').trim(),
    driver: String(vehProfile.driver || '').trim(),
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
    remark: '',
    synced: false,
    updatedAt: Date.now()
  };

  trips.unshift(item);
  saveTrips();
  renderTrips();
  scanFormDirty = false;
  scanModalSkipCloseConfirm = true;
  closeScanModal();
  scanModalSkipCloseConfirm = false;

  if (mode === 'sync') {
    await syncSingle(item.id);
  } else if (calc) {
    showToast(`เพิ่มเที่ยววิ่งแล้ว • คำนวณเลขไมล์ถึงหน้างาน ${calc.arriveOdo}`);
  } else {
    showToast('เพิ่มเที่ยววิ่งใหม่เรียบร้อย');
  }
}
