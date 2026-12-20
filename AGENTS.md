# Fun-Khomong — Agent & Developer Notes

ระบบบันทึกเที่ยวรถโม่ปูน (PWA) — Firebase Hosting + Firebase RTDB + Google Apps Script sync

## Commands

```bash
./scripts/all.sh         # All-in-one manager: preview / backup / restore / deploy / git push (no args = menu)
./scripts/deploy.sh     # deploy.sh — JS syntax check + firebase deploy (hosting + database)
```

- Local preview: `cd public && python3 -m http.server 5000`
- Syntax check only: `find public -name "*.js" -exec node --check {} +`
- Unit tests: `npm test` (`node --test tests/*.test.mjs`, covers `odo-auto.js` odometer cascade logic)
- Lint: `npm run lint` (ESLint flat config — `eslint.config.mjs` + auto-generated `eslint.globals.json` for the shared classic-script scope; 0 errors expected, `no-useless-escape` regex warnings are known/harmless)
- Typecheck: `npm run typecheck` (`tsc --noEmit`, checkJs off by default — opt in per file with `// @ts-check`; externals declared in `types/globals.d.ts`. Note: use `./node_modules/.bin/tsc` directly — `npx` hangs in this environment)
- Full verify (lint + test + syntax + JSON): `npm run verify` — `deploy.sh` runs tests automatically
- Regenerate globals after adding/removing top-level declarations: see the extraction script approach in git history or re-run a top-level `function|const|let|var|window.X` scan over `public/js/*.js`

## Structure

- `public/` — Firebase hosting root (everything here is publicly served)
- `public/js/` — app modules, **classic scripts (NOT ES modules), load order matters** — order is defined by `<script>` tags at the bottom of `index.html`. All files share globals; `odo-auto.js` must load last.
- `scripts/` — ops scripts (all.sh = main entry, deploy.sh) — both `cd` to project root, safe to run from anywhere. Root `manage.sh` is a symlink to `all.sh`
- `tools/` — `xlsx_to_trips_json.py` importer
- `data/` — local business data, gitignored
- `docs/` — README.md, GEMINI.md, FUN-KHOMONG-FIELD-MANUAL.md
- `.backups/` — timestamped snapshots of `public/` (auto-pruned to 10)

## Key files

- `firebase.json` — hosting config (`public` dir, cache headers, SPA rewrite, `"site": "fun-khomong"`)
- **URL หลัก: https://fun-khomong.web.app** — site `fun-khomong` แยกจาก duydodee-4k แล้ว (ก่อนหน้านี้ทั้งคู่ใช้ site `classic-e8ab7` ชนกันจน deploy ทับกัน) — URL เก่า `classic-e8ab7.web.app` เป็นของ duydodee-4k
- `fun-khomong.web.app` เพิ่มเข้า Firebase Auth authorized domains ของ project `classic-e8ab7` แล้ว (กัน `auth/unauthorized-domain`) — ถ้ามี site ใหม่ต้องเพิ่มโดเมนด้วย
- `database.rules.json` — RTDB rules (deployed via `firebase deploy --only database`)
- `public/sw.js` — service worker; **bump `CACHE_NAME` whenever precache assets or JS modules change**
- Theme: **Pitch Green** (เขียวสนามฟุตบอล + teal — โทนจากรูปตารางบอล) — `js/tailwind.config.js` remaps `blue`→เขียวหลัก, `emerald`/`green`→teal (#00C0B1 ตระกูล), `teal`→เขียวอมฟ้า, `indigo`→ม่วง accent; amber/rose/orange ยังเป็น semantic colors; hardcoded hex lives in `style.css` `:root` vars + signature-theme section

## Conventions

- Vanilla JS, no build step, no framework — Tailwind via CDN
- localStorage is source of truth per device; RTDB sync is per-record `update()`
- Owner role requires Firebase Auth (email `duy.kan1234@gmail.com`); everyone else is read-only viewer
- `trips-import.json` contains real customer names — never commit

## Known risks / TODO

- RTDB `trips` node is **world-readable by design** (`.read: true`) — เจ้าของตัดสินใจแล้ว (20 ธ.ค. 2026) ว่า viewer ทุกคนต้องเห็นรายละเอียดเต็ม (รวมชื่อลูกค้า) แต่ห้ามแก้ไข — write ถูกบังคับ owner-only ที่ rules (`.write` ต้อง email เจ้าของ + `email_verified`) ยืนยันแล้วว่าใช้ได้จริง (anonymous PUT → Permission denied). ถ้าอนาคตอยากปิด read ต้องแยก node public/private + refactor sync/render
- **`database.rules.json` ถูกแชร์กับโปรเจกต์ `green-music`** — ทั้งสองแอปใช้ RTDB instance เดียวกัน (`gen-lang-client-0835325637-default-rtdb`) rules เป็นทั้งชุดเดียว (มีทั้ง `trips` และ `songs`/`playStats`/`users` ของ green-music + `$other` deny) ถ้าแก้ rules ต้องแก้ให้เหมือนกันทั้ง 2 repo ไม่งั้น deploy ทีหลังจะทำอีกแอปพัง
- Client-side API keys (Firebase config, Gemini key in localStorage) are public by design — restrict Gemini key by HTTP referrer in Google Cloud Console.
- `public/js/*.js` share global scope — prefer adding new code to the right module; avoid new globals.
