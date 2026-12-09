// ===== trip-form — split from app.js (load order matters) =====

// ==========================================
// 9. FORM HANDLERS
// ==========================================

const TRIP_FORM_FIELD_IDS = [
  'fDate', 'fTripNo', 'fTicketNo', 'fDestination',
  'fLeaveTime', 'fLeaveOdo', 'fArriveTime', 'fArriveOdo',
  'fPourStart', 'fPourEnd', 'fReturnTime', 'fReturnOdo',
  'fCubes', 'fRemark', 'fOneWayDist', 'fReturnDist'
];

function getTripFormSnapshot() {
  const snap = {};
  TRIP_FORM_FIELD_IDS.forEach(id => {
    const el = document.getElementById(id);
    if (el) snap[id] = el.value || '';
  });
  return snap;
}

function tripSnapshotHasUserData(snap) {
  const autoOnly = new Set(['fDate', 'fTripNo', 'fLeaveTime']);
  return TRIP_FORM_FIELD_IDS.some(id => {
    if (autoOnly.has(id)) return false;
    return String(snap[id] || '').trim() !== '';
  });
}

function saveTripDraft() {
  const editIdEl = document.getElementById('editTripId');
  if (editIdEl && editIdEl.value) return;
  const snap = getTripFormSnapshot();
  if (!tripSnapshotHasUserData(snap)) {
    clearTripDraft();
    return;
  }
  try {
    localStorage.setItem(KEY_TRIP_DRAFT, JSON.stringify({ savedAt: Date.now(), values: snap }));
  } catch (e) {}
}

function restoreTripDraft() {
  try {
    const raw = localStorage.getItem(KEY_TRIP_DRAFT);
    if (!raw) return false;
    const data = JSON.parse(raw);
    const values = data && data.values ? data.values : null;
    if (!values) return false;
    TRIP_FORM_FIELD_IDS.forEach(id => {
      const el = document.getElementById(id);
      if (el && Object.prototype.hasOwnProperty.call(values, id)) el.value = values[id] || '';
    });
    return true;
  } catch (e) {
    return false;
  }
}

function clearTripDraft() {
  try { localStorage.removeItem(KEY_TRIP_DRAFT); } catch (e) {}
}

function onTripModalFormInput() {
  const modal = document.getElementById('tripModal');
  if (!modal || modal.classList.contains('hidden')) return;
  const editIdEl = document.getElementById('editTripId');
  if (editIdEl && editIdEl.value) {
    tripFormDirty = true;
  } else {
    saveTripDraft();
    tripFormDirty = false;
  }
}

function onScanModalFormInput() {
  const modal = document.getElementById('scanModal');
  if (!modal || modal.classList.contains('hidden')) return;
  scanFormDirty = true;
}

function initFormDraftTracking() {
  const tripModal = document.getElementById('tripModal');
  if (tripModal && !tripModal.dataset.draftBound) {
    tripModal.dataset.draftBound = '1';
    tripModal.addEventListener('input', onTripModalFormInput);
    tripModal.addEventListener('change', onTripModalFormInput);
  }
  const scanModal = document.getElementById('scanModal');
  if (scanModal && !scanModal.dataset.draftBound) {
    scanModal.dataset.draftBound = '1';
    scanModal.addEventListener('input', onScanModalFormInput);
    scanModal.addEventListener('change', onScanModalFormInput);
  }
}

function openTripModal(editId = null) {
  if (!checkOwner()) return;
  const modal = document.getElementById('tripModal');
  const title = document.getElementById('tripModalTitle');
  const editIdEl = document.getElementById('editTripId');

  editIdEl.value = editId || '';
  tripFormDirty = false;
  if (editId) {
    const t = trips.find(x => x.id === editId);
    if (!t) return;
    title.textContent = `แก้ไขเที่ยววิ่งที่ ${t.tripNo}`;
    fillTripForm(t);
  } else {
    title.textContent = 'เพิ่มเที่ยววิ่งใหม่';
    resetTripForm();
    if (restoreTripDraft()) {
      showToast('กู้คืนข้อมูลร่างล่าสุดแล้ว');
    }
  }
  tripModalSkipCloseConfirm = false;
  if (typeof syncMapFormDefaults === 'function') syncMapFormDefaults(!!editId);

  autoCalcFormDist();
  modal.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  pushModalHistory('tripModal');

  bindSequentialAutoFocus();
  setTimeout(() => {
    const firstTarget = !editId
      ? (document.getElementById('fTicketNo') || document.getElementById('fDestination'))
      : document.getElementById('fDestination');
    if (firstTarget && firstTarget.offsetParent !== null) {
      firstTarget.focus();
    }
  }, 60);
}

function fillTripForm(t) {
  document.getElementById('fDate').value = t.date;
  document.getElementById('fTripNo').value = t.tripNo;
  document.getElementById('fTicketNo').value = t.ticketNo || '';
  document.getElementById('fDestination').value = t.destination;
  document.getElementById('fLeaveTime').value = t.leaveTime || '';
  document.getElementById('fLeaveOdo').value = t.leaveOdo || '';
  document.getElementById('fArriveTime').value = t.arriveTime || '';
  document.getElementById('fArriveOdo').value = t.arriveOdo || '';
  document.getElementById('fPourStart').value = t.pourStart || '';
  document.getElementById('fPourEnd').value = t.pourEnd || '';
  document.getElementById('fReturnTime').value = t.returnTime || '';
  document.getElementById('fReturnOdo').value = t.returnOdo || '';
  document.getElementById('fCubes').value = t.cubes || '';
  document.getElementById('fRemark').value = t.remark || '';
  const tm = document.getElementById('tripModal');
  if (tm) tm.dataset.mapDist = t.mapDist || '';
}

function resetTripForm() {
  const today = getTodayInputDate();
  const ordered = trips.length ? sortTripsUnified(trips) : [];
  const last = ordered.length > 0 ? ordered[ordered.length - 1] : null;
  document.getElementById('fDate').value = today;
  document.getElementById('fTripNo').value = getNextTripNoForDate(today);
  document.getElementById('fTicketNo').value = '';
  document.getElementById('fDestination').value = '';
  document.getElementById('fLeaveTime').value = getNowHHMM();
  document.getElementById('fLeaveOdo').value = (last && last.returnOdo) ? last.returnOdo : '';
  ['fArriveTime', 'fArriveOdo', 'fPourStart', 'fPourEnd', 'fReturnTime', 'fReturnOdo', 'fCubes', 'fRemark'].forEach(id => {
    document.getElementById(id).value = '';
  });
}

function closeTripModal() {
  try {
    closeTripModalInternal();
  } catch (e) {
    const m = document.getElementById('tripModal');
    if (m) m.classList.add('hidden');
  }
}

function closeTripModalInternal() {
  const modal = document.getElementById('tripModal');
  modal.classList.add('hidden');
  document.body.style.overflow = '';
  popModalHistoryIfNeeded();
  tripFormDirty = false;
  tripModalSkipCloseConfirm = false;
}

function requestCloseTripModal(afterClose) {
  const modal = document.getElementById('tripModal');
  if (!modal || modal.classList.contains('hidden')) {
    if (typeof afterClose === 'function') afterClose();
    return;
  }
  if (!tripFormDirty || tripModalSkipCloseConfirm) {
    closeTripModal();
    if (typeof afterClose === 'function') afterClose();
    return;
  }
  askConfirm(
    'มีข้อมูลที่ยังไม่ได้บันทึก',
    'ต้องการปิดแบบไม่บันทึกข้อมูลหรือไม่? (โหมดแก้ไขจะไม่ถูกเก็บเป็นร่าง)',
    'ปิดโดยไม่บันทึก',
    () => {
      const editIdEl = document.getElementById('editTripId');
      if (editIdEl && !editIdEl.value) clearTripDraft();
      tripFormDirty = false;
      closeTripModal();
      if (typeof afterClose === 'function') afterClose();
    },
    { skipHistory: true }
  );
}

function updateTripRemark(id, val) {
  if (!checkOwner()) return;
  const t = trips.find(x => x.id === id);
  if (t) {
    t.remark = val;
    t.synced = false;
    t.updatedAt = Date.now();
    saveTrips();
    showToast('บันทึกหมายเหตุแล้ว');
  }
}

async function saveTripForm(e) {
  e.preventDefault();
  if (!checkOwner()) return;

  const mode = e.submitter ? e.submitter.value : 'save';
  const editId = document.getElementById('editTripId').value;
  const dist = autoCalcFormDist();
  const vehProfile = getTripProfile();
  const tripModalEl = document.getElementById('tripModal');
  // ตอนแก้ไข: คงทะเบียน/คนขับเดิมของเที่ยวไว้ (อย่าให้เปลี่ยนคันตาม profile ปัจจุบัน)
  const prevForVehicle = editId ? trips.find(x => x.id === editId) : null;

  const item = {
    id: editId || ('trip-' + Date.now()),
    date: document.getElementById('fDate').value.trim(),
    tripNo: parseInt(document.getElementById('fTripNo').value, 10) || 1,
    ticketNo: extractLastSixDocNo(document.getElementById('fTicketNo').value),
    plate: String((prevForVehicle && prevForVehicle.plate) || vehProfile.plate || '').trim(),
    driver: String((prevForVehicle && prevForVehicle.driver) || vehProfile.driver || '').trim(),
    mapDist: (tripModalEl && tripModalEl.dataset.mapDist) || '',
    origin: LOCKED_ORIGIN_NAME,
    destination: document.getElementById('fDestination').value.trim(),
    leaveTime: document.getElementById('fLeaveTime').value.trim(),
    leaveOdo: document.getElementById('fLeaveOdo').value.trim(),
    arriveTime: document.getElementById('fArriveTime').value.trim(),
    arriveOdo: document.getElementById('fArriveOdo').value.trim(),
    loadedDist: dist !== '' ? String(dist) : '',
    pourStart: document.getElementById('fPourStart').value.trim(),
    pourEnd: document.getElementById('fPourEnd').value.trim(),
    returnTime: document.getElementById('fReturnTime').value.trim(),
    returnOdo: document.getElementById('fReturnOdo').value.trim(),
    cubes: document.getElementById('fCubes').value.trim(),
    remark: document.getElementById('fRemark').value.trim(),
    synced: false,
    updatedAt: Date.now()
  };

  // เก็บ __odoAuto เฉพาะ field ที่ผู้ใช้ไม่ได้แก้ค่า (กัน cascade เขียนทับค่าที่เพิ่งกรอกเอง)
  const prevTrip = editId ? trips.find(x => x.id === editId) : null;
  if (prevTrip && prevTrip.__odoAuto && typeof prevTrip.__odoAuto === 'object') {
    const keepAuto = {};
    ['leaveOdo', 'arriveOdo', 'returnOdo', 'loadedDist'].forEach(f => {
      if (prevTrip.__odoAuto[f] === true && String(prevTrip[f] ?? '') === String(item[f] ?? '')) {
        keepAuto[f] = true;
      }
    });
    if (Object.keys(keepAuto).length) item.__odoAuto = keepAuto;
  }

  if (editId) {
    const idx = trips.findIndex(x => x.id === editId);
    if (idx !== -1) trips[idx] = item;
  } else {
    trips.unshift(item);
  }

  saveTrips();
  renderTrips();
  tripFormDirty = false;
  tripModalSkipCloseConfirm = true;
  clearTripDraft();
  closeTripModal();
  tripModalSkipCloseConfirm = false;

  if (mode === 'sync') {
    await syncSingle(item.id);
  } else {
    showToast('บันทึกข้อมูลเรียบร้อย');
  }
}

function stampInput(id) {
  document.getElementById(id).value = getNowHHMM();
}

function autoCalcFormDist() {
  const a = parseFloat(document.getElementById('fLeaveOdo').value);
  const b = parseFloat(document.getElementById('fArriveOdo').value);
  const diff = (!isNaN(a) && !isNaN(b) && b >= a) ? (b - a) : '';
  const el = document.getElementById('fDistPreview');
  if (el) el.textContent = diff !== '' ? diff : '-';
  return diff;
}


function sanitizeThaiText(rawText) {
  if (typeof rawText !== "string") return "";
  let cleaned = rawText
    .normalize("NFC")
    .replace(/\u25CC/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned || cleaned === "-") return "";
  cleaned = cleaned.replace(/^[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]+/g, "").trim();
  // Strip HTML tags — กัน XSS จากข้อมูล OCR/ผู้ใช้ก่อนนำไปแสดง
  cleaned = cleaned.replace(/<[^>]*>/g, "").replace(/&lt;|&gt;|&quot;|&#0?39;|&amp;/gi, " ").replace(/\s+/g, " ").trim();
  const validChars = cleaned.match(/[ก-๙A-Za-z0-9]/g) || [];
  return validChars.length >= 2 ? cleaned : "";
}

function toSafeNum(val) {
  if (val === null || val === undefined || val === "" || val === "-") return null;
  const n = Number(String(val).replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : null;
}

function isTripComplete(t) {
  if (!t) return false;
  const dest = sanitizeThaiText(t.destination || "");
  const ticket = String(t.ticketNo || "").trim();
  const leaveTime = String(t.leaveTime || "").trim();
  const arriveTime = String(t.arriveTime || "").trim();
  const returnTime = String(t.returnTime || "").trim();
  const leaveOdo = toSafeNum(t.leaveOdo);
  const arriveOdo = toSafeNum(t.arriveOdo);
  const cubes = toSafeNum(t.cubes);

  const hasValidDest = dest.length > 0;
  const hasValidTicket = /^\d{6}$/.test(ticket);
  const hasTimes = leaveTime && leaveTime !== "-" && arriveTime && arriveTime !== "-" && returnTime && returnTime !== "-";
  const hasOdo = leaveOdo !== null && leaveOdo > 0 && arriveOdo !== null && arriveOdo >= leaveOdo;
  const hasCubes = cubes !== null && cubes > 0;

  return Boolean(hasValidDest && hasValidTicket && hasTimes && hasOdo && hasCubes);
}

function quickStamp(id, field) {
  if (!checkOwner()) return;
  const t = trips.find(x => x.id === id);
  if (!t) return;
  t[field] = getNowHHMM();
  t.synced = false;
  t.updatedAt = Date.now();
  saveTrips();
  renderTrips();
  showToast(`ลงเวลา ${t[field]} สำเร็จ`);
}

function openGoogleMapsRoute() {
  const origin = (document.getElementById('fOrigin') || {}).value || 'Plant';
  const dest = (document.getElementById('fDestination') || {}).value || '';
  if (!dest) {
    showToast('กรุณาระบุชื่อหน่วยงานก่อนค้นหาเส้นทาง');
    return;
  }
  const url = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(dest)}&travelmode=driving`;
  window.open(url, '_blank');
}
