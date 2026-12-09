#!/usr/bin/env bash
cd "$(dirname "$0")/.."
while true; do
  echo ""
  echo "=== Fun-Khomong Management ==="
  echo "1) Local Preview (Port 5000)"
  echo "2) Syntax Check (JS & JSON)"
  echo "3) Make Full Backup"
  echo "4) Restore Backup"
  echo "5) Deploy Online (Backup + Check)"
  echo "6) Exit"
  read -p "Select (1-6): " c
  case $c in
    1) (cd public && python3 -m http.server 5000) ;;
    2) find public -name "*.js" -exec node --check {} + && node -e "JSON.parse(require('fs').readFileSync('firebase.json'))" && node -e "JSON.parse(require('fs').readFileSync('database.rules.json'))" && echo "OK!!" ;;
    3) d=".backups/$(date +%Y%m%d_%H%M%S)"; mkdir -p "$d" && cp -r public/* "$d/" && echo "Backup: $d" && ls -dt .backups/* 2>/dev/null | tail -n +11 | xargs -r rm -rf ;;
    4) ls -1 .backups; read -p "Folder name: " f; [ -d ".backups/$f" ] && rm -rf public/* && cp -r ".backups/$f/"* public/ && echo "Restored!" ;;
    5) d=".backups/$(date +%Y%m%d_%H%M%S)"; mkdir -p "$d" && cp -r public/* "$d/" && ls -dt .backups/* 2>/dev/null | tail -n +11 | xargs -r rm -rf && ./scripts/deploy.sh ;;
    6) exit 0 ;;
    *) echo "Invalid" ;;
  esac
done
