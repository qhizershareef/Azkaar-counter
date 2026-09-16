import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import * as M from "../src/model.js";

const uuidV4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
function mockCrypto(t, value) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "crypto");
  Object.defineProperty(globalThis, "crypto", { configurable: true, value });
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, "crypto", descriptor);
    else delete globalThis.crypto;
  });
}

test("uid prefers native randomUUID and retains its receiver", (t) => {
  const crypto = {
    randomUUID() {
      assert.equal(this, crypto);
      return "00000000-0000-4000-8000-000000000001";
    },
    getRandomValues() {
      assert.fail("native UUID should take precedence");
    },
  };
  mockCrypto(t, crypto);
  assert.equal(M.uid(), "00000000-0000-4000-8000-000000000001");
});

test("uid uses getRandomValues when randomUUID is missing (LAN HTTP)", (t) => {
  const crypto = {
    getRandomValues(bytes) {
      assert.equal(this, crypto);
      assert.ok(bytes instanceof Uint8Array);
      assert.equal(bytes.length, 16);
      return bytes.fill(255);
    },
  };
  mockCrypto(t, crypto);
  assert.equal(M.uid(), "ffffffff-ffff-4fff-bfff-ffffffffffff");
});

test("uid feature-detects callable APIs and produces distinct v4 UUIDs", (t) => {
  mockCrypto(t, {
    randomUUID: true,
    getRandomValues: (bytes) => webcrypto.getRandomValues(bytes),
  });
  const ids = Array.from({ length: 10000 }, () => M.uid());
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) assert.match(id, uuidV4);
});

for (const crypto of [undefined, { randomUUID: true, getRandomValues: true }]) {
  test(`uid handles ${crypto ? "non-callable" : "absent"} crypto without same-tick collisions`, (t) => {
    mockCrypto(t, crypto);
    t.mock.method(Date, "now", () => 1700000000000);
    t.mock.method(Math, "random", () => 0.5);
    const ids = Array.from({ length: 10000 }, () => M.uid());
    assert.equal(new Set(ids).size, ids.length);
    for (const id of ids) assert.match(id, /^[a-zA-Z0-9_-]{1,80}$/);
  });
}

for (const [label, crypto] of [
  [
    "getRandomValues only",
    { getRandomValues: (bytes) => webcrypto.getRandomValues(bytes) },
  ],
  ["no crypto", undefined],
]) {
  test(`model creation, duplication, migration and backup work with ${label}`, (t) => {
    mockCrypto(t, crypto);
    const s = M.initialState();
    const e = M.addEntry(s, s.selectedRoutine, "Test", 3);
    M.tap(s, e.id, "2026-09-16");
    M.addRoutine(s, "Another routine");
    const copy = M.duplicateRoutine(s, s.selectedRoutine);
    assert.notEqual(copy.items[0], e.id);
    assert.equal(e.count, 1);
    M.validate(s);
    assert.deepEqual(M.parseBackup(M.backup(s)), s);
    const raw = JSON.stringify({
      counters: [{ id: 1, name: "Test", count: 2, target: 3 }],
      history: { "2026-09-16": { Test: 2 } },
      presets: { Saved: ["Test"] },
    });
    const migrated = M.migrate(raw);
    M.validate(migrated);
    assert.equal(migrated.entries[0].count, 2);
    assert.equal(migrated.history[0].count, 2);
    assert.deepEqual(M.parseBackup(M.backup(migrated)), migrated);
  });
}
