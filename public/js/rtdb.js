// ===== rtdb — split from app.js (load order matters) =====

// ==========================================
// 15. FIREBASE RTDB REALTIME SYNC (แชร์ข้อมูลทุกเครื่อง)
// ==========================================
// ดีไซน์: localStorage ยังเป็น source of truth ของเครื่องนั้น
// - push แบบ per-record ผ่าน update() (ไม่เขียนทับทั้ง node)
// - ลบรายการ = เขียน tombstone {__deleted:true, deletedAt} แทนค่านจริง
// - ชนกันใช้ updatedAt (ms) ของแต่ละ record ตัดสินผู้ชนะ (last-writer-wins)
// - ไม่ push จนกว่าจะได้รับ snapshot แรกจาก remote (rtdbReady)

let rtdbPushTimer = null;
let rtdbReady = false;
let rtdbListening = false;
let rtdbLastSynced = null; // id -> snapshot ของ live trips บน remote (ใช้เทียบ diff)

function getRTDB() {
  try {
    if (typeof firebase !== 'undefined' && firebase.database) {
      return firebase.database();
    }
  } catch (e) {}
  return null;
}

function tripsToRTDBMap(list) {
  const map = {};
  (Array.isArray(list) ? list : []).forEach(t => {
    if (t && t.id) map[String(t.id)] = Object.assign({}, t);
  });
  return map;
}

// JSON stringify ที่ sort key — ใช้เทียบข้อมูลกันโดยไม่สนลำดับ key
function stableRTDBValue(v) {
  if (Array.isArray(v)) return v.map(stableRTDBValue);
  if (v && typeof v === 'object') {
    const o = {};
    Object.keys(v).sort().forEach(k => { o[k] = stableRTDBValue(v[k]); });
    return o;
  }
  return v;
}
function stableRTDBJSON(v) { return JSON.stringify(stableRTDBValue(v)); }

function tripUpdatedAt(t) {
  const n = Number(t && t.updatedAt);
  return Number.isFinite(n) ? n : 0;
}

function isRTDBTombstone(obj) {
  return !!(obj && typeof obj === 'object' && obj.__deleted === true);
}

// คำนวณส่วนต่างระหว่าง local กับ remote snapshot ล่าสุด
// updates: id -> trip object ที่ต้องเขียนทับ   deletions: id ที่ต้องกลายเป็น tombstone
function computeRTDBChanges() {
  const localMap = tripsToRTDBMap(trips);
  const base = rtdbLastSynced || {};
  const updates = {};
  const deletions = [];
  Object.keys(localMap).forEach(id => {
    const b = base[id];
    if (!b || stableRTDBJSON(b) !== stableRTDBJSON(localMap[id])) updates[id] = localMap[id];
  });
  Object.keys(base).forEach(id => {
    if (!localMap[id]) deletions.push(id);
  });
  return { updates, deletions };
}

// คืนค่า true ถ้าเพิ่งมี import/restore แบบ "แทนที่ทั้งหมด" — ใช้ครั้งเดียวแล้วหมดอายุใน 10 นาที
function consumeRTDBReplaceFlag() {
  try {
    const ts = parseInt(localStorage.getItem(KEY_RTDB_REPLACE) || '0', 10);
    localStorage.removeItem(KEY_RTDB_REPLACE);
    return !!ts && (Date.now() - ts) < 10 * 60 * 1000;
  } catch (e) { return false; }
}

// apply snapshot จาก remote: merge ด้วยกฎ LWW ต่อ record
// - remote live vs local: updatedAt สูงกว่าชนะ (เสมอกัน → remote)
// - remote tombstone: ลบ local เฉพาะเมื่อ local ไม่ได้แก้หลังเวลาลบ
// - replaceMode (หลัง import): ไม่ดึงรายการที่มีเฉพาะบน remote กลับมา
function applyRemoteTripsState(snapVal) {
  const remoteLive = {};
  const remoteDel = {};
  if (snapVal && typeof snapVal === 'object') {
    Object.keys(snapVal).forEach(k => {
      const o = snapVal[k];
      if (!o || typeof o !== 'object') return;
      const id = String(o.id || k);
      if (isRTDBTombstone(o)) remoteDel[id] = Number(o.deletedAt) || 0;
      else remoteLive[id] = o;
    });
  }

  // โหมด replace: รายการที่มีเฉพาะบน remote จะไม่ถูก merge กลับ
  // → computeRTDBChanges จะเห็นว่า id หายไปจาก local และเขียน tombstone ลบทิ้ง
  const replaceMode = consumeRTDBReplaceFlag();

  const localById = new Map();
  (Array.isArray(trips) ? trips : []).forEach(t => {
    if (t && t.id) localById.set(String(t.id), t);
  });

  const merged = [];
  Object.keys(remoteLive).forEach(id => {
    const robj = remoteLive[id];
    const local = localById.get(id);
    if (local) {
      localById.delete(id);
      // local แก้หลัง remote → ชนะ (จะถูก push ทับกลับใน queueTripsPush)
      if (tripUpdatedAt(local) > tripUpdatedAt(robj)) merged.push(local);
      else merged.push(robj);
    } else if (!replaceMode) {
      merged.push(robj);
    }
  });
  localById.forEach((local, id) => {
    const delAt = remoteDel[id] || 0;
    // ถูกลบบน remote แล้วและ local ไม่มีการแก้หลังเวลาลบ → ตกหล่นตาม remote
    if (delAt > 0 && tripUpdatedAt(local) <= delAt) return;
    merged.push(local);
  });

  const wasReady = rtdbReady;
  rtdbLastSynced = remoteLive;
  rtdbReady = true;

  const sorted = sortTripsUnified(merged);
  const changed = stableRTDBJSON(sorted) !== stableRTDBJSON(trips);
  if (changed) {
    trips.length = 0;
    for (const item of sorted) trips.push(item);
    window.trips = trips;
    saveTrips();
    renderTrips();
  }
  // ครั้งแรกที่ sync สำเร็จ หรือมีส่วน local นำ remote → push ส่วนต่างขึ้นไป
  if (!wasReady || changed) queueTripsPush(0);
}

function pushTripsToRTDB() {
  if (!rtdbReady || currentRole !== 'owner') return;
  const db = getRTDB();
  if (!db) return;
  const { updates, deletions } = computeRTDBChanges();
  if (!Object.keys(updates).length && !deletions.length) return;

  const now = Date.now();
  const payload = {};
  Object.keys(updates).forEach(id => { payload[id] = updates[id]; });
  deletions.forEach(id => {
    payload[id] = { id: String(id), __deleted: true, deletedAt: now };
  });

  const nextSynced = Object.assign({}, rtdbLastSynced || {});
  Object.keys(updates).forEach(id => { nextSynced[id] = updates[id]; });
  deletions.forEach(id => { delete nextSynced[id]; });

  db.ref('trips').update(payload).then(() => {
    rtdbLastSynced = nextSynced;
  }).catch(err => {
    // ยังไม่อัปเดต baseline — diff จะถูก push ซ้ำในรอบถัดไปโดยอัตโนมัติ
    console.warn('RTDB push failed:', err);
  });
}

// เจ้าของอย่างเดียวที่เขียนขึ้น RTDB (debounce กันเขียนถี่)
function queueTripsPush(delay = 800) {
  if (currentRole !== 'owner') return;
  clearTimeout(rtdbPushTimer);
  rtdbPushTimer = setTimeout(() => {
    rtdbPushTimer = null;
    pushTripsToRTDB();
  }, Math.max(0, delay));
}

function detachRTDBSync() {
  try {
    const db = getRTDB();
    if (db) db.ref('trips').off('value');
  } catch (e) {}
  rtdbListening = false;
  rtdbReady = false;
  rtdbLastSynced = null;
}

function initRTDBSync() {
  // ทุก role อ่าน remote ได้ (โหมดผู้ชมต้องเห็นข้อมูลด้วย)
  // การเขียนถูกกันไว้ที่ queueTripsPush/pushTripsToRTDB ว่า owner เท่านั้น
  if (rtdbListening) return;
  const db = getRTDB();
  if (!db) return;
  rtdbListening = true;

  // .on('value') ครั้งแรกคือ initial snapshot — ไม่ต้อง once() แยกและไม่พลาด event ระหว่างนั้น
  db.ref('trips').on('value', snap => {
    try {
      applyRemoteTripsState(snap.val());
    } catch (e) {
      console.warn('RTDB apply failed:', e);
    }
  }, err => {
    rtdbListening = false;
    rtdbReady = false;
    console.warn('RTDB listen failed:', err);
  });
}
