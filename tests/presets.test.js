import test from "node:test";
import assert from "node:assert/strict";
import * as M from "../src/model.js";
import { PRESETS, addPreset, sourceForEntry } from "../src/presets.js";
import { QURAN } from "../src/quran-text.js";
import { Store, KEY } from "../src/storage.js";

test("catalog has unique stable references, bounded names, source links and exact counts", () => {
  assert.equal(new Set(PRESETS.map((p) => p.id)).size, PRESETS.length);
  const items = PRESETS.flatMap((p) => p.items);
  assert.equal(new Set(items.map((i) => i.id)).size, items.length);
  assert.deepEqual(
    PRESETS.map((p) => p.items.map((i) => i.target)),
    [
      [33, 33, 33, 1],
      [1, 1, 1, 1],
      [3, 3, 3],
      [3, 3, 3],
    ],
  );
  for (const p of PRESETS) {
    assert.ok(p.note && p.timing && p.summary);
    for (const item of p.items) {
      assert.ok(item.name.length <= 160 && item.sources.length >= 2);
      assert.ok(item.arabic || item.verses?.length);
      for (const source of item.sources)
        assert.equal(new URL(source.url).protocol, "https:");
    }
  }
  const tahlil = PRESETS[0].items[3];
  assert.equal(
    tahlil.arabic,
    "لاَ إِلَهَ إِلاَّ اللَّهُ وَحْدَهُ لاَ شَرِيكَ لَهُ لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَىْءٍ قَدِيرٌ",
  );
  assert.ok(!tahlil.arabic.includes("يحيي"));
  assert.match(PRESETS[2].note, /not a claim/);
});
test("Quran text has complete, ordered verse keys and no missing chapter verses", () => {
  for (const [key, count] of [
    ["112", 4],
    ["113", 5],
    ["114", 6],
    ["2:255", 1],
  ]) {
    const record = QURAN[key];
    assert.equal(record.verses.length, count);
    record.verses.forEach((v, i) => {
      assert.equal(v.key, key === "2:255" ? key : `${key}:${i + 1}`);
      assert.match(v.text, /[\u0600-\u06ff]/u);
      assert.ok(v.text.length > 10);
    });
  }
});
test("adding is explicit, idempotent and preserves custom progress/history/settings", () => {
  const s = M.initialState();
  assert.equal(s.entries.length, 0);
  const custom = M.addEntry(s, s.selectedRoutine, "My custom", 7);
  M.tap(s, custom.id);
  s.settings.sound = true;
  const before = structuredClone({
    custom,
    history: s.history,
    settings: s.settings,
  });
  const result = addPreset(s, PRESETS[0].id);
  assert.equal(result.added, true);
  const e = M.entry(s, M.routine(s, result.id).items[0]);
  M.tap(s, e.id);
  const repeated = addPreset(s, PRESETS[0].id);
  assert.deepEqual(repeated, { id: result.id, added: false });
  assert.equal(e.count, 1);
  assert.deepEqual(custom, before.custom);
  assert.deepEqual(s.settings, before.settings);
  assert.deepEqual(s.history[0], before.history[0]);
  assert.equal(s.routines.length, 2);
  assert.equal(s.entries.length, 5);
  M.validate(s);
});
test("all additions and explicit duplicates have fresh IDs; source references survive backup", () => {
  const s = M.initialState();
  for (const p of PRESETS) addPreset(s, p.id);
  const original = s.routines[1];
  const copy = M.duplicateRoutine(s, original.id);
  assert.equal(copy.presetId, undefined);
  assert.equal(
    M.entry(s, copy.items[0]).sourceId,
    M.entry(s, original.items[0]).sourceId,
  );
  const ids = [...s.routines, ...s.entries].map((x) => x.id);
  assert.equal(new Set(ids).size, ids.length);
  const restored = M.parseBackup(M.backup(s));
  assert.deepEqual(restored, s);
  assert.ok(restored.entries.every((e) => sourceForEntry(e)));
});
test("source labels cannot bless edited names/counts or arbitrary imported links", () => {
  const s = M.initialState();
  addPreset(s, PRESETS[0].id);
  const e = s.entries[0];
  assert.ok(sourceForEntry(e));
  assert.equal(sourceForEntry({ ...e, target: 77 }), null);
  assert.equal(sourceForEntry({ ...e, name: "Edited" }), null);
  assert.equal(sourceForEntry({ ...e, sourceId: "unknown" }), null);
  assert.equal(sourceForEntry(null), null);
  assert.throws(() =>
    M.validate({
      ...s,
      entries: [{ ...e, sourceId: {} }, ...s.entries.slice(1)],
    }),
  );
});
test("delete then re-add gets fresh IDs without removing historical counts", () => {
  const s = M.initialState();
  const first = addPreset(s, PRESETS[0].id);
  const oldId = s.selectedEntry;
  M.tap(s, oldId);
  M.removeRoutine(s, first.id);
  const next = addPreset(s, PRESETS[0].id);
  assert.notEqual(next.id, first.id);
  assert.notEqual(s.selectedEntry, oldId);
  assert.equal(s.history[0].entryId, oldId);
  assert.equal(M.entry(s, s.selectedEntry).count, 0);
  M.validate(s);
});
test("unknown preset and capacity rejection leave input untouched", () => {
  const s = M.initialState();
  const before = structuredClone(s);
  assert.throws(() => addPreset(s, "unknown"));
  assert.deepEqual(s, before);
  while (s.routines.length < 100) M.addRoutine(s, "Extra");
  const full = structuredClone(s);
  assert.throws(() => addPreset(s, PRESETS[0].id));
  assert.deepEqual(s, full);
});
test("serialized repeated add, save, reload and explicit restore preserve sources and progress", async () => {
  const map = new Map();
  const env = {
    storage: {
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => map.set(k, v),
    },
    locks: { request: (_, fn) => fn() },
  };
  const store = await new Store(env).init();
  await Promise.all(
    Array.from({ length: 10 }, () =>
      store.transact((s) => addPreset(s, PRESETS[0].id)),
    ),
  );
  await store.transact((s) => M.tap(s, s.selectedEntry));
  const saved = env.storage.getItem(KEY);
  const reload = await new Store(env).init();
  assert.equal(env.storage.getItem(KEY), saved);
  assert.equal(reload.state.routines.length, 2);
  assert.equal(reload.state.entries[0].count, 1);
  assert.ok(sourceForEntry(reload.state.entries[0]));
  await reload.replace(M.parseBackup(await store.export()));
  await reload.transact((s) => addPreset(s, PRESETS[0].id));
  assert.equal(reload.state.entries.length, 4);
  assert.equal(reload.state.entries[0].count, 1);
});
