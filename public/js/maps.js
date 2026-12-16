// ===== maps — split from app.js (load order matters) =====

// ==========================================
// MAP DISTANCE (ระยะทางจากแผนที่ถนนจริง)
// ==========================================
// ใช้ Nominatim (OpenStreetMap) แปลงชื่อสถานที่เป็นพิกัด
// และ OSRM คำนวณระยะทางขับรถจริง (กม.) — ไม่ต้องใช้ API key
// ผลลัพธ์ถูก cache ใน localStorage (สถานที่ 30 วัน, เส้นทาง 30 วัน)
// ข้อจำกัด: ต้องออนไลน์เมื่อต้องค้นหาครั้งแรก — ครั้งถัดไปอ่านจาก cache ได้

const GEO_CACHE_KEY = 'mixer_geo_cache_v1';
const ROUTE_CACHE_KEY = 'mixer_route_cache_v1';
const GEO_CACHE_TTL = 30 * 24 * 60 * 60 * 1000;
const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
const OSRM_URL = 'https://router.project-osrm.org/route/v1/driving';

function geoNormKey(s) {
  return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function loadGeoStore(key) {
  try {
    const raw = localStorage.getItem(key);
    const obj = raw ? JSON.parse(raw) : {};
    return obj && typeof obj === 'object' ? obj : {};
  } catch (e) { return {}; }
}

function saveGeoStore(key, obj) {
  try {
    localStorage.setItem(key, JSON.stringify(obj));
  } catch (e) {}
}

// ==========================================
// GEOCODING (Nominatim)
// ==========================================
async function geocodePlace(name) {
  const q = geoNormKey(name);
  if (!q) return null;

  const store = loadGeoStore(GEO_CACHE_KEY);
  const hit = store[q];
  if (hit && hit.lat != null && hit.lon != null && (Date.now() - (hit.ts || 0)) < GEO_CACHE_TTL) {
    return { lat: hit.lat, lon: hit.lon, label: hit.label || name };
  }

  const url = NOMINATIM_URL
    + '?format=jsonv2&limit=1&countrycodes=th&accept-language=th'
    + '&q=' + encodeURIComponent(String(name).trim());
  const resp = await fetch(url, { headers: { 'Accept': 'application/json' } });
  if (!resp.ok) throw new Error('geocode http ' + resp.status);
  const rows = await resp.json();
  const first = Array.isArray(rows) && rows[0];
  if (!first) return null;

  const lat = parseFloat(first.lat);
  const lon = parseFloat(first.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;

  const entry = { lat, lon, label: first.display_name || name, ts: Date.now() };
  store[q] = entry;
  saveGeoStore(GEO_CACHE_KEY, store);
  return { lat, lon, label: entry.label };
}

// เรียก OSRM ด้วยพิกัดที่ resolve แล้ว — คืนระยะทาง กม. (2 ตำแหน่ง)
async function osrmRouteKm(origin, dest) {
  const url = OSRM_URL + '/' + origin.lon + ',' + origin.lat + ';' + dest.lon + ',' + dest.lat
    + '?overview=false&steps=false';
  const resp = await fetch(url, { headers: { 'Accept': 'application/json' } });
  if (!resp.ok) throw new Error('route http ' + resp.status);
  const data = await resp.json();
  const meters = data && data.routes && data.routes[0] && data.routes[0].distance;
  if (!Number.isFinite(meters) || meters < 0) return null;
  return Math.round((meters / 1000) * 100) / 100;
}

// ==========================================
// ROUTING (OSRM — ระยะทางขับรถจริง)
// ==========================================
async function getRouteDistanceKm(originName, destName) {
  const oKey = geoNormKey(originName);
  const dKey = geoNormKey(destName);
  if (!oKey || !dKey) return null;
  if (oKey === dKey) return 0;

  const routeKey = oKey + '→' + dKey;
  const store = loadGeoStore(ROUTE_CACHE_KEY);
  const hit = store[routeKey];
  if (hit && Number.isFinite(hit.km) && (Date.now() - (hit.ts || 0)) < GEO_CACHE_TTL) {
    return hit.km;
  }

  const [origin, dest] = await Promise.all([
    geocodePlace(originName),
    geocodePlace(destName)
  ]);
  if (!origin || !dest) return null;

  const km = await osrmRouteKm(origin, dest);
  if (km === null) return null;
  store[routeKey] = { km, ts: Date.now() };
  saveGeoStore(ROUTE_CACHE_KEY, store);
  return km;
}

// ==========================================
// PLANT PIN (พิกัดแพลนท์ที่ผู้ใช้ตั้งไว้ — ใช้เป็นต้นทางคงที่)
// ==========================================
// เก็บ {lat, lon, label, query, ts} ใน localStorage — geocode ครั้งเดียวตอนตั้งค่า
// แก้ปัญหาเดิมที่ origin='Plant' ถูก Nominatim เดาเป็นสถานที่ผิด (เช่น เขื่อนภูมิพล)
function loadMapPlant() {
  try {
    const raw = localStorage.getItem(KEY_MAP_PLANT);
    const obj = raw ? JSON.parse(raw) : null;
    if (obj && Number.isFinite(obj.lat) && Number.isFinite(obj.lon)) return obj;
  } catch (e) {}
  return null;
}

function syncMapPlantUI() {
  const status = document.getElementById('mapPlantStatus');
  if (!status) return;
  const plant = loadMapPlant();
  if (plant) {
    status.textContent = `✓ ใช้พิกัด: ${plant.label || plant.query || 'แพลนท์'}`;
    status.className = 'text-[11px] font-bold text-teal-800';
    status.title = `${plant.lat}, ${plant.lon}`;
  } else {
    status.textContent = 'ยังไม่ได้ตั้งพิกัดแพลนท์ — ระบบจะใช้ชื่อในช่องต้นทางของฟอร์ม';
    status.className = 'text-[11px] text-slate-500';
    status.title = '';
  }
}

async function saveMapPlantSetting() {
  const input = document.getElementById('settingPlantPlace');
  const status = document.getElementById('mapPlantStatus');
  const q = (input && input.value || '').trim();
  if (!q) {
    showToast('กรุณาระบุชื่อสถานที่ของแพลนท์ก่อน');
    if (input) input.focus();
    return;
  }
  if (status) status.textContent = 'กำลังค้นหาพิกัดบนแผนที่...';
  try {
    const hit = await geocodePlace(q);
    if (!hit) {
      if (status) {
        status.textContent = 'ไม่พบสถานที่นี้ใน OpenStreetMap — ลองระบุ ตำบล/อำเภอ/จังหวัด ให้ละเอียดขึ้น';
        status.className = 'text-[11px] font-bold text-amber-700';
      }
      showToast('ไม่พบสถานที่แพลนท์บนแผนที่');
      return;
    }
    const plant = { lat: hit.lat, lon: hit.lon, label: hit.label || q, query: q, ts: Date.now() };
    localStorage.setItem(KEY_MAP_PLANT, JSON.stringify(plant));
    if (input) input.value = '';
    syncMapPlantUI();
    showToast('บันทึกพิกัดแพลนท์แล้ว');
  } catch (e) {
    console.warn('saveMapPlantSetting failed:', e);
    if (status) {
      status.textContent = 'ค้นหาพิกัดไม่สำเร็จ — ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่';
      status.className = 'text-[11px] font-bold text-rose-600';
    }
    showToast('บันทึกพิกัดแพลนท์ไม่สำเร็จ');
  }
}

function clearMapPlantSetting() {
  try { localStorage.removeItem(KEY_MAP_PLANT); } catch (e) {}
  const input = document.getElementById('settingPlantPlace');
  if (input) input.value = '';
  syncMapPlantUI();
  showToast('ลบพิกัดแพลนท์แล้ว — กลับไปใช้การพิมพ์ชื่อเอง');
}

// คำนวณระยะทางโดยใช้พิกัดแพลนท์ที่ปักหมุดเป็นต้นทาง (ไม่ต้อง geocode 'Plant')
async function getRouteDistanceKmFromPlant(plant, destName) {
  const dKey = geoNormKey(destName);
  if (!plant || !dKey) return null;

  const routeKey = `pin:${plant.lat},${plant.lon}→${dKey}`;
  const store = loadGeoStore(ROUTE_CACHE_KEY);
  const hit = store[routeKey];
  if (hit && Number.isFinite(hit.km) && (Date.now() - (hit.ts || 0)) < GEO_CACHE_TTL) {
    return hit.km;
  }

  const dest = await geocodePlace(destName);
  if (!dest) return null;

  const km = await osrmRouteKm(plant, dest);
  if (km === null) return null;
  store[routeKey] = { km, ts: Date.now() };
  saveGeoStore(ROUTE_CACHE_KEY, store);
  return km;
}

// ==========================================
// TRIP FORM UI
// ==========================================
function syncMapFormDefaults(preserveMapDist) {
  const originEl = document.getElementById('fOrigin');
  const destEl = document.getElementById('fDestination');
  const mapOriginEl = document.getElementById('mapOrigin');
  const mapDestEl = document.getElementById('mapDest');
  const resultEl = document.getElementById('mapDistResult');
  const modal = document.getElementById('tripModal');

  // ถ้าตั้งพิกัดแพลนท์ไว้ แสดงชื่อสถานที่จริงในช่องต้นทางแทนคำว่า 'Plant'
  const plant = loadMapPlant();
  const originDisplay = plant ? (plant.label || plant.query || 'แพลนท์') : ((originEl && originEl.value) || '');
  if (mapOriginEl) mapOriginEl.value = originDisplay;
  if (mapDestEl) {
    mapDestEl.value = (destEl && destEl.value) || '';
    mapDestEl.dataset.touched = '0';
  }
  if (!preserveMapDist) {
    if (modal) modal.dataset.mapDist = '';
    if (resultEl) {
      resultEl.textContent = 'ยังไม่ได้คำนวณ';
      resultEl.className = 'text-[11px] font-bold text-slate-500';
    }
  } else if (modal && modal.dataset.mapDist && resultEl) {
    resultEl.textContent = 'ระยะทางแผนที่: ' + modal.dataset.mapDist + ' กม.';
    resultEl.className = 'text-[11px] font-bold text-emerald-700';
  }
}

// ตัดชื่อสถานที่ให้สั้นสำหรับแสดงในบรรทัดผลลัพธ์ (เต็มๆ ดูได้จาก title)
function shortGeoLabel(s, max = 34) {
  const str = String(s || '').trim();
  return str.length > max ? str.slice(0, max - 1) + '…' : str;
}

async function calcMapDistance() {
  const originEl = document.getElementById('mapOrigin');
  const destEl = document.getElementById('mapDest');
  const resultEl = document.getElementById('mapDistResult');
  const btn = document.getElementById('mapDistBtn');
  const modal = document.getElementById('tripModal');

  const dest = (destEl && destEl.value || '').trim();
  if (!dest) {
    showToast('กรุณาระบุชื่อหน่วยงานก่อนค้นหาเส้นทาง');
    return;
  }
  if (!navigator.onLine) {
    showToast('ต้องออนไลน์เพื่อคำนวณระยะทางจากแผนที่ครั้งแรก');
    return;
  }

  if (btn) {
    btn.disabled = true;
    btn.classList.add('opacity-60', 'pointer-events-none');
  }
  if (resultEl) {
    resultEl.textContent = 'กำลังค้นหาพิกัดและคำนวณเส้นทาง...';
    resultEl.className = 'text-[11px] font-bold text-sky-700';
  }

  try {
    // ต้นทาง: ใช้พิกัดแพลนท์ที่ตั้งไว้ใน Settings ก่อน — กัน 'Plant' ถูก geocode เป็นที่ผิด
    const plant = loadMapPlant();
    const originName = (originEl && originEl.value || '').trim() || 'Plant';
    let km = null;
    let originLabel = '';
    let destLabel = dest;

    if (plant) {
      originLabel = plant.label || plant.query || 'แพลนท์';
      km = await getRouteDistanceKmFromPlant(plant, dest);
      const destHit = await geocodePlace(dest);
      if (destHit && destHit.label) destLabel = destHit.label;
    } else {
      km = await getRouteDistanceKm(originName, dest);
      const [oHit, dHit] = await Promise.all([geocodePlace(originName), geocodePlace(dest)]);
      originLabel = (oHit && oHit.label) || originName;
      if (dHit && dHit.label) destLabel = dHit.label;
    }

    if (km === null) {
      if (resultEl) {
        resultEl.textContent = plant
          ? 'ไม่พบสถานที่ปลายทางบนแผนที่ — ลองพิมพ์ชื่อให้ละเอียดขึ้น (ตำบล/อำเภอ/จังหวัด)'
          : 'ไม่พบสถานที่บนแผนที่ — ลองพิมพ์ชื่อให้ละเอียดขึ้น';
        resultEl.className = 'text-[11px] font-bold text-amber-700';
      }
      if (modal) modal.dataset.mapDist = '';
      return;
    }
    if (modal) modal.dataset.mapDist = String(km);
    if (resultEl) {
      resultEl.textContent = `ระยะทางแผนที่: ${km} กม. • ${shortGeoLabel(originLabel)} → ${shortGeoLabel(destLabel)}`;
      resultEl.title = `${originLabel} → ${destLabel}`;
      resultEl.className = 'text-[11px] font-bold text-emerald-700';
    }
    showToast('คำนวณระยะทางได้ ' + km + ' กม.');
  } catch (e) {
    console.warn('Map distance failed:', e);
    if (resultEl) {
      resultEl.textContent = 'คำนวณไม่สำเร็จ — ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่';
      resultEl.className = 'text-[11px] font-bold text-rose-600';
    }
    if (modal) modal.dataset.mapDist = '';
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.classList.remove('opacity-60', 'pointer-events-none');
    }
  }
}

// ใช้ระยะทางแผนที่เป็นเลขไมล์ถึงหน้างาน (leaveOdo + mapDist)
function applyMapDistToForm() {
  const modal = document.getElementById('tripModal');
  const km = parseFloat(modal && modal.dataset.mapDist || '');
  if (!Number.isFinite(km) || km < 0) {
    showToast('ยังไม่ได้คำนวณระยะทางจากแผนที่');
    return;
  }
  const leaveEl = document.getElementById('fLeaveOdo');
  const leave = parseFloat(String(leaveEl && leaveEl.value || '').replace(/[^0-9.]/g, ''));
  if (!Number.isFinite(leave)) {
    showToast('กรุณากรอกเลขไมล์ออกจากแพล้นท์ก่อน แล้วค่อยใช้ระยะทางแผนที่');
    if (leaveEl) leaveEl.focus();
    return;
  }
  const arriveVal = leave + km;
  const arriveEl = document.getElementById('fArriveOdo');
  arriveEl.value = String(Math.round(arriveVal * 100) / 100);
  // dispatch input ให้ odo-auto cascade ทำงานต่อ (เติม returnOdo/ระยะทางกลับอัตโนมัติ)
  arriveEl.dispatchEvent(new Event('input', { bubbles: true }));
  autoCalcFormDist();
  showToast('ตั้งเลขไมล์ถึงหน้างานเป็น ' + document.getElementById('fArriveOdo').value + ' แล้ว');
}

// ผูกให้ช่องปลายทางในแผงแผนที่ตาม fDestination จนกว่าผู้ใช้จะแก้เอง
(function initMapFormSync() {
  if (typeof document === 'undefined' || !document.getElementById) return;
  const destEl = document.getElementById('fDestination');
  const mapDestEl = document.getElementById('mapDest');
  if (!destEl || !mapDestEl) return;
  destEl.addEventListener('input', () => {
    if (mapDestEl.dataset.touched !== '1') mapDestEl.value = destEl.value;
  });
  mapDestEl.addEventListener('input', () => { mapDestEl.dataset.touched = '1'; });
})();
