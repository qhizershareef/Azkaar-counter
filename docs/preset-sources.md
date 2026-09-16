# Preset source audit — 16 September 2026

These are selected **optional, voluntary practices**, sourced to Quran and authenticated hadith. They are not obligations, an exhaustive checklist, a new prescribed sequence, or a blanket theological/“salaf” certification. Grading is attributed to the linked reference rather than claimed to be unanimous. No reward is personally guaranteed by the counter.

## 1. After obligatory prayer · Tasbih 100

- **Sahih Muslim 597a**: tasbih 33, tahmid 33, takbir 33, then the full tahlil once to complete 100.
- Canonical reference: https://sunnah.com/muslim:597a
- The canonical page returned HTTP 403 during this audit. The collection text (Arabic and English, explicitly numbered 597a and graded sahih) was read at https://www.prophetmuhammad.com/muslim/597 and independently cross-checked at https://www.alsa7i7.com/muslim/5-186 . The latter’s AI-generated explanatory summary was **not** used as evidence.
- Full final tahlil copied from that Arabic text:

> لاَ إِلَهَ إِلاَّ اللَّهُ وَحْدَهُ لاَ شَرِيكَ لَهُ لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَىْءٍ قَدِيرٌ

- Short English meanings and the full tahlil meaning were checked against the after-obligatory-prayer guidance at https://islamqa.info/en/answers/131850 . Its additional dhikr formulations were **not** silently combined with Muslim 597a. In particular, no “yuhyi wa yumit” addition is inserted into this final tahlil.
- Only this tasbih formulation is bundled. Other authenticated count formulations are alternatives, not extra steps in a combined compulsory list.

## 2. After obligatory prayer · Quran recitations

### Ayat al-Kursi, Quran 2:255 — one complete recitation

- Quran text and readable translation: https://quran.com/2/255
- Primary collection report, **al-Nasa’i, al-Sunan al-Kubra 9848**, Arabic and English: https://hadithunlocked.com/nasai-kubra:9848
- Separate grading reference: https://hadeethenc.com/en/browse/hadith/10950 — marks the report **Authentic**, cites al-Kubra 9848, and explicitly explains recitation after completing an obligatory prayer.
- The primary-text mirror supplies no grade of its own; the grade comes from the Hadith Encyclopedia, not from that mirror.
- The app includes the recitation and attributed grade, not a standalone “guaranteed protection” or “direct admission to Paradise” promise. The bedtime protection report is not substituted as evidence for after-prayer timing.

### Al-Ikhlas, al-Falaq, an-Nas — one complete recitation each

- **Abu Dawud 1523**, Arabic text and attributed **sahih (al-Albani)** grade: https://www.prophetmuhammad.com/abudawud/1523
- Canonical reference (403 during audit): https://sunnah.com/abudawud:1523
- Important textual/translation nuance: the Arabic says **بِالْمُعَوِّذَاتِ** (al-mu‘awwidhat); the English rendering on the collection page says “Mu’awwidhatan (the last two surahs).” It is not accurate to claim that this English wording explicitly names all three.
- The inclusion of all three follows the explanatory reference https://www.islamweb.net/en/fatwa/86171/hadith-about-reading-the-last-three-surahs-112-114 . It identifies the three as Quran 112, 113, 114 after the five obligatory prayers, reports sound grading by al-Albani and al-Arna’ut, and distinguishes morning/evening evidence. The after-prayer inclusion is also present at https://islamqa.info/en/answers/131850 . The explanation is secondary interpretive evidence alongside the primary collection text, not a fabricated quotation from it.
- The report instructs recitation after prayer without an explicit repeated numeral. The app’s target **1** means one complete recitation of each, not a quoted “once” numeral. This nuance is inspectable in the UI.

## 3–4. Morning / Evening · Three short surahs

- **Abu Dawud 5082**: al-Ikhlas and al-Mu‘awwidhatayn three times in the morning and evening. Arabic, English and **hasan (al-Albani)** grading: https://www.prophetmuhammad.com/abudawud/5082
- Canonical reference (403 during audit): https://sunnah.com/abudawud:5082
- Cross-check and grading reference: https://hadeethenc.com/en/browse/hadith/6082 — marks the report **Authentic**, cites **Tirmidhi 3575**, names all three surahs and the morning/evening timing.
- Morning and evening are separate selectable routines; each has targets **3 / 3 / 3 complete surah recitations**.
- We deliberately do **not** label these “three after Fajr/Maghrib.” The above Islamweb explanation distinguishes the timings and says it finds no specific evidence for that linkage, while IslamQA 131850 recommends those prayer times. The bundled UI stays with the direct morning/evening wording rather than presenting one timing interpretation as the hadith’s explicit wording.

## Arabic Quran text provenance

Full Uthmani Arabic is bundled in `src/quran-text.js`, without runtime network requests or a new dependency. It was fetched directly from the Quran.com API and reviewed against these endpoints:

- https://api.quran.com/api/v4/quran/verses/uthmani?verse_key=2:255
- https://api.quran.com/api/v4/quran/verses/uthmani?chapter_number=112
- https://api.quran.com/api/v4/quran/verses/uthmani?chapter_number=113
- https://api.quran.com/api/v4/quran/verses/uthmani?chapter_number=114

Verse strings are preserved with only leading/trailing whitespace trimmed. Source verse keys are retained. Verse numbers are separate presentation elements. The full verse/chapter text is in expandable reading panels, not in tap-button labels. The API's chapter verses exclude the unnumbered opening basmala; the UI does not insert it or count it as an extra verse. Quran translations remain accessible via the Quran.com links rather than being invented or incompletely hardcoded.

## Persistence and scope

- No preset is injected at initialization, migration, reload or import.
- `addPreset` creates regular routines/entries inside the existing serialized transaction flow. `presetId` is an optional origin marker; repeated use selects the original routine without resetting progress. Explicit Duplicate creates a separate routine with new IDs and no origin marker, retaining entry source references.
- Optional bounded `sourceId` references resolve only to bundled content, never imported HTML/URLs. A name/target edit removes the source marker; even a hand-edited import cannot display a sourced count if the name/target differs from its reference.
- Backups/imports preserve these optional fields while old v2 data still validates. Restore retains the existing explicit replacement/recovery semantics, not a new automatic merge.
- On connections without Web Locks, presets and custom changes stay **session-only**, are exportable, and do not overwrite saved or legacy bytes. Switching to HTTPS does not magically persist unsaved HTTP session data: export it first and explicitly restore the backup on a supported secure origin. Browser storage is origin-specific.
- The persistent warning is polite inline status, not an assertive alert; unchanged text is not re-announced on every tap. A leave-page prompt is requested only for pending writes, actual unsaved changes or retained data after an external deletion. Browsers may suppress unload prompts, so the inline export warning remains necessary.

## Focused verification commands

- `node --test tests/storage.test.js tests/presets.test.js tests/model.test.js tests/id.test.js`
- `node tests/browser/presets-check.js` — uses existing Vite `http://127.0.0.1:5173/`; `PREVIEW_URL` can point to an existing preview. No server restart or config change.
- The browser script uses isolated test contexts; it does not touch the operator's saved browser state. It covers desktop and Pixel 7 emulation, missing/denied locks, no native dialogs at startup/taps, polite non-repeating status, unsaved navigation protection, exact saved-state preservation, export, opt-in/cancel, Arabic/RTL, source panels, repeated use, unique IDs, reload, edit de-attribution, import/restore, axe checks and horizontal overflow. Screenshots go to ignored `test-results/`.
- Simulated missing APIs are not proof on a physical LAN phone. No production/offline/deployment or full cross-browser sweep is part of this request.
