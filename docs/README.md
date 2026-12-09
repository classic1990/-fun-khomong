# Fun-Khomong Logistics & Odometer System

ระบบบันทึกเที่ยววิ่งและคำนวณเลขไมล์อัตโนมัติสำหรับรถโม่ปูน (Concrete Mixer Logbook & Auto Odometer System)

## 📁 Project Structure

```text
fun-khomong/
├── public/                 # Firebase Hosting Root
│   ├── index.html          # Main Web Application UI
│   ├── js/                 # Application JS modules (load order matters — see index.html)
│   │   ├── core.js         # Config, global state & app initialization
│   │   ├── auth.js         # Firebase Auth & roles
│   │   ├── ui.js           # UI/view management, modals, local data
│   │   ├── render.js       # Trip rendering, stats & charts
│   │   ├── trip-form.js    # Trip form handlers
│   │   ├── scan.js         # OCR & AI bill scanning
│   │   ├── sync.js         # Sync, export & Excel import
│   │   ├── helpers.js      # Helpers, dates & data hygiene
│   │   ├── scan-mode.js    # Scan engine mode & modal sync
│   │   ├── dashboard.js    # Duplicate-ticket dashboard & analytics
│   │   ├── rtdb.js         # Firebase RTDB realtime sync
│   │   ├── pwa.js          # PWA install, offline banner, dark mode, print
│   │   └── odo-auto.js     # Auto Odometer & Distance Calculation Chain
│   ├── style.css           # Custom Styles & Tailwind Enhancements
│   ├── sw.js               # Progressive Web App (PWA) Service Worker
│   └── manifest.json       # PWA Manifest
├── scripts/                # Operations Scripts
│   ├── manage.sh           # Interactive Management (Preview, Syntax Check, Backup, Restore)
│   └── deploy.sh           # Syntax Check & Firebase Deployment
├── tools/                  # Dev Utilities (patch scripts, xlsx importer)
├── data/                   # Local business data (gitignored, e.g. trips-import.json)
├── docs/                   # Documentation (this file, GEMINI.md, FIELD-MANUAL)
├── .backups/               # Timestamped & Manual Backup Archives
├── .firebase/              # Firebase CLI Cache
├── firebase.json           # Firebase Hosting Configuration
└── .firebaserc             # Firebase Project Configuration
```

## 🚀 Management & Operations

คุณสามารถจัดการระบบผ่านสคริปต์ที่เตรียมไว้ในโปรเจกต์:

### 1. เมนูจัดการระบบแบบอินเทอร์แอกทีฟ (`scripts/manage.sh`)
รันคำสั่ง:
```bash
./scripts/manage.sh
```
เมนูประกอบด้วย:
- **1) Local Preview:** รันเซิร์ฟเวอร์จำลองบนพอร์ต `5000` (`http://localhost:5000`)
- **2) Syntax Check:** ตรวจสอบความถูกต้องของโค้ด JavaScript และ `firebase.json`
- **3) Make Full Backup:** สร้างแบ็กอัปข้อมูลปัจจุบันเก็บไว้ใน `.backups/YYYYMMDD_HHMMSS/`
- **4) Restore Backup:** กู้คืนข้อมูลจากแบ็กอัปเดิม
- **5) Deploy Online:** ทำแบ็กอัปอัตโนมัติ + ตรวจสอบ Syntax + อัปโหลดขึ้น Firebase Hosting
- **6) Exit:** ออกจากโปรแกรม

### 2. การdeploy ด่วน (`scripts/deploy.sh`)
รันคำสั่ง:
```bash
./scripts/deploy.sh
```
สคริปต์จะทำการตรวจสอบ Syntax ของไฟล์ JS ทั้งหมด ตรวจสอบ `firebase.json` และทำการ `firebase deploy --only hosting` ทันที

## 🛠️ Tech Stack
- **Frontend:** HTML5, TailwindCSS, Vanilla JavaScript (PWA Ready)
- **Deployment & Hosting:** Firebase Hosting
