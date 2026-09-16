import { test } from "node:test";
import assert from "node:assert/strict";
import { crossedTarget, createFeedback } from "../src/feedback.js";
import { initialState, addEntry, tap, undo } from "../src/model.js";

const flush = () => new Promise((resolve) => setImmediate(resolve));
function harness(state = "running") {
  const settings = { sound: false, vibration: false },
    notes = [],
    gains = [],
    vibrations = [];
  const active = new Set();
  let peakVoices = 0;
  let created = 0,
    resumes = 0;
  const audio = {
    state,
    currentTime: 0,
    destination: {},
    resume() {
      resumes++;
      this.state = "running";
      return Promise.resolve();
    },
    createGain() {
      const gain = {
        value: 0,
        setValueAtTime() {},
        linearRampToValueAtTime(value) {
          gains.push(value);
        },
        exponentialRampToValueAtTime() {},
      };
      return { gain, connect() {}, disconnect() {} };
    },
    createOscillator() {
      const osc = {
        frequency: {
          setValueAtTime(value) {
            notes.push(value);
          },
        },
        connect() {},
        disconnect() {},
        start() {
          active.add(osc);
          peakVoices = Math.max(peakVoices, active.size);
        },
        stop(when) {
          if (when === undefined) active.delete(osc);
        },
      };
      return osc;
    },
  };
  const feedback = createFeedback({
    settings: () => settings,
    audioFactory: () => {
      created++;
      return audio;
    },
    vibrate: (p) => vibrations.push(p),
  });
  return {
    settings,
    notes,
    gains,
    vibrations,
    audio,
    feedback,
    created: () => created,
    resumes: () => resumes,
    peakVoices: () => peakVoices,
  };
}
test("crossing gates target once; undo below target rearms, undo to target does not", () => {
  const s = initialState(),
    e = addEntry(s, s.selectedRoutine, "Test", 2);
  const count = () => {
    const before = e.count;
    tap(s, e.id);
    return crossedTarget(before, e.count, e.target);
  };
  assert.equal(count(), false);
  assert.equal(count(), true);
  assert.equal(count(), false);
  undo(s, e.id); // 3 -> 2, still complete
  assert.equal(count(), false);
  undo(s, e.id);
  undo(s, e.id); // below target
  assert.equal(count(), true);
  for (const args of [
    [2, 2, 2],
    [3, 2, 2],
    [0, 1, null],
    [0, 1, 0],
    [0, 1, 2],
  ])
    assert.equal(crossedTarget(...args), false);
  assert.equal(initialState().settings.sound, false);
});
test("sound/vibration off create no audio or haptics; enabled tap and chime differ", async () => {
  const h = harness("suspended");
  h.feedback.tap();
  h.feedback.target();
  await flush();
  assert.equal(h.created(), 0);
  assert.deepEqual(h.vibrations, []);
  h.settings.sound = true;
  h.settings.vibration = true;
  h.feedback.tap();
  assert.equal(
    h.resumes(),
    1,
    "resume is invoked synchronously in the gesture",
  );
  await flush();
  h.feedback.target();
  await flush();
  assert.deepEqual(h.notes, [740, 659.25, 830.61, 987.77]);
  assert.deepEqual(h.vibrations, [12, [22, 40, 28]]);
  assert.ok(Math.max(...h.gains) <= 0.16);
});
test("pending resume honors sound turned off and does not replay rapid taps", async () => {
  const h = harness("suspended");
  h.settings.sound = true;
  let resolve;
  h.audio.resume = () =>
    new Promise((r) => {
      resolve = r;
    });
  h.feedback.tap();
  h.feedback.target();
  h.settings.sound = false;
  h.audio.state = "running";
  resolve();
  await flush();
  assert.deepEqual(h.notes, []);
  h.settings.sound = true;
  for (let i = 0; i < 100; i++) h.feedback.tap();
  await flush();
  assert.deepEqual(h.notes, [740]);
  for (let i = 0; i < 20; i++) {
    h.feedback.tap();
    h.feedback.target();
    await flush();
  }
  assert.ok(
    h.peakVoices() <= 8,
    "bounded voices even when onended has not fired",
  );
  assert.equal(
    h.notes.filter((hz) => hz === 987.77).length,
    20,
    "every rapid completion schedules its full chord",
  );
});
test("unsupported audio, rejected resume and vibration failure are harmless", async () => {
  const settings = () => ({ sound: true, vibration: true });
  const f = createFeedback({
    settings,
    audioFactory: () => {
      throw Error("blocked");
    },
    vibrate: () => {
      throw Error("blocked");
    },
  });
  assert.doesNotThrow(() => {
    f.tap();
    f.target();
  });
  await flush();
  const h = harness("suspended");
  h.settings.sound = true;
  h.audio.resume = () => Promise.reject(Error("not allowed"));
  h.feedback.tap();
  h.feedback.target();
  await flush();
  assert.deepEqual(h.notes, []);
});
