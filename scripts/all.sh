#!/usr/bin/env bash
# Fun-Khomong Manager — essential commands only
# Usage: ./scripts/all.sh [preview|backup|restore|deploy|push|help]
#        (no argument = interactive menu)
set -uo pipefail
cd "$(dirname "$0")/.."

say() { printf '\033[1;36m==>\033[0m %s\n' "$*"; }
ok()  { printf '\033[1;32m OK\033[0m %s\n' "$*"; }
die() { printf '\033[1;31mERR\033[0m %s\n' "$*" >&2; exit 1; }

backup() {
  local d=".backups/$(date +%Y%m%d_%H%M%S)"
  mkdir -p "$d" && cp -r public/* "$d/" || die "Backup failed"
  # prune: ชื่อโฟลเดอร์เป็น timestamp เรียงตามเวลาอยู่แล้ว — ลบเก่าสุดเกิน 10
  local dirs=(.backups/*/)
  local n=${#dirs[@]} i
  for ((i=0; i<n-10; i++)); do rm -rf "${dirs[$i]}"; done
  ok "Backup → $d"
}

menu() {
  while true; do
    echo ""
    echo "=== Fun-Khomong ==="
    echo " 1) Preview (localhost:5000)"
    echo " 2) Backup"
    echo " 3) Restore backup"
    echo " 4) Deploy online"
    echo " 5) Push to GitHub"
    echo " 6) Exit"
    read -rp "Select (1-6): " c
    case $c in
      1) (cd public && python3 -m http.server 5000) ;;
      2) backup ;;
      3) ls -1dt .backups/*/ 2>/dev/null | sed 's|/$||'
         read -rp "Folder name: " f
         [ -d ".backups/$f" ] && rm -rf public/* && cp -r ".backups/$f/"* public/ && ok "Restored $f" || die "Not found" ;;
      4) backup && ./scripts/deploy.sh ;;
      5) git push ;;
      6) exit 0 ;;
      *) echo "Invalid" ;;
    esac
  done
}

case "${1:-}" in
  preview)  (cd public && python3 -m http.server 5000) ;;
  backup)   backup ;;
  restore)  shift
            ls -1dt .backups/*/ 2>/dev/null | sed 's|/$||'
            f="${1:-}"; [ -z "$f" ] && read -rp "Folder name: " f
            [ -d ".backups/$f" ] && rm -rf public/* && cp -r ".backups/$f/"* public/ && ok "Restored $f" || die "Not found" ;;
  deploy)   backup && ./scripts/deploy.sh ;;
  push)     git push ;;
  help|-h|--help) cat <<'EOF'
Fun-Khomong Manager — ./scripts/all.sh <command>

  preview    ดูเว็บที่ http://localhost:5000
  backup     สำรอง public/ → .backups/
  restore    กู้คืนจาก backup
  deploy     backup + deploy Firebase (hosting + database)
  push       push โค้ดขึ้น GitHub
  help       ข้อความนี้

ไม่ใส่คำสั่ง = เมนูให้เลือก
EOF
            ;;
  "")       menu ;;
  *)        die "Unknown: $1 (ลอง help)" ;;
esac
