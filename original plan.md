In sha Allah, Qhizer. **My recommendation is a calm, mobile-first adhkaar companion: effortless counting, dependable saved routines, and private, understandable history.** Not a busy dashboard or a competitive habit tracker.

I reviewed the repository and confirmed the [live site](https://qhizershareef.github.io/Azkaar-counter/) is reachable. This was source review—not hands-on browser testing. **Nothing has been changed.**

## What needs fixing underneath

The reported problems have concrete causes in `index.html`:

- **Layouts:** names containing apostrophes can break load/delete actions. Loading also replaces existing counters and zeroes progress without clearly distinguishing a template from saved progress.
- **Statistics:** history identifies counters by their names, so two counters with the same name get merged. Some timezones can show the wrong date.
- **Saved data:** malformed browser storage can stop initialization, and multiple tabs can overwrite each other’s updates.
- **Accessibility and safety:** counting isn’t keyboard-accessible, zoom is disabled, and user-entered names are rendered unsafely.

A visual refresh alone wouldn’t solve these. The rewrite should start with reliable data and interaction.

## Proposed experience

### 1. Count — the main screen
Open the app and resume immediately.

- Large, comfortable **one-thumb tap area** with a prominent count.
- Optional target and understated progress indicator.
- **Undo last tap** for accidental touches.
- A focused single-counter view, with easy switching between adhkaar.
- Gentle target feedback; optional vibration where supported, sound off by default.
- No disruptive pop-up or automatic switch when a target is reached.
- Guarded reset, clearly separate from deleting history.

**Visual direction:** warm neutral backgrounds, deep emerald accents, excellent typography, generous spacing, and a proper dark mode. Respect reduced-motion settings and support Arabic/RTL text from the start.

### 2. Routines — replace confusing “layouts”
A routine is a reusable list of adhkaar and optional targets—not a snapshot of counts.

- Create, rename, reorder, duplicate, and edit routines.
- Explicit **Resume** versus **Start fresh** actions.
- Switching routines must not silently discard progress.
- Custom Arabic or other-language labels.
- A guided sequence can follow later once the core experience is solid.

### 3. History — useful, not judgmental
Clearly distinguish **current counter progress** from **recorded activity**.

- Today, last seven days, and a simple date view.
- Per-dhikr breakdown with stable identifiers.
- Resetting a counter doesn’t erase past activity.
- Undo corrects the associated activity record.
- No leaderboards, guilt-driven streaks, or claims that counts measure spiritual worth.

### 4. Reliability and ownership
- No account required; data stays in the browser.
- Automatic saving, clear handling of storage failures.
- Export/import backups.
- Offline use after an initial successful load, with installable-app support.
- Preserve existing data through a tested migration. Old history already merged by name cannot be reliably separated—we should retain it honestly rather than invent precision.

Browser data can still be cleared, so “local-only” must not be presented as a backup guarantee.

## Technical approach

**Keep GitHub Pages and avoid unnecessary infrastructure.** Use modular JavaScript, semantic HTML, and locally bundled CSS/assets rather than runtime styling CDNs. No paid services or backend needed for this scope.

Separate counting logic, storage, routines, and UI so they can be tested independently.

## Delivery plan—after approval

1. **Design preview:** mobile counting screen, routines, history, and dark mode for your feedback.
2. **Core rebuild:** reliable counting, routine management, persistence, migration, and history.
3. **Polish and verification:** offline/backups, accessibility, narrow screens, rapid tapping, reloads, midnight rollover, duplicate names, and multiple tabs.
4. **Preview release:** your acceptance before replacing the current live app.

I’d defer cloud sync, accounts, reminders, audio recitation, and a large adhkaar library. Any religious text or prescribed count we publish should have reviewed sources; custom targets should be clearly personal.

## Three decisions for you

1. **Scope:** approve this core scope, or is anything essential missing?
2. **Content:** start with **custom adhkaar and routines** *(recommended)*, or include a small source-reviewed collection at launch?
3. **Privacy:** is **no login, local storage, and manual backups** acceptable for version one *(recommended)*, or is cross-device sync essential?
