import fs from 'node:fs';
import path from 'node:path';

const targetDir = fs.existsSync('public') ? 'public' : '.';
const appPath = path.join(targetDir, 'app.js');
const swPath = path.join(targetDir, 'sw.js');

if (!fs.existsSync(appPath)) {
  throw new Error(`ไม่พบไฟล์ ${appPath}`);
}

const backupDir = path.join(targetDir, `.backup_firestore_${new Date().toISOString().replace(/[:.]/g, '-')}`);
fs.mkdirSync(backupDir, { recursive: true });
fs.copyFileSync(appPath, path.join(backupDir, 'app.js'));
console.log(`✅ สำรอง ${appPath} ไว้ที่ ${backupDir}/`);

let code = fs.readFileSync(appPath, 'utf8');

const firestoreAddon = `

/* =========================================================
   FIREBASE FIRESTORE REALTIME SYNC (khomong_trips)
   ========================================================= */
(function initKhomongFirestoreSync() {
  if (window.__KHOMONG_FIRESTORE_SYNC_V1__) return;
  window.__KHOMONG_FIRESTORE_SYNC_V1__ = true;

  const COLLECTION_NAME = 'khomong_trips';
  let isApplyingRemote = false;
  let unsubscribeFn = null;

  function getFirestoreInstance() {
    if (window.db && typeof window.db.collection === 'function') return window.db;
    if (typeof db !== 'undefined' && db && typeof db.collection === 'function') return db;
    if (window.firebase && typeof window.firebase.firestore === 'function') {
      try {
        if (!window.firebase.apps || !window.firebase.apps.length) {
          if (typeof firebaseConfig !== 'undefined') {
            window.firebase.initializeApp(firebaseConfig);
          }
        }
        return window.firebase.firestore();
      } catch (e) {}
    }
    return null;
  }

  function canWriteFirestore() {
    if (typeof currentRole === 'string' && currentRole === 'owner') return true;
    const authUser = window.firebase && window.firebase.auth && window.firebase.auth().currentUser;
    const email = String((authUser && authUser.email) || '').toLowerCase();
    return email === 'duy.kan1234@gmail.com' || email === 'detail25design@gmail.com';
  }

  window.pushTripsToFirestore = async function pushTripsToFirestore(list) {
    if (isApplyingRemote) return;
    if (!canWriteFirestore()) return;
    const fsDb = getFirestoreInstance();
    if (!fsDb) return;

    const arr = Array.isArray(list) ? list : (typeof trips !== 'undefined' ? trips : []);
    const col = fsDb.collection(COLLECTION_NAME);

    for (let i = 0; i < arr.length; i++) {
      const item = arr[i];
      if (!item || !item.id) continue;
      const docId = String(item.id).replace(/[\\/]/g, '_');
      const payload = Object.assign({}, item, {
        id: String(item.id),
        updatedAt: Date.now()
      });
      try {
        await col.doc(docId).set(payload, { merge: true });
      } catch (e) {
        console.warn('[FirestoreSync] เขียนรายการไม่สำเร็จ:', docId, e);
      }
    }
  };

  window.deleteTripFromFirestore = async function deleteTripFromFirestore(tripId) {
    if (!tripId || !canWriteFirestore()) return;
    const fsDb = getFirestoreInstance();
    if (!fsDb) return;
    const docId = String(tripId).replace(/[\\/]/g, '_');
    try {
      await fsDb.collection(COLLECTION_NAME).doc(docId).delete();
    } catch (e) {
      console.warn('[FirestoreSync] ลบรายการไม่สำเร็จ:', docId, e);
    }
  };

  function startRealtimeListener() {
    if (unsubscribeFn) return;
    const fsDb = getFirestoreInstance();
    if (!fsDb) return;

    try {
      unsubscribeFn = fsDb.collection(COLLECTION_NAME).onSnapshot((snap) => {
        if (!snap || snap.empty && (!Array.isArray(trips) || !trips.length)) return;
        const remoteList = [];
        snap.forEach((doc) => {
          const data = doc.data();
          if (data && typeof data === 'object') {
            remoteList.push(Object.assign({ id: doc.id }, data));
          }
        });

        if (!remoteList.length) return;
        isApplyingRemote = true;
        try {
          let merged = remoteList;
          if (typeof sanitizeAndSequenceTrips === 'function') {
            merged = sanitizeAndSequenceTrips(merged);
          }
          if (typeof trips !== 'undefined') {
            trips.length = 0;
            merged.forEach((r) => trips.push(r));
          }
          if (typeof KEY_TRIPS !== 'undefined') {
            localStorage.setItem(KEY_TRIPS, JSON.stringify(merged));
          }
          if (typeof renderTrips === 'function') renderTrips();
          if (typeof updateDashboard === 'function') updateDashboard();
        } finally {
          setTimeout(() => { isApplyingRemote = false; }, 120);
        }
      }, (err) => {
        console.warn('[FirestoreSync] onSnapshot error:', err);
      });
    } catch (e) {
      console.warn('[FirestoreSync] เริ่มฟังข้อมูลสดไม่สำเร็จ:', e);
    }
  }

  // ผูก hook หลัง saveTrips ทำงาน
  if (typeof window.saveTrips === 'function' && !window.saveTrips.__FS_WRAPPED__) {
    const origSaveTrips = window.saveTrips;
    const wrappedSaveTrips = function(...args) {
      const res = origSaveTrips.apply(this, args);
      if (!isApplyingRemote) {
        const currentList = typeof trips !== 'undefined' ? trips : [];
        window.pushTripsToFirestore(currentList);
      }
      return res;
    };
    wrappedSaveTrips.__FS_WRAPPED__ = true;
    window.saveTrips = wrappedSaveTrips;
  }

  // ผูก hook หลัง deleteTrip ทำงาน
  if (typeof window.deleteTrip === 'function' && !window.deleteTrip.__FS_WRAPPED__) {
    const origDeleteTrip = window.deleteTrip;
    const wrappedDeleteTrip = function(id, ...args) {
      const res = origDeleteTrip.apply(this, [id, ...args]);
      window.deleteTripFromFirestore(id);
      return res;
    };
    wrappedDeleteTrip.__FS_WRAPPED__ = true;
    window.deleteTrip = wrappedDeleteTrip;
  }

  let retryCount = 0;
  const timer = setInterval(() => {
    retryCount++;
    if (getFirestoreInstance()) {
      clearInterval(timer);
      startRealtimeListener();
    } else if (retryCount >= 30) {
      clearInterval(timer);
    }
  }, 400);
})();
`;

if (!code.includes('__KHOMONG_FIRESTORE_SYNC_V1__')) {
  code = code + firestoreAddon;
}

fs.writeFileSync(appPath, code, 'utf8');
console.log(`✅ เพิ่มระบบซิงค์ Firebase Firestore แบบเรียลไทม์ลงใน ${appPath} สำเร็จ`);

if (fs.existsSync(swPath)) {
  let swCode = fs.readFileSync(swPath, 'utf8');
  swCode = swCode.replace(/const CACHE_NAME = 'mixer-logbook-v\d+';/, "const CACHE_NAME = 'mixer-logbook-v9';");
  fs.writeFileSync(swPath, swCode, 'utf8');
  console.log(`✅ อัปเดต CACHE_NAME ใน ${swPath} เป็น v9 สำเร็จ`);
}
