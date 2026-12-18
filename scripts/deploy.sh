#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
echo "==> [1/4] Checking JS syntax..."
find public -name "*.js" -exec node --check {} +
echo "==> [2/4] Checking firebase.json + database rules..."
node -e "JSON.parse(require('fs').readFileSync('firebase.json'))"
node -e "JSON.parse(require('fs').readFileSync('database.rules.json'))"
echo "==> [2b/4] Running unit tests..."
# เรียก node ตรงๆ — npm test ค้างใน Termux/proot บางครั้ง
node --test tests/*.test.mjs
echo "==> [3/4] Deploying to Firebase..."
# Hosting อยู่ site "fun-khomong" ในโปรเจกต์ classic-e8ab7 — URL: fun-khomong.web.app
firebase deploy --only hosting --project classic-e8ab7
# ฐานข้อมูล (Auth + RTDB) ย้ายไปโปรเจกต์ใหม่ — deploy rules ไปที่นั่น
firebase deploy --only database --project gen-lang-client-0835325637
echo "==> [4/4] Done"
echo "====================================================="
echo "  Deployment Successful! https://fun-khomong.web.app"
echo "====================================================="
