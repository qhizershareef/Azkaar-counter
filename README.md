# Adhkaar

A quiet, mobile-first adhkaar companion. One-thumb counting, personal routines, and understandable local history—without an account, cloud service or tracking SDK. Starts empty, with an optional sourced Quran/hadith preset library.

**Rewrite status:** feature-branch handoff, not a production deployment. The exact original proposal is preserved in [original plan.md](original%20plan.md), byte-verified against the supplied file; [plan.md](plan.md) retains the earlier condensed implementation brief. Implementation and verification are tracked in [TASKS.md](TASKS.md).

## Run locally

Use Node **22.12+** (or a supported newer release) and npm. Tested locally with Node 26.5.0 on Windows.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. Development mode intentionally does **not** register an offline service worker.

### Production preview (including offline support)

```sh
npm run build
node scripts/serve-preview.js
```

Open **http://127.0.0.1:4173/Azkaar-counter/**. This serves the actual `dist/` build at the same subpath as GitHub Pages. Keep the terminal running; Ctrl+C stops it. `PORT` can override 4173. `npm run preview` also provides Vite's production preview at its printed URL.

Use HTTP on localhost or HTTPS elsewhere. Opening `index.html` directly as a file is not supported. Preview data and live-site data are separate because their origins differ.

## The experience

- **Count:** starts empty for your own adhkaar. Large native button supports touch, mouse, Space and Enter while focused. Optional personal target, gentle inline feedback, undo, and separately confirmed reset. Reaching a target never opens a popup, switches dhikr, or stops counting.
- **Routines:** create, rename, reorder routines and their adhkaar, edit labels/targets, duplicate, delete, resume, or explicitly start fresh. Each list has independent current progress. Duplicates contain definitions with zero counts, not count snapshots. Switching never discards another routine's progress.
- **History:** today, the last seven local calendar days, or a selected date. Stable IDs distinguish identical labels. Reset/deletion of a counter does not erase recorded activity. No streaks or leaderboards.
- **Comfort:** light, dark, or system appearance; reduced-motion support; zoom remains enabled; Arabic and other labels use automatic text direction. Interface language is English, not a full Arabic translation. Sound and supported vibration are opt-in and off initially.
- **Ownership:** export/import JSON backups, validation and confirmation before replacement, pre-import recovery, explicit storage failure reporting. No login.

Targets entered by users are personal. Four optional presets include reviewed text, timing, numerical counts and inspectable references: after-prayer tasbih, after-prayer Quran recitations, and morning/evening short surahs. Review and explicitly add a preset; nothing is injected on startup or restore. Reusing it resumes its existing routine; Duplicate creates a fresh copy. Editing sourced names or targets removes the sourced label. See [the source audit](docs/preset-sources.md) for grading and interpretation notes. Illustrative screenshot fixtures are not default content or religious guidance.

Target completion uses a local, non-intercepting confetti burst and a distinct chime when sound is enabled; reduced motion retains static completion. Effects fire once per upward crossing, not on load/sync or continued counting. Undo below target allows another crossing. Rapid taps are not time-debounced or capped at the target.

## Data and reliability

### Storage semantics

- Current schema: **v2**, key `adhkaar_app_v2`. A versioned snapshot contains routines, stable-ID entries, progress, undo segments, daily activity, selection, and preferences.
- A tap saves its **local calendar date at the time of input**. Undo corrects that original date, including across midnight. Reset starts a new undo boundary while retaining history. Clearing history retains current counts but removes undo for earlier taps.
- Undo applies to the selected counter's latest recorded tap, across tabs. It is not an unlimited edit log. Up to 3,660 date segments per counter are retained; reset, history deletion, and migration are undo boundaries.
- History keeps the label from the first tap for that ID/date; renaming does not rewrite earlier records. Removing a dhikr or routine archives its existing activity. IDs remain visible in History to disambiguate equal names.
- Persistence uses **Web Locks**: each write reads the latest snapshot while holding an origin-wide lock. Other tabs synchronize through storage events. Selected routine/counter and preferences are shared across tabs as well as counts. Two-tab concurrent tapping is tested.
- If Web Locks is unavailable (including LAN HTTP), the app explicitly runs **session-only** rather than risking cross-tab overwrites. The inline status is polite and does not repeatedly interrupt counting. If storage fails, new changes remain in memory. Export before closing. Other tabs' saved data is not overwritten by an unsaved session. HTTPS or localhost is needed for coordinated persistence in supported browsers; the ID fallback alone does not enable persistence.
- Supported limits: 100 routines, 1,000 active adhkaar, 50,000 daily activity rows, whole-number counts/targets up to 999,999,999, and a 2 MB serialized-state safety ceiling. Actual browser quota may be smaller. An operation that exceeds validation limits is rejected without partially applying it.

### Legacy migration

On the original site's **same origin**, if v2 is absent, the app reads `azkaar_app_v1`:

- `{id,name,count,target}` counters keep current count and optional target; new stable IDs prevent duplicate legacy IDs from colliding.
- Saved layouts become fresh routine definitions. Both object lists and older string arrays are accepted, including names with apostrophes.
- Name-keyed daily activity becomes explicitly **ambiguous legacy history**. Already merged names are not assigned invented per-counter precision.
- The original key is **never changed**. Its exact text is additionally copied to `azkaar_app_v1_original_backup` before successful migration persistence.
- Malformed data is not silently discarded or overwritten. The app opens in session-only mode and offers a download of the original unreadable content in Settings. A partially valid legacy dataset is not silently salvaged; preserve the raw copy for repair.

Do not run the old and new apps simultaneously on the same origin during a future release migration. The old app does not know the new schema; later changes to its v1 key cannot merge automatically into v2.

### Backups, restore and recovery

1. **Settings → Export backup** downloads an `adhkaar-backup-YYYY-MM-DD.json` file. Keep it outside browser storage. It contains readable, unencrypted private activity data; do not share it unintentionally.
2. **Import / restore** accepts only a validated Adhkaar v2 backup (file limit 5 MB; state limit 2 MB). It previews counts of routines, adhkaar and activity records. Cancel leaves data untouched.
3. Explicit replacement affects **all tabs on this origin**; this is not a merge. Before replacing, the app writes `adhkaar_before_import_v2`, containing both the previous raw saved snapshot and the current tab's backup. If recovery or the new snapshot cannot be written, replacement fails.
4. **Download pre-import recovery** provides the previous tab backup (including unsaved changes), a previous saved backup when valid, and exact previous raw storage. Import a downloaded valid backup to restore it. Raw-storage diagnostic files are intentionally not normal import files.
5. Recovery is **one local slot**, replaced by the next import; it is not permanent or cloud backup. Clearing browser/site data removes this slot too. If quota blocks an import, first export anything worth keeping, then free browser storage. Do not clear site data without external backup copies.

Browser clearing, private-mode closure, device loss, storage eviction, or a crash before a pending write finishes can lose data. A normal reload preserves successful writes, not unsaved session-only changes. A leave-page warning is best-effort; mobile browsers can terminate without showing it. No software on this site can recover a cleared browser without an external backup.

## Offline / install

The production build precaches its HTML, JS, CSS, font, manifest, and icons using a subpath-scoped service worker. **Settings reports “Ready offline” only after installation succeeds.** The first successful online load is required; caching can be blocked by browser policy or storage limits.

- Install using a supported browser's install option. On iPhone, use Share → Add to Home Screen. The in-app install button appears only when the browser supplies an install prompt.
- A complete new app version waits behind an **Update app** action. It does not forcibly activate on initial download. Updates wait for queued writes; an unsaved session must be exported before updating.
- Activating an update refreshes other saved tabs as their controller changes. Unsaved tabs keep their in-memory session and warn before reload. The cache never clears localStorage.
- Cache names include the app's scope and build content. A failed asset download prevents installation of that incomplete cache. Activation removes only this app scope's old caches.
- `sw.js`, the manifest, and all asset paths are relative. No root-origin assumptions or external runtime CDN requests.

## Verify

```sh
npm ci
npx playwright install chromium firefox webkit
npm run verify
```

- `npm test`: pure domain and storage tests using Node's built-in runner.
- `npm run build`: production build with generated, content-versioned service worker.
- `npm run test:e2e`: Playwright runs the real production server at `/Azkaar-counter/` in desktop Chromium, Firefox, WebKit, and mobile Chromium emulation. Includes DOM interactions and axe WCAG A/AA scans.
- `npx playwright test --project=chromium`: smaller browser iteration.
- Test output and traces live in ignored `test-results/` and `playwright-report/`. `npx playwright show-report` opens the HTML report.

See [docs/VERIFICATION.md](docs/VERIFICATION.md) for the actual executed results and the distinction between automation and untested physical-device behavior.

## Architecture

```text
index.html             Semantic shell, navigation, native dialog
src/model.js           Pure counts, routine operations, dates, validation, migration
src/storage.js         Serialized persistence, session fallback, backup recovery
src/app.js             Safe DOM construction and UI orchestration
src/activation.js      Native-click gesture consumption and keyboard repeat handling
src/feedback.js        Optional audio/haptics and target celebration lifecycle
src/presets.js         Opt-in sourced definitions and idempotent additions
src/quran-text.js      Bundled reviewed Arabic Quran verses
src/style.css          Responsive visual system, themes and reduced motion
src/pwa.js             Registration, offline status, install/update UI
public/                Manifest and bundled icons
assets/                Self-hosted Manrope variable font
vite.config.js         Relative build paths and generated offline worker
scripts/               Local production server and reproducible icon generation
```

No runtime framework is needed. Vite, Playwright and axe are development tools; versions are locked in `package-lock.json`. All user labels are assigned via DOM text/value APIs, never HTML interpolation or inline event handlers.

The bundled Manrope font is Copyright 2018 The Manrope Project Authors, licensed under SIL OFL 1.1; the complete license is included in `public/OFL-Manrope.txt` and distributed in production. Non-Latin text falls back to locally installed system fonts. The app mark is locally authored SVG; PNG icons are generated by `node scripts/generate-icons.js` using Playwright Chromium.

## Deployment handoff

**This branch adds no deployment workflow or Pages configuration. The feature-branch push is authorized; deployment remains with the owner.** No merge or default-branch push is part of this handoff. When deploying, publish the **contents of `dist/`**, not the repository's unbuilt source, to the selected Pages publishing target. Keep the existing `/Azkaar-counter/` path and origin so old local data is available to migration. Branch-root Pages serving of the Vite source will not work without building.

Before any release, export live data, verify migration on a copy, confirm the publishing target, and test the new production URL and update flow. The current live app remains untouched until that separate approval.
