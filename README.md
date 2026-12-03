# Fun-Khomong Logistics & Odometer System

ระบบบันทึกเที่ยววิ่งและคำนวณเลขไมล์อัตโนมัติสำหรับรถโม่ปูน (Concrete Mixer Logbook & Auto Odometer System)

## 📁 Project Structure

```text
fun-khomong/
├── public/                 # Firebase Hosting Root
│   ├── index.html          # Main Web Application UI
│   ├── app.js              # Core Application Logic & Data Management
│   ├── odo-auto.js         # Auto Odometer & Distance Calculation Chain
│   ├── style.css           # Custom Styles & Tailwind Enhancements
│   ├── sw.js               # Progressive Web App (PWA) Service Worker
│   └── manifest.json       # PWA Manifest
├── .backups/               # Timestamped & Manual Backup Archives
├── .firebase/              # Firebase CLI Cache
├── firebase.json           # Firebase Hosting Configuration
├── .firebaserc             # Firebase Project Configuration
├── manage.sh               # Interactive Management Script (Preview, Syntax Check, Backup, Restore)
└── deploy.sh               # Automated Syntax Check & Firebase Deployment Script
```

## 🚀 Management & Operations

คุณสามารถจัดการระบบผ่านสคริปต์ที่เตรียมไว้ในโปรเจกต์:

### 1. เมนูจัดการระบบแบบอินเทอร์แอกทีฟ (`manage.sh`)
รันคำสั่ง:
```bash
./manage.sh
```
เมนูประกอบด้วย:
- **1) Local Preview:** รันเซิร์ฟเวอร์จำลองบนพอร์ต `5000` (`http://localhost:5000`)
- **2) Syntax Check:** ตรวจสอบความถูกต้องของโค้ด JavaScript และ `firebase.json`
- **3) Make Full Backup:** สร้างแบ็กอัปข้อมูลปัจจุบันเก็บไว้ใน `.backups/YYYYMMDD_HHMMSS/`
- **4) Restore Backup:** กู้คืนข้อมูลจากแบ็กอัปเดิม
- **5) Deploy Online:** ทำแบ็กอัปอัตโนมัติ + ตรวจสอบ Syntax + อัปโหลดขึ้น Firebase Hosting
- **6) Exit:** ออกจากโปรแกรม

### 2. การdeploy ด่วน (`deploy.sh`)
รันคำสั่ง:
```bash
./deploy.sh
```
สคริปต์จะทำการตรวจสอบ Syntax ของไฟล์ JS ทั้งหมด ตรวจสอบ `firebase.json` และทำการ `firebase deploy --only hosting` ทันที

## 🛠️ Tech Stack
- **Frontend:** HTML5, TailwindCSS, Vanilla JavaScript (PWA Ready)
- **Deployment & Hosting:** Firebase Hosting
