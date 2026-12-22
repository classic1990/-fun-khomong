// ===== helpers — split from app.js (load order matters) =====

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

function getTripProfile() {
  try {
    const p = JSON.parse(localStorage.getItem(KEY_PROFILE) || '{}');
    return p && typeof p === 'object' ? p : {};
  } catch (e) { return {}; }
}

// ทะเบียนรถของเที่ยว — เที่ยวเก่าที่บันทึกก่อนมีระบบหลายคัน จะใช้ทะเบียนปัจจุบันของเครื่องแทน
function getTripPlate(t) {
  const own = t && t.plate != null ? String(t.plate).trim() : '';
  return own || String(getTripProfile().plate || '').trim();
}

function getNowHHMM() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

// รูปแบบวันที่สำหรับ input ฟอร์ม — ใช้ ค.ศ. DD/MM/YYYY ให้ตรงกับ format ที่ normalizeTripsArrayInPlace จัดเก็บ
function getTodayInputDate() {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${d.getFullYear()}`;
}

function extractLastSixDocNo(raw) {
  const str = String(raw ?? '').trim();
  const digits = str.replace(/\D/g, '');
  return digits.length >= 6 ? digits.slice(-6) : digits;
}

function getNextTripNoForDate(dateStr) {
  const key = getUnifiedDateSortKey(dateStr);
  const list = normalizeTripsArrayInPlace() || [];
  const sameDay = list.filter(t => t && getUnifiedDateSortKey(t.date) === key);
  if (!sameDay.length) return 1;
  return sameDay.reduce((mx, t) => Math.max(mx, parseInt(t.tripNo, 10) || 0), 0) + 1;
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

async function optimizeTicketImage(dataUrl, maxDim = 1600) {
  return await new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        let { width, height } = img;
        const scale = Math.min(1, maxDim / Math.max(width, height));
        width = Math.max(1, Math.round(width * scale));
        height = Math.max(1, Math.round(height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      } catch (e) {
        reject(e);
      }
    };
    img.onerror = () => reject(new Error('decode failed'));
    img.src = dataUrl;
  });
}

let pdfjsLibPromise = null;
function ensurePdfJsLoaded() {
  if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  if (pdfjsLibPromise) return pdfjsLibPromise;
  pdfjsLibPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
    s.onload = () => {
      try {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc =
          'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        resolve(window.pdfjsLib);
      } catch (e) {
        reject(e);
      }
    };
    s.onerror = () => reject(new Error('PDF.js Load Failed'));
    document.head.appendChild(s);
  });
  return pdfjsLibPromise;
}

// เก็บ loadingTask ของ pdf.js ที่กำลัง render อยู่ — ให้ cancelOcrScan/timeout
// สั่ง destroy() ได้จริง แทนที่จะปล่อยให้ render ต่อทั้งที่ผลลัพธ์ถูกทิ้ง
let activePdfLoadingTask = null;
function cancelActivePdfRender() {
  if (activePdfLoadingTask) {
    const task = activePdfLoadingTask;
    activePdfLoadingTask = null;
    try { task.destroy(); } catch (e) {}
  }
}

async function pdfFirstPageToImage(dataUrl) {
  const lib = await ensurePdfJsLoaded();
  const b64 = String(dataUrl).split(',')[1] || '';
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const task = lib.getDocument({ data: bytes });
  activePdfLoadingTask = task;
  try {
    const pdf = await task.promise;
    const page = await pdf.getPage(1);
    const viewport = page.getViewport({ scale: 2 });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
    return canvas.toDataURL('image/png');
  } finally {
    if (activePdfLoadingTask === task) activePdfLoadingTask = null;
  }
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
  const dm = clean.match(/(?:วันที่ออกสินค[้าา]|วันที่)?[^0-9\n]{0,12}(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
  if (dm) {
    res.date = `${dm[1].padStart(2, "0")}/${dm[2].padStart(2, "0")}/${dm[3].slice(-2)}`;
  }

  // 2. Ticket No (last 6 digits after เลขที่เอกสาร / No.)
  const docMatch = clean.match(/(?:เลขที่เอกสาร|เลขที่ใบส่งของ|เลขที่ใบส่ง|เลขที่บิล|เลขที่ตั๋ว|เลขที่|Doc(?:ument)?\s*(?:No\.?|#)?|No\.?)[ \t:：#-]{0,12}([A-Za-z]{0,5}-?\d{5,20})/i);
  // กันเบอร์โทร 10 หลัก (0xxxxxxxxx) ที่ติด keyword No./เลขที่ มาหลุดเป็นเลขบิล
  const docDigits = docMatch ? String(docMatch[1]).replace(/\D/g, '') : '';
  const docLooksLikePhone = /^0\d{9}$/.test(docDigits);
  if (docMatch && typeof extractLastSixDocNo === "function" && !docLooksLikePhone) {
    res.ticketNo = extractLastSixDocNo(docMatch[1]);
  }
  if (!/^\d{6}$/.test(res.ticketNo) && typeof extractLastSixDocNo === "function") {
    // mask เบอร์โทร/เลขไมล์ก่อนจับลำดับตัวเลข — กัน S/O, ทะเบียน, โทร, ไมล์ออดอมิเตอร์
    // และเลข พ.ศ. ไหลเข้า ticketNo ตอนไม่มีเลขที่เอกสารชัดเจน
    const masked = clean
      .replace(/(?:เบอร์โทร|โทรศัพท์|โทร\.?|Tel\.?|Phone|Tel\/Fax)[^\d\n]{0,15}\+?\d[\d\s\-()]{6,}\d/gi, ' ')
      .replace(/(?:เลขไมล์|เลขที่ไมล์|ไมล์เริ่ม|ไมล์ถึง|ไมล์กลับ|Odo(?:meter)?)[^\d\n]{0,15}\d[\d,.]*/gi, ' ');
    const seqs = masked.match(/\d{6,}/g) || [];
    const candidate = seqs.find(s => !/^\d{8}$/.test(s) && !/^0\d{9}$/.test(s) && s !== '0105540001175') || "";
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
    /(?:หน่วยงาน|ปลายทาง|สถานที่ส่ง|ส่งที่|หน้างาน)\s*[:：-]?\s*([^\n]+)/i,
    /(?:โครงการ|Project)\s*[:：-]?\s*([^\n]+)/i,
    /(?:นามผู้ซื้อ|Customer\s*Name)\s*[:：-]?\s*([^\n]+)/i,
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
  const qm = clean.match(/(?:จำนวน\s*\(?ลบ\.?ม\.?\)?|ปริมาณ\s*\(?ลบ\.?ม\.?\)?|ปริมาณ\s*\(?m3\)?|Quantity\s*\(?m3\)?|จำนวนคิว|คิว)\s*[:：-]?\s*(\d+(?:\.\d+)?)/i) ||
             clean.match(/(?:ปริมาณ|Quantity)\s*[^0-9\n]{0,15}(\d+(?:\.\d+)?)\s*(?:m3|ลบ\.?ม\.?)/i) ||
             clean.match(/(\d+(?:\.\d+)?)\s*(?:m3|ลบ\.?ม\.?)/i);
  if (qm) {
    res.cubes = qm[1];
  } else {
    const rowQty = clean.match(/\b\d{5,8}\b[^\n]{0,60}\b(\d+(?:\.\d+)?)\b/);
    if (rowQty && parseFloat(rowQty[1]) > 0 && parseFloat(rowQty[1]) <= 30) {
      res.cubes = rowQty[1];
    }
  }

  // 6. One-way distance / ระยะทางขาเดียว (เฉพาะค่าที่ระบุบนบิล)
  const oneWayMatch = clean.match(/(?:ระยะทาง(?:\s*\(ขาเดียว\))?|ระยะทางขาเดียว|One[- ]?way\s*distance)\s*[:：-]?\s*(\d+(?:\.\d+)?)\s*(?:กม\.?|km)?/i);
  if (oneWayMatch) res.oneWayDist = oneWayMatch[1];

  // 7. Leave Time / เวลาที่ออก (HH:MM)
  const tm = clean.match(/(?:เวลาที่ออก|เวลาออก|ออกรถ|เวลา|Time)\s*(?:\(Time\))?\s*[:：-]?\s*(\d{1,2})[:.](\d{2})/i);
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
    date: typeof getTodayInputDate === "function" ? getTodayInputDate() : (typeof getTodayThai === "function" ? getTodayThai() : ""),
    ticketNo: "082016",
    destination: "บ.คอนกรีตมิกซ์ จุดทดสอบ",
    leaveTime: typeof getNowHHMM === "function" ? getNowHHMM() : "",
    cubes: "5"
  };
  const candidates = ["fillScannedFields","fillTripForm","resetScanFields"];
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

// ==========================================
// 13. DATE, SORTING & DATA HYGIENE
// ==========================================

// รวมทุกรูปแบบวันที่ (พ.ศ. 2 หลัก, ค.ศ., dd/mm/yyyy) เป็น key เดียวสำหรับเรียง/เทียบ
function parseUnifiedDate(input) {
  if (!input) return null;
  const raw = String(input).trim();
  if (!raw) return null;

  let d, m, yRaw;
  const m1 = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  const m2 = raw.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);

  if (m1) {
    d = parseInt(m1[1], 10);
    m = parseInt(m1[2], 10);
    yRaw = parseInt(m1[3], 10);
    if (m > 12 && d <= 12) {
      const tmp = d;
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

  let yAd;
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

  const dd = String(d).padStart(2, '0');
  const mm = String(m).padStart(2, '0');
  const yyyy = String(yAd);

  return {
    day: d,
    month: m,
    yearAd: yAd,
    yearBe: yAd + 543,
    adKey: yAd * 10000 + m * 100 + d,
    display: `${dd}/${mm}/${yyyy}`
  };
}

function getUnifiedDateSortKey(input) {
  const info = parseUnifiedDate(input);
  return info ? info.adKey : 99999999;
}

function formatUnifiedDate(input) {
  const info = parseUnifiedDate(input);
  return info ? info.display : String(input || '').trim();
}

// เรียงมาตรฐานเดียวทั้งระบบ: วันที่ (เก่า->ใหม่) -> เลขเที่ยว -> เวลาออก
function sortTripsUnified(arr) {
  if (!Array.isArray(arr)) return [];
  return arr.slice().sort((a, b) => {
    const da = getUnifiedDateSortKey(a && a.date);
    const db = getUnifiedDateSortKey(b && b.date);
    if (da !== db) return da - db;

    const ta = parseInt((a && a.tripNo) || 0, 10) || 0;
    const tb = parseInt((b && b.tripNo) || 0, 10) || 0;
    if (ta !== tb) return ta - tb;

    return String((a && a.leaveTime) || '').localeCompare(String((b && b.leaveTime) || ''));
  });
}

// ปรับรูปแบบวันที่ใน trips ให้เป็น DD/MM/YYYY (ค.ศ.) และเรียงใหม่
function normalizeTripsArrayInPlace() {
  if (!Array.isArray(trips)) return null;
  for (const t of trips) {
    if (t && t.date) t.date = formatUnifiedDate(t.date);
  }
  const sorted = sortTripsUnified(trips);
  trips.length = 0;
  for (const item of sorted) trips.push(item);
  window.trips = trips;
  return trips;
}

// ซ่อม format วันที่ให้เป็น DD/MM/YYYY (ค.ศ.) — ใช้ parseUnifiedDate เป็นแหล่ง heuristic ปีเดียว
// (กัน heuristic ปี 2 หลักสองชุดขัดกัน: โซน 36-59 เคยให้ผลต่างกันระหว่างสองฟังก์ชัน)
function repairDateString(rawDate) {
  if (!rawDate) return '';
  const s = String(rawDate).trim();
  const info = parseUnifiedDate(s);
  return info ? info.display : s;
}

// ทำความสะอาดรายการ: แก้วันที่ -> เรียงวัน/เวลา -> รันเลขเที่ยวต่อวันเฉพาะรายการที่ยังไม่มีเลข
// (เลขเที่ยวเดิมที่ valid จะถูกเก็บไว้ — ไม่ re-sequence ทุกครั้งที่ save กันเลขย้อนหลังเปลี่ยนเงียบๆ)
// (ไม่ตัดรายการที่เลขบิลซ้ำ — ระบบ banner เป็นผู้แจ้งเตือนแทน)
function sanitizeAndSequenceTrips(arr) {
  if (!Array.isArray(arr)) return [];

  const cleaned = arr.filter(Boolean).map(item => {
    const copy = Object.assign({}, item);
    // normalize เป็น DD/MM/YYYY (ค.ศ.) ก่อนจัดกลุ่มวัน — กัน format ผสม (เช่น ISO YYYY-MM-DD)
    // ทำให้วันเดียวกันถูกมองเป็นคนละ dayKey แล้วได้เลขเที่ยวซ้ำกัน
    if (copy.date) copy.date = formatUnifiedDate(repairDateString(copy.date));
    return copy;
  });

  cleaned.sort((a, b) => {
    const ka = getUnifiedDateSortKey(a.date);
    const kb = getUnifiedDateSortKey(b.date);
    if (ka !== kb) return ka - kb;

    const ma = timeToMinutes(a.leaveTime);
    const mb = timeToMinutes(b.leaveTime);
    if (ma !== mb) return ma - mb;

    return (parseInt(a.tripNo || 0, 10) || 0) - (parseInt(b.tripNo || 0, 10) || 0);
  });

  const usedByDay = {};
  const nextByDay = {};
  for (const r of cleaned) {
    const dayKey = String(r.date || '');
    if (!usedByDay[dayKey]) { usedByDay[dayKey] = new Set(); nextByDay[dayKey] = 1; }
    const used = usedByDay[dayKey];
    let n = parseInt(r.tripNo, 10);
    if (!Number.isInteger(n) || n < 1 || used.has(n)) {
      while (used.has(nextByDay[dayKey])) nextByDay[dayKey]++;
      n = nextByDay[dayKey];
    }
    used.add(n);
    nextByDay[dayKey] = Math.max(nextByDay[dayKey], n + 1);
    r.tripNo = String(n);
  }

  return cleaned;
}

function timeToMinutes(tStr) {
  if (!tStr) return 999999;
  const m = String(tStr).trim().match(/^(\d{1,2})[:.](\d{2})$/);
  if (!m) return 999999;
  return (parseInt(m[1], 10) * 60) + parseInt(m[2], 10);
}

// จุดเดียวที่ใช้ก่อน render/save: sanitize + normalize format + sort
function sanitizeTripsInPlace() {
  if (!Array.isArray(trips)) return;
  const fixed = sanitizeAndSequenceTrips(trips);
  trips.length = 0;
  for (const item of fixed) trips.push(item);
  normalizeTripsArrayInPlace();
  window.trips = trips;
}

// ==========================================
// 14. TICKET FORM HELPERS (auto-advance & duplicate guard)
// ==========================================

// เทียบเลขบิลแบบเดียวกับฝั่งสแกน (normalizeTicketKey ใน scan-mode.js):
// ตัดอักขระที่ไม่ใช่ตัวอักษร/ตัวเลขออกก่อนเทียบ — 'AB-123' กับ 'AB123' ถือเป็นเลขเดียวกัน
function findDuplicateTicketTrip(ticketNo, ignoreId = null) {
  const norm = typeof normalizeTicketKey === 'function'
    ? normalizeTicketKey
    : (v => String(v || '').replace(/[^0-9A-Za-z]/g, '').trim().toLowerCase());
  const clean = norm(ticketNo);
  if (!clean || !Array.isArray(trips)) return null;
  return trips.find(t => {
    if (!t) return false;
    if (ignoreId && String(t.id) === String(ignoreId)) return false;
    const existing = norm(t.ticketNo || t.docNo || '');
    return existing && existing === clean;
  }) || null;
}

function validateTicketNoField(inputEl, ignoreId = null) {
  if (!inputEl) return true;
  const dup = findDuplicateTicketTrip(inputEl.value, ignoreId);
  if (dup) {
    inputEl.classList.add('border-rose-500', 'bg-rose-50');
    if (typeof showToast === 'function') {
      showToast(`เลขตั๋ว "${inputEl.value.trim()}" ซ้ำกับเที่ยวที่ ${dup.tripNo || '-'} (${dup.date || ''})`);
    }
    return false;
  }
  inputEl.classList.remove('border-rose-500', 'bg-rose-50');
  return true;
}

const AUTO_ADVANCE_ORDER = [
  'fTicketNo',
  'fOrigin',
  'fDestination',
  'fLeaveTime',
  'fLeaveOdo',
  'fArriveTime',
  'fArriveOdo',
  'fPourStart',
  'fPourEnd',
  'fReturnTime',
  'fReturnOdo',
  'fCubes'
];

function focusNextFieldInOrder(currentId) {
  const idx = AUTO_ADVANCE_ORDER.indexOf(currentId);
  if (idx === -1) return;
  for (let i = idx + 1; i < AUTO_ADVANCE_ORDER.length; i++) {
    const nextEl = document.getElementById(AUTO_ADVANCE_ORDER[i]);
    if (nextEl && !nextEl.disabled && nextEl.offsetParent !== null) {
      nextEl.focus();
      if (typeof nextEl.select === 'function' && nextEl.type !== 'number') {
        try { nextEl.select(); } catch (e) {}
      }
      break;
    }
  }
}

let autoFocusBound = false;
function bindSequentialAutoFocus() {
  if (autoFocusBound) return;
  autoFocusBound = true;

  const ticketEl = document.getElementById('fTicketNo');
  if (ticketEl) {
    ticketEl.addEventListener('input', () => {
      const editIdEl = document.getElementById('editTripId');
      const editId = (editIdEl && editIdEl.value) || null;
      validateTicketNoField(ticketEl, editId);
      const maxLen = parseInt(ticketEl.getAttribute('maxlength') || '6', 10);
      if (ticketEl.value.trim().length >= maxLen) {
        focusNextFieldInOrder('fTicketNo');
      }
    });
    ticketEl.addEventListener('blur', () => {
      const editIdEl = document.getElementById('editTripId');
      const editId = (editIdEl && editIdEl.value) || null;
      validateTicketNoField(ticketEl, editId);
    });
  }

  AUTO_ADVANCE_ORDER.forEach(id => {
    if (id === 'fTicketNo') return;
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('keydown', ev => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        focusNextFieldInOrder(id);
      }
    });
  });
}

// ดักตรวจสอบเลขตั๋วซ้ำก่อน submit ฟอร์มเที่ยววิ่ง (capture phase)
function bindTripFormDuplicateGuard() {
  const tripForm = document.getElementById('tripForm');
  if (!tripForm || tripForm.dataset.dupGuardBound) return;
  tripForm.dataset.dupGuardBound = '1';
  tripForm.addEventListener('submit', ev => {
    const ticketEl = document.getElementById('fTicketNo');
    const editIdEl = document.getElementById('editTripId');
    const editId = (editIdEl && editIdEl.value) || null;
    if (ticketEl && !validateTicketNoField(ticketEl, editId)) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      ticketEl.focus();
    }
  }, true);
}
