import test from "node:test";
import assert from "node:assert/strict";
import {
  Store,
  KEY,
  LEGACY_KEY,
  LEGACY_BACKUP_KEY,
  RECOVERY_KEY,
} from "../src/storage.js";
import * as M from "../src/model.js";
class MemoryStorage {
  map = new Map();
  fail = false;
  getItem(key) {
    return this.map.get(key) ?? null;
  }
  setItem(key, value) {
    if (this.fail) throw new Error("quota");
    this.map.set(key, value);
  }
}
class Locks {
  queue = Promise.resolve();
  request(_, fn) {
    const next = this.queue.then(fn);
    this.queue = next.catch(() => {});
    return next;
  }
}
const env = () => ({ storage: new MemoryStorage(), locks: new Locks() });
const legacy = JSON.stringify({
  counters: [{ id: 1, name: "Old", target: 3, count: 2 }],
  history: { "2026-09-16": { Old: 2 } },
  presets: { "A's": ["Custom"] },
});
test("missing preferences normalize on load/sync/write without replacing saved explicit choices", async () => {
  const e = env();
  const state = M.initialState();
  const item = M.addEntry(state, state.selectedRoutine, "Retained", 50);
  item.count = 9;
  state.settings = { sound: false };
  const raw = JSON.stringify(state);
  e.storage.setItem(KEY, raw);
  const store = await new Store(e).init();
  assert.equal(e.storage.getItem(KEY), raw); // no eager overwrite
  assert.deepEqual(store.state.settings, {
    theme: "light",
    cardMotion: "system",
    sound: false,
    vibration: false,
  });
  await store.transact((s) => M.tap(s, item.id));
  assert.equal(store.state.entries[0].count, 10);
  const updated = JSON.parse(e.storage.getItem(KEY));
  updated.settings = { theme: "dark", vibration: true };
  updated.revision++;
  e.storage.setItem(KEY, JSON.stringify(updated));
  store.sync();
  assert.deepEqual(store.state.settings, {
    theme: "dark",
    sound: true,
    vibration: true,
    cardMotion: "system",
  });
  assert.equal(store.state.entries[0].count, 10);
  const restored = M.parseBackup(await store.export());
  restored.settings.sound = false;
  await store.replace(restored);
  assert.deepEqual(store.state.settings, {
    theme: "dark",
    sound: false,
    vibration: true,
    cardMotion: "system",
  });
});
test("early focus/storage sync cannot mark an uninitialized store as unsaved", async () => {
  const store = new Store(env());
  store.sync();
  await store.init();
  assert.equal(store.mode, "saved");
  await store.transact((s) => M.addEntry(s, s.selectedRoutine, "Persisted"));
  assert.equal(
    JSON.parse(store.storage.getItem(KEY)).entries[0].name,
    "Persisted",
  );
});
test("denied browser lock access falls back safely without breaking startup", async () => {
  const storage = new MemoryStorage();
  const store = await new Store({
    storage,
    locks: {
      request() {
        throw new Error("denied");
      },
    },
  }).init();
  assert.equal(store.mode, "session");
  assert.equal(store.initialized, true);
  assert.equal(storage.getItem(KEY), null);
});
test("migration writes exact backup and never modifies the legacy key", async () => {
  const e = env();
  e.storage.setItem(LEGACY_KEY, legacy);
  const store = await new Store(e).init();
  assert.equal(e.storage.getItem(LEGACY_KEY), legacy);
  assert.equal(e.storage.getItem(LEGACY_BACKUP_KEY), legacy);
  assert.equal(store.state.entries[0].count, 2);
  assert.equal(store.mode, "saved");
  const again = await new Store(e).init();
  assert.deepEqual(again.state, store.state);
});
test("malformed current storage is not overwritten; session remains usable", async () => {
  const e = env();
  e.storage.setItem(KEY, "{broken");
  const store = await new Store(e).init();
  assert.equal(store.mode, "session");
  await store.transact((s) => M.addEntry(s, s.selectedRoutine, "Local"));
  assert.equal(store.state.entries.length, 1);
  assert.equal(e.storage.getItem(KEY), "{broken");
  assert.equal(store.raw, "{broken");
  assert.ok(M.parseBackup(await store.export()));
});
test("malformed legacy is preserved and does not create a v2 record", async () => {
  const e = env();
  e.storage.setItem(LEGACY_KEY, "bad");
  const store = await new Store(e).init();
  assert.equal(store.mode, "session");
  assert.equal(e.storage.getItem(LEGACY_KEY), "bad");
  assert.equal(e.storage.getItem(KEY), null);
});
test("failed migration save retains migrated state for export", async () => {
  const e = env();
  e.storage.setItem(LEGACY_KEY, legacy);
  e.storage.fail = true;
  const store = await new Store(e).init();
  assert.equal(store.mode, "session");
  assert.equal(store.state.entries[0].count, 2);
  assert.equal(e.storage.getItem(LEGACY_KEY), legacy);
});
test("Web Locks serializes 200 concurrent cross-tab taps without lost updates", async () => {
  const e = env();
  const a = await new Store(e).init();
  await a.transact((s) => M.addEntry(s, s.selectedRoutine, "Shared"));
  const b = await new Store(e).init();
  const id = a.state.selectedEntry;
  await Promise.all(
    Array.from({ length: 200 }, (_, i) =>
      (i % 2 ? a : b).transact((s) => M.tap(s, id)),
    ),
  );
  a.sync();
  b.sync();
  assert.equal(a.state.entries[0].count, 200);
  assert.deepEqual(a.state, b.state);
  assert.equal(a.state.history[0].count, 200);
});
test("quota failure keeps new taps in memory, does not pretend they saved", async () => {
  const e = env();
  const store = await new Store(e).init();
  await store.transact((s) => M.addEntry(s, s.selectedRoutine, "Local"));
  e.storage.fail = true;
  await store.transact((s) => M.tap(s, s.selectedEntry));
  assert.equal(store.mode, "session");
  assert.equal(store.state.entries[0].count, 1);
  assert.equal(JSON.parse(e.storage.getItem(KEY)).entries[0].count, 0);
  store.sync();
  assert.equal(store.state.entries[0].count, 1);
  assert.equal(M.parseBackup(await store.export()).entries[0].count, 1);
});
test("missing locks uses explicit session-only mode, no unsafe persistence", async () => {
  const storage = new MemoryStorage();
  const store = await new Store({ storage }).init();
  await store.transact((s) => M.addEntry(s, s.selectedRoutine, "Temporary"));
  assert.equal(store.mode, "session");
  assert.equal(storage.getItem(KEY), null);
  await assert.rejects(() => store.replace(M.initialState()));
});
test("no-lock tabs preserve exact saved bytes, export new progress and never sync over it", async () => {
  const storage = new MemoryStorage();
  const original = M.initialState();
  M.addEntry(original, original.selectedRoutine, "Keep", 33);
  M.tap(original, original.selectedEntry);
  const raw = JSON.stringify(original);
  storage.setItem(KEY, raw);
  storage.setItem(LEGACY_KEY, legacy);
  const store = await new Store({ storage }).init();
  assert.equal(store.needsLeaveWarning, false);
  await store.transact((s) => M.tap(s, s.selectedEntry));
  assert.equal(store.needsLeaveWarning, true);
  store.sync();
  assert.equal(store.state.entries[0].count, 2);
  assert.equal(storage.getItem(KEY), raw);
  assert.equal(storage.getItem(LEGACY_KEY), legacy);
  assert.equal(M.parseBackup(await store.export()).entries[0].count, 2);
  const reloaded = await new Store({ storage }).init();
  assert.equal(reloaded.state.entries[0].count, 1);
  assert.equal(reloaded.mode, "session");
});
test("no-lock legacy migration is read-only and recoverable by export", async () => {
  const storage = new MemoryStorage();
  storage.setItem(LEGACY_KEY, legacy);
  const store = await new Store({ storage }).init();
  await store.transact((s) => M.tap(s, s.selectedEntry));
  assert.equal(storage.getItem(LEGACY_KEY), legacy);
  assert.equal(storage.getItem(KEY), null);
  assert.equal(storage.getItem(LEGACY_BACKUP_KEY), null);
  assert.equal(M.parseBackup(await store.export()).entries[0].count, 3);
});
test("denied locks retain existing data and only actual unsaved changes request a leave warning", async () => {
  const storage = new MemoryStorage();
  const s = M.initialState();
  M.addEntry(s, s.selectedRoutine, "Saved");
  const raw = JSON.stringify(s);
  storage.setItem(KEY, raw);
  const store = await new Store({
    storage,
    locks: {
      request() {
        throw Error("denied");
      },
    },
  }).init();
  assert.deepEqual(store.state, s);
  assert.equal(store.needsLeaveWarning, false);
  await store.transact((s) => M.tap(s, s.selectedEntry));
  assert.equal(store.needsLeaveWarning, true);
  assert.equal(storage.getItem(KEY), raw);
});
test("import replaces only after a recovery copy succeeds", async () => {
  const e = env();
  const store = await new Store(e).init();
  await store.transact((s) => M.addEntry(s, s.selectedRoutine, "Before"));
  const before = e.storage.getItem(KEY),
    data = M.initialState();
  M.addEntry(data, data.selectedRoutine, "After");
  e.storage.fail = true;
  await assert.rejects(() => store.replace(data));
  assert.equal(e.storage.getItem(KEY), before);
  e.storage.fail = false;
  await store.replace(data);
  assert.equal(store.state.entries[0].name, "After");
  assert.equal(store.recovery().saved, before);
  assert.equal(
    M.parseBackup(store.recovery().session).entries[0].name,
    "Before",
  );
  assert.ok(e.storage.getItem(RECOVERY_KEY));
});
test("restore can explicitly recover corrupt storage without losing original raw", async () => {
  const e = env();
  e.storage.setItem(KEY, "corrupt");
  const store = await new Store(e).init();
  await store.replace(M.initialState());
  assert.equal(store.mode, "saved");
  assert.equal(store.recovery().saved, "corrupt");
});
test("invalid mutation is atomic and queue remains usable", async () => {
  const store = await new Store(env()).init();
  const before = JSON.stringify(store.state);
  await assert.rejects(() =>
    store.transact((s) => {
      s.entries.push({});
    }),
  );
  assert.equal(JSON.stringify(store.state), before);
  await store.transact((s) => M.addEntry(s, s.selectedRoutine, "Valid"));
  assert.equal(store.state.entries.length, 1);
});
test("external clear preserves retained tab state and marks it unsaved", async () => {
  const e = env();
  const store = await new Store(e).init();
  await store.transact((s) => M.addEntry(s, s.selectedRoutine, "Keep"));
  e.storage.map.delete(KEY);
  store.sync();
  assert.equal(store.mode, "session");
  assert.equal(store.state.entries[0].name, "Keep");
  assert.equal(store.needsLeaveWarning, true);
});
