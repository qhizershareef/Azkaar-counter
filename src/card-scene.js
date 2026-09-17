// Visual state only. Selection/counts stay in the serialized store. Decorative
// cards are authored from real routine neighbors, never cloned interactive DOM.
export function createCardScene(
  card,
  { adjacent, selectionKey, navigate, reducedMotion },
) {
  const doc = card.ownerDocument;
  const win = doc.defaultView;
  const scene = card.parentElement;
  const previews = [
    scene.querySelector(".preview-near"),
    scene.querySelector(".preview-far"),
  ];
  const labels = [...card.querySelectorAll(".swipe-label")];
  const motion = win.matchMedia("(prefers-reduced-motion: reduce)");
  const reduced = () => (reducedMotion ? reducedMotion() : motion.matches);
  let wasReduced = reduced();
  const easing = "cubic-bezier(.22,.8,.25,1)";
  let animations = [],
    generation = 0,
    key,
    direction = 0,
    committing = false;
  let phase = "idle",
    destroyed = false;
  const setPhase = (value) => {
    phase = value;
    scene.dataset.phase = value;
  };
  const stopAnimations = () => {
    for (const animation of animations) animation.cancel();
    animations = [];
  };
  const node = (tag, className, text) => {
    const el = doc.createElement(tag);
    el.className = className;
    el.textContent = text;
    return el;
  };
  function fillPreview(preview, entry, d) {
    const name = node("div", "preview-name", entry.name);
    name.dir = "auto";
    const count = node("div", "preview-count", entry.count.toLocaleString());
    count.append(node("span", "preview-caption", "REPETITIONS"));
    const peek = node("div", "preview-peek", "");
    const peekName = node("div", "preview-peek-name", entry.name);
    peekName.dir = "auto";
    peek.append(
      peekName,
      node(
        "div",
        "preview-peek-count",
        `${entry.count.toLocaleString()} repetitions`,
      ),
    );
    preview.replaceChildren(
      peek,
      node("div", "preview-direction eyebrow", d > 0 ? "Up next" : "Previous"),
      name,
      node(
        "div",
        "preview-target",
        entry.target
          ? `${entry.sourced ? "Sourced count" : "Personal target"} · ${entry.target.toLocaleString()}`
          : "At your own pace",
      ),
      count,
      node("div", "preview-position", `${entry.position} of ${entry.total}`),
    );
    preview.hidden = false;
  }
  // Near card is the requested neighbor. At rest prefer next, then previous;
  // the second layer is another REAL neighbor, not a duplicate or wrapped item.
  function stack(d = 0) {
    const offsets = d ? [d, d * 2, -d] : [1, 2, -1, -2];
    const entries =
      selectionKey() && (!d || adjacent(d))
        ? offsets
            .map((offset) => ({ offset, entry: adjacent(offset) }))
            .filter((v) => v.entry)
        : [];
    previews.forEach((preview, i) => {
      const item = entries[i];
      if (item) fillPreview(preview, item.entry, item.offset);
      else {
        preview.hidden = true;
        preview.replaceChildren();
      }
    });
  }
  function clear() {
    generation++;
    stopAnimations();
    for (const el of [card, ...previews, ...labels])
      el.removeAttribute("style");
    scene.style.removeProperty("min-height");
    delete scene.dataset.direction;
    delete scene.dataset.boundary;
    key = undefined;
    direction = 0;
    setPhase("idle");
    if (!destroyed) stack();
  }
  function showDirection(d, dx) {
    if (direction !== d) stack(d);
    direction = d;
    scene.dataset.direction = d === 1 ? "next" : "previous";
    const available = !!adjacent(d);
    if (available) delete scene.dataset.boundary;
    else scene.dataset.boundary = d > 0 ? "last" : "first";
    labels.forEach((label) => {
      label.textContent = available
        ? label.dataset.direction.toUpperCase()
        : d > 0
          ? "LAST"
          : "FIRST";
      label.style.opacity =
        label.dataset.direction === scene.dataset.direction
          ? String(Math.min(Math.abs(dx) / 100, 1))
          : "0";
    });
    return available;
  }
  async function animate(element, frames, duration, curve = easing) {
    const animation = element.animate(frames, {
      duration,
      easing: curve,
      fill: "forwards",
    });
    animations.push(animation);
    try {
      await animation.finished;
    } catch {
      /* interrupted or detached */
    }
  }
  function drag(dx) {
    if (destroyed) return;
    if (phase !== "dragging") {
      clear();
      key = selectionKey();
      setPhase("dragging");
    }
    if (key !== selectionKey()) {
      clear();
      return;
    }
    const d = -Math.sign(dx) || direction || 1;
    const available = showDirection(d, dx);
    const x = available ? dx : dx / (1 + Math.abs(dx) / 24);
    if (!reduced())
      card.style.transform = `translateX(${x}px) rotate(${x * 0.08}deg)`;
    // Keep the reference's rear depth while held; the revealed real neighbor
    // moves forward only once the user commits the deliberate stroke.
    previews[0].style.setProperty(
      "--peek-opacity",
      available
        ? String(Math.min(1, Math.max(0, (Math.abs(dx) - 45) / 45)))
        : "0",
    );
  }
  async function snapBack() {
    if (phase === "idle") return;
    if (reduced() || key !== selectionKey()) {
      clear();
      return;
    }
    const token = ++generation;
    const from = win.getComputedStyle(card).transform;
    stopAnimations();
    setPhase("returning");
    await Promise.all([
      animate(
        card,
        [{ transform: from }, { transform: "translateX(0) rotate(0deg)" }],
        350,
      ),
      ...labels.map((label) =>
        animate(
          label,
          [{ opacity: win.getComputedStyle(label).opacity }, { opacity: 0 }],
          350,
        ),
      ),
    ]);
    if (token === generation) clear();
  }
  async function travel(d) {
    if (destroyed) return;
    if ((d !== 1 && d !== -1) || !adjacent(d)) return snapBack();
    if (phase !== "dragging") clear();
    key = selectionKey();
    const origin = key;
    const token = ++generation;
    const valid = () => token === generation && origin === selectionKey();
    if (!reduced()) {
      showDirection(d, 100);
      scene.style.minHeight = `${scene.offsetHeight}px`;
      setPhase("leaving");
      const from = win.getComputedStyle(card).transform;
      stopAnimations();
      await Promise.all([
        animate(
          card,
          [
            {
              transform: from === "none" ? "translateX(0) rotate(0deg)" : from,
            },
            {
              transform: `translateX(${-d * 130}%) rotate(${-d * 25}deg)`,
            },
          ],
          450,
        ),
        animate(card, [{ opacity: 1 }, { opacity: 0 }], 450, "ease"),
        animate(
          previews[0],
          [
            {
              transform: win.getComputedStyle(previews[0]).transform,
              opacity: win.getComputedStyle(previews[0]).opacity,
            },
            { transform: "scale(1) translateY(0)", opacity: 1 },
          ],
          450,
        ),
      ]);
    }
    if (!valid()) return;
    committing = true;
    try {
      await navigate(d, origin, valid);
    } finally {
      committing = false;
    }
    if (token !== generation) return;
    stopAnimations();
    card.removeAttribute("style");
    labels.forEach((label) => label.removeAttribute("style"));
    previews.forEach((preview) => preview.removeAttribute("style"));
    stack();
    if (reduced() || selectionKey() === origin) {
      clear();
      return;
    }
    key = selectionKey();
    setPhase("entering");
    await animate(
      card,
      [
        { transform: "scale(.96) translateY(9px)" },
        { transform: "scale(1) translateY(0)" },
      ],
      180,
    );
    if (token === generation) clear();
  }
  function sync() {
    if (destroyed) return;
    if (wasReduced !== reduced()) {
      wasReduced = reduced();
      clear();
    }
    if (!committing && key && key !== selectionKey()) clear();
    else if (phase === "idle") stack();
  }
  const onMotion = () => sync();
  const onResize = () => clear();
  motion.addEventListener("change", onMotion);
  win.addEventListener("resize", onResize);
  clear();
  return {
    drag,
    release: (d) => (d ? travel(d) : snapBack()),
    navigate: travel,
    cancel: clear,
    sync,
    interrupt: clear,
    destroy() {
      destroyed = true;
      clear();
      previews.forEach((preview) => {
        preview.hidden = true;
        preview.replaceChildren();
      });
      motion.removeEventListener("change", onMotion);
      win.removeEventListener("resize", onResize);
    },
  };
}
