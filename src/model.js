// Pure domain model. Local calendar dates are never parsed as UTC.
export const VERSION = 2;
export const MAX = 999999999;
let fallbackSequence = 0;
// Stable local data IDs only, never authentication tokens or secrets.
export function uid() {
  const crypto = globalThis.crypto;
  if (typeof crypto?.randomUUID === "function") return crypto.randomUUID();
  if (typeof crypto?.getRandomValues === "function") {
    // Unlike randomUUID, getRandomValues also works on insecure LAN HTTP.
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(
      "",
    );
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  // Last-resort nonsecurity fallback: sequence prevents same-tab collisions;
  // timestamp and two random components reduce collisions across tabs/reloads.
  return `local-${Date.now().toString(36)}-${(++fallbackSequence).toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}
const object = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const integer = (v, min = 0) => Number.isSafeInteger(v) && v >= min && v <= MAX;
const nameOK = (v) =>
  typeof v === "string" && v.trim().length > 0 && v.length <= 160;
const idOK = (v) => typeof v === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(v);
const array = (v, max) => Array.isArray(v) && v.length <= max;
function assert(
  ok,
  message = "Invalid or unsupported data. Nothing was replaced.",
) {
  if (!ok) throw new Error(message);
}
export function localDay(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
export function dateOK(s) {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  return y >= 1900 && y <= 9999 && localDay(new Date(y, m - 1, d, 12)) === s;
}
export function displayDay(s) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d, 12).toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
export function lastDays(now = new Date(), n = 7) {
  return Array.from({ length: n }, (_, i) =>
    localDay(
      new Date(now.getFullYear(), now.getMonth(), now.getDate() - i, 12),
    ),
  );
}
export const defaultSettings = () => ({
  theme: "light",
  cardMotion: "system",
  sound: true,
  vibration: false,
});
export function initialState() {
  const r = uid();
  return {
    version: VERSION,
    revision: 0,
    routines: [{ id: r, name: "My daily space", items: [] }],
    entries: [],
    history: [],
    selectedRoutine: r,
    selectedEntry: null,
    settings: defaultSettings(),
  };
}
export function validate(s) {
  assert(object(s) && s.version === VERSION && integer(s.revision));
  assert(
    array(s.routines, 100) &&
      s.routines.length > 0 &&
      array(s.entries, 1000) &&
      array(s.history, 50000),
  );
  const ids = new Set();
  for (const e of s.entries) {
    assert(
      object(e) &&
        idOK(e.id) &&
        !ids.has(e.id) &&
        nameOK(e.name) &&
        (e.target === null || integer(e.target, 1)) &&
        integer(e.count),
    );
    ids.add(e.id);
    assert(e.sourceId === undefined || idOK(e.sourceId));
    assert(array(e.undo, 3660));
    let sum = 0;
    for (const u of e.undo) {
      assert(object(u) && dateOK(u.date) && integer(u.amount, 1));
      sum += u.amount;
    }
    assert(sum <= e.count);
  }
  const rids = new Set(),
    used = new Set();
  for (const r of s.routines) {
    assert(
      object(r) &&
        idOK(r.id) &&
        !rids.has(r.id) &&
        nameOK(r.name) &&
        array(r.items, 1000),
    );
    rids.add(r.id);
    assert(r.presetId === undefined || idOK(r.presetId));
    for (const id of r.items) {
      assert(ids.has(id) && !used.has(id));
      used.add(id);
    }
  }
  assert(used.size === ids.size && rids.has(s.selectedRoutine));
  assert(
    s.selectedEntry === null ||
      s.routines
        .find((r) => r.id === s.selectedRoutine)
        .items.includes(s.selectedEntry),
  );
  const rows = new Map();
  for (const h of s.history) {
    assert(
      object(h) &&
        dateOK(h.date) &&
        idOK(h.entryId) &&
        nameOK(h.name) &&
        integer(h.count, 1) &&
        typeof h.legacy === "boolean",
    );
    const key = `${h.date}:${h.entryId}`;
    assert(!rows.has(key));
    rows.set(key, h);
  }
  for (const e of s.entries) {
    const pending = new Map();
    for (const u of e.undo)
      pending.set(u.date, (pending.get(u.date) || 0) + u.amount);
    for (const [date, amount] of pending)
      assert((rows.get(`${date}:${e.id}`)?.count || 0) >= amount);
  }
  // Only absent fields receive defaults; explicit false/dark/system survive.
  // Invalid supplied values still fail validation rather than being discarded.
  if (s.settings === undefined) s.settings = {};
  assert(object(s.settings));
  s.settings = { ...defaultSettings(), ...s.settings };
  assert(
    object(s.settings) &&
      ["system", "light", "dark"].includes(s.settings.theme) &&
      ["system", "full", "reduced"].includes(s.settings.cardMotion) &&
      typeof s.settings.sound === "boolean" &&
      typeof s.settings.vibration === "boolean",
  );
  assert(
    new TextEncoder().encode(JSON.stringify(s)).length <= 2 * 1024 * 1024,
    "Data has reached the 2 MB safety limit. Export a backup, then remove unused routines or clear history to make room.",
  );
  return s;
}
export const entry = (s, id) => {
  const e = s.entries.find((e) => e.id === id);
  assert(e, "This dhikr changed in another tab. Please select it again.");
  return e;
};
export const routine = (s, id) => {
  const r = s.routines.find((r) => r.id === id);
  assert(r, "This routine changed in another tab. Please select it again.");
  return r;
};
export function addEntry(s, routineId, name, target = null) {
  assert(
    nameOK(name) && (target === null || integer(target, 1)),
    "Enter a name and a positive whole-number target, or leave target blank.",
  );
  assert(
    s.entries.length < 1000,
    "The limit is 1,000 adhkaar. Export a backup before removing unused items.",
  );
  const e = { id: uid(), name: name.trim(), target, count: 0, undo: [] };
  routine(s, routineId).items.push(e.id);
  s.entries.push(e);
  if (routineId === s.selectedRoutine) s.selectedEntry = e.id;
  return e;
}
export function tap(s, id, date = localDay()) {
  assert(dateOK(date));
  const e = entry(s, id);
  assert(
    e.count < MAX,
    "Counter limit reached. Reset progress to continue; history will remain.",
  );
  let h = s.history.find((h) => h.date === date && h.entryId === id);
  assert(!h || h.count < MAX, "Daily activity limit reached.");
  if (!h) {
    assert(
      s.history.length < 50000,
      "History is full. Export a backup, then clear history in Settings.",
    );
    h = { date, entryId: id, name: e.name, count: 0, legacy: false };
    s.history.push(h);
  }
  e.count++;
  h.count++;
  const u = e.undo.at(-1);
  if (u?.date === date) u.amount++;
  else {
    e.undo.push({ date, amount: 1 });
    if (e.undo.length > 3660) e.undo.shift();
  }
}
export function undo(s, id) {
  const e = entry(s, id),
    u = e.undo.at(-1);
  if (!u) return;
  const h = s.history.find((h) => h.date === u.date && h.entryId === id);
  assert(h && h.count > 0 && e.count > 0);
  h.count--;
  e.count--;
  u.amount--;
  if (!u.amount) e.undo.pop();
  s.history = s.history.filter((h) => h.count > 0);
}
export function reset(s, id) {
  const e = entry(s, id);
  e.count = 0;
  e.undo = [];
}
export function selectRoutine(s, id, fresh = false) {
  const r = routine(s, id);
  s.selectedRoutine = id;
  s.selectedEntry = r.items[0] || null;
  if (fresh) for (const eid of r.items) reset(s, eid);
}
export function selectAdjacent(s, direction) {
  const items = routine(s, s.selectedRoutine).items;
  const index = items.indexOf(s.selectedEntry);
  const next = items[index + direction];
  if ((direction === 1 || direction === -1) && next) s.selectedEntry = next;
}
export function addRoutine(s, name) {
  assert(nameOK(name), "Enter a routine name (up to 160 characters).");
  assert(s.routines.length < 100, "The limit is 100 routines.");
  const r = { id: uid(), name: name.trim(), items: [] };
  s.routines.push(r);
  return r;
}
export function duplicateRoutine(s, id) {
  const source = routine(s, id),
    r = addRoutine(s, `${source.name.slice(0, 153)} (copy)`);
  for (const eid of source.items) {
    const e = entry(s, eid);
    const copy = addEntry(s, r.id, e.name, e.target);
    if (e.sourceId) copy.sourceId = e.sourceId;
  }
  return r;
}
export function removeEntry(s, id) {
  entry(s, id);
  s.entries = s.entries.filter((e) => e.id !== id);
  for (const r of s.routines) r.items = r.items.filter((eid) => eid !== id);
  if (s.selectedEntry === id)
    s.selectedEntry = routine(s, s.selectedRoutine).items[0] || null;
}
export function removeRoutine(s, id) {
  assert(
    s.routines.length > 1,
    "Keep at least one routine. You can rename or empty this one.",
  );
  const r = routine(s, id);
  for (const eid of [...r.items]) removeEntry(s, eid);
  s.routines = s.routines.filter((r) => r.id !== id);
  if (s.selectedRoutine === id) selectRoutine(s, s.routines[0].id);
}
export function move(list, id, direction) {
  const i = list.findIndex((x) => (x.id || x) === id),
    j = i + direction;
  if (i >= 0 && j >= 0 && j < list.length)
    [list[i], list[j]] = [list[j], list[i]];
}
export function clearHistory(s) {
  s.history = [];
  for (const e of s.entries) e.undo = [];
}
export function migrate(raw) {
  const old = typeof raw === "string" ? JSON.parse(raw) : raw;
  assert(
    object(old) &&
      Array.isArray(old.counters) &&
      object(old.history ?? {}) &&
      object(old.presets ?? {}),
    "Legacy data is malformed. Its original content has been preserved.",
  );
  const s = initialState();
  // Original v1 stored no preferences. Accept explicit settings from legacy
  // variants without treating missing settings as an old muted/system choice.
  if (old.settings !== undefined) {
    assert(object(old.settings));
    s.settings = { ...defaultSettings(), ...old.settings };
  }
  s.routines[0].name = "Imported counters";
  for (const c of old.counters) {
    assert(object(c) && integer(c.count));
    const e = addEntry(s, s.selectedRoutine, c.name, c.target || null);
    e.count = c.count;
  }
  for (const [name, list] of Object.entries(old.presets || {})) {
    assert(array(list, 1000));
    const r = addRoutine(s, name);
    for (const c of list) {
      assert(typeof c === "string" || object(c));
      addEntry(
        s,
        r.id,
        typeof c === "string" ? c : c.name,
        typeof c === "string" ? null : c.target || null,
      );
    }
  }
  // Legacy names are explicitly ambiguous; never attribute them to a new stable ID.
  const legacyIds = new Map();
  for (const [date, totals] of Object.entries(old.history || {})) {
    assert(dateOK(date) && object(totals));
    for (const [name, count] of Object.entries(totals)) {
      assert(nameOK(name) && integer(count));
      if (!count) continue;
      if (!legacyIds.has(name)) legacyIds.set(name, uid());
      s.history.push({
        date,
        entryId: legacyIds.get(name),
        name,
        count,
        legacy: true,
      });
    }
  }
  return validate(s);
}
export function backup(s) {
  return JSON.stringify({
    format: "adhkaar-backup",
    version: VERSION,
    exportedAt: new Date().toISOString(),
    data: validate(s),
  });
}
export function parseBackup(text) {
  assert(
    typeof text === "string" &&
      new TextEncoder().encode(text).length <= 5 * 1024 * 1024,
    "Backup exceeds the 5 MB limit.",
  );
  const b = JSON.parse(text);
  assert(
    object(b) && b.format === "adhkaar-backup" && b.version === VERSION,
    "Choose an Adhkaar v2 JSON backup. Legacy browser data is migrated automatically.",
  );
  return validate(b.data);
}
