// Pointer Events cover mouse, pen and touch. CSS keeps vertical pan/pinch native.
export function swipeDirection(dx, dy, threshold = 120) {
  return Math.abs(dx) >= threshold && Math.abs(dx) >= Math.abs(dy) * 1.5
    ? -Math.sign(dx) // Latest product direction: LEFT next, RIGHT previous.
    : 0;
}

export function bindCardSwipe(card, { navigate, selectionKey, scene }) {
  const doc = card.ownerDocument;
  const win = doc.defaultView;
  const ignored =
    'button:not(#tap), a, input, select, textarea, label, details, #active-reading, [contenteditable]:not([contenteditable="false"]), [data-no-swipe]';
  let gesture;
  let suppressClick = false;
  const pointers = new Set();
  const endGesture = () => {
    const id = gesture?.id;
    gesture = undefined;
    // Clear first: release can synchronously produce lostpointercapture.
    if (id !== undefined && card.hasPointerCapture?.(id))
      card.releasePointerCapture(id);
  };
  const cancel = (settle = false) => {
    if (gesture) suppressClick = true;
    endGesture();
    if (settle) scene?.release(0);
    else scene?.cancel();
  };
  const reset = () => {
    cancel();
    pointers.clear();
  };
  const onDown = (event) => {
    // A fresh physical gesture rearms immediately: never a time debounce.
    suppressClick = false;
    pointers.add(event.pointerId);
    if (pointers.size > 1 || event.isPrimary === false) {
      cancel(true);
      suppressClick = true;
      return;
    }
    scene?.interrupt();
    gesture = undefined;
    if (
      event.button !== 0 ||
      !card.contains(event.target) ||
      event.target.closest(ignored) ||
      !win.getSelection().isCollapsed ||
      !selectionKey()
    )
      return;
    gesture = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      key: selectionKey(),
      vertical: false,
    };
  };
  const measure = (event, paint = false) => {
    if (!gesture || event.pointerId !== gesture.id) return 0;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    // Suppress drag-generated clicks even for short/diagonal/vertical drags.
    // Small finger jitter still produces the one normal native click.
    if (Math.hypot(dx, dy) > 12) suppressClick = true;
    if (gesture.key !== selectionKey() || !win.getSelection().isCollapsed) {
      cancel();
      return 0;
    }
    if (Math.abs(dy) > 12 && Math.abs(dy) >= Math.abs(dx)) {
      if (!gesture.vertical) scene?.release(0);
      gesture.vertical = true;
    }
    if (gesture.vertical) return 0;
    if (Math.abs(dx) > 12 && Math.abs(dx) >= Math.abs(dy) * 1.5) {
      if (!gesture.dragging) {
        // Capture only after horizontal intent: native tap targeting stays intact.
        try {
          card.setPointerCapture(event.pointerId);
        } catch {
          /* detached */
        }
      }
      gesture.dragging = true;
    }
    if (paint && gesture.dragging) scene?.drag(dx);
    return swipeDirection(
      dx,
      dy,
      Math.min(120, (card.offsetWidth || 420) * 0.3),
    );
  };
  const onMove = (event) => {
    measure(event, true);
    if (gesture?.dragging && !gesture.vertical && event.cancelable)
      event.preventDefault();
  };
  const onUp = (event) => {
    pointers.delete(event.pointerId);
    if (!gesture || gesture.id !== event.pointerId) return;
    const direction = measure(event);
    if (!gesture) return;
    endGesture();
    if (scene) scene.release(direction);
    else if (direction) navigate(direction);
    // Keep the click guard through release/implicit lostpointercapture.
  };
  const onCancel = (event) => {
    // Touch starts with implicit capture on the tapped child. Its bubbled loss
    // when capture transfers to the card is NOT cancellation of our drag.
    if (event.type === "lostpointercapture" && event.target !== card) return;
    pointers.delete(event.pointerId);
    if (gesture?.id === event.pointerId) cancel(true);
  };
  const onClick = (event) => {
    // detail=0 preserves keyboard and assistive-technology activation.
    if (suppressClick && event.detail > 0) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  };
  const onKey = (event) => {
    cancel();
    if (!event.repeat) suppressClick = false;
  };
  const onContext = () => cancel(true);
  const onVisibility = () => {
    if (doc.hidden) reset();
  };
  const listeners = [
    [doc, "pointerdown", onDown, true],
    [doc, "pointermove", onMove, { capture: true, passive: false }],
    [doc, "pointerup", onUp, true],
    [doc, "pointercancel", onCancel, true],
    [card, "lostpointercapture", onCancel],
    [card, "click", onClick, true],
    [card, "keydown", onKey, true],
    [card, "contextmenu", onContext],
    [win, "blur", reset],
    [win, "pagehide", reset],
    [doc, "visibilitychange", onVisibility],
  ];
  for (const [target, type, handler, options] of listeners)
    target.addEventListener(type, handler, options);
  return {
    cancel: reset,
    destroy() {
      reset();
      for (const [target, type, handler, options] of listeners)
        target.removeEventListener(type, handler, {
          capture: typeof options === "object" ? !!options.capture : !!options,
        });
      scene?.destroy();
    },
  };
}
