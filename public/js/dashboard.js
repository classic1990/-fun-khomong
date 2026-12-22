// ===== dashboard — split from app.js (load order matters) =====

// ==========================================
// 17. DUPLICATE TICKET DASHBOARD
// ==========================================

let dupOnlyFilterActive = false;

// ค้นหาเลขที่เอกสารซ้ำทั้งหมดในระบบ
function findDuplicateTickets() {
  const map = {};

  for (const item of trips) {
    if (!item) continue;
    const rawTicket = String(item.ticketNo || item.docNo || item['เลขบิล'] || '').trim();
    const normKey = normalizeTicketKey(rawTicket);
    if (!normKey || normKey.length < 3) continue;
    if (!map[normKey]) {
      map[normKey] = { key: normKey, ticketNo: rawTicket, count: 0, cubes: 0, items: [] };
    }
    map[normKey].count += 1;
    const q = parseFloat(item.cubes != null ? item.cubes : item['คิว']);
    if (!isNaN(q)) map[normKey].cubes += q;
    map[normKey].items.push(item);
  }

  const groups = [];
  for (const k of Object.keys(map)) {
    if (map[k].count > 1) groups.push(map[k]);
  }

  return {
    groups,
    totalDupRows: groups.reduce((acc, g) => acc + g.count, 0)
  };
}

function ensureDupBanner() {
  let el = document.getElementById('khomongDupBanner');
  if (el) return el;

  el = document.createElement('div');
  el.id = 'khomongDupBanner';
  el.className = 'hidden mx-auto my-3 w-full max-w-5xl rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-red-900 shadow-sm flex flex-wrap items-center justify-between gap-2';

  // วางก่อน section#tableView (ไม่ใช่ใน .sheet-scroll ที่ overflow-x-auto)
  // กัน banner เลื่อนตามตาราง/โดน clip ใน mobile
  const tableView = document.getElementById('tableView');
  if (tableView && tableView.parentNode) {
    tableView.parentNode.insertBefore(el, tableView);
  } else {
    const tableEl = document.querySelector('table');
    if (tableEl && tableEl.parentNode) {
      tableEl.parentNode.insertBefore(el, tableEl);
    } else if (document.body) {
      document.body.insertBefore(el, document.body.firstChild);
    }
  }
  return el;
}

function applyDomDuplicateHighlight(info) {
  document.querySelectorAll('.khomong-dup-row, .khomong-dup-card').forEach(node => {
    node.classList.remove('khomong-dup-row', 'khomong-dup-card');
  });
  document.querySelectorAll('.khomong-dup-badge').forEach(badge => badge.remove());
  document.querySelectorAll('.khomong-hidden-by-dup').forEach(node => {
    node.classList.remove('khomong-hidden-by-dup');
  });

  if (!info || !info.groups || !info.groups.length) return;

  const dupKeys = new Set(info.groups.map(g => g.key));
  const rowsAndCards = document.querySelectorAll('table tbody tr, [data-trip-id], .trip-card');
  rowsAndCards.forEach(node => {
    const compactText = normalizeTicketKey(node.textContent || '');
    let matched = false;
    dupKeys.forEach(dk => {
      if (compactText.indexOf(dk) !== -1) matched = true;
    });

    if (matched) {
      node.classList.add(node.tagName === 'TR' ? 'khomong-dup-row' : 'khomong-dup-card');
      const badge = document.createElement('span');
      badge.className = 'khomong-dup-badge';
      badge.textContent = 'เลขซ้ำ';
      const targetCell = node.querySelector('td') || node.firstElementChild;
      if (targetCell) targetCell.appendChild(badge);
    } else if (dupOnlyFilterActive) {
      node.classList.add('khomong-hidden-by-dup');
    }
  });
}

function toggleDuplicateFilter() {
  dupOnlyFilterActive = !dupOnlyFilterActive;
  refreshDuplicateTicketUI();
}

function refreshDuplicateTicketUI() {
  try {
    const info = findDuplicateTickets();
    const banner = ensureDupBanner();
    if (!banner) return;

    if (!info.groups.length) {
      dupOnlyFilterActive = false;
      banner.classList.add('hidden');
      applyDomDuplicateHighlight(info);
      return;
    }

    const summaryText = info.groups.map(g => `${g.ticketNo} (${g.count} แถว)`).join(', ');

    banner.classList.remove('hidden');
    banner.innerHTML =
      '<div class="text-xs sm:text-sm font-bold leading-snug">' +
        `⚠️ แจ้งเตือนเลขที่เอกสารซ้ำ ${info.groups.length} ชุด (${info.totalDupRows} รายการ): ` +
        `<span class="underline">${esc(summaryText)}</span>` +
      '</div>' +
      '<div class="flex items-center gap-2">' +
        `<button type="button" id="khomongToggleDupBtn" class="px-3 py-1.5 rounded-xl text-xs font-bold transition ${
          dupOnlyFilterActive
            ? 'bg-red-700 text-white shadow'
            : 'bg-white text-red-700 border border-red-300 hover:bg-red-100'
        }">` +
          (dupOnlyFilterActive ? 'แสดงทั้งหมด' : 'ดูเฉพาะเลขซ้ำ') +
        '</button>' +
      '</div>';

    const btn = document.getElementById('khomongToggleDupBtn');
    if (btn) {
      btn.onclick = function() {
        toggleDuplicateFilter();
      };
    }

    applyDomDuplicateHighlight(info);
  } catch (e) {
    console.warn('Duplicate UI refresh skipped:', e);
  }
}

// แสดง fallback เมื่อ renderTrips พัง เพื่อกันหน้าจอขาวค้าง
function showRenderFallback(err) {
  if (document.body && !document.getElementById('khomongSafeFallback')) {
    const fb = document.createElement('div');
    fb.id = 'khomongSafeFallback';
    fb.className = 'm-4 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950';
    fb.innerHTML =
      '<div class="font-bold mb-1">พบข้อผิดพลาดระหว่างแสดงผลตาราง</div>' +
      `<div class="text-xs mb-3">${esc(err && err.message ? err.message : err)}</div>` +
      '<button type="button" onclick="location.reload()" class="px-3 py-1.5 rounded-xl bg-amber-700 text-white text-xs font-bold">รีเฟรชหน้าเว็บ</button>';
    document.body.prepend(fb);
  }
}

// ==========================================
// 13. ANALYTICS & PROJECT AUTOCOMPLETE
// ==========================================

function updateProjectAutocomplete() {
  const datalist = document.getElementById('projectList');
  if (datalist) {
    const destinations = [...new Set(trips.map(t => t.destination).filter(Boolean))];
    datalist.innerHTML = destinations.map(d => `<option value="${esc(d)}">`).join('');
  }
  const originList = document.getElementById('originList');
  if (originList) {
    const origins = [...new Set(trips.map(t => t.origin).filter(Boolean))];
    originList.innerHTML = origins.map(o => `<option value="${esc(o)}">`).join('');
  }
}

function openAnalyticsModal() {
  const modal = document.getElementById('analyticsModal');
  if (modal) {
    modal.classList.remove('hidden');
    pushModalHistory('analyticsModal');
    renderAnalytics();
  }
}

function closeAnalyticsModal() {
  const modal = document.getElementById('analyticsModal');
  if (modal) modal.classList.add('hidden');
  popModalHistoryIfNeeded();
}

// ==========================================
// MONTH-CLOSE AUDIT — ยอดคิวรวม + ไมล์ขาดช่วง/ไม่ครบ แยกรายเดือน
// ใช้ตรวจปิดงวดก่อนส่งออก/เริ่มเดือนใหม่ — เกณฑ์เดียวกับ cascadeAllOdometers
// ==========================================
function computeMonthlyAudit() {
  const ordered = sortTripsUnified(Array.isArray(trips) ? trips.slice() : []);
  const toNum = v => {
    const n = parseFloat(String(v ?? '').replace(/,/g, ''));
    return Number.isFinite(n) ? n : NaN;
  };

  const stats = {}; // monthKey -> {trips, cubes, gaps, missing}
  const ensure = mk => stats[mk] || (stats[mk] = { trips: 0, cubes: 0, gaps: 0, missing: 0 });
  const lastReturnByPlate = {};

  ordered.forEach(t => {
    if (!t) return;
    const mk = tripMonthKey(t) || '';
    // เทียบ chain ไมล์ต่อคันเดียวกับ cascadeAllOdometers (ใช้ t.plate ดิบ ไม่ fallback profile)
    const plateKey = String(t.plate || '').trim();
    const l = toNum(t.leaveOdo);
    const r = toNum(t.returnOdo);
    const prev = lastReturnByPlate[plateKey];

    if (mk) {
      const s = ensure(mk);
      s.trips += 1;
      s.cubes += parseFloat(t.cubes) || 0;
      // ขาดช่วง = เลขไมล์ออกเที่ยวนี้ไม่ต่อจากเลขไมล์กลับเที่ยวก่อนของคันเดียวกัน
      if (Number.isFinite(prev) && Number.isFinite(l) && Math.abs(l - prev) > 0.001) s.gaps += 1;
      if (!Number.isFinite(l) || !Number.isFinite(r)) s.missing += 1;
    }
    if (Number.isFinite(r) && r > 0) lastReturnByPlate[plateKey] = r;
  });

  return Object.keys(stats).sort().reverse().map(k => {
    const parts = k.split('-').map(Number);
    return {
      key: k,
      label: `${THAI_MONTH_NAMES[parts[1]] || parts[1]} ${(parts[0] || 0) + 543}`,
      trips: stats[k].trips,
      cubes: stats[k].cubes,
      gaps: stats[k].gaps,
      missing: stats[k].missing,
    };
  });
}

function renderAnalytics() {
  const totalTrips = trips.length;
  const totalCubes = trips.reduce((sum, t) => sum + (parseFloat(t.cubes) || 0), 0);
  const totalDist = trips.reduce((sum, t) => sum + (parseFloat(t.loadedDist) || 0), 0);
  const avgCubes = totalTrips > 0 ? (totalCubes / totalTrips).toFixed(2) : 0;

  // Update summary header stats
  const anaTotalTrips = document.getElementById('anaTotalTrips');
  const anaTotalCubes = document.getElementById('anaTotalCubes');
  const anaTotalDist = document.getElementById('anaTotalDist');
  const anaAvgCubes = document.getElementById('anaAvgCubes');
  if (anaTotalTrips) anaTotalTrips.textContent = totalTrips;
  if (anaTotalCubes) anaTotalCubes.textContent = Number.isInteger(totalCubes) ? totalCubes : totalCubes.toFixed(2);
  if (anaTotalDist) anaTotalDist.textContent = totalDist.toFixed(1);
  if (anaAvgCubes) anaAvgCubes.textContent = avgCubes;

  // Aggregate stats by project (Jobsite)
  const statsMap = {};
  trips.forEach(t => {
    const dest = (t.destination || 'ไม่ระบุ').trim();
    if (!statsMap[dest]) statsMap[dest] = { tripsCount: 0, totalCubes: 0 };
    statsMap[dest].tripsCount += 1;
    statsMap[dest].totalCubes += parseFloat(t.cubes) || 0;
  });

  const sortedProjects = Object.entries(statsMap).sort((a, b) => b[1].totalCubes - a[1].totalCubes);
  const projectTbody = document.getElementById('anaProjectTableBody');
  if (projectTbody) {
    projectTbody.innerHTML = sortedProjects.length === 0
      ? '<tr><td colspan="3" class="p-3 text-center text-slate-500">ยังไม่มีข้อมูล</td></tr>'
      : sortedProjects.map(([proj, data]) => `
          <tr class="hover:bg-slate-100 transition-colors">
            <td class="p-2.5 font-bold text-slate-800">${esc(proj)}</td>
            <td class="p-2.5 text-center font-mono-num font-semibold">${data.tripsCount} เที่ยว</td>
            <td class="p-2.5 text-right font-mono-num font-bold text-amber-600">${data.totalCubes.toFixed(2)} คิว</td>
          </tr>
        `).join('');
  }

  // Aggregate stats by month — ใช้ parseUnifiedDate เป็น sort key กัน MM/YYYY สลับข้ามปี
  const monthlyMap = {};
  trips.forEach(t => {
    const info = parseUnifiedDate((t.date || '').trim());
    const monthKey = info ? `${String(info.month).padStart(2, '0')}/${info.yearAd}` : 'ไม่ระบุเดือน';
    const sortKey = info ? info.yearAd * 100 + info.month : 0;
    if (!monthlyMap[monthKey]) monthlyMap[monthKey] = { sortKey, tripsCount: 0, totalDist: 0, totalCubes: 0 };
    monthlyMap[monthKey].tripsCount += 1;
    monthlyMap[monthKey].totalDist += parseFloat(t.loadedDist) || 0;
    monthlyMap[monthKey].totalCubes += parseFloat(t.cubes) || 0;
  });

  const sortedMonths = Object.entries(monthlyMap).sort((a, b) => b[1].sortKey - a[1].sortKey);

  // Update monthly table
  const monthlyTbody = document.getElementById('anaMonthlyTableBody');
  if (monthlyTbody) {
    monthlyTbody.innerHTML = sortedMonths.length === 0
      ? '<tr><td colspan="4" class="p-3 text-center text-slate-500">ยังไม่มีข้อมูล</td></tr>'
      : sortedMonths.map(([m, data]) => `
          <tr class="hover:bg-slate-100 transition-colors">
            <td class="p-2.5 font-bold text-slate-800">${m}</td>
            <td class="p-2.5 text-center font-mono-num font-semibold">${data.tripsCount} เที่ยว</td>
            <td class="p-2.5 text-center font-mono-num font-semibold text-blue-700">${data.totalDist.toFixed(1)} กม.</td>
            <td class="p-2.5 text-right font-mono-num font-bold text-amber-600">${data.totalCubes.toFixed(2)} คิว</td>
          </tr>
        `).join('');
  }

  // จุดตรวจปิดงวด: ยอดคิวรวม + จำนวนเที่ยวที่ไมล์ขาดช่วง/ไม่ครบ รายเดือน
  const auditBody = document.getElementById('anaAuditBody');
  if (auditBody) {
    const rows = computeMonthlyAudit();
    auditBody.innerHTML = rows.length === 0
      ? '<tr><td colspan="5" class="p-3 text-center text-slate-500">ยังไม่มีข้อมูล</td></tr>'
      : rows.map(r => `
          <tr class="hover:bg-slate-100 transition-colors">
            <td class="p-2.5 font-bold text-slate-800">${esc(r.label)}</td>
            <td class="p-2.5 text-center font-mono-num font-semibold">${r.trips} เที่ยว</td>
            <td class="p-2.5 text-center font-mono-num font-semibold text-amber-700">${fmtDashboardNum(r.cubes)} คิว</td>
            <td class="p-2.5 text-center font-mono-num font-semibold ${r.gaps ? 'text-rose-600' : 'text-slate-500'}">${r.gaps}</td>
            <td class="p-2.5 text-right font-mono-num font-semibold ${r.missing ? 'text-amber-700' : 'text-slate-500'}">${r.missing}</td>
          </tr>
        `).join('');
  }

  // Daily chart — 14 วันล่าสุด เรียงจากเก่าไปใหม่ (ซ้าย→ขวา)
  const dailyMap = {};
  trips.forEach(t => {
    const d = String(t.date || '').trim();
    if (!d) return;
    if (!dailyMap[d]) dailyMap[d] = { cubes: 0, trips: 0, sortKey: getUnifiedDateSortKey(d) };
    dailyMap[d].cubes += parseFloat(t.cubes) || 0;
    dailyMap[d].trips += 1;
  });
  const dailyChartBox = document.getElementById('anaDailyChart');
  if (dailyChartBox) {
    const dailyRows = Object.entries(dailyMap)
      .sort((a, b) => a[1].sortKey - b[1].sortKey)
      .slice(-14);
    if (!dailyRows.length) {
      dailyChartBox.innerHTML = '<div class="text-center text-slate-400 py-3 text-xs">ยังไม่มีข้อมูลสำหรับแสดงกราฟ</div>';
    } else {
      const maxDaily = Math.max(...dailyRows.map(x => x[1].cubes), 0.001);
      dailyChartBox.innerHTML = dailyRows.map(([d, data]) => {
        const pct = Math.min(100, Math.max(4, Math.round((data.cubes / maxDaily) * 100)));
        return `
          <div class="flex items-center gap-2">
            <span class="w-16 shrink-0 text-right text-[10px] font-bold text-slate-600 font-mono-num">${esc(d)}</span>
            <div class="flex-1 bg-slate-200 rounded-full h-4 overflow-hidden relative">
              <div class="bg-gradient-to-r from-teal-500 to-blue-600 h-4 rounded-full transition-all duration-500" style="width: ${pct}%"></div>
              <span class="absolute inset-0 flex items-center px-2 text-[10px] font-bold text-slate-800">${data.cubes.toFixed(1)} คิว • ${data.trips} เที่ยว</span>
            </div>
          </div>`;
      }).join('');
    }
  }

  // Update monthly visual chart
  const monthlyChartBox = document.getElementById('anaMonthlyChart');
  if (monthlyChartBox) {
    if (sortedMonths.length === 0) {
      monthlyChartBox.innerHTML = '<div class="text-center text-slate-400 py-3 text-xs">ยังไม่มีข้อมูลสำหรับแสดงกราฟ</div>';
    } else {
      const maxCubes = Math.max(...sortedMonths.map(x => x[1].totalCubes), 1);
      monthlyChartBox.innerHTML = sortedMonths.map(([m, data]) => {
        const pct = Math.min(100, Math.max(8, Math.round((data.totalCubes / maxCubes) * 100)));
        return `
          <div class="space-y-1">
            <div class="flex justify-between text-[11px] font-bold text-slate-700">
              <span>เดือน ${m}</span>
              <span class="text-amber-700 font-mono-num">${data.totalCubes.toFixed(2)} คิว (${data.tripsCount} เที่ยว)</span>
            </div>
            <div class="w-full bg-slate-200 rounded-full h-3 overflow-hidden">
              <div class="bg-gradient-to-r from-amber-500 to-indigo-600 h-3 rounded-full transition-all duration-500" style="width: ${pct}%"></div>
            </div>
          </div>
        `;
      }).join('');
    }
  }
}

async function copyLineSummary() {
  const filter = (document.getElementById('filterDate') || {}).value || 'ALL';
  const list = getFilteredTrips();

  if (list.length === 0) {
    showToast('ยังไม่มีข้อมูลสำหรับสรุป');
    return;
  }

  let cubesSum = 0, distSum = 0;
  list.forEach(t => {
    cubesSum += parseFloat(t.cubes) || 0;
    distSum += parseFloat(t.loadedDist) || 0;
  });

  const dateStr = filter === 'TODAY' ? formatUnifiedDate(getTodayInputDate()) : 'สรุปทั้งหมด';
  const profile = JSON.parse(localStorage.getItem(KEY_PROFILE) || '{}');
  const plate = profile.plate || '-';

  const summary = [
    `🚛 *สรุปรายการวิ่งงาน* (${dateStr})`,
    `ทะเบียน: ${plate}`,
    `--------------------------`,
    `✅ จำนวน: ${list.length} เที่ยว`,
    `💎 ปริมาณคิว: ${cubesSum.toFixed(2)} คิว`,
    `🛣️ ระยะทางรวม: ${distSum.toFixed(1)} กม.`,
    `--------------------------`,
    `สร้างโดย Fun-Khomong App`
  ].join('\n');

  try {
    await navigator.clipboard.writeText(summary);
    showToast('คัดลอกสรุปสำหรับ LINE แล้ว!');
  } catch (err) {
    console.error('Clipboard error:', err);
    showToast('คัดลอกไม่สำเร็จ');
  }
}

// (haptic feedback สำหรับปุ่มถูกผูกไว้แล้วใน ui.js — ไม่ต้องผูกซ้ำที่นี่)

// --- GTM / GA4 Event Tracker ---
function trackEvent(eventName, params = {}) {
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({ event: eventName, ...params });
}
document.addEventListener('click', (e) => {
  const btn = e.target.closest('button, a');
  if (!btn) return;
  const label = (btn.getAttribute('data-track') || btn.id || btn.innerText || '').trim().slice(0, 40);
  if (label) trackEvent('ui_click', { label, page_path: window.location.pathname });
});
