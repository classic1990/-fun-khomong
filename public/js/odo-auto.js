(function installSafeKhomongOdo() {
  if (window.__SAFE_KHOMONG_ODO_V3__) {
    if (typeof window.syncKhomongFlow === 'function') window.syncKhomongFlow('init');
    return;
  }
  window.__SAFE_KHOMONG_ODO_V3__ = true;

  let isSyncing = false;
  let lastAppliedKey = '';

  function toNum(v) {
    if (v === null || v === undefined) return NaN;
    const m = String(v).replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
    return m ? parseFloat(m[0]) : NaN;
  }

  function fmt(n) {
    if (!Number.isFinite(n)) return '';
    return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(2)));
  }

  function parseOneWayKm(text) {
    if (!text) return NaN;
    const clean = String(text).replace(/\s+/g, ' ');
    const patterns = [
      /ระยะทาง\s*\(?\s*ขาเดียว\s*\)?\s*[:\-=]?\s*(\d+(?:\.\d+)?)\s*(?:กม\.?|km)?/i,
      /ระยะทาง\s*รถหนัก\s*[:\-=]?\s*(\d+(?:\.\d+)?)\s*(?:กม\.?|km)?/i,
      /ระยะทาง\s*[:\-=]?\s*(\d+(?:\.\d+)?)\s*(?:กม\.?|km)/i
    ];
    for (const re of patterns) {
      const hit = clean.match(re);
      if (hit && hit[1]) {
        const val = parseFloat(hit[1]);
        if (Number.isFinite(val) && val > 0 && val < 2000) return val;
      }
    }
    return NaN;
  }

  function findFieldByKeyword(keyword) {
    const nodes = Array.from(document.querySelectorAll('label, div, span, p'));
    const matches = [];
    for (const el of nodes) {
      if (el.children.length > 2) continue;
      const txt = (el.textContent || '').trim();
      // กัน container ใหญ่ (เช่น #scanModal) ที่มี keyword อยู่ใน descendant มาชนะ label จริง
      if (!txt.includes(keyword) || txt.length > 160) continue;
      matches.push({ el, txt });
    }
    // เลือก node ที่เฉพาะเจาะจงที่สุดก่อน (ข้อความสั้นสุด) แล้วค่อย fallback ตามลำดับเดิม
    matches.sort((a, b) => a.txt.length - b.txt.length);

    for (const { el } of matches) {
      const box = el.closest('div.space-y-1, div.space-y-1\\.5, div.space-y-2, div.rounded-2xl, div.rounded-xl, div') || el.parentElement;
      if (!box) continue;

      const inp = Array.from(box.querySelectorAll('input, textarea, select')).find(x => x.type !== 'file');
      if (inp) return { kind: 'input', el: inp, box };

      const leaves = Array.from(box.querySelectorAll('div, span, p')).filter(x => x !== el && x.children.length === 0);
      if (leaves.length) return { kind: 'text', el: leaves[leaves.length - 1], box };
    }
    return null;
  }

  function ensureTripFormLayout() {
    const leaveOdo = document.getElementById('fLeaveOdo');
    const arriveOdo = document.getElementById('fArriveOdo');
    const returnOdo = document.getElementById('fReturnOdo');

    if (arriveOdo && !document.getElementById('fOneWayDist')) {
      const oneWay = document.createElement('input');
      oneWay.type = 'number';
      oneWay.step = 'any';
      oneWay.id = 'fOneWayDist';
      oneWay.placeholder = 'ระยะทางไป (กม.)';
      oneWay.className = 'w-full border border-amber-300 rounded-xl px-3 py-2 font-mono-num font-bold text-amber-950 bg-amber-50/70 focus:bg-white focus:border-amber-500 focus:outline-none';
      oneWay.addEventListener('input', () => window.syncKhomongFlow('oneWayDist'));

      const row = arriveOdo.parentElement;
      if (row) row.insertAdjacentElement('beforebegin', oneWay);
    }

    if (returnOdo && !document.getElementById('fReturnDist')) {
      const retDist = document.createElement('input');
      retDist.type = 'number';
      retDist.step = 'any';
      retDist.id = 'fReturnDist';
      retDist.placeholder = 'ระยะทางกลับ (กม.)';
      retDist.className = 'w-full border border-emerald-300 rounded-xl px-3 py-2 font-mono-num font-bold text-emerald-950 bg-emerald-50/70 focus:bg-white focus:border-emerald-500 focus:outline-none';
      retDist.addEventListener('input', () => {
        retDist.dataset.manual = retDist.value.trim() !== '' ? '1' : '0';
        window.syncKhomongFlow('returnDist');
      });

      const box4 = returnOdo.closest('div[class*="rounded-2xl"]') || returnOdo.parentElement;
      if (box4 && returnOdo.parentElement) {
        returnOdo.parentElement.insertAdjacentElement('beforebegin', retDist);
        if (!document.getElementById('fRoundTripPreview') && box4.firstElementChild) {
          const badge = document.createElement('span');
          badge.className = 'text-xs font-bold text-emerald-800';
          badge.innerHTML = 'รวมไป-กลับ: <span id="fRoundTripPreview">-</span> กม.';
          box4.firstElementChild.appendChild(badge);
        }
      }
    }

    [
      [leaveOdo, 'leaveOdo'],
      [arriveOdo, 'arriveOdo'],
      [returnOdo, 'returnOdo']
    ].forEach(([el, mode]) => {
      if (el && !el.dataset.safeBound) {
        el.dataset.safeBound = '1';
        el.setAttribute('step', 'any');
        el.addEventListener('input', () => window.syncKhomongFlow(mode));
      }
    });
  }

  function linkScanStartOdometer(source) {
    const leavePlant = findFieldByKeyword('เลขไมล์ออกจากแพล้นท์');
    const startOdo = findFieldByKeyword('เลขไมล์เริ่มต้น');
    const formLeave = document.getElementById('fLeaveOdo');

    const aEl = (leavePlant && leavePlant.kind === 'input') ? leavePlant.el : null;
    const bEl = (startOdo && startOdo.kind === 'input') ? startOdo.el : null;

    if (aEl && !aEl.dataset.safeLink) {
      aEl.dataset.safeLink = '1';
      aEl.addEventListener('input', () => window.syncKhomongFlow('scanLeavePlant'));
    }
    if (bEl && !bEl.dataset.safeLink) {
      bEl.dataset.safeLink = '1';
      bEl.addEventListener('input', () => window.syncKhomongFlow('scanStartOdo'));
    }

    let val = NaN;
    if (source === 'scanLeavePlant' && aEl) {
      val = toNum(aEl.value);
      if (bEl && bEl.value !== aEl.value) bEl.value = aEl.value;
    } else if (source === 'scanStartOdo' && bEl) {
      val = toNum(bEl.value);
      if (aEl && aEl.value !== bEl.value) aEl.value = bEl.value;
    } else {
      const aNum = aEl ? toNum(aEl.value) : NaN;
      const bNum = bEl ? toNum(bEl.value) : NaN;
      if (Number.isFinite(aNum) && aNum > 0) {
        val = aNum;
        if (bEl && toNum(bEl.value) !== aNum) bEl.value = fmt(aNum);
      } else if (Number.isFinite(bNum) && bNum > 0) {
        val = bNum;
        if (aEl && toNum(aEl.value) !== bNum) aEl.value = fmt(bNum);
      } else if (formLeave && toNum(formLeave.value) > 0) {
        val = toNum(formLeave.value);
      }
    }

    if (Number.isFinite(val) && val > 0 && formLeave && document.activeElement !== formLeave && !formLeave.value) {
      formLeave.value = fmt(val);
    }

    return val;
  }

  function fillMainFormQuietlyIfOpen(data) {
    if (!data || typeof data !== 'object') return;
    const modal = document.getElementById('tripModal');
    const isOpen = modal && !modal.classList.contains('hidden') && getComputedStyle(modal).display !== 'none';
    if (!isOpen) return;

    const key = JSON.stringify([data.docNo, data.customer, data.leaveTime, data.cubes, data.oneWayKm, data.leaveOdo]);
    if (!key || key === lastAppliedKey) return;
    lastAppliedKey = key;

    const setVal = (ids, v) => {
      if (v === undefined || v === null || String(v).trim() === '') return;
      for (const id of ids) {
        const el = document.getElementById(id);
        if (el && document.activeElement !== el) {
          el.value = String(v).trim();
          el.dispatchEvent(new Event('input', { bubbles: true }));
        }
      }
    };

    setVal(['fDate', 'tripDate'], data.date);
    setVal(['fTripNo', 'tripNo'], data.tripNo);
    setVal(['fDocNo', 'docNo'], data.docNo);
    setVal(['fPlant', 'origin'], data.plant);
    setVal(['fCustomer', 'site', 'agency'], data.customer);
    setVal(['fLeaveTime', 'leaveTime'], data.leaveTime);
    setVal(['fCubes', 'cubes'], data.cubes);

    const km = toNum(data.oneWayKm);
    const oneWayEl = document.getElementById('fOneWayDist');
    if (oneWayEl && Number.isFinite(km) && km > 0 && document.activeElement !== oneWayEl) {
      oneWayEl.value = fmt(km);
      oneWayEl.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  window.syncKhomongFlow = function(source = 'init') {
    if (isSyncing) return;
    isSyncing = true;

    try {
      ensureTripFormLayout();

      const scanDist = findFieldByKeyword('ระยะทางขาเดียว');
      const scanSummary = findFieldByKeyword('สรุปไมล์');
      const formOneWay = document.getElementById('fOneWayDist');

      if (scanDist && scanDist.kind === 'input' && !scanDist.el.dataset.safeDist) {
        scanDist.el.dataset.safeDist = '1';
        scanDist.el.addEventListener('input', () => window.syncKhomongFlow('scanDist'));
      }

      const startOdoVal = linkScanStartOdometer(source);

      if (scanDist && scanDist.kind === 'input' && source !== 'scanDist' && String(scanDist.el.value || '').trim() === '') {
        const container = scanDist.el.closest('div[class*="fixed"], div[class*="modal"], form') || document.body;
        const foundKm = parseOneWayKm(window.__LAST_SCAN_TEXT__ || '') || parseOneWayKm(container.innerText || '');
        if (Number.isFinite(foundKm) && foundKm > 0) {
          scanDist.el.value = fmt(foundKm);
        }
      }

      let km = NaN;
      if (source === 'oneWayDist' && formOneWay) {
        km = toNum(formOneWay.value);
        if (scanDist && scanDist.kind === 'input' && document.activeElement !== scanDist.el) {
          scanDist.el.value = Number.isFinite(km) ? fmt(km) : '';
        }
      } else {
        km = (scanDist && scanDist.kind === 'input') ? toNum(scanDist.el.value) : NaN;
        if (!Number.isFinite(km) && formOneWay) km = toNum(formOneWay.value);
        if (formOneWay && Number.isFinite(km) && document.activeElement !== formOneWay) {
          formOneWay.value = fmt(km);
        }
      }

      if (scanSummary) {
        if (Number.isFinite(km) && km > 0) {
          const roundKm = km * 2;
          const parts = [`รถหนัก ${fmt(km)} กม. • ไป-กลับ ${fmt(roundKm)} กม.`];
          if (Number.isFinite(startOdoVal) && startOdoVal > 0) {
            parts.push(`ถึงหน้างาน ${fmt(startOdoVal + km)} • กลับแพล้นท์ ${fmt(startOdoVal + roundKm)}`);
          }
          const out = parts.join(' | ');
          if (scanSummary.kind === 'input') scanSummary.el.value = out;
          else scanSummary.el.textContent = out;
        } else if (scanSummary.kind !== 'input' && !(scanSummary.el.textContent || '').trim()) {
          scanSummary.el.textContent = '-';
        }
      }

      const leaveEl = document.getElementById('fLeaveOdo');
      const oneWayEl = document.getElementById('fOneWayDist');
      const arriveEl = document.getElementById('fArriveOdo');
      const retDistEl = document.getElementById('fReturnDist');
      const returnEl = document.getElementById('fReturnOdo');
      const distPrev = document.getElementById('fDistPreview');
      const roundPrev = document.getElementById('fRoundTripPreview');

      if (leaveEl && arriveEl && returnEl) {
        let leaveV = toNum(leaveEl.value);
        let oneWayV = toNum(oneWayEl ? oneWayEl.value : '');
        let arriveV = toNum(arriveEl.value);
        let retDistV = toNum(retDistEl ? retDistEl.value : '');
        let returnV = toNum(returnEl.value);

        if (source === 'oneWayDist' || source === 'leaveOdo' || source === 'scanLeavePlant' || source === 'scanStartOdo' || source === 'scanDist') {
          if (Number.isFinite(leaveV) && Number.isFinite(oneWayV) && oneWayV >= 0) {
            arriveV = leaveV + oneWayV;
            if (document.activeElement !== arriveEl) arriveEl.value = fmt(arriveV);

            if (retDistEl && retDistEl.dataset.manual !== '1') {
              retDistV = oneWayV;
              if (document.activeElement !== retDistEl) retDistEl.value = fmt(retDistV);
            }
            if (Number.isFinite(retDistV) && retDistV >= 0) {
              returnV = arriveV + retDistV;
              if (document.activeElement !== returnEl) returnEl.value = fmt(returnV);
            }
          }
        } else if (source === 'arriveOdo') {
          if (Number.isFinite(leaveV) && Number.isFinite(arriveV) && arriveV >= leaveV) {
            oneWayV = arriveV - leaveV;
            if (oneWayEl && document.activeElement !== oneWayEl) oneWayEl.value = fmt(oneWayV);

            if (retDistEl && retDistEl.dataset.manual !== '1') {
              retDistV = oneWayV;
              if (document.activeElement !== retDistEl) retDistEl.value = fmt(retDistV);
            }
            if (Number.isFinite(retDistV) && retDistV >= 0) {
              returnV = arriveV + retDistV;
              if (document.activeElement !== returnEl) returnEl.value = fmt(returnV);
            }
          }
        } else if (source === 'returnDist') {
          if (Number.isFinite(arriveV) && Number.isFinite(retDistV) && retDistV >= 0) {
            returnV = arriveV + retDistV;
            if (document.activeElement !== returnEl) returnEl.value = fmt(returnV);
          }
        } else if (source === 'returnOdo') {
          if (Number.isFinite(arriveV) && Number.isFinite(returnV) && returnV >= arriveV) {
            retDistV = returnV - arriveV;
            if (retDistEl && document.activeElement !== retDistEl) {
              retDistEl.value = fmt(retDistV);
              retDistEl.dataset.manual = '1';
            }
          }
        }

        const showGo = (Number.isFinite(leaveV) && Number.isFinite(arriveV) && arriveV >= leaveV)
          ? (arriveV - leaveV) : oneWayV;
        const showAll = (Number.isFinite(leaveV) && Number.isFinite(returnV) && returnV >= leaveV)
          ? (returnV - leaveV)
          : ((Number.isFinite(showGo) && Number.isFinite(retDistV)) ? (showGo + retDistV) : NaN);

        if (distPrev) distPrev.textContent = Number.isFinite(showGo) ? fmt(showGo) : '-';
        if (roundPrev) roundPrev.textContent = Number.isFinite(showAll) ? fmt(showAll) : '-';
      }
    } finally {
      isSyncing = false;
    }
  };

  // ===== Cascade v2: เติมเฉพาะช่องว่าง/ค่าที่ระบบเคยเติมเอง ห้ามทับค่าผู้ใช้ =====
  // marker t.__odoAuto[field]=true = ค่าถูกคำนวณโดยระบบ (เขียนทับได้)
  // ไม่มี marker / false = ค่าผู้ใช้กรอก (ห้ามแตะเด็ดขาด)
  window.cascadeAllOdometers = function() {
    const list = (typeof trips !== 'undefined' && Array.isArray(trips)) ? trips : (window.trips || []);
    if (!Array.isArray(list) || list.length === 0) return;

    const ordered = typeof window.sortTripsUnified === 'function'
      ? window.sortTripsUnified(list)
      : [...list].sort((a, b) => (parseInt(a.tripNo) || 0) - (parseInt(b.tripNo) || 0));

    const isAuto = (t, f) => !!(t.__odoAuto && t.__odoAuto[f] === true);
    const setAuto = (t, f, v) => {
      t[f] = fmt(v);
      t.__odoAuto = t.__odoAuto || {};
      t.__odoAuto[f] = true;
      dirtyTrips.add(t); // mark — ค่อย stamp updatedAt รอบเดียวหลังลูปจบ
    };
    const clearAuto = (t, f) => { if (t.__odoAuto) t.__odoAuto[f] = false; };
    // เขียนได้เฉพาะ: ช่องว่าง หรือช่องที่เป็น auto อยู่แล้ว
    const canWrite = (t, f) => {
      const v = toNum(t[f]);
      return !Number.isFinite(v) || isAuto(t, f);
    };

    const warnings = [];
    let changed = false;
    // timestamp เดียวทั้งรอบ — stamp updatedAt ให้เที่ยวที่ถูกแก้เพียงครั้งเดียวท้ายลูป
    // กันค่าหลากหลายตัวเลขพุ่งขึ้น RTDB พร้อมกันหลายแถว (LWW per-record)
    const cascadeTs = Date.now();
    const dirtyTrips = new Set();
    // ไมล์วิ่งต่อเนื่องเฉพาะในคันเดียวกัน — เทียบ returnOdu ตัวก่อนหน้าของทะเบียนเดียวกันเท่านั้น
    // (เที่ยวเก่าที่ไม่มี plate รวมกลุ่ม '' ไว้ด้วยกัน — รองรับข้อมูลเดี่ยวคันก่อนมีระบบ fleet)
    const lastReturnByPlate = {};

    for (let i = 0; i < ordered.length; i++) {
      const curr = ordered[i];
      if (!curr) continue;
      const plateKey = String(curr.plate || '').trim();
      const tag = `เที่ยว #${curr.tripNo || i + 1} (${curr.date || '?'})`;

      // ---- 1) ตรวจสอบค่าที่มีอยู่: ห้ามเดา/ซ่อมเงียบๆ ----
      let l = toNum(curr.leaveOdo);
      let a = toNum(curr.arriveOdo);
      let r = toNum(curr.returnOdo);
      let d = toNum(curr.loadedDist);

      // จดตำแหน่งไมล์ล่าสุดของคันนี้ — ใช้เป็นฐาน chain ของเที่ยวถัดไป (รวมเที่ยวที่ข้อมูลเพี้ยน)
      const recordReturn = () => {
        const rv = toNum(curr.returnOdo);
        if (Number.isFinite(rv) && rv > 0) lastReturnByPlate[plateKey] = rv;
      };

      if (Number.isFinite(l) && Number.isFinite(a) && a < l) {
        recordReturn();
        warnings.push(`${tag}: เลขไมล์ถึง (${curr.arriveOdo}) น้อยกว่าเลขไมล์ออก (${curr.leaveOdo}) — หยุดคำนวณเที่ยวนี้`);
        continue;
      }
      if (Number.isFinite(a) && Number.isFinite(r) && r < a) {
        recordReturn();
        warnings.push(`${tag}: เลขไมล์กลับ (${curr.returnOdo}) น้อยกว่าเลขไมล์ถึง (${curr.arriveOdo}) — หยุดคำนวณเที่ยวนี้`);
        continue;
      }

      // ---- 2) ต่อเนื่องไมล์ขาออก (chain) — เฉพาะคันเดียวกัน ----
      const prevReturn = lastReturnByPlate[plateKey];
      {
        if (Number.isFinite(prevReturn) && prevReturn > 0) {
          if (!Number.isFinite(l)) {
            setAuto(curr, 'leaveOdo', prevReturn); changed = true;
            l = prevReturn;
          } else if (isAuto(curr, 'leaveOdo')) {
            if (l !== prevReturn) { setAuto(curr, 'leaveOdo', prevReturn); changed = true; l = prevReturn; }
          } else if (Math.abs(l - prevReturn) > 0.001) {
            warnings.push(`${tag}: เลขไมล์ออก (${curr.leaveOdo}) ไม่ตรงกับไมล์กลับเที่ยวก่อน (${fmt(prevReturn)}) — คงค่าที่กรอกไว้`);
          }
        }
      }

      // ---- 3) คำนวณ/เติมเฉพาะช่องว่างหรือค่า auto ----
      // arriveOdo: ใช้ leaveOdo + loadedDist
      if (canWrite(curr, 'arriveOdo')) {
        if (Number.isFinite(l) && Number.isFinite(d) && d >= 0) {
          const expected = l + d;
          if (!Number.isFinite(a) || isAuto(curr, 'arriveOdo')) {
            if (!Number.isFinite(a) || Math.abs(a - expected) > 0.001) { setAuto(curr, 'arriveOdo', expected); changed = true; a = expected; }
          }
        }
      }
      // loadedDist: ใช้ arriveOdo - leaveOdo (เมื่อยังไม่มี)
      if (canWrite(curr, 'loadedDist') && !Number.isFinite(d)) {
        if (Number.isFinite(l) && Number.isFinite(a) && a >= l) {
          setAuto(curr, 'loadedDist', a - l); changed = true; d = a - l;
        }
      }
      // returnOdo: ใช้ arriveOdo + loadedDist (ถือว่าขากลับเท่าขาไป ถ้าไม่ได้ระบุ)
      if (canWrite(curr, 'returnOdo')) {
        if (Number.isFinite(a) && Number.isFinite(d) && d >= 0) {
          const expected = a + d;
          if (!Number.isFinite(r) || isAuto(curr, 'returnOdo')) {
            if (!Number.isFinite(r) || Math.abs(r - expected) > 0.001) { setAuto(curr, 'returnOdo', expected); changed = true; r = expected; }
          }
        }
      }
      // เคลียร์ marker ของ field ที่มีค่าจริงและไม่ใช่ auto (กัน marker ค้าง)
      ['leaveOdo', 'arriveOdo', 'returnOdo', 'loadedDist'].forEach(f => {
        const v = toNum(curr[f]);
        if (Number.isFinite(v) && !isAuto(curr, f)) clearAuto(curr, f);
      });

      // จด returnOdo สุดท้าย (รวมค่าที่ auto-fill รอบนี้) เป็นฐาน chain ของเที่ยวคันเดียวกันถัดไป
      recordReturn();
    }

    // stamp updatedAt ให้เฉพาะเที่ยวที่ถูก auto-fill จริง — ครั้งเดียวต่อเที่ยว ด้วย timestamp เดียวกันทั้งชุด
    dirtyTrips.forEach(t => { t.updatedAt = cascadeTs; changed = true; });

    if (warnings.length) {
      window.__LAST_ODO_WARNINGS__ = warnings;
      warnings.forEach(w => { try { console.warn('[OdoCascade]', w); } catch (e) {} });
      try {
        if (typeof window.showToast === 'function') {
          window.showToast(`ระบบไมล์: พบ ${warnings.length} จุดต้องตรวจสอบ — ${warnings[0]}`, 'warning');
        }
      } catch (e) {}
    } else {
      window.__LAST_ODO_WARNINGS__ = [];
    }

    if (changed && typeof KEY_TRIPS !== 'undefined') {
      try { localStorage.setItem(KEY_TRIPS, JSON.stringify(list)); } catch (e) {}
    }
  };

  if (typeof window.fillTripForm === 'function' && !window.fillTripForm.__safeHook) {
    const origFill = window.fillTripForm;
    window.fillTripForm = function(t) {
      ensureTripFormLayout();
      origFill.apply(this, arguments);
      const l = toNum(t.leaveOdo), a = toNum(t.arriveOdo), r = toNum(t.returnOdo);
      const oneWayEl = document.getElementById('fOneWayDist');
      const retDistEl = document.getElementById('fReturnDist');
      const go = (Number.isFinite(l) && Number.isFinite(a) && a >= l) ? (a - l) : toNum(t.loadedDist);
      if (oneWayEl) oneWayEl.value = Number.isFinite(go) ? fmt(go) : '';
      if (retDistEl) {
        const back = (Number.isFinite(a) && Number.isFinite(r) && r >= a) ? (r - a) : go;
        retDistEl.value = Number.isFinite(back) ? fmt(back) : '';
        retDistEl.dataset.manual = (Number.isFinite(go) && Number.isFinite(back) && Math.abs(go - back) > 0.001) ? '1' : '0';
      }
      window.syncKhomongFlow('init');
    };
    window.fillTripForm.__safeHook = true;
  }

  if (typeof window.saveTrips === 'function' && !window.saveTrips.__safeHook) {
    const origSave = window.saveTrips;
    window.saveTrips = function() {
      window.cascadeAllOdometers();
      return origSave.apply(this, arguments);
    };
    window.saveTrips.__safeHook = true;
  }

  // รับข้อความดิบจาก scan.js (OCR/Gemini) → ดึง "ระยะทางขาเดียว" มาเติมช่องที่เกี่ยวข้อง
  // แทนการดัก window.fetch แบบเดิมที่เปราะและอ่าน response ซ้ำโดยไม่จำเป็น
  window.khomongNoteScannedText = function(text) {
    const km = parseOneWayKm(text);
    if (!Number.isFinite(km) || km <= 0) return NaN;
    window.__LAST_SCAN_TEXT__ = `ระยะทาง (ขาเดียว) ${km} กม.`;
    const scanDist = findFieldByKeyword('ระยะทางขาเดียว');
    if (scanDist && scanDist.kind === 'input') {
      scanDist.el.value = fmt(km);
    }
    fillMainFormQuietlyIfOpen({ oneWayKm: km });
    window.syncKhomongFlow('scanDist');
    return km;
  };

  // MutationObserver เป็น safety net — debounce กันรันถี่ตอน render ทีเดียวหลาย node
  // และสนใจเฉพาะตอน modal ฟอร์ม/สแกนเปิดอยู่ (mutation จากตาราง/toast ไม่เกี่ยว)
  let odoMoTimer = null;
  const mo = new MutationObserver(() => {
    if (odoMoTimer) return;
    odoMoTimer = setTimeout(() => {
      odoMoTimer = null;
      const scanModal = document.getElementById('scanModal');
      const tripModal = document.getElementById('tripModal');
      const scanOpen = scanModal && !scanModal.classList.contains('hidden');
      const formOpen = tripModal && !tripModal.classList.contains('hidden');
      if (!scanOpen && !formOpen) return;
      ensureTripFormLayout();
      linkScanStartOdometer('init');
    }, 120);
  });
  mo.observe(document.body, { childList: true, subtree: true });

  window.syncKhomongFlow('init');
})();
