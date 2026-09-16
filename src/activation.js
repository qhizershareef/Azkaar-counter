// Native click is the only activation path: touch/pointer events never count.
// Consume a pointer gesture once, including a repeated compatibility click.
// A new pointerdown immediately rearms it; there is no time-based tap limit.
export function bindCountActivation(button, activate) {
  let gesture;
  button.addEventListener("pointerdown", (event) => {
    gesture = { id: event.pointerId, consumed: false };
  });
  button.addEventListener("pointercancel", () => {
    gesture = undefined;
  });
  button.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    // Holding Enter must not count OS key repeats as fresh activations.
    if (event.repeat) event.preventDefault();
    else gesture = undefined;
  });
  button.addEventListener("click", (event) => {
    // detail=0 retains native keyboard, assistive tech and programmatic clicks.
    // Match pointer identity when available; old compatibility MouseEvents
    // have no pointerId and belong to the most recent pointer gesture.
    if (
      event.detail > 0 &&
      gesture &&
      (event.pointerId === undefined || event.pointerId === gesture.id)
    ) {
      if (gesture.consumed) return;
      gesture.consumed = true;
    }
    activate(event);
  });
}
