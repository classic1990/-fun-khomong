#!/usr/bin/env bash
# Fun-Khomong All-in-One Manager
# Usage: ./scripts/all.sh [command]   (no command = interactive menu)
set -uo pipefail
cd "$(dirname "$0")/.."
ROOT="$(pwd)"
BACKUP_DIR=".backups"
KEEP_BACKUPS=10
PORT=5000

say()  { printf '\033[1;36m==>\033[0m %s\n' "$*"; }
ok()   { printf '\033[1;32m OK\033[0m %s\n' "$*"; }
err()  { printf '\033[1;31mERR\033[0m %s\n' "$*" >&2; }
die()  { err "$*"; exit 1; }

# ---------- functions ----------

cmd_preview() {
  say "Preview → http://localhost:$PORT  (Ctrl+C to stop)"
  (cd public && python3 -m http.server "$PORT")
}

cmd_check() {
  say "Syntax check (JS + JSON)..."
  find public -name "*.js" -exec node --check {} + || die "JS syntax error"
  node -e "JSON.parse(require('fs').readFileSync('firebase.json'))" || die "firebase.json invalid"
  node -e "JSON.parse(require('fs').readFileSync('database.rules.json'))" || die "database.rules.json invalid"
  ok "All syntax OK"
}

cmd_test()    { say "Unit tests..."; npm test --silent; }
cmd_lint()    { say "ESLint..."; npm run lint --silent; }
cmd_typecheck(){ say "TypeScript check..."; ./node_modules/.bin/tsc --noEmit; }
cmd_verify()  { say "Full verify (lint + test + syntax)..."; npm run verify --silent; }

cmd_backup() {
  local d="$BACKUP_DIR/$(date +%Y%m%d_%H%M%S)"
  mkdir -p "$d" && cp -r public/* "$d/" || die "Backup failed"
  ok "Backup saved → $d"
  prune_backups
}

cmd_backups() {
  say "Backups in $BACKUP_DIR/:"
  ls -1dt "$BACKUP_DIR"/*/ 2>/dev/null | sed 's|/$||' || echo "(none)"
}

cmd_restore() {
  local f="${1:-}"
  if [ -z "$f" ]; then
    cmd_backups
    read -rp "Backup folder name: " f
  fi
  [ -d "$BACKUP_DIR/$f" ] || die "Not found: $BACKUP_DIR/$f"
  rm -rf public/* && cp -r "$BACKUP_DIR/$f/"* public/ || die "Restore failed"
  ok "Restored from $f"
}

prune_backups() {
  ls -1dt "$BACKUP_DIR"/*/ 2>/dev/null | tail -n +$((KEEP_BACKUPS+1)) | xargs -r rm -rf
}

cmd_clean_backups() {
  cmd_backups
  read -rp "Delete backups older than the newest $KEEP_BACKUPS? [y/N] " a
  [ "$a" = "y" ] || [ "$a" = "Y" ] || { echo "Cancelled"; return; }
  prune_backups && ok "Pruned to $KEEP_BACKUPS backups"
}

cmd_deploy() {
  say "Deploy = Backup + Verify + Firebase deploy"
  cmd_backup
  ./scripts/deploy.sh
}

cmd_git() {
  case "${1:-}" in
    status) git status -sb ;;
    log)    git log --oneline -10 ;;
    push)   git push ;;
    pull)   git pull ;;
    diff)   git diff ;;
    *)      say "Git: status | log | push | pull | diff" ;;
  esac
}

cmd_help() {
  cat <<EOF
Fun-Khomong All-in-One — ./scripts/all.sh <command>

  preview      Local preview  → http://localhost:$PORT
  check        JS + JSON syntax check
  test         Unit tests (node --test)
  lint         ESLint
  typecheck    tsc --noEmit
  verify       lint + test + syntax (npm run verify)
  backup       Snapshot public/ → .backups/<timestamp>
  backups      List backups
  restore [f]  Restore a backup (interactive pick if no arg)
  clean        Prune backups to newest $KEEP_BACKUPS
  deploy       backup + verify + firebase deploy (hosting + database)
  git <sub>    git status|log|push|pull|diff
  help         This message

No argument → interactive menu.
EOF
}

menu() {
  while true; do
    echo ""
    echo "=== Fun-Khomong All-in-One ==="
    echo " 1) Preview        7) Test"
    echo " 2) Check          8) Lint"
    echo " 3) Backup         9) Typecheck"
    echo " 4) Restore       10) Verify"
    echo " 5) Deploy        11) Git"
    echo " 6) Backups/Clean 12) Exit"
    read -rp "Select (1-12): " c
    case $c in
      1) cmd_preview ;;
      2) cmd_check ;;
      3) cmd_backup ;;
      4) cmd_restore ;;
      5) cmd_deploy ;;
      6) cmd_backups; echo ""; read -rp "Prune old backups? [y/N] " a; [ "$a" = "y" ] && prune_backups && ok "Pruned" || true ;;
      7) cmd_test ;;
      8) cmd_lint ;;
      9) cmd_typecheck ;;
      10) cmd_verify ;;
      11) read -rp "git subcommand (status/log/push/pull/diff): " g; cmd_git "$g" ;;
      12) exit 0 ;;
      *) echo "Invalid" ;;
    esac
    [ "$c" = "1" ] && break   # preview runs foreground; return to shell after Ctrl+C
  done
}

# ---------- entry ----------
cmd="${1:-}"
case "$cmd" in
  preview)    cmd_preview ;;
  check)      cmd_check ;;
  test)       cmd_test ;;
  lint)       cmd_lint ;;
  typecheck)  cmd_typecheck ;;
  verify)     cmd_verify ;;
  backup)     cmd_backup ;;
  backups)    cmd_backups ;;
  restore)    shift; cmd_restore "$@" ;;
  clean)      cmd_clean_backups ;;
  deploy)     cmd_deploy ;;
  git)        shift; cmd_git "$@" ;;
  help|-h|--help) cmd_help ;;
  "")         menu ;;
  *)          err "Unknown command: $cmd"; cmd_help; exit 1 ;;
esac
