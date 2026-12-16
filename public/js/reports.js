// ===== reports — split from app.js (load order matters) =====

// ==========================================
// PDF REPORT EXPORT (สวยงามและเป็นทางการ)
// ==========================================
// สร้าง PDF A4 แนวนอนจากรายการที่กรองอยู่ — header บริษัท + ตาราง + สรุป + ลายเซ็น
// ใช้ jsPDF + html2canvas (lazy-load จาก CDN เฉพาะตอนกดส่งออก)
// ภาษาไทย render เป็นรูปภาพใน PDF จึงรองรับฟอนต์ไทยทุกเครื่อง
// ถ้าโหลดไลบรารีไม่สำเร็จ (ออฟไลน์) จะ fallback ไปหน้าต่างพิมพ์เดิม

const PDF_CHUNK_ROWS = 80;

let pdfLibPromise = null;
function ensurePdfExportLibs() {
  if (typeof window.jspdf !== 'undefined' && typeof window.html2canvas !== 'undefined') {
    return Promise.resolve();
  }
  if (pdfLibPromise) return pdfLibPromise;
  pdfLibPromise = new Promise((resolve, reject) => {
    const load = (src) => new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = res;
      s.onerror = () => rej(new Error('โหลดไลบรารี PDF ไม่สำเร็จ: ' + src));
      document.head.appendChild(s);
    });
    Promise.all([
      load('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'),
      load('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js')
    ]).then(resolve).catch((e) => {
      pdfLibPromise = null;
      reject(e);
    });
  });
  return pdfLibPromise;
}

function pdfReportMeta(list) {
  const profile = getTripProfile();
  const company = (profile.company || LOCKED_COMPANY_NAME || 'เสริมสิน') + ' จำกัด';
  const fd = document.getElementById('filterDate');
  const fm = document.getElementById('filterMonth');
  const veh = document.getElementById('filterVehicle');
  const monthName = fm && fm.value !== 'ALL' ? (fm.options[fm.selectedIndex] ? fm.options[fm.selectedIndex].text : '') : '';
  const periodLabel = (fd && fd.value === 'TODAY')
    ? `เฉพาะวันที่ ${formatUnifiedDate(getTodayInputDate())}`
    : 'ทุกรายการที่แสดง';
  const filterNote = (monthName ? ` • ${monthName}` : '')
    + (veh && veh.value !== 'ALL' ? ` • รถ ${esc(veh.value)}` : '');
  return { company, periodLabel, filterNote };
}

function buildPdfReportChunkHTML(list, meta, startIdx, isFirst, isLast, totals) {
  const hasMap = list.some(t => t && t.mapDist);
  const rows = list.map((t, i) => {
    const idx = startIdx + i + 1;
    return `<tr>
      <td class="c">${idx}</td>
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

  const mapTh = hasMap ? '<th>กม.แผนที่</th>' : '';
  const summaryBlock = isLast ? `
    <div class="summary">
      <span>รวม ${totals.count} เที่ยว</span>
      <span>ระยะทางบรรทุก ${totals.dist.toFixed(1)} กม.</span>
      <span>ปริมาตรคอนกรีต ${Number.isInteger(totals.cubes) ? totals.cubes : totals.cubes.toFixed(2)} คิว</span>
    </div>
    <div class="foot">
      <span>ลงชื่อ ................................................ ผู้จัดทำ</span>
      <span>ลงชื่อ ................................................ ผู้ตรวจสอบ</span>
    </div>` : '';

  return `<!DOCTYPE html><html lang="th"><head><meta charset="UTF-8"><style>
    * { box-sizing: border-box; }
    body { font-family: 'Sarabun','IBM Plex Sans Thai',Tahoma,sans-serif; color:#111111; margin:0; background:#ffffff; }
    .page { width: 1122px; padding: 18px 22px; }
    .masthead { text-align:center; border-top:4px double #417e2a; border-bottom:4px double #417e2a; padding:8px 0 10px; margin-bottom:8px; }
    .masthead img { width:52px; height:52px; }
    .company { font-size:19px; font-weight:700; }
    .doc-title { font-size:11.5px; font-weight:700; letter-spacing:2px; color:#417e2a; margin-top:2px; }
    .meta { display:flex; justify-content:space-between; font-size:9.5px; color:#333333; margin:6px 0 8px; }
    table { width:100%; border-collapse:collapse; }
    th, td { border:1px solid #333333; padding:2.5px 4px; text-align:center; font-size:9px; }
    th { background:#417e2a; color:#ffffff; font-size:8.5px; }
    td.l { text-align:left; }
    td.c { text-align:center; }
    td.strong { font-weight:700; color:#b91c1c; }
    tr:nth-child(even) td { background:#f7fff0; }
    .summary { margin-top:10px; display:flex; gap:14px; font-size:11px; font-weight:700; }
    .summary span { border:1px solid #417e2a; border-radius:6px; padding:4px 10px; color:#417e2a; }
    .foot { margin-top:26px; display:flex; justify-content:space-between; font-size:10.5px; color:#555555; }
  </style></head><body>
  <div class="page">
    <div class="masthead">
      <img src="${location.origin}/logo.svg" alt="">
      <div class="company">${esc(meta.company)}</div>
      <div class="doc-title">แบบบันทึกการปฏิบัติงานรถโม่ปูนประจำวัน${isFirst ? '' : ' (ต่อ)'}</div>
    </div>
    <div class="meta">
      <span>ช่วงข้อมูล: ${meta.periodLabel}${meta.filterNote}</span>
      <span>พิมพ์เมื่อ: ${new Date().toLocaleString('th-TH')}</span>
      <span>จำนวน ${totals.count} เที่ยว</span>
    </div>
    <table>
      <thead><tr>
        <th>ลำดับ</th><th>วันที่</th><th>ทะเบียน</th><th>เที่ยว</th><th>เลขที่เอกสาร</th><th>ต้นทาง</th><th>หน่วยงาน</th>
        <th>ออก</th><th>ไมล์ออก</th><th>ถึง</th><th>ไมล์ถึง</th><th>กม.บรรทุก</th>${mapTh}
        <th>เริ่มเท</th><th>เทเสร็จ</th><th>กลับ</th><th>ไมล์กลับ</th><th>คิว</th><th>หมายเหตุ</th>
      </tr></thead>
      <tbody>${rows}</tbody>
    </table>
    ${summaryBlock}
  </div>
  </body></html>`;
}

async function htmlChunkToPdfPages(pdf, list, meta, startIdx, isFirst, isLast, totals) {
  const holder = document.createElement('div');
  holder.style.cssText = 'position:fixed;left:-12000px;top:0;width:1122px;background:#ffffff;z-index:-1;';
  holder.innerHTML = buildPdfReportChunkHTML(list, meta, startIdx, isFirst, isLast, totals);
  document.body.appendChild(holder);
  try {
    if (document.fonts && document.fonts.ready) {
      try { await document.fonts.ready; } catch (e) {}
    }
    const canvas = await window.html2canvas(holder.querySelector('.page'), {
      scale: 2,
      useCORS: true,
      backgroundColor: '#ffffff',
      logging: false
    });
    // A4 landscape: 297 x 210 mm, margin 8mm → พื้นที่พิมพ์ 281 x 194 mm
    const M = 8, PW = 297, PH = 210;
    const imgW = PW - M * 2;
    const contentH = PH - M * 2;
    const mmPerPx = imgW / canvas.width;
    const slicePx = Math.floor(contentH / mmPerPx);

    let offsetY = 0, pageIndex = 0;
    while (offsetY < canvas.height) {
      const h = Math.min(slicePx, canvas.height - offsetY);
      const slice = document.createElement('canvas');
      slice.width = canvas.width;
      slice.height = h;
      slice.getContext('2d').drawImage(canvas, 0, offsetY, canvas.width, h, 0, 0, canvas.width, h);
      if (pageIndex > 0 || pdf.internal.getNumberOfPages() > 1 || pdf.__fkPageCount > 0) {
        pdf.addPage();
      }
      pdf.__fkPageCount = (pdf.__fkPageCount || 0) + 1;
      pdf.addImage(slice.toDataURL('image/png'), 'PNG', M, M, imgW, h * mmPerPx);
      offsetY += h;
      pageIndex++;
    }
  } finally {
    holder.remove();
  }
}

async function exportPDFReport() {
  const list = getFilteredTrips();
  if (!list || !list.length) {
    showToast('ไม่มีรายการให้พิมพ์ — ลองปรับตัวกรองก่อน');
    return;
  }

  try {
    await ensurePdfExportLibs();
  } catch (e) {
    console.warn('PDF libs unavailable, fallback to print:', e);
    showToast('โหลดไลบรารี PDF ไม่สำเร็จ — เปิดหน้าต่างพิมพ์แทน (บันทึกเป็น PDF ได้)');
    printDailyReport();
    return;
  }

  const meta = pdfReportMeta(list);
  const totals = list.reduce((acc, t) => {
    acc.count += 1;
    acc.cubes += parseFloat(t.cubes) || 0;
    acc.dist += parseFloat(t.loadedDist) || 0;
    return acc;
  }, { count: 0, cubes: 0, dist: 0 });

  showToast(`กำลังสร้าง PDF ${list.length} เที่ยว...`);
  try {
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    pdf.__fkPageCount = 0;

    for (let i = 0; i < list.length; i += PDF_CHUNK_ROWS) {
      const chunk = list.slice(i, i + PDF_CHUNK_ROWS);
      await htmlChunkToPdfPages(
        pdf, chunk, meta, i,
        i === 0,
        i + PDF_CHUNK_ROWS >= list.length,
        totals
      );
    }

    pdf.save(`fun-khomong-report-${getTodayThai().replace(/\//g, '-')}.pdf`);
    showToast(`บันทึก PDF รายงาน ${list.length} เที่ยวสำเร็จ`);
  } catch (e) {
    console.error('PDF export failed:', e);
    showToast('สร้าง PDF ไม่สำเร็จ — ลองใช้ปุ่มพิมพ์แทน');
  }
}
