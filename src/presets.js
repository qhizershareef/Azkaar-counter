import { addRoutine, addEntry, selectRoutine } from "./model.js";
import { QURAN } from "./quran-text.js";

// Reviewed against the linked texts on 2026-09-16; see docs/preset-sources.md.
// Only these bundled references are rendered. Imported data cannot supply links/HTML.
const muslim597 = {
  label: "Sahih Muslim 597a · sahih",
  url: "https://sunnah.com/muslim:597a",
};
const muslimMirror = {
  label: "Read Arabic and translation · Muslim 597a (mirror)",
  url: "https://www.prophetmuhammad.com/muslim/597",
};
const morningEvidence = [
  {
    label: "Abu Dawud 5082 · hasan (al-Albani)",
    url: "https://www.prophetmuhammad.com/abudawud/5082",
  },
  {
    label: "Hadith Encyclopedia · authenticated report; Tirmidhi 3575",
    url: "https://hadeethenc.com/en/browse/hadith/6082",
  },
];
const prayerSurahEvidence = [
  {
    label: "Abu Dawud 1523 · sahih (al-Albani)",
    url: "https://www.prophetmuhammad.com/abudawud/1523",
  },
  {
    label:
      "Explanation of the three surahs and separate morning/evening timing",
    url: "https://www.islamweb.net/en/fatwa/86171/hadith-about-reading-the-last-three-surahs-112-114",
  },
];
const surahNote =
  "The Arabic of Abu Dawud 1523 says al-mu‘awwidhat; the linked English translation says the last two surahs. The linked scholarly explanation includes al-Ikhlas with al-Falaq and an-Nas. One complete recitation of each is used here; the report does not state a repeated numerical count.";
const timingNote =
  "Three complete recitations of each surah in the morning, and separately in the evening. This is morning/evening evidence, not a claim that three repetitions are specifically tied to finishing Fajr or Maghrib.";
const names = { 112: "Al-Ikhlas", 113: "Al-Falaq", 114: "An-Nas" };
function quranItem(id, key, name, target, sources, note) {
  return {
    id,
    name,
    target,
    unit: "complete recitation",
    verses: QURAN[key].verses,
    note,
    sources: [
      {
        label: `Quran ${key} · read text and translations`,
        url:
          key === "2:255"
            ? "https://quran.com/2/255"
            : `https://quran.com/${key}`,
      },
      ...sources,
    ],
  };
}
function shortSurahs(prefix, target, sources, note) {
  return [112, 113, 114].map((chapter) =>
    quranItem(
      `${prefix}-${chapter}`,
      String(chapter),
      names[chapter],
      target,
      sources,
      note,
    ),
  );
}
function tasbih(id, name, target, arabic, translation) {
  return {
    id,
    name,
    target,
    arabic,
    translation,
    sources: [muslim597, muslimMirror],
  };
}
export const PRESETS = [
  {
    id: "after-prayer-tasbih-100",
    name: "After obligatory prayer · Tasbih 100",
    timing: "After an obligatory prayer",
    summary:
      "Subhanallah 33 · Alhamdulillah 33 · Allahu akbar 33 · full tahlil once.",
    note: "One authenticated tasbih formulation: 99 praises plus the final tahlil makes 100. Other authenticated formulations are alternatives, not extra counts to combine into this one. This is a selected practice, not a complete after-prayer checklist.",
    items: [
      tasbih(
        "tasbih-subhanallah-33",
        "Subhanallah",
        33,
        "سُبْحَانَ اللَّهِ",
        "Glory be to Allah.",
      ),
      tasbih(
        "tasbih-alhamdulillah-33",
        "Alhamdulillah",
        33,
        "الْحَمْدُ لِلَّهِ",
        "Praise be to Allah.",
      ),
      tasbih(
        "tasbih-allahuakbar-33",
        "Allahu akbar",
        33,
        "اللَّهُ أَكْبَرُ",
        "Allah is most great.",
      ),
      tasbih(
        "tasbih-tahlil-1",
        "Final tahlil",
        1,
        "لاَ إِلَهَ إِلاَّ اللَّهُ وَحْدَهُ لاَ شَرِيكَ لَهُ لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَىْءٍ قَدِيرٌ",
        "There is no god but Allah Alone, with no partner or associate. His is the sovereignty and to Him be praise, and He is Able to do all things.",
      ),
    ],
  },
  {
    id: "after-prayer-quran",
    name: "After obligatory prayer · Quran recitations",
    timing: "After an obligatory prayer",
    summary:
      "Ayat al-Kursi and the last three surahs · one complete recitation each.",
    note: "Selected voluntary recitations, not an obligatory or exhaustive sequence. Each tap records a whole verse or surah, not a word. The references for Ayat al-Kursi and the short surahs are separate.",
    items: [
      quranItem(
        "prayer-ayat-kursi",
        "2:255",
        "Ayat al-Kursi",
        1,
        [
          {
            label: "Al-Nasa’i, al-Sunan al-Kubra 9848 · report text",
            url: "https://hadithunlocked.com/nasai-kubra:9848",
          },
          {
            label:
              "Hadith Encyclopedia · graded authentic; after obligatory prayer",
            url: "https://hadeethenc.com/en/browse/hadith/10950",
          },
        ],
        "The linked Hadith Encyclopedia grades the after-obligatory-prayer report authentic. This app records the recitation; it makes no personal guarantee of protection or admission to Paradise.",
      ),
      ...shortSurahs("prayer", 1, prayerSurahEvidence, surahNote),
    ],
  },
  ...["Morning", "Evening"].map((time) => ({
    id: `${time.toLowerCase()}-short-surahs`,
    name: `${time} · Three short surahs`,
    timing: time,
    summary: "Al-Ikhlas · Al-Falaq · An-Nas — three complete recitations each.",
    note: timingNote,
    items: shortSurahs(time.toLowerCase(), 3, morningEvidence, timingNote),
  })),
];
const items = new Map(
  PRESETS.flatMap((p) => p.items.map((item) => [item.id, item])),
);
export function sourceForEntry(entry) {
  const item = items.get(entry?.sourceId);
  // Editing a label or count must never make a personal variation look sourced.
  return item && entry.name === item.name && entry.target === item.target
    ? item
    : null;
}
export function addPreset(state, presetId) {
  const preset = PRESETS.find((p) => p.id === presetId);
  if (!preset) throw new Error("This preset is unavailable.");
  const existing = state.routines.find((r) => r.presetId === presetId);
  if (existing) {
    selectRoutine(state, existing.id);
    return { id: existing.id, added: false };
  }
  // Preflight capacity before mutating, also for direct model consumers.
  if (
    state.routines.length >= 100 ||
    state.entries.length + preset.items.length > 1000
  )
    throw new Error(
      "Not enough room for this preset. Export a backup before removing unused routines.",
    );
  const r = addRoutine(state, preset.name);
  r.presetId = preset.id;
  for (const item of preset.items) {
    const e = addEntry(state, r.id, item.name, item.target);
    e.sourceId = item.id;
  }
  selectRoutine(state, r.id);
  return { id: r.id, added: true };
}
