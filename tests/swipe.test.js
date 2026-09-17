import test from "node:test";
import assert from "node:assert/strict";
import { swipeDirection, bindCardSwipe } from "../src/swipe.js";
import {
  initialState,
  addEntry,
  selectAdjacent,
  validate,
  migrate,
  backup,
  parseBackup,
} from "../src/model.js";

test("horizontal threshold and explicit left-next / right-previous discrimination", () => {
  for (const [x, y, direction] of [
    [119, 0, 0],
    [120, 0, -1],
    [-120, 0, 1],
    [120, 81, 0],
    [120, 80, -1],
    [0, 100, 0],
    [80, -80, 0],
  ])
    assert.equal(swipeDirection(x, y), direction);
});

test("adjacent selection shares bounds without wrapping or altering counts", () => {
  const state = initialState();
  selectAdjacent(state, 1);
  assert.equal(state.selectedEntry, null);
  const a = addEntry(state, state.selectedRoutine, "One");
  selectAdjacent(state, -1);
  selectAdjacent(state, 1);
  assert.equal(state.selectedEntry, a.id);
  const b = addEntry(state, state.selectedRoutine, "Two");
  a.count = 7;
  selectAdjacent(state, 1);
  assert.equal(state.selectedEntry, b.id);
  selectAdjacent(state, -1);
  selectAdjacent(state, -1);
  assert.equal(state.selectedEntry, a.id);
  selectAdjacent(state, 1);
  assert.equal(state.selectedEntry, b.id);
  assert.equal(a.count, 7);
});

test("only missing preference fields get light/sound defaults, including legacy and backups", () => {
  for (const settings of [
    undefined,
    {},
    { sound: false },
    { theme: "dark" },
    { theme: "system", sound: false, vibration: true },
    { cardMotion: "full" },
    { cardMotion: "reduced", sound: false },
  ]) {
    const state = initialState();
    state.settings = settings;
    const expected = {
      theme: "light",
      cardMotion: "system",
      sound: true,
      vibration: false,
      ...settings,
    };
    assert.deepEqual(validate(state).settings, expected);
    assert.deepEqual(parseBackup(backup(state)).settings, expected);
    assert.deepEqual(migrate({ counters: [], settings }).settings, expected);
  }
  for (const settings of [
    null,
    [],
    { sound: "false" },
    { theme: "unknown" },
    { cardMotion: "unknown" },
    { cardMotion: false },
  ]) {
    const state = initialState();
    state.settings = settings;
    assert.throws(() => validate(state));
    assert.throws(() => migrate({ counters: [], settings }));
  }
});

function harness(scene) {
  const doc = new EventTarget(),
    win = new EventTarget(),
    card = new EventTarget();
  let key = "one",
    collapsed = true;
  const moves = [];
  win.getSelection = () => ({ isCollapsed: collapsed });
  doc.defaultView = win;
  card.ownerDocument = doc;
  let captured;
  card.offsetWidth = 420;
  card.setPointerCapture = (id) => {
    captured = id;
  };
  card.hasPointerCapture = (id) => captured === id;
  card.releasePointerCapture = () => {
    captured = undefined;
  };
  const target = { closest: () => null };
  card.contains = (el) => el === target;
  const binding = bindCardSwipe(card, {
    navigate: (d) => moves.push(d),
    selectionKey: () => key,
    scene,
  });
  function event(type, props = {}, receiver = doc) {
    const event = new Event(type, { cancelable: true });
    Object.defineProperty(event, "target", {
      value: type === "lostpointercapture" ? card : target,
    });
    Object.assign(event, {
      pointerId: 1,
      button: 0,
      isPrimary: true,
      clientX: 0,
      clientY: 0,
      ...props,
    });
    receiver.dispatchEvent(event);
    return event;
  }
  return {
    doc,
    win,
    card,
    target,
    binding,
    moves,
    event,
    key: (v) => {
      key = v;
    },
    selection: (v) => {
      collapsed = v;
    },
    click: (detail = 1) => event("click", { detail }, card).defaultPrevented,
  };
}

test("drag clicks are consumed, immediate fresh taps and AT are not debounced", () => {
  const h = harness();
  h.event("pointerdown");
  h.event("pointermove", { clientX: 140 });
  h.event("pointerup", { clientX: 140 });
  h.event("lostpointercapture", {}, h.card);
  assert.deepEqual(h.moves, [-1]);
  assert.equal(h.click(), true);
  assert.equal(h.click(), true); // duplicate compatibility click
  assert.equal(h.click(0), false);
  for (let i = 0; i < 100; i++) {
    h.event("pointerdown");
    h.event("pointerup", { clientX: 4, clientY: 3 });
    assert.equal(h.click(), false);
  }
});

test("vertical intent stays vertical; short/diagonal drags never count or navigate", () => {
  for (const path of [
    [
      [0, 20],
      [100, 25],
    ],
    [[25, 0]],
    [[60, 50]],
  ]) {
    const h = harness();
    h.event("pointerdown");
    for (const [clientX, clientY] of path)
      h.event("pointermove", { clientX, clientY });
    const [clientX, clientY] = path.at(-1);
    h.event("pointerup", { clientX, clientY });
    assert.deepEqual(h.moves, []);
    assert.equal(h.click(), true);
  }
});

test("pointer cancellation, multitouch, lost capture, context menu, blur, changed selection cancel safely", () => {
  for (const interrupt of [
    (h) => h.event("pointercancel"),
    (h) => h.event("pointerdown", { pointerId: 2, isPrimary: false }),
    (h) => h.event("lostpointercapture", {}, h.card),
    (h) => h.event("contextmenu", {}, h.card),
    (h) => h.event("blur", {}, h.win),
    (h) => h.key("two"),
    (h) => h.selection(false),
    (h) => h.binding.cancel(),
  ]) {
    const h = harness();
    h.event("pointerdown");
    h.event("pointermove", { clientX: 140 });
    interrupt(h);
    h.event("pointerup", { clientX: 100 });
    assert.deepEqual(h.moves, []);
    assert.equal(h.click(), true);
  }
});

test("controls, reading text and existing selections are left alone", () => {
  for (const ignore of [
    (h) => {
      h.target.closest = () => ({});
    },
    (h) => h.selection(false),
  ]) {
    const h = harness();
    ignore(h);
    h.event("pointerdown");
    h.event("pointermove", { clientX: 100 });
    h.event("pointerup", { clientX: 100 });
    assert.deepEqual(h.moves, []);
    assert.equal(h.click(), false);
  }
});

test("scene receives intermediate displacement before release threshold, and cancellation settles", () => {
  const progress = [],
    releases = [];
  const scene = {
    drag: (x) => progress.push(x),
    release: (d) => releases.push(d),
    interrupt() {},
    cancel() {},
  };
  const h = harness(scene);
  h.event("pointerdown");
  h.event("pointermove", { clientX: 20 });
  h.event("pointermove", { clientX: 35 });
  assert.deepEqual(progress, [20, 35]);
  assert.deepEqual(releases, []);
  h.event("pointerup", { clientX: 35 });
  assert.deepEqual(releases, [0]);
  h.event("pointerdown");
  h.event("pointermove", { clientX: -140 });
  h.event("pointerup", { clientX: -140 });
  assert.deepEqual(releases, [0, 1]);
  assert.deepEqual(h.moves, []); // scene alone owns deferred navigation
  h.event("pointerdown");
  h.event("pointermove", { clientX: 140 });
  h.event("pointercancel");
  assert.deepEqual(releases, [0, 1, 0]);
  assert.equal(h.click(), true);
});

test("changed state never paints stale progress; destroy removes gesture listeners", () => {
  let paints = 0,
    cancels = 0,
    destroyed = false;
  const h = harness({
    drag() {
      paints++;
    },
    release() {},
    interrupt() {},
    cancel() {
      cancels++;
    },
    destroy() {
      destroyed = true;
    },
  });
  h.event("pointerdown");
  h.key("changed");
  h.event("pointermove", { clientX: 140 });
  assert.equal(paints, 0);
  assert.equal(cancels, 1);
  h.binding.destroy();
  assert.equal(destroyed, true);
  h.event("pointerdown");
  h.event("pointermove", { clientX: 140 });
  h.event("pointerup", { clientX: 140 });
  assert.equal(paints, 0);
  assert.equal(h.click(), false);
});

test("child implicit capture loss is ignored; owned capture releases on cancel and destroy", () => {
  const h = harness();
  h.event("pointerdown");
  h.event("pointermove", { clientX: -140 });
  assert.equal(h.card.hasPointerCapture(1), true);
  const lost = new Event("lostpointercapture");
  Object.defineProperty(lost, "target", { value: h.target });
  lost.pointerId = 1;
  h.card.dispatchEvent(lost);
  h.event("pointerup", { clientX: -140 });
  assert.deepEqual(h.moves, [1]);
  assert.equal(h.card.hasPointerCapture(1), false);
  for (const stop of [() => h.binding.cancel(), () => h.binding.destroy()]) {
    h.event("pointerdown");
    h.event("pointermove", { clientX: -140 });
    assert.equal(h.card.hasPointerCapture(1), true);
    stop();
    assert.equal(h.card.hasPointerCapture(1), false);
  }
});

test("narrow cards retain a deliberate thirty-percent threshold", () => {
  const h = harness();
  h.card.offsetWidth = 288;
  for (const dx of [-86, -87]) {
    h.event("pointerdown");
    h.event("pointermove", { clientX: dx });
    h.event("pointerup", { clientX: dx });
  }
  assert.deepEqual(h.moves, [1]);
});
