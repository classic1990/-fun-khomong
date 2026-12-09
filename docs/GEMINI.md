# Fun-Khomong Enterprise Architecture & Workflow

## 🏗️ System Architecture & Tech Stack
- **Frontend:** HTML5, TailwindCSS, Vanilla JavaScript (Progressive Web App - PWA).
- **Backend / Sync:** Google Apps Script Web App (GAS) + Firebase Hosting.
- **Storage:** LocalStorage (Offline-first architecture with automatic sync queue).

---

## 🔄 Standard Enterprise Workflow

### 1. Profile & Session Initialization (`initApp`)
- Automatically loads persistent profile (Company, Truck Plate, Driver Name, Current Month).
- Initializes Dark Mode preference and offline/online network event listeners.
- Performs weekly backup reminder check (every 7 days).

### 2. Daily Operations & Dashboard
- **Filter Bar:** Filter trips by "All Days" or "Today".
- **Real-time Stats Bar:** Live counters for Total Trips, Total Cubes (ลบ.ม.), Total Distance (กม.), and Pending Syncs.
- **Daily Grouping Headers:** Automatic aggregation per date showing trip count, total cubes, and total distance.

### 3. Trip Recording & Auto-Odometer Chain (`odo-auto.js`)
- **Action Group:** Quick access to "เพิ่มเที่ยววิ่งใหม่" (Manual Add) and "สแกนบิล AI" (AI / OCR Scan).
- **Auto-Odometer Chain:** Automatically links previous trip's return odometer to the next trip's start odometer.
- **Auto-Calculation:** Computes loaded distance (go), return distance, round-trip distance, and time stamps via 1-click Quick Stamp ("ตอนนี้", "เริ่ม", "เสร็จ", "กลับ").

### 4. Offline Resilience & Backup
- **Offline Sync Queue:** Automatically queues un-synced trips when offline and triggers background synchronization (`syncAllPending`) immediately upon network reconnection (`online`).
- **JSON Backup / Restore:** Built-in tools for exporting and importing complete JSON backups.

### 5. Analytics & Reporting
- **Analytics Dashboard:** Displays top jobsites and monthly summary statistics (Monthly trips, total distance, total cubes).
- **Export & Print:** Professional Excel export and print-optimized CSS layout.
