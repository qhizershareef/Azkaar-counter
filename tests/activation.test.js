import { test } from "node:test";
import assert from "node:assert/strict";
import { bindCountActivation } from "../src/activation.js";

function harness() {
  const button = new EventTarget();
  let count = 0;
  bindCountActivation(button, () => count++);
  return {
    count: () => count,
    event(type, props = {}) {
      const event = new Event(type, { cancelable: true });
      Object.assign(event, props);
      button.dispatchEvent(event);
      return event;
    },
  };
}
test("one click per pointer gesture, not per compatibility event or time window", () => {
  const h = harness();
  for (let i = 0; i < 100; i++) {
    h.event("pointerdown", { pointerId: 1 }); // Mouse reuses its ID.
    h.event("pointerup", { pointerId: 1 });
    h.event("touchend");
    assert.equal(h.count(), i);
    h.event("click", { pointerId: 1, detail: i + 1 });
    h.event("click", { pointerId: 1, detail: i + 1 });
    h.event("click", { detail: 1 }); // Older compatibility MouseEvent.
    assert.equal(h.count(), i + 1);
  }
});
test("native keyboard/AT and click-only fallback work; held keys do not repeat", () => {
  const h = harness();
  h.event("click", { detail: 1 }); // Browser without Pointer Events.
  h.event("pointerdown", { pointerId: 4 });
  h.event("pointercancel");
  h.event("click", { detail: 0 }); // AT/programmatic.
  for (const key of ["Enter", " "]) {
    assert.equal(
      h.event("keydown", { key, repeat: false }).defaultPrevented,
      false,
    );
    h.event("click", { detail: 0 });
    assert.equal(
      h.event("keydown", { key, repeat: true }).defaultPrevented,
      true,
    );
  }
  assert.equal(h.count(), 4);
});
