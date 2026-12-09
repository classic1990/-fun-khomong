# Fun-Khomong — Agent & Developer Notes

ระบบบันทึกเที่ยวรถโม่ปูน (PWA) — Firebase Hosting + Firebase RTDB + Google Apps Script sync

## Commands

```bash
./scripts/manage.sh     # เมนูจัดการ: preview / syntax check / backup / restore / deploy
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
- `scripts/` — ops scripts (manage.sh, deploy.sh) — both `cd` to project root, safe to run from anywhere
- `tools/` — one-off patch scripts + `xlsx_to_trips_json.py` (outputs to `data/trips-import.json`)
- `data/` — local business data, gitignored
- `docs/` — README.md, GEMINI.md, FUN-KHOMONG-FIELD-MANUAL.md
- `.backups/` — timestamped snapshots of `public/` (auto-pruned to 10)

## Key files

- `firebase.json` — hosting config (`public` dir, cache headers, SPA rewrite)
- `database.rules.json` — RTDB rules (deployed via `firebase deploy --only database`)
- `public/sw.js` — service worker; **bump `CACHE_NAME` (currently `mixer-logbook-v11`) whenever precache assets or JS modules change**

## Conventions

- Vanilla JS, no build step, no framework — Tailwind via CDN
- localStorage is source of truth per device; RTDB sync is per-record `update()`
- Owner role requires Firebase Auth (email `duy.kan1234@gmail.com`); everyone else is read-only viewer
- `trips-import.json` contains real customer names — never commit

## Known risks / TODO

- RTDB `trips` node is **world-readable** (`.read: true`) — required for anonymous viewers. Trips contain customer names; if privacy matters, require auth for reads (breaks anonymous viewer access) or move PII out.
- Client-side API keys (Firebase config, Gemini key in localStorage) are public by design — restrict Gemini key by HTTP referrer in Google Cloud Console.
- `public/js/*.js` share global scope — prefer adding new code to the right module; avoid new globals.
