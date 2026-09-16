# Adhkaar Counter — Original Plan
Recommendation: a calm, mobile-first adhkaar companion: effortless counting, dependable saved routines, and private, understandable history. Not a busy dashboard or competitive habit tracker.
## What needs fixing underneath
Source review of index.html found: layout names with apostrophes break inline load/delete handlers; layouts replace counters and zero progress without distinguishing templates from progress. History uses names so duplicates merge; UTC parsing can display wrong dates. Malformed storage prevents initialization and independent tabs overwrite updates. Counting lacks keyboard accessibility, zoom disabled, user names rendered unsafely. Review was source-only, not hands-on browser testing.
## Proposed experience
### Count
Open and resume immediately. Large one-thumb tap area and prominent count; optional target/progress; undo accidental tap; focused single-counter view and easy switching; gentle non-disruptive target feedback, optional supported vibration, sound off by default; no target popup or automatic switch. Guard reset separately from deleting history. Warm neutral backgrounds/deep emerald accents, excellent typography/spacing, dark mode, reduced motion, Arabic/RTL support.
### Routines
Reusable lists of adhkaar and optional targets, not snapshots of counts. Create, rename, reorder, duplicate, edit. Explicit Resume versus Start fresh. Switching never silently discards progress. Custom Arabic/other-language labels. Guided sequences later.
### History
Separate current resettable progress from recorded activity. Today, last seven days, simple date view; per-dhikr stable IDs. Reset doesn't erase activity. Undo corrects associated activity. No leaderboards/guilt streaks or spiritual-worth claims.
### Reliability and ownership
No account, browser-local data, autosave and storage failure handling, export/import backups, offline after first successful load and installable app. Tested existing-data migration; preserve already merged-by-name historical activity as ambiguous legacy rather than invent precision. Browser clearing can erase data; local storage is not backup.
## Technical approach
Keep GitHub Pages, modular JS, semantic HTML, locally bundled CSS/assets instead of runtime CDNs. No paid service/backend. Separate counting, storage, routines/UI for testing.
## Delivery plan
1 Design mobile counting/routines/history/dark mode. 2 Core rebuild counting/routines/persistence/migration/history. 3 Polish and verification offline/backups/accessibility/narrow screens/rapid tapping/reloads/midnight/duplicates/multiple tabs. 4 Preview release for acceptance before current live app replacement.
Defer accounts/cloud sync/reminders/audio recitation/large religious library. Published religious text or prescribed counts require reviewed sources; custom targets personal.
## User approval
User approved full build without intermediate gates, on new branch, with piece tracking; no login, local storage, manual backups. Default initial content to custom adhkaar/routines. Production replacement still requires approval.
