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

  const url = OSRM_URL + '/' + origin.lon + ',' + origin.lat + ';' + dest.lon + ',' + dest.lat
    + '?overview=false&steps=false';
  const resp = await fetch(url, { headers: { 'Accept': 'application/json' } });
  if (!resp.ok) throw new Error('route http ' + resp.status);
  const data = await resp.json();
  const meters = data && data.routes && data.routes[0] && data.routes[0].distance;
  if (!Number.isFinite(meters) || meters < 0) return null;

  const km = Math.round((meters / 1000) * 100) / 100;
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

  if (mapOriginEl) mapOriginEl.value = (originEl && originEl.value) || '';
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

async function calcMapDistance() {
  const originEl = document.getElementById('mapOrigin');
  const destEl = document.getElementById('mapDest');
  const resultEl = document.getElementById('mapDistResult');
  const btn = document.getElementById('mapDistBtn');
  const modal = document.getElementById('tripModal');

  const origin = (originEl && originEl.value || '').trim();
  const dest = (destEl && destEl.value || '').trim();
  if (!origin || !dest) {
    showToast('กรุณาระบุต้นทางและหน่วยงานปลายทาง');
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
    const km = await getRouteDistanceKm(origin, dest);
    if (km === null) {
      if (resultEl) {
        resultEl.textContent = 'ไม่พบสถานที่บนแผนที่ — ลองพิมพ์ชื่อให้ละเอียดขึ้น';
        resultEl.className = 'text-[11px] font-bold text-amber-700';
      }
      if (modal) modal.dataset.mapDist = '';
      return;
    }
    if (modal) modal.dataset.mapDist = String(km);
    if (resultEl) {
      resultEl.textContent = 'ระยะทางแผนที่: ' + km + ' กม.';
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
  document.getElementById('fArriveOdo').value = String(Math.round(arriveVal * 100) / 100);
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
