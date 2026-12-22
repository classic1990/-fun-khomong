// ===== render — split from app.js (load order matters) =====

// ==========================================
// 8. RENDER LOGIC
// ==========================================

// ค้นหาแบบ Google: ทุกคำในคำค้นต้องปรากฏในข้อมูล (ไม่สนลำดับคำ/ช่องไหน)
function tripMatchesQuery(t, q) {
  const tokens = q.split(/\s+/).filter(Boolean);
  if (!tokens.length) return true;
  const haystack = [t.date, t.tripNo, t.ticketNo, t.origin, t.destination, t.remark, getTripPlate(t)]
    .map(v => String(v ?? '').toLowerCase()).join(' ');
  return tokens.every(tok => haystack.includes(tok));
}

// ==========================================
// GOOGLE-LIKE SEARCH SUGGESTIONS (ชื่อหน่วยงาน/โปรเจค)
// ==========================================
function onSearchInput() {
  updateSearchSuggestions();
  queueRenderTrips();
}

function hideSearchSuggestions() {
  const box = document.getElementById('searchSuggest');
  if (box) box.classList.add('hidden');
}

function updateSearchSuggestions() {
  const input = document.getElementById('searchTrips');
  const box = document.getElementById('searchSuggest');
  if (!input || !box) return;
  const q = input.value.trim().toLowerCase();
  if (q.length < 2) { box.classList.add('hidden'); box.innerHTML = ''; return; }

  // รวบรวมชื่อหน่วยงานที่ match + นับจำนวนเที่ยว
  const stats = new Map();
  trips.forEach(t => {
    const name = String(t.destination || '').trim();
    if (!name) return;
    const low = name.toLowerCase();
    if (!low.includes(q)) return;
    const cur = stats.get(name) || { count: 0, low };
    cur.count += 1;
    stats.set(name, cur);
  });
  if (!stats.size) { box.classList.add('hidden'); box.innerHTML = ''; return; }

  const items = Array.from(stats.entries())
    .sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0], 'th'))
    .slice(0, 8);

  box.innerHTML = items.map(([name, s], i) => `
    <button type="button" data-i="${i}" class="fk-suggest-item w-full text-left px-3.5 py-2.5 hover:bg-blue-50 active:bg-blue-100 transition-colors flex items-center justify-between gap-2 border-b border-slate-100 last:border-0">
      <span class="text-xs font-bold text-slate-800 truncate">${esc(name)}</span>
      <span class="text-[10px] font-bold text-slate-400 shrink-0">${s.count} เที่ยว</span>
    </button>`).join('');

  box.querySelectorAll('.fk-suggest-item').forEach(btn => {
    btn.addEventListener('mousedown', (e) => {
      e.preventDefault(); // กัน input blur ก่อน click
      const name = items[Number(btn.dataset.i)][0];
      input.value = name;
      hideSearchSuggestions();
      queueRenderTrips();
      input.focus();
    });
  });
  box.classList.remove('hidden');
}

const THAI_MONTH_NAMES = ['', 'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];

function tripMonthKey(t) {
  const info = parseUnifiedDate(t && t.date);
  return info ? `${info.yearAd}-${info.month}` : '';
}

// เติมตัวเลือกเดือนจากข้อมูลจริง (เรียงใหม่->เก่า) เรียกซ้ำได้ ไม่รีเฟรช select ที่กำลังใช้งาน
let lastMonthOptionsSig = '';
function updateMonthFilterOptions() {
  const sel = document.getElementById('filterMonth');
  if (!sel) return;
  const keys = new Set();
  trips.forEach(t => {
    const k = tripMonthKey(t);
    if (k) keys.add(k);
  });
  const sorted = Array.from(keys).sort().reverse();
  // ปักหมุดเดือนปัจจุบันให้อยู่บนสุดเสมอ (ถึงไม่มีข้อมูลในเดือนนี้ก็ยังแสดงให้เลือกได้)
  const nowKey = tripMonthKey({ date: getTodayInputDate() });
  const pinned = sorted.filter(k => k !== nowKey);
  if (nowKey) pinned.unshift(nowKey);
  // จำค่าที่ผู้ใช้เลือกไว้ — ครั้งแรกที่เปิดเว็บ (ยังไม่เคยเลือก) ให้ใช้เดือนล่าสุดที่มีข้อมูล
  const savedMonth = localStorage.getItem(KEY_FILTER_MONTH);
  let current = savedMonth || sel.value || 'ALL';
  if (!savedMonth) {
    current = sorted[0] || nowKey || 'ALL';
  }
  const sig = pinned.join(',') + '|' + current;
  if (sig === lastMonthOptionsSig) return;
  lastMonthOptionsSig = sig;

  let html = '<option value="ALL">ทุกเดือน</option>';
  pinned.forEach(k => {
    const parts = k.split('-').map(Number);
    const isNow = k === nowKey;
    const label = `${THAI_MONTH_NAMES[parts[1]] || parts[1]} ${parts[0] + 543}${isNow ? ' (เดือนนี้)' : ''}`;
    html += `<option value="${k}">${label}</option>`;
  });
  // คงเดือนที่เลือกไว้แม้ไม่มีข้อมูลแล้ว เพื่อไม่ให้ตัวเลือกหายกลางคัน
  if (current !== 'ALL' && !pinned.includes(current)) {
    const parts = current.split('-').map(Number);
    const label = `${THAI_MONTH_NAMES[parts[1]] || parts[1] || '?'} ${(parts[0] || 0) + 543}`;
    html += `<option value="${current}">${label}</option>`;
  }
  sel.innerHTML = html;
  sel.value = current;
}

function getFilteredTrips() {
  const filter = (document.getElementById('filterDate') || {}).value || 'ALL';
  const monthFilter = (document.getElementById('filterMonth') || {}).value || 'ALL';
  const vehicleFilter = (document.getElementById('filterVehicle') || {}).value || 'ALL';
  const q = ((document.getElementById('searchTrips') || {}).value || '').trim().toLowerCase();
  let list = trips;
  if (filter === 'TODAY') {
    const todayKey = getUnifiedDateSortKey(getTodayInputDate());
    list = trips.filter(t => getUnifiedDateSortKey(t.date) === todayKey);
  }
  if (monthFilter !== 'ALL') {
    list = list.filter(t => tripMonthKey(t) === monthFilter);
  }
  if (vehicleFilter !== 'ALL') {
    list = list.filter(t => getTripPlate(t) === vehicleFilter);
  }
  if (q) list = list.filter(t => tripMatchesQuery(t, q));
  return sortTripsUnified(list);
}

// เติมตัวเลือกรถใน fleet + ทะเบียนที่มีในข้อมูล (เรียงจากน้อยไปมาก)
let lastVehicleOptionsSig = '';
function updateVehicleFilterOptions() {
  const sel = document.getElementById('filterVehicle');
  if (!sel) return;
  const plates = new Set();
  trips.forEach(t => {
    const p = getTripPlate(t);
    if (p) plates.add(p);
  });
  try {
    loadFleet().forEach(t => {
      const p = t && String(t.plate || '').trim();
      if (p) plates.add(p);
    });
  } catch (e) {}
  const sorted = Array.from(plates).sort((a, b) => a.localeCompare(b, 'th'));

  const saved = localStorage.getItem(KEY_FILTER_VEHICLE);
  let current = saved || sel.value || 'ALL';
  if (current !== 'ALL' && !sorted.includes(current)) current = 'ALL';
  const sig = sorted.join('|') + '>' + current;
  if (sig === lastVehicleOptionsSig) return;
  lastVehicleOptionsSig = sig;

  sel.innerHTML = '<option value="ALL">ทุกคัน</option>'
    + sorted.map(p => `<option value="${esc(p)}">🚛 ${esc(p)}</option>`).join('');
  sel.value = current;
}

// ==========================================
// TABLE COLUMN SORTING — คลิกหัวตารางเพื่อเรียง (วน asc → desc → คืนค่าเริ่มต้น)
// ==========================================
const KEY_TABLE_SORT = 'mixer_table_sort_v1';
let tableSort = { key: 'default', dir: 1 };
try {
  const savedSort = JSON.parse(localStorage.getItem(KEY_TABLE_SORT) || 'null');
  if (savedSort && typeof savedSort.key === 'string') tableSort = savedSort;
} catch (e) {}

const TABLE_SORT_KEYS = new Set([
  'date', 'tripNo', 'origin', 'destination', 'ticketNo',
  'leaveTime', 'leaveOdo', 'arriveTime', 'arriveOdo',
  'loadedDist', 'pourStart', 'pourEnd', 'returnTime', 'returnOdo', 'cubes'
]);

function tableSortValue(t, key) {
  if (!t) return '';
  switch (key) {
    case 'date': return getUnifiedDateSortKey(t.date);
    case 'tripNo': return parseInt(t.tripNo, 10) || 0;
    case 'leaveTime': case 'arriveTime': case 'pourStart': case 'pourEnd': case 'returnTime':
      return timeToMinutes(t[key]);
    case 'leaveOdo': case 'arriveOdo': case 'returnOdo': case 'loadedDist': case 'cubes': {
      const n = toSafeNum(t[key]);
      return n === null ? -Infinity : n;
    }
    case 'ticketNo': return String(t.ticketNo || '').toLowerCase();
    default: return String(t[key] || '').toLowerCase();
  }
}

function applyTableSort(list) {
  if (!Array.isArray(list)) return [];
  if (!tableSort.key || tableSort.key === 'default' || !TABLE_SORT_KEYS.has(tableSort.key)) {
    return sortTripsUnified(list);
  }
  const dir = tableSort.dir === -1 ? -1 : 1;
  const key = tableSort.key;
  return list.slice().sort((a, b) => {
    const va = tableSortValue(a, key);
    const vb = tableSortValue(b, key);
    // ค่าว่าง (-Infinity) ให้ไปอยู่ท้ายเสมอ ไม่ว่า asc หรือ desc
    if (va === -Infinity && vb === -Infinity) return 0;
    if (va === -Infinity) return 1;
    if (vb === -Infinity) return -1;
    if (va !== vb) return (va < vb ? -1 : 1) * dir;
    // tie-break ด้วยลำดับมาตรฐานเดิม (วัน → เที่ยว → เวลาออก)
    const ka = getUnifiedDateSortKey(a && a.date);
    const kb = getUnifiedDateSortKey(b && b.date);
    if (ka !== kb) return ka - kb;
    const ta = parseInt((a && a.tripNo) || 0, 10) || 0;
    const tb = parseInt((b && b.tripNo) || 0, 10) || 0;
    if (ta !== tb) return ta - tb;
    return String((a && a.leaveTime) || '').localeCompare(String((b && b.leaveTime) || ''));
  });
}

function updateSortIndicators() {
  document.querySelectorAll('.sheet-table th[data-sort]').forEach(th => {
    const arrow = th.querySelector('.fk-sort-arrow');
    if (!arrow) return;
    const active = tableSort.key === th.dataset.sort;
    th.classList.toggle('fk-th-sort--active', active);
    arrow.textContent = active ? (tableSort.dir === -1 ? '▼' : '▲') : '';
  });
}

function cycleTableSort(key) {
  if (!TABLE_SORT_KEYS.has(key)) return;
  if (tableSort.key !== key) {
    tableSort = { key, dir: 1 };
  } else if (tableSort.dir === 1) {
    tableSort = { key, dir: -1 };
  } else {
    tableSort = { key: 'default', dir: 1 };
  }
  try { localStorage.setItem(KEY_TABLE_SORT, JSON.stringify(tableSort)); } catch (e) {}
  renderTrips();
}

// bind ครั้งเดียว — click ที่หัวคอลัมน์ที่มี data-sort
document.addEventListener('click', (ev) => {
  const th = ev.target && ev.target.closest ? ev.target.closest('.sheet-table th[data-sort]') : null;
  if (th) cycleTableSort(th.dataset.sort);
});

function renderTrips() {
  try {
    sanitizeTripsInPlace();
    renderTripsView();
    setTimeout(refreshDuplicateTicketUI, 30);
  } catch (err) {
    console.error('renderTrips error:', err);
    showRenderFallback(err);
  }
}

// debounce การ render จากช่องค้นหา — กัน render ทุก keystroke หนักเครื่อง
let renderDebounceTimer = null;
function queueRenderTrips() {
  clearTimeout(renderDebounceTimer);
  renderDebounceTimer = setTimeout(() => {
    renderDebounceTimer = null;
    renderTrips();
  }, 250);
}

// โหลด XLSX เฉพาะตอนจำเป็น (export/import Excel) — ไม่ block first paint
let xlsxLoadPromise = null;
function ensureXLSXLoaded() {
  if (typeof XLSX !== 'undefined') return Promise.resolve(window.XLSX);
  if (!xlsxLoadPromise) {
    xlsxLoadPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
      s.onload = () => resolve(window.XLSX);
      s.onerror = () => {
        xlsxLoadPromise = null;
        reject(new Error('โหลดไลบรารี Excel ไม่สำเร็จ'));
      };
      document.head.appendChild(s);
    });
  }
  return xlsxLoadPromise;
}

// signature ของสถานะที่กระทบ DOM — ถ้าซ้ำกับรอบก่อนให้ข้ามการเขียน HTML ทั้งก้อน
// (renderTrips ถูกเรียกจากหลายจุด: init, RTDB apply, autosave, modal close ฯลฯ)
let lastRenderSig = null;

function renderTripsView() {
  // จำค่าตัวกรองวันที่/เดือนที่ผู้ใช้เลือกไว้ข้ามการรีเฟรช
  // คืนค่า saved เฉพาะครั้งแรกที่ render — หลังจากนั้นใช้ค่าที่ user เลือกล่าสุดเสมอ
  // (ต้องทำก่อน getFilteredTrips ไม่งั้นรอบแรกจะกรองด้วยค่า default แทนค่าที่เคยบันทึก)
  const dateSel = document.getElementById('filterDate');
  if (dateSel) {
    if (!dateFilterRestored) {
      const savedDate = localStorage.getItem(KEY_FILTER_DATE);
      if (savedDate) dateSel.value = savedDate;
      dateFilterRestored = true;
    }
    localStorage.setItem(KEY_FILTER_DATE, dateSel.value || 'ALL');
  }
  updateProjectAutocomplete();
  updateMonthFilterOptions();
  updateVehicleFilterOptions();
  const monthSel = document.getElementById('filterMonth');
  if (monthSel) {
    localStorage.setItem(KEY_FILTER_MONTH, monthSel.value || 'ALL');
  }
  const vehicleSel = document.getElementById('filterVehicle');
  if (vehicleSel) {
    localStorage.setItem(KEY_FILTER_VEHICLE, vehicleSel.value || 'ALL');
  }

  const filter = (document.getElementById('filterDate') || {}).value || 'ALL';
  const monthFilter = (document.getElementById('filterMonth') || {}).value || 'ALL';
  const vehicleFilter = (document.getElementById('filterVehicle') || {}).value || 'ALL';
  const q = ((document.getElementById('searchTrips') || {}).value || '').trim().toLowerCase();
  const isOwner = currentRole === 'owner';
  const today = formatUnifiedDate(getTodayInputDate());
  const list = applyTableSort(getFilteredTrips());

  const sigPayload = list.map(t => {
    const c = Object.assign({}, t);
    delete c.__odoAuto; // marker ภายใน ไม่กระทบการแสดงผล
    return c;
  });
  const renderSig = JSON.stringify([filter, monthFilter, vehicleFilter, q, isOwner, viewMode, tableSort.key, tableSort.dir, sigPayload]);
  if (renderSig === lastRenderSig) {
    updateStickyHeaderOffsets();
    return;
  }
  lastRenderSig = renderSig;

  updateSortIndicators();

  // Stats calculation
  let cubesSum = 0, distSum = 0, pending = 0;
  trips.forEach(t => { if (!t.synced) pending++; });
  list.forEach(t => {
    cubesSum += parseFloat(t.cubes) || 0;
    distSum += parseFloat(t.loadedDist) || 0;
  });

  tweenStatNumber(document.getElementById('statTrips'), list.length);
  tweenStatNumber(document.getElementById('statCubes'), Number.isInteger(cubesSum) ? cubesSum : cubesSum.toFixed(2));
  tweenStatNumber(document.getElementById('statDist'), fmtDashboardNum(distSum));
  tweenStatNumber(document.getElementById('pendingCount'), pending);

  renderJobsiteDashboard(list, filter, today);

  const tbody = document.getElementById('tripTableBody');
  const cardsContainer = document.getElementById('cardsView');

  if (list.length === 0) {
    tbody.innerHTML = `<tr class="fk-emptyrow"><td colspan="16" class="py-12 text-center text-slate-400 font-semibold"><div class="flex flex-col items-center justify-center gap-2"><svg class="w-12 h-12 text-slate-300" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg><span>ยังไม่มีรายการเที่ยววิ่งในระบบ</span></div></td></tr>`;
    cardsContainer.innerHTML = `<div class="bg-white rounded-3xl p-10 text-center text-slate-400 text-xs font-semibold border border-slate-200 flex flex-col items-center justify-center gap-3"><div class="w-14 h-14 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center shadow-inner"><svg class="w-7 h-7" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M8 17a2 2 0 100 4 2 2 0 000-4zm10 0a2 2 0 100 4 2 2 0 000-4zM3 7h11v10H3V7zm11 3h4l3 3v4h-7v-7z"/></svg></div><div class="text-sm font-bold text-slate-700">ยังไม่มีรายการเที่ยววิ่ง</div><p class="text-slate-400 font-normal">เริ่มต้นบันทึกเที่ยววิ่งแรกของคุณได้ด้วยปุ่ม "เพิ่มเที่ยววิ่งใหม่" หรือ "สแกนรูปบิล"</p></div>`;
    updateStickyHeaderOffsets();
    return;
  }

  // Group by date for stats
  const dayStats = {};
  list.forEach(t => {
    const key = (t.date || 'ไม่ระบุ').trim();
    if (!dayStats[key]) dayStats[key] = { count: 0, cubes: 0, dist: 0 };
    dayStats[key].count++;
    dayStats[key].cubes += parseFloat(t.cubes) || 0;
    dayStats[key].dist += parseFloat(t.loadedDist) || 0;
  });

  renderTableView(list, dayStats, isOwner);
  renderCardsView(list, dayStats, isOwner);
}

const JOBSITE_DONUT_COLORS = [
  '#6ed53b', '#18b1a7', '#89e150', '#f59e0b', '#6366f1', '#758b64',
  '#5ac332', '#26d1c2', '#4f46e5', '#eab308', '#1b9f89', '#566947'
];

function fmtDashboardNum(n) {
  const num = Number(n) || 0;
  return Number.isInteger(num) ? String(num) : num.toFixed(2).replace(/\.00$/, '');
}

// Count-up animation สำหรับตัวเลขสถิติ — tween จากค่าเดิมไปค่าใหม่
function tweenStatNumber(el, target) {
  if (!el) return;
  const targetStr = String(target);
  const targetNum = parseFloat(targetStr.replace(/,/g, '')) || 0;
  const decimals = targetStr.includes('.') ? (targetStr.split('.')[1] || '').length : 0;
  const prevNum = parseFloat(String(el.dataset.statVal ?? el.textContent).replace(/,/g, '')) || 0;
  el.dataset.statVal = targetNum;
  if (prevNum === targetNum) { el.textContent = targetStr; return; }
  if (el._statRaf) cancelAnimationFrame(el._statRaf);
  const t0 = performance.now();
  const dur = 420;
  const fmt = n => decimals ? n.toFixed(decimals) : String(Math.round(n));
  const step = now => {
    const p = Math.min((now - t0) / dur, 1);
    const e = 1 - Math.pow(1 - p, 3);
    el.textContent = fmt(prevNum + (targetNum - prevNum) * e);
    if (p < 1) el._statRaf = requestAnimationFrame(step);
    else el.textContent = targetStr;
  };
  el._statRaf = requestAnimationFrame(step);
}

function jobsiteDonutSVG(arcs) {
  const R = 43, SW = 12, CX = 50, CY = 50;
  const C = 2 * Math.PI * R;
  const CAP = SW / 2;
  const VIS_GAP = 9;
  const BOUNDARY = VIS_GAP + 2 * CAP;

  let acc = 0;
  const segs = (arcs || []).map(a => {
    const frac = Math.min(Math.max((a.pct || 0) / 100, 0), 1);
    const arcLen = frac * C;
    const pad = Math.min(BOUNDARY / 2, arcLen * 0.45);
    const dashLen = arcLen - 2 * pad;
    const startUnits = acc * C + pad;
    acc += frac;
    if (dashLen <= 2) return '';
    const gapLen = C - dashLen;
    const offset = ((C - (startUnits % C)) % C).toFixed(2);
    return `<circle cx="${CX}" cy="${CY}" r="${R}" fill="none" stroke="${a.color}" stroke-width="${SW}" stroke-linecap="round" stroke-dasharray="${dashLen.toFixed(2)} ${gapLen.toFixed(2)}" stroke-dashoffset="${offset}"/>`;
  }).join('');

  return `<svg viewBox="0 0 100 100" class="w-full h-full -rotate-90" aria-hidden="true">`
    + `<circle cx="${CX}" cy="${CY}" r="${R}" fill="none" stroke="#e8f0e2" stroke-width="${SW}" class="donut-track"/>`
    + segs + `</svg>`;
}

function renderJobsiteDashboard(list, filter, today) {
  const donut = document.getElementById('jobsiteDonut');
  const legend = document.getElementById('jobsiteLegend');
  const totalEl = document.getElementById('jobsiteDonutTotal');
  const unitEl = document.getElementById('jobsiteDonutUnit');
  const scopeEl = document.getElementById('jobsiteDashboardScope');
  if (!donut || !legend || !totalEl || !unitEl) return;

  const rows = Array.isArray(list) ? list : [];
  const grouped = {};
  rows.forEach(t => {
    const name = (sanitizeThaiText(t && t.destination || '') || 'ไม่ระบุ').trim();
    if (!grouped[name]) grouped[name] = { name, trips: 0, cubes: 0 };
    grouped[name].trips += 1;
    grouped[name].cubes += parseFloat(t && t.cubes) || 0;
  });

  const entries = Object.values(grouped).sort((a, b) =>
    (b.cubes - a.cubes) || (b.trips - a.trips) || a.name.localeCompare(b.name, 'th')
  );
  const totalCubes = entries.reduce((sum, item) => sum + item.cubes, 0);
  const totalTrips = rows.length;
  const useCubes = totalCubes > 0;
  const totalMetric = useCubes ? totalCubes : totalTrips;

  if (scopeEl) {
    scopeEl.textContent = filter === 'TODAY'
      ? `วันที่ ${today || getTodayThai()} • แสดง ${totalTrips} เที่ยว`
      : `ทั้งหมด ${trips.length} เที่ยวในระบบ • แสดง ${totalTrips} เที่ยว`;
  }

  if (!entries.length || totalMetric <= 0) {
    donut.innerHTML = jobsiteDonutSVG([]);
    tweenStatNumber(totalEl, '0');
    unitEl.textContent = useCubes ? 'คิว' : 'เที่ยว';
    legend.innerHTML = '<div class="rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center text-xs font-semibold text-slate-400">ยังไม่มีข้อมูลหน่วยงานสำหรับแสดงกราฟ</div>';
    return;
  }

  const maxSlices = 6;
  let slices = entries.slice(0, maxSlices - 1);
  const rest = entries.slice(maxSlices - 1);
  if (rest.length) {
    slices = slices.concat([{
      name: `อื่นๆ (${rest.length} หน่วยงาน)`,
      trips: rest.reduce((sum, item) => sum + item.trips, 0),
      cubes: rest.reduce((sum, item) => sum + item.cubes, 0),
      isOther: true
    }]);
  }

  const arcs = slices.map((item, index) => {
    const value = useCubes ? item.cubes : item.trips;
    return {
      pct: totalMetric > 0 ? (value / totalMetric) * 100 : 0,
      color: JOBSITE_DONUT_COLORS[index % JOBSITE_DONUT_COLORS.length]
    };
  });

  donut.innerHTML = jobsiteDonutSVG(arcs);
  tweenStatNumber(totalEl, fmtDashboardNum(totalMetric));
  unitEl.textContent = useCubes ? 'คิว' : 'เที่ยว';

  legend.innerHTML = slices.map((item, index) => {
    const value = useCubes ? item.cubes : item.trips;
    const pct = totalMetric > 0 ? Math.round((value / totalMetric) * 1000) / 10 : 0;
    const color = JOBSITE_DONUT_COLORS[index % JOBSITE_DONUT_COLORS.length];
    return `
      <div class="flex items-center gap-2.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 px-3 py-2" title="${esc(item.name)}">
        <span class="w-3 h-3 rounded-full shrink-0 shadow-sm" style="background:${color}"></span>
        <div class="min-w-0 flex-1">
          <div class="flex items-center justify-between gap-2">
            <span class="truncate text-xs font-bold text-slate-800">${esc(item.name)}</span>
            <span class="font-mono-num text-xs font-black text-slate-900 shrink-0">${pct}%</span>
          </div>
          <div class="text-[11px] text-slate-500 font-medium">${item.trips} เที่ยว • ${fmtDashboardNum(item.cubes)} คิว</div>
        </div>
      </div>`;
  }).join('');
}

function renderTableView(list, dayStats, isOwner) {
  const tbody = document.getElementById('tripTableBody');
  let html = '';
  let lastDate = null;

  list.forEach(t => {
    const dKey = (t.date || 'ไม่ระบุ').trim();
    if (dKey !== lastDate) {
      lastDate = dKey;
      const st = dayStats[dKey];
      html += `<tr class="fk-dayrow">
        <td colspan="16" class="px-3.5 py-2 text-left text-xs font-bold text-slate-800">
          📅 วันที่ <span class="font-mono-num text-blue-900">${esc(dKey)}</span>
          <span class="ml-2 inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] bg-teal-700 text-white font-bold shadow-sm">${st.count} เที่ยว</span>
          <span class="ml-1.5 inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] bg-rose-100 text-rose-800 border border-rose-300 font-bold">รวม ${Number.isInteger(st.cubes) ? st.cubes : st.cubes.toFixed(2)} คิว</span>
          <span class="ml-1.5 inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] bg-teal-100 text-teal-800 border border-teal-300 font-bold">รวม ${st.dist.toFixed(1)} กม.</span>
        </td>
      </tr>`;
    }

    const syncBadge = t.synced === true
      ? '<span class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300" title="ส่งเข้า Google Sheet แล้ว">Sheet ✓</span>'
      : '<span class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300" title="ยังไม่ได้ยืนยันการส่ง Google Sheet">ค้างส่ง</span>';
    const remarkCell = `<div class="min-w-[170px] space-y-1">
      <div class="flex items-center gap-1.5">
        <input type="text" value="${esc(t.remark || '')}" onchange="updateTripRemark('${jsId(t.id)}', this.value)" placeholder="" class="w-full bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-1 text-xs font-medium focus:bg-white focus:border-blue-600 focus:outline-none" ${isOwner ? '' : 'disabled'} />
        ${isOwner ? `<button onclick="openTripModal('${jsId(t.id)}')" class="text-slate-500 hover:text-blue-600 p-1 text-xs font-bold shrink-0" title="แก้ไข">✏️</button><button onclick="deleteTrip('${jsId(t.id)}')" class="text-rose-500 hover:text-rose-700 p-1 text-xs font-bold shrink-0" title="ลบ">🗑️</button>` : ''}
      </div>
      <div class="flex items-center gap-1.5 flex-wrap">${syncBadge}${isTripComplete(t)
        ? '<span class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300" title="ข้อมูลครบถ้วน: ปลายทาง/เลขบิล/เวลา/ไมล์/คิว">ครบ ✓</span>'
        : '<span class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-300" title="ข้อมูลยังไม่ครบ — ดูปุ่มขั้นตอนถัดไปในมุมมองการ์ด">ยังไม่ครบ</span>'}<span class="text-[10px] text-slate-400 font-medium">สถานะ Sheet</span></div>
    </div>`;

    html += `<tr class="hover:bg-slate-50/80 transition-colors">
      <td class="px-3 py-2.5 font-mono-num">${esc(t.date)}</td>
      <td class="px-2.5 py-2.5 font-mono-num font-bold text-green-800 bg-green-50/60 rounded-lg">${esc(t.tripNo)}${(() => { const pl = getTripPlate(t); return pl ? `<div class="text-[9px] font-bold text-slate-400 tracking-wide">🚛 ${esc(pl)}</div>` : ''; })()}</td>
      <td class="px-3 py-2.5 font-semibold text-slate-800">${esc(t.origin)}</td>
      <td class="px-3.5 py-2.5 text-left font-semibold whitespace-normal min-w-[160px] text-slate-700">${esc(sanitizeThaiText(t.destination) || '-')}</td>
      <td class="px-3 py-2.5"><span class="inline-block font-mono-num font-bold text-indigo-800 bg-indigo-50 border border-indigo-200 rounded-lg px-2 py-0.5">${esc(t.ticketNo || '-')}</span></td>
      <td class="px-2.5 py-2.5 font-mono-num bg-sky-50/40 font-bold text-sky-900 ${isOwner ? 'cursor-pointer hover:bg-sky-100' : ''}" ${isOwner ? `onclick="quickStamp('${jsId(t.id)}', 'leaveTime')"` : ''} title="คลิกเพื่อลงเวลาออก">${esc(t.leaveTime || '-')}</td>
      <td class="px-2.5 py-2.5 font-mono-num bg-sky-50/40">${esc(t.leaveOdo || '-')}</td>
      <td class="px-2.5 py-2.5 font-mono-num bg-amber-50/40 font-bold text-amber-900 ${isOwner ? 'cursor-pointer hover:bg-amber-100' : ''}" ${isOwner ? `onclick="quickStamp('${jsId(t.id)}', 'arriveTime')"` : ''} title="คลิกเพื่อลงเวลาถึงหน้างาน">${esc(t.arriveTime || '-')}</td>
      <td class="px-2.5 py-2.5 font-mono-num bg-amber-50/40">${esc(t.arriveOdo || '-')}</td>
      <td class="px-3 py-2.5 font-mono-num font-bold text-teal-700">${esc(t.loadedDist || '-')}</td>
      <td class="px-2.5 py-2.5 font-mono-num bg-orange-50/40 ${isOwner ? 'cursor-pointer hover:bg-orange-100' : ''}" ${isOwner ? `onclick="quickStamp('${jsId(t.id)}', 'pourStart')"` : ''} title="คลิกเพื่อลงเวลาเริ่มหมุน">${esc(t.pourStart || '-')}</td>
      <td class="px-2.5 py-2.5 font-mono-num bg-orange-50/40 ${isOwner ? 'cursor-pointer hover:bg-orange-100' : ''}" ${isOwner ? `onclick="quickStamp('${jsId(t.id)}', 'pourEnd')"` : ''} title="คลิกเพื่อลงเวลาหมุนเสร็จ">${esc(t.pourEnd || '-')}</td>
      <td class="px-2.5 py-2.5 font-mono-num bg-emerald-50/40 font-bold text-emerald-900 ${isOwner ? 'cursor-pointer hover:bg-emerald-100' : ''}" ${isOwner ? `onclick="quickStamp('${jsId(t.id)}', 'returnTime')"` : ''} title="คลิกเพื่อลงเวลากลับถึงแพล้นท์">${esc(t.returnTime || '-')}</td>
      <td class="px-2.5 py-2.5 font-mono-num bg-emerald-50/40">${esc(t.returnOdo || '-')}</td>
      <td class="px-3 py-2.5 font-mono-num font-extrabold text-rose-600 text-[13px]">${esc(t.cubes || '-')}</td>
      <td class="px-3.5 py-2.5">${remarkCell}</td>
    </tr>`;
  });
  tbody.innerHTML = html;
  updateStickyHeaderOffsets();
}

// Header มี 2 แถว (กลุ่มคอลัมน์ + หัวย่อย) — คำนวณ top ของแถวล่างให้ติดกันพอดี
function updateStickyHeaderOffsets() {
  const table = document.querySelector('.sheet-table');
  if (!table) return;
  const rows = table.querySelectorAll('thead tr');
  if (rows.length < 2) return;
  const firstH = rows[0].getBoundingClientRect().height;
  if (firstH <= 0) return;
  rows[0].querySelectorAll('th').forEach(th => { th.style.top = '0px'; });
  rows[1].querySelectorAll('th').forEach(th => { th.style.top = firstH + 'px'; });
}
window.addEventListener('resize', updateStickyHeaderOffsets);

function renderCardsView(list, dayStats, isOwner) {
  const container = document.getElementById('cardsView');
  let html = '';
  let lastDate = null;

  list.forEach(t => {
    const dKey = (t.date || 'ไม่ระบุ').trim();
    if (dKey !== lastDate) {
      lastDate = dKey;
      const st = dayStats[dKey];
      html += `<div class="bg-slate-900 text-white px-4 py-2.5 rounded-2xl flex items-center justify-between text-xs font-bold shadow-xs mt-2">
        <span>📅 วันที่ ${esc(dKey)}</span>
        <div class="flex items-center gap-1.5">
          <span class="bg-teal-700 px-2.5 py-0.5 rounded-full">${st.count} เที่ยว</span>
          <span class="bg-rose-500 text-white px-2.5 py-0.5 rounded-full">${Number.isInteger(st.cubes) ? st.cubes : st.cubes.toFixed(2)} คิว</span>
          <span class="bg-teal-600 text-white px-2.5 py-0.5 rounded-full">${st.dist.toFixed(1)} กม.</span>
        </div>
      </div>`;
    }

    const next = getNextStep(t) || (!isTripComplete(t) ? { field: 'arriveTime', label: 'ตรวจข้อมูล/ไมล์', cls: 'bg-amber-600 text-white' } : null);
    const actions = isOwner ? `
      <div class="flex items-center gap-2 pt-2 border-t border-slate-100">
        ${next ? `<button onclick="quickStamp('${jsId(t.id)}','${next.field}')" class="flex-1 ${next.cls} py-2.5 rounded-xl font-bold text-xs shadow-sm transition-all">${next.label}</button>` : '<div class="flex-1 text-center text-xs font-bold text-emerald-700 bg-emerald-50 py-2 rounded-xl">✓ ครบขั้นตอน</div>'}
        <button onclick="syncSingle('${jsId(t.id)}')" class="px-3.5 py-2.5 rounded-xl text-xs font-bold shadow-sm transition-all ${t.synced ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-900 text-white'}">${t.synced ? '✓ ส่งแล้ว' : 'ส่ง Sheet'}</button>
        <button onclick="openTripModal('${jsId(t.id)}')" class="bg-slate-100 hover:bg-slate-200 text-slate-800 px-3 py-2.5 rounded-xl text-xs font-bold transition-all">แก้</button>
        <button onclick="deleteTrip('${jsId(t.id)}')" class="bg-rose-50 hover:bg-rose-100 text-rose-700 px-3 py-2.5 rounded-xl text-xs font-bold transition-all">ลบ</button>
      </div>` : '';

    html += `<div class="trip-card bg-white rounded-3xl border border-slate-200/90 p-4 shadow-xs space-y-3 text-xs" data-trip-id="${jsId(t.id)}">
      <div class="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
        <div>
          <div class="flex items-center gap-2">
            <span class="bg-teal-700 text-white text-xs font-bold px-2.5 py-0.5 rounded-lg shadow-sm">เที่ยวที่ ${esc(t.tripNo)}</span>
            <span class="font-semibold text-slate-600">แพล้นท์: ${esc(t.origin || '-')}</span>
            ${(() => { const pl = getTripPlate(t); return pl ? `<span class="text-[10px] font-bold bg-slate-100 border border-slate-300 text-slate-600 px-1.5 py-0.5 rounded-md">🚛 ${esc(pl)}</span>` : ''; })()}
            ${t.ticketNo ? `<span class="font-mono-num text-[11px] bg-indigo-50 border border-indigo-200 text-indigo-800 px-2 py-0.5 rounded-md font-bold">บิล #${esc(t.ticketNo)}</span>` : ''}
          </div>
          <div class="font-bold text-slate-900 text-sm mt-1.5">หน่วยงาน: ${esc(sanitizeThaiText(t.destination) || '-')}</div>
        </div>
        <div class="text-right shrink-0">
          <div class="text-base font-extrabold text-rose-600 font-mono-num">${esc(t.cubes || '0')} คิว</div>
          ${t.loadedDist ? `<div class="text-[11px] font-bold text-teal-700 font-mono-num">ไป ${esc(t.loadedDist)} กม.</div>` : ''}
          ${t.mapDist ? `<div class="text-[10px] font-bold text-sky-700 font-mono-num">แผนที่ ${esc(t.mapDist)} กม.</div>` : ''}
        </div>
      </div>

      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
        <div class="bg-sky-50/70 border border-sky-100 rounded-xl p-2 space-y-0.5">
          <div class="font-bold text-sky-900">ออกจากแพล้นท์</div>
          <div class="font-mono-num text-slate-800">เวลา: <strong>${esc(t.leaveTime || '-')}</strong></div>
          <div class="font-mono-num text-slate-600">ไมล์: ${esc(t.leaveOdo || '-')}</div>
        </div>
        <div class="bg-amber-50/70 border border-amber-100 rounded-xl p-2 space-y-0.5">
          <div class="font-bold text-amber-900">ถึงหน้างาน</div>
          <div class="font-mono-num text-slate-800">เวลา: <strong>${esc(t.arriveTime || '-')}</strong></div>
          <div class="font-mono-num text-slate-600">ไมล์: ${esc(t.arriveOdo || '-')}</div>
        </div>
        <div class="bg-orange-50/70 border border-orange-100 rounded-xl p-2 space-y-0.5">
          <div class="font-bold text-orange-900">เทปูน (เริ่ม-เสร็จ)</div>
          <div class="font-mono-num text-slate-800">${esc(t.pourStart || '-')} ➔ ${esc(t.pourEnd || '-')}</div>
        </div>
        <div class="bg-emerald-50/70 border border-emerald-100 rounded-xl p-2 space-y-0.5">
          <div class="font-bold text-emerald-900">กลับถึงแพล้นท์</div>
          <div class="font-mono-num text-slate-800">เวลา: <strong>${esc(t.returnTime || '-')}</strong></div>
          <div class="font-mono-num text-slate-600">ไมล์: ${esc(t.returnOdo || '-')}</div>
        </div>
      </div>

      ${actions}
    </div>`;
  });
  container.innerHTML = html;
}
