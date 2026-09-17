import test from "node:test";
import assert from "node:assert/strict";
import * as M from "../src/model.js";
const fixture = () => {
  const s = M.initialState();
  const e = M.addEntry(s, s.selectedRoutine, "My dhikr", 3);
  return { s, e };
};
test("fresh install is custom and empty; no prescribed content", () => {
  const s = M.initialState();
  assert.equal(s.entries.length, 0);
  assert.equal(s.settings.sound, true);
  assert.equal(s.settings.theme, "light");
  M.validate(s);
});
test("rapid tapping records every repetition and permits continuing past target", () => {
  const { s, e } = fixture();
  for (let i = 0; i < 500; i++) M.tap(s, e.id, "2026-09-16");
  assert.equal(e.count, 500);
  assert.equal(s.history[0].count, 500);
  assert.deepEqual(e.undo, [{ date: "2026-09-16", amount: 500 }]);
  M.validate(s);
});
test("undo across midnight corrects the associated local date", () => {
  const { s, e } = fixture();
  M.tap(s, e.id, "2026-09-15");
  M.tap(s, e.id, "2026-09-16");
  M.undo(s, e.id);
  assert.deepEqual(
    s.history.map((h) => [h.date, h.count]),
    [["2026-09-15", 1]],
  );
  M.undo(s, e.id);
  assert.equal(s.history.length, 0);
  M.undo(s, e.id);
  assert.equal(e.count, 0);
  M.validate(s);
});
test("reset preserves recorded activity and starts a new undo boundary", () => {
  const { s, e } = fixture();
  M.tap(s, e.id);
  M.reset(s, e.id);
  M.undo(s, e.id);
  assert.equal(e.count, 0);
  assert.equal(s.history[0].count, 1);
  M.tap(s, e.id);
  M.undo(s, e.id);
  assert.equal(s.history[0].count, 1);
  M.validate(s);
});
test("duplicate names use independent stable IDs, including rename and archive", () => {
  const { s, e } = fixture();
  const other = M.addEntry(s, s.selectedRoutine, e.name);
  M.tap(s, e.id);
  M.tap(s, other.id);
  assert.equal(s.history.length, 2);
  e.name = "Renamed";
  M.tap(s, e.id);
  assert.equal(s.history.length, 2);
  M.removeEntry(s, e.id);
  assert.equal(s.history.length, 2);
  M.validate(s);
});
test("routine resume retains progress; duplicate copies only definitions; fresh is scoped", () => {
  const { s, e } = fixture();
  M.tap(s, e.id);
  const copy = M.duplicateRoutine(s, s.selectedRoutine);
  M.selectRoutine(s, copy.id);
  const ce = M.entry(s, copy.items[0]);
  assert.equal(ce.count, 0);
  assert.notEqual(ce.id, e.id);
  M.tap(s, ce.id);
  M.selectRoutine(s, s.routines[0].id);
  assert.equal(e.count, 1);
  M.selectRoutine(s, copy.id, true);
  assert.equal(ce.count, 0);
  assert.equal(e.count, 1);
  assert.equal(s.history.length, 2);
  M.validate(s);
});
test("entry and routine reorder retain identifiers and progress", () => {
  const { s, e } = fixture();
  const b = M.addEntry(s, s.selectedRoutine, "Second");
  M.move(s.routines[0].items, b.id, -1);
  assert.equal(s.routines[0].items[0], b.id);
  M.move(s.routines[0].items, b.id, -1);
  M.tap(s, e.id);
  const r = M.addRoutine(s, "Next");
  M.move(s.routines, r.id, -1);
  assert.equal(s.routines[0].id, r.id);
  assert.equal(e.count, 1);
  M.validate(s);
});
test("deleting routine leaves history and safely selects remaining routine", () => {
  const { s, e } = fixture();
  M.tap(s, e.id);
  const id = s.selectedRoutine;
  M.addRoutine(s, "Keep");
  M.removeRoutine(s, id);
  assert.equal(s.entries.length, 0);
  assert.equal(s.history.length, 1);
  assert.throws(() => M.removeRoutine(s, s.selectedRoutine));
  M.validate(s);
});
test("history deletion is separate from progress, invalidates prior undo only", () => {
  const { s, e } = fixture();
  M.tap(s, e.id);
  M.clearHistory(s);
  assert.equal(e.count, 1);
  assert.equal(e.undo.length, 0);
  M.tap(s, e.id);
  M.undo(s, e.id);
  assert.equal(e.count, 1);
  assert.equal(s.history.length, 0);
  M.validate(s);
});
test("local date conversion and week range cover leap day and year boundary", () => {
  assert.equal(M.localDay(new Date(2026, 0, 1, 0, 1)), "2026-01-01");
  assert.deepEqual(M.lastDays(new Date(2026, 0, 2, 0, 1), 3), [
    "2026-01-02",
    "2026-01-01",
    "2025-12-31",
  ]);
  assert.equal(M.dateOK("2024-02-29"), true);
  for (const d of ["2026-02-29", "2026-13-01", "2026-04-31", "bad"])
    assert.equal(M.dateOK(d), false);
  assert.ok(M.displayDay("2026-01-01").includes("2026"));
});
test("migration preserves counts, duplicate identities, apostrophe layouts and old string presets", () => {
  const old = {
    counters: [
      { id: 10, name: "Same", count: 9, target: 33 },
      { id: 10, name: "Same", count: 2, target: null },
    ],
    history: { "2026-09-15": { Same: 11 } },
    presets: {
      "Qhizer's routine": [{ name: "سبحان الله", target: 7 }],
      Strings: ["Custom"],
    },
  };
  const raw = JSON.stringify(old),
    s = M.migrate(raw);
  assert.equal(s.entries[0].count, 9);
  assert.notEqual(s.entries[0].id, s.entries[1].id);
  assert.equal(s.history[0].legacy, true);
  assert.equal(s.history[0].count, 11);
  assert.ok(!s.entries.some((e) => e.id === s.history[0].entryId));
  assert.equal(s.entries.at(-1).target, null);
  assert.equal(s.routines[1].name, "Qhizer's routine");
  assert.equal(JSON.stringify(old), raw);
  M.validate(s);
});
test("unsafe-looking labels remain inert data rather than interpreted markup", () => {
  const s = M.initialState();
  M.addEntry(s, s.selectedRoutine, "<img src=x onerror=alert(1)>");
  M.addRoutine(s, "__proto__'\"");
  assert.equal(
    M.parseBackup(M.backup(s)).entries[0].name,
    "<img src=x onerror=alert(1)>",
  );
});
test("malformed legacy rejects rather than partially migrating", () => {
  for (const data of [
    "{",
    "{}",
    '{"counters":[{"name":"bad","count":-1}]}',
    '{"counters":[],"history":{"bad":{"name":3}}}',
  ])
    assert.throws(() => M.migrate(data));
});
test("backup roundtrip includes progress, settings, undo, and history", () => {
  const { s, e } = fixture();
  M.tap(s, e.id);
  s.settings.theme = "dark";
  assert.deepEqual(M.parseBackup(M.backup(s)), s);
});
test("import validates schema versions, references, uniqueness, totals and ranges", () => {
  const { s, e } = fixture();
  M.tap(s, e.id);
  const mutations = [
    (s) => (s.version = 77),
    (s) => (s.entries[0].count = -1),
    (s) => (s.entries[0].target = 1.5),
    (s) => (s.entries[0].undo[0].amount = 20),
    (s) => (s.entries[0].name = ""),
    (s) => s.routines[0].items.push(s.entries[0].id),
    (s) => s.history.push(s.history[0]),
    (s) => (s.selectedEntry = "unknown"),
    (s) => (s.history[0].date = "2026-02-30"),
    (s) => (s.settings.theme = "oops"),
  ];
  for (const change of mutations) {
    const next = structuredClone(s);
    change(next);
    assert.throws(() => M.validate(next));
  }
  assert.throws(() => M.parseBackup("{}"));
  assert.throws(() => M.parseBackup("x".repeat(5 * 1024 * 1024 + 1)));
});
test("number limits cannot silently overflow or accept fractional counts", () => {
  const { s, e } = fixture();
  e.count = M.MAX;
  assert.throws(() => M.tap(s, e.id));
  assert.throws(() => M.addEntry(s, s.selectedRoutine, "Bad", 1.1));
  assert.throws(() => M.addEntry(s, s.selectedRoutine, "Bad", 0));
  M.validate(s);
});
