import "./style.css";
import * as M from "./model.js";
import { Store, KEY } from "./storage.js";
import { PRESETS, addPreset, sourceForEntry } from "./presets.js";
import { setupPWA } from "./pwa.js";
import { bindCountActivation } from "./activation.js";
import { bindCardSwipe } from "./swipe.js";
import { createCardScene } from "./card-scene.js";
import {
  crossedTarget,
  createFeedback,
  createCelebration,
} from "./feedback.js";
const $ = (id) => document.getElementById(id);
const h = (tag, attrs = {}, ...children) => {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
    else if (key === "class") el.className = value;
    else if (key === "disabled") el.disabled = value;
    else el.setAttribute(key, value);
  }
  el.append(...children.flat().filter((x) => x !== null && x !== undefined));
  return el;
};
const textButton = (text, fn, attrs = {}) =>
  h(
    "button",
    { type: "button", class: "text-button", onclick: fn, ...attrs },
    text,
  );
let view = "count",
  range = "today",
  listSignature = "",
  readingSignature = "",
  toastTimer,
  dialogAction;
const media = matchMedia("(prefers-color-scheme: dark)");
const cardMotionMedia = matchMedia("(prefers-reduced-motion: reduce)");
const reducedCardMotion = () =>
  store.state.settings.cardMotion === "reduced" ||
  (store.state.settings.cardMotion === "system" && cardMotionMedia.matches);
let storage;
try {
  storage = localStorage;
} catch {
  storage = {
    getItem() {
      throw new Error("Browser storage is blocked.");
    },
  };
}
const store = new Store({ storage, locks: navigator.locks, onChange: render });
const feedback = createFeedback({ settings: () => store.state.settings });
const celebration = createCelebration(
  $("count-stage"),
  matchMedia("(prefers-reduced-motion: reduce)"),
);
let celebrationEntry;
window.addEventListener("pagehide", () => celebration.clear());
function toast(message) {
  $("toast").textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("toast").textContent = ""), 6500);
}
function run(fn) {
  return async () => {
    try {
      await fn();
    } catch (error) {
      toast(error.message);
    }
  };
}
function mutate(fn) {
  return store.transact(fn);
}
function go(next, focus = true) {
  if (!["count", "routines", "history", "settings"].includes(next))
    next = "count";
  view = next;
  cardSwipe.cancel();
  celebration.clear();
  for (const section of document.querySelectorAll("main>section"))
    section.hidden = section.id !== `view-${view}`;
  for (const button of document.querySelectorAll("[data-view]")) {
    if (button.dataset.view === view)
      button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  }
  history.replaceState(null, "", `#${view}`);
  render();
  if (focus) $("main").focus();
}
function render() {
  const s = store.state;
  document.documentElement.dataset.theme =
    s.settings.theme === "system"
      ? media.matches
        ? "dark"
        : "light"
      : s.settings.theme;
  $("today-label").textContent = new Date().toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  $("save-status").textContent =
    store.mode === "saved"
      ? "Saved on this device"
      : "Not saved · export before closing";
  $("storage-warning").hidden = store.mode === "saved";
  // Do not re-announce the same status on every tap or periodic render.
  if ($("storage-warning").textContent !== store.message)
    $("storage-warning").textContent = store.message;
  $("raw-recovery").hidden = !(store.mode === "session" && store.raw);
  $("theme").value = s.settings.theme;
  $("card-motion").value = s.settings.cardMotion;
  document.documentElement.dataset.cardMotion = reducedCardMotion()
    ? "reduced"
    : "full";
  const motionStatus = `${reducedCardMotion() ? "Reduced" : "Full"} card motion${s.settings.cardMotion === "system" ? " (system setting)" : " (your choice)"}.`;
  $("card-motion-status").textContent = motionStatus;
  $("card-motion-hint").textContent =
    `${motionStatus} ${reducedCardMotion() ? "Swipes navigate without moving the card." : "Hold and drag the circle, title or card to reveal a neighbor."}`;
  $("sound").checked = s.settings.sound;
  $("vibration").checked = s.settings.vibration;
  if (view === "count") renderCount(s);
  if (view === "routines") renderRoutines(s);
  if (view === "history") renderHistory(s);
}
function renderCount(s) {
  cardScene.sync();
  const r = M.routine(s, s.selectedRoutine);
  const sig = JSON.stringify([s.routines, s.entries, s.selectedEntry]);
  if (sig !== listSignature) {
    const focused = document.activeElement?.dataset.entry;
    $("routine-select").replaceChildren(
      ...s.routines.map((r) =>
        h("option", { value: r.id, dir: "auto" }, r.name),
      ),
    );
    $("routine-select").value = r.id;
    $("entry-list").replaceChildren(
      ...r.items.map((id, i) => {
        const e = M.entry(s, id);
        return h(
          "button",
          {
            class: "entry-choice",
            "data-entry": id,
            "aria-pressed": String(id === s.selectedEntry),
            onclick: run(() =>
              mutate((s) => {
                if (!M.routine(s, r.id).items.includes(id))
                  throw new Error("This dhikr is no longer in this routine.");
                s.selectedRoutine = r.id;
                s.selectedEntry = id;
              }),
            ),
          },
          h(
            "span",
            { class: "entry-number", "aria-hidden": "true" },
            String(i + 1).padStart(2, "0"),
          ),
          h(
            "span",
            { class: "entry-text" },
            h("b", { dir: "auto" }, e.name),
            h(
              "small",
              {},
              e.target
                ? `${sourceForEntry(e) ? "Sourced count" : "Personal target"} · ${e.target.toLocaleString()}`
                : "Without a target",
            ),
          ),
          h(
            "span",
            { class: "entry-current", "aria-label": `${e.count} repetitions` },
            e.count.toLocaleString(),
          ),
        );
      }),
    );
    if (focused)
      document
        .querySelector(`[data-entry="${focused}"]`)
        ?.focus({ preventScroll: true });
    listSignature = sig;
  }
  const e = s.entries.find((e) => e.id === s.selectedEntry);
  const position = r.items.indexOf(s.selectedEntry);
  $("previous-dhikr").disabled = position <= 0;
  $("next-dhikr").disabled = position < 0 || position >= r.items.length - 1;
  const positionText = e
    ? `${position + 1} of ${r.items.length} · ${e.name}`
    : "No adhkaar yet";
  if ($("dhikr-position").textContent !== positionText) {
    $("dhikr-position").textContent = positionText;
    // Reveal the selected above-card mobile button without scrolling the page.
    const choice = $("entry-list").querySelector('[aria-pressed="true"]');
    if (choice && $("entry-list").scrollWidth > $("entry-list").clientWidth) {
      const list = $("entry-list");
      const box = choice.getBoundingClientRect(),
        bounds = list.getBoundingClientRect();
      list.scrollLeft +=
        box.left < bounds.left
          ? box.left - bounds.left
          : Math.max(0, box.right - bounds.right);
    }
  }
  $("empty-counter").hidden = !!e;
  $("active-counter").hidden = !e;
  $("edit-active").hidden = !e;
  const reached = !!(e?.target && e.count >= e.target);
  $("active-counter").dataset.reached = String(reached);
  if (!reached || e?.id !== celebrationEntry) celebration.clear();
  if (!e) return;
  const source = sourceForEntry(e);
  $("active-reading").hidden = !source;
  const readingKey = `${e.id}:${source?.id || ""}`;
  if (readingKey !== readingSignature) {
    $("active-reading").replaceChildren(
      ...(source ? [readingDetails(source)] : []),
    );
    readingSignature = readingKey;
  }
  $("active-name").textContent = e.name;
  $("count-value").textContent = e.count.toLocaleString();
  $("tap").setAttribute(
    "aria-label",
    `${e.name}: ${e.count} repetitions. Count one repetition`,
  );
  $("tap").style.setProperty(
    "--progress",
    `${e.target ? Math.min(100, (e.count / e.target) * 100) : 0}%`,
  );
  $("target-label").textContent = e.target
    ? `${source ? "Sourced count" : "Personal target"} · ${e.target.toLocaleString()}`
    : "No target. Simply be here.";
  const feedback =
    e.target && e.count >= e.target
      ? source
        ? "Sourced count completed."
        : "Target reached · Stay as long as you like."
      : e.target
        ? `${Math.max(0, e.target - e.count).toLocaleString()} to ${source ? "the sourced count" : "your personal target"}`
        : "At your own pace.";
  if ($("target-feedback").textContent !== feedback)
    $("target-feedback").textContent = feedback;
  $("undo").disabled = !e.undo.length;
  $("reset").disabled = e.count === 0;
}
function renderRoutines(s) {
  $("routine-list").replaceChildren(
    ...s.routines.map((r, i) => {
      const total = r.items.reduce((n, id) => n + M.entry(s, id).count, 0);
      return h(
        "article",
        { class: "routine-card" },
        h(
          "header",
          {},
          h(
            "div",
            {},
            h(
              "span",
              { class: "eyebrow" },
              `${String(i + 1).padStart(2, "0")} / ${r.items.length} adhkaar`,
            ),
            h("h2", { dir: "auto" }, r.name),
          ),
          r.id === s.selectedRoutine
            ? h("span", { class: "pill" }, "Current")
            : null,
        ),
        h(
          "p",
          { class: "small muted" },
          `${total.toLocaleString()} in current progress`,
        ),
        h(
          "ul",
          { class: "routine-preview" },
          r.items.length
            ? r.items.slice(0, 4).map((id) => {
                const e = M.entry(s, id);
                return h(
                  "li",
                  {},
                  h("span", { dir: "auto" }, e.name),
                  h("span", {}, e.target ? `Target ${e.target}` : "Open count"),
                );
              })
            : h("li", {}, "An open space. Add your own adhkaar."),
          r.items.length > 4
            ? h("li", {}, `+ ${r.items.length - 4} more`)
            : null,
        ),
        h(
          "div",
          { class: "routine-actions" },
          h(
            "button",
            {
              class: "primary",
              onclick: run(async () => {
                await mutate((s) => M.selectRoutine(s, r.id));
                go("count");
              }),
            },
            "Resume",
          ),
          h(
            "button",
            {
              class: "soft-button",
              onclick: () =>
                confirm(
                  "Start this routine fresh?",
                  "This resets current progress for this routine only. All recorded activity and your other routines stay unchanged.",
                  "Start fresh",
                  async () => {
                    await mutate((s) => M.selectRoutine(s, r.id, true));
                    go("count");
                  },
                ),
            },
            "Start fresh",
          ),
        ),
        h(
          "div",
          { class: "routine-tools" },
          textButton("Edit list", () => editRoutine(r.id)),
          textButton(
            "Duplicate",
            run(async () => {
              await mutate((s) => M.duplicateRoutine(s, r.id));
              toast("Routine duplicated with fresh progress.");
            }),
          ),
          textButton(
            "Move up",
            run(() => mutate((s) => M.move(s.routines, r.id, -1))),
            { disabled: i === 0, "aria-label": `Move routine ${r.name} up` },
          ),
          textButton(
            "Move down",
            run(() => mutate((s) => M.move(s.routines, r.id, 1))),
            {
              disabled: i === s.routines.length - 1,
              "aria-label": `Move routine ${r.name} down`,
            },
          ),
        ),
      );
    }),
  );
}
function renderHistory(s) {
  const dates =
    range === "today"
      ? [M.localDay()]
      : range === "week"
        ? M.lastDays()
        : [$("history-date").value];
  const rows = s.history.filter((h) => dates.includes(h.date));
  $("history-total").textContent = rows
    .reduce((n, h) => n + h.count, 0)
    .toLocaleString();
  $("history-range-label").textContent =
    range === "today"
      ? M.displayDay(M.localDay())
      : range === "week"
        ? "Today and the previous six local calendar days"
        : M.dateOK(dates[0])
          ? M.displayDay(dates[0])
          : "Choose a valid date";
  $("history-date-label").hidden = range !== "date";
  for (const b of document.querySelectorAll("[data-range]"))
    b.setAttribute("aria-pressed", String(b.dataset.range === range));
  $("history-list").replaceChildren(
    ...(rows.length
      ? dates
          .filter((d) => rows.some((h) => h.date === d))
          .map((date) =>
            h(
              "section",
              { class: "history-day" },
              h("h2", {}, M.displayDay(date)),
              rows
                .filter((h) => h.date === date)
                .map((row) => {
                  const r = s.routines.find((r) =>
                    r.items.includes(row.entryId),
                  );
                  return h(
                    "div",
                    { class: "history-row" },
                    h(
                      "span",
                      { dir: "auto" },
                      row.name,
                      h(
                        "small",
                        {},
                        row.legacy
                          ? "Legacy · name-based; may combine old counters"
                          : `${r?.name || "Archived dhikr"} · ID ${row.entryId.slice(0, 8)}`,
                      ),
                    ),
                    h("b", {}, row.count.toLocaleString()),
                  );
                }),
            ),
          )
      : [
          h(
            "div",
            { class: "empty-message" },
            "Nothing recorded for this time. There is no catching up to do.",
          ),
        ]),
  );
}
function readingDetails(item) {
  return h(
    "details",
    { class: "reading-details" },
    h("summary", {}, "Read Arabic & sources"),
    item.unit
      ? h("p", { class: "small muted" }, `Count one tap per ${item.unit}.`)
      : null,
    item.arabic
      ? h("p", { class: "arabic-reading", lang: "ar", dir: "rtl" }, item.arabic)
      : null,
    item.verses
      ? h(
          "div",
          { class: "arabic-reading", lang: "ar", dir: "rtl" },
          item.verses.map((verse) =>
            h(
              "p",
              {},
              verse.text,
              h(
                "span",
                { class: "verse-number", "aria-label": `Verse ${verse.key}` },
                ` (${verse.key.split(":")[1]})`,
              ),
            ),
          ),
        )
      : null,
    item.translation
      ? h("p", { class: "meaning" }, `Meaning: ${item.translation}`)
      : null,
    item.note ? h("p", { class: "small muted" }, item.note) : null,
    h(
      "ul",
      { class: "source-links" },
      item.sources.map((source) =>
        h(
          "li",
          {},
          h(
            "a",
            { href: source.url, target: "_blank", rel: "noopener noreferrer" },
            `${source.label} ↗`,
          ),
        ),
      ),
    ),
  );
}
function renderPresetLibrary() {
  $("preset-list").replaceChildren(
    ...PRESETS.map((preset) =>
      h(
        "article",
        { class: "routine-card preset-card", "data-preset": preset.id },
        h("span", { class: "eyebrow" }, preset.timing),
        h("h3", {}, preset.name),
        h("p", { class: "muted" }, preset.summary),
        h(
          "button",
          {
            type: "button",
            class: "soft-button",
            onclick: () => reviewPreset(preset),
          },
          "Review / use",
        ),
      ),
    ),
  );
}
function reviewPreset(preset) {
  const existing = store.state.routines.some((r) => r.presetId === preset.id);
  openDialog(
    preset.name,
    [
      h("p", {}, preset.note),
      h(
        "p",
        { class: "small muted" },
        "Optional voluntary practice, not an obligation. Sources checked 16 September 2026. Quran translations are available through the linked Quran pages.",
      ),
      ...preset.items.map((item) =>
        h(
          "section",
          { class: "preset-item" },
          h(
            "h3",
            {},
            `${item.name} · ${item.target} ${item.unit ? "complete recitation" + (item.target === 1 ? "" : "s") : "repetitions"}`,
          ),
          readingDetails(item),
        ),
      ),
      h(
        "p",
        {},
        existing
          ? "You already added this preset. Use it to resume that routine without resetting progress, including any personal edits. Duplicate it from Your routines for a separate copy."
          : "Adds a new routine with fresh counters. Your other routines, custom labels and progress are unchanged.",
      ),
    ],
    existing ? "Use existing routine" : "Add & use routine",
    async () => {
      let result;
      await mutate((s) => {
        result = addPreset(s, preset.id);
      });
      toast(
        result.added
          ? "Preset added. Your other routines are unchanged."
          : "Resuming your existing routine. Progress kept.",
      );
      return () => go("count");
    },
  );
}
function openDialog(title, children, label, action) {
  $("dialog-title").textContent = title;
  $("dialog-body").replaceChildren(...children);
  $("dialog-submit").textContent = label;
  $("dialog-error").textContent = "";
  $("dialog-submit").disabled = false;
  dialogAction = action;
  if (!$("dialog").open) $("dialog").showModal();
  requestAnimationFrame(() =>
    ($("dialog-body").querySelector("input") || $("dialog-cancel")).focus(),
  );
}
function confirm(title, message, label, action) {
  openDialog(title, [h("p", {}, message)], label, async () => {
    await action();
  });
}
function field(label, attrs) {
  const input = h("input", attrs);
  return { input, node: h("label", { class: "field" }, label, input) };
}
function editDhikr(
  id = null,
  routineId = store.state.selectedRoutine,
  returnToEditor = false,
) {
  const e = id ? M.entry(store.state, id) : null;
  const name = field("Dhikr name", {
    name: "dhikr-name",
    value: e?.name || "",
    maxlength: "160",
    required: "",
    dir: "auto",
    autocomplete: "off",
    placeholder: "Your own words, in any language",
  });
  const target = field("Personal target (optional)", {
    name: "dhikr-target",
    type: "number",
    min: "1",
    max: String(M.MAX),
    step: "1",
    inputmode: "numeric",
    value: e?.target || "",
    placeholder: "Leave blank for an open count",
  });
  const nodes = [
    name.node,
    target.node,
    h(
      "p",
      {},
      sourceForEntry(e)
        ? "This entry has a sourced count. Changing its name or target makes it a personal entry and removes its source label; progress stays."
        : "Choose what is meaningful to you. Custom targets here are personal, not religious prescriptions.",
    ),
  ];
  if (id)
    nodes.push(
      textButton(
        "Remove this dhikr",
        () =>
          confirm(
            "Remove this dhikr?",
            "Current progress for this dhikr will be removed. Its recorded activity remains in History.",
            "Remove dhikr",
            () => mutate((s) => M.removeEntry(s, id)),
          ),
        { class: "text-button error" },
      ),
    );
  openDialog(
    id ? "Edit your dhikr" : "Add a dhikr",
    nodes,
    id ? "Save changes" : "Add dhikr",
    async () => {
      const t = target.input.value ? Number(target.input.value) : null;
      await mutate((s) => {
        if (id) {
          const e = M.entry(s, id);
          if (e.name !== name.input.value.trim() || e.target !== t)
            delete e.sourceId;
          e.name = name.input.value.trim();
          e.target = t;
        } else M.addEntry(s, routineId, name.input.value, t);
      });
      if (returnToEditor) return () => editRoutine(routineId);
    },
  );
}
function editRoutine(id) {
  const r = M.routine(store.state, id),
    name = field("Routine name", {
      name: "routine-name",
      value: r.name,
      maxlength: "160",
      required: "",
      dir: "auto",
    });
  const list = h("div");
  function draw() {
    const current = M.routine(store.state, id);
    list.replaceChildren(
      ...current.items.map((eid, i) => {
        const e = M.entry(store.state, eid);
        const reorder = (direction) =>
          run(async () => {
            await mutate((s) => M.move(M.routine(s, id).items, eid, direction));
            draw();
            list.querySelector(`[data-item="${eid}"] button`)?.focus();
          });
        return h(
          "div",
          { class: "editor-row", "data-item": eid },
          h("strong", { dir: "auto" }, e.name),
          h(
            "div",
            { class: "routine-tools" },
            textButton("Edit", () => editDhikr(eid, id, true)),
            textButton("Move up", reorder(-1), {
              disabled: i === 0,
              "aria-label": `Move ${e.name} up`,
            }),
            textButton("Move down", reorder(1), {
              disabled: i === current.items.length - 1,
              "aria-label": `Move ${e.name} down`,
            }),
          ),
        );
      }),
    );
  }
  draw();
  openDialog(
    "Edit your routine",
    [
      name.node,
      h(
        "p",
        {},
        "Order your list below. Renaming keeps progress; adding or editing a dhikr never resets its count.",
      ),
      list,
      textButton("＋ Add a dhikr to this routine", () =>
        editDhikr(null, id, true),
      ),
      textButton(
        "Delete this routine",
        () =>
          confirm(
            "Delete this routine?",
            "This removes the routine and its current counters. Recorded activity remains. At least one routine must stay.",
            "Delete routine",
            () => mutate((s) => M.removeRoutine(s, id)),
          ),
        {
          class: "text-button error",
          disabled: store.state.routines.length === 1,
        },
      ),
    ],
    "Save name",
    () =>
      mutate((s) => {
        M.routine(s, id).name = name.input.value.trim();
      }),
  );
}
function download(text, filename) {
  const url = URL.createObjectURL(
    new Blob([text], { type: "application/json" }),
  );
  const a = h("a", { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
$("dialog-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!$("dialog-form").reportValidity()) return;
  $("dialog-submit").disabled = true;
  try {
    const after = await dialogAction();
    $("dialog").close();
    after?.();
  } catch (error) {
    $("dialog-error").textContent = error.message;
  } finally {
    $("dialog-submit").disabled = false;
  }
});
$("dialog-close").onclick = $("dialog-cancel").onclick = () =>
  $("dialog").close();
for (const button of document.querySelectorAll("[data-view]"))
  button.onclick = () => go(button.dataset.view);
for (const button of document.querySelectorAll("[data-go]"))
  button.onclick = () => go(button.dataset.go);
window.addEventListener("hashchange", () => go(location.hash.slice(1)));
$("routine-select").onchange = run(() => {
  const id = $("routine-select").value;
  return mutate((s) => M.selectRoutine(s, id));
});
$("add-dhikr").onclick = $("first-dhikr").onclick = () => editDhikr();
$("edit-active").onclick = () => editDhikr(store.state.selectedEntry);
// Include routine order/content, but not counts: ordinary taps must not cancel a
// drag, while edits/reorders/imports must never commit a stale destination.
const swipeSelectionKey = (s = store.state) => {
  if (view !== "count" || !s.selectedEntry) return null;
  const r = M.routine(s, s.selectedRoutine);
  return JSON.stringify([
    r.id,
    s.selectedEntry,
    r.items.map((id) => {
      const e = M.entry(s, id);
      return [id, e.name, e.target, e.sourceId];
    }),
  ]);
};
const cardScene = createCardScene($("focus-card"), {
  reducedMotion: reducedCardMotion,
  selectionKey: swipeSelectionKey,
  adjacent: (direction) => {
    const s = store.state,
      r = M.routine(s, s.selectedRoutine);
    const index = r.items.indexOf(s.selectedEntry) + direction;
    const id = r.items[index];
    if (!id) return null;
    const e = M.entry(s, id);
    return {
      ...e,
      sourced: !!sourceForEntry(e),
      position: index + 1,
      total: r.items.length,
    };
  },
  navigate: (direction, origin, valid) =>
    run(() =>
      mutate((s) => {
        // Recheck inside the serialized transaction against the latest stored state.
        if (valid() && swipeSelectionKey(s) === origin)
          M.selectAdjacent(s, direction);
      }),
    )(),
});
const navigateDhikr = (direction) => cardScene.navigate(direction);
const cardSwipe = bindCardSwipe($("focus-card"), {
  navigate: navigateDhikr,
  selectionKey: swipeSelectionKey,
  scene: cardScene,
});
$("previous-dhikr").onclick = () => navigateDhikr(-1);
$("next-dhikr").onclick = () => navigateDhikr(1);
$("focus-column").addEventListener("keydown", (event) => {
  if (
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    !["focus-card", "tap", "previous-dhikr", "next-dhikr"].includes(
      event.target.id,
    )
  )
    return;
  if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
    event.preventDefault();
    if (!event.repeat) navigateDhikr(event.key === "ArrowLeft" ? 1 : -1);
  }
});
bindCountActivation(
  $("tap"),
  run(async () => {
    const id = store.state.selectedEntry,
      day = M.localDay();
    if (!id) return;
    feedback.tap(); // Unlock/resume within this user gesture, not after storage.
    let reached = false;
    await mutate((s) => {
      const e = M.entry(s, id),
        before = e.count;
      M.tap(s, id, day);
      reached = crossedTarget(before, e.count, e.target);
    });
    // Only this committed tap can celebrate. Undo below target rearms naturally.
    if (reached && view === "count" && store.state.selectedEntry === id) {
      feedback.target();
      celebrationEntry = id;
      celebration.burst();
    }
  }),
);
$("undo").onclick = run(() => {
  const id = store.state.selectedEntry;
  return mutate((s) => M.undo(s, id));
});
$("reset").onclick = () => {
  const id = store.state.selectedEntry;
  confirm(
    "Reset current progress?",
    "The counter returns to zero. Your recorded activity stays in History. Undo begins again with your next tap.",
    "Reset progress",
    () => mutate((s) => M.reset(s, id)),
  );
};
$("new-routine").onclick = () => {
  const name = field("Routine name", {
    name: "routine-name",
    required: "",
    maxlength: "160",
    placeholder: "A name that feels like you",
    dir: "auto",
  });
  openDialog(
    "A new routine",
    [
      name.node,
      h("p", {}, "Begin with an empty list and add your own adhkaar."),
    ],
    "Create routine",
    () =>
      mutate((s) => {
        M.addRoutine(s, name.input.value);
      }),
  );
};
for (const b of document.querySelectorAll("[data-range]"))
  b.onclick = () => {
    range = b.dataset.range;
    renderHistory(store.state);
  };
$("history-date").value = M.localDay();
$("history-date").oninput = $("history-date").onchange = () =>
  renderHistory(store.state);
cardMotionMedia.addEventListener("change", render);
for (const key of ["theme", "cardMotion", "sound", "vibration"])
  $(key === "cardMotion" ? "card-motion" : key).onchange = run(async () => {
    const input = $(key === "cardMotion" ? "card-motion" : key);
    const value =
      key === "theme" || key === "cardMotion" ? input.value : input.checked;
    if (key === "sound") feedback.unlock(value);
    try {
      await mutate((s) => {
        s.settings[key] = value;
      });
    } finally {
      render();
    }
  });
if (!navigator.vibrate) {
  $("vibration").disabled = true;
  $("vibration-note").textContent =
    "Vibration is not available in this browser.";
}
media.addEventListener("change", render);
$("export").onclick = run(async () => {
  download(await store.export(), `adhkaar-backup-${M.localDay()}.json`);
  toast("Backup download requested. Keep the file somewhere safe.");
});
$("import").onclick = () => $("import-file").click();
$("import-file").onchange = run(async () => {
  const file = $("import-file").files[0];
  $("import-file").value = "";
  if (!file) return;
  if (file.size > 5 * 1024 * 1024)
    throw new Error("Backup exceeds the 5 MB limit.");
  const data = M.parseBackup(await file.text());
  openDialog(
    "Restore this backup?",
    [
      h(
        "p",
        {},
        `${data.routines.length} routines, ${data.entries.length} adhkaar, and ${data.history.length} daily activity records.`,
      ),
      h(
        "p",
        {},
        "This replaces the current data in every open tab. It does not merge. A pre-import recovery copy is saved first; if that fails, nothing is replaced. Export first if you want an additional copy.",
      ),
    ],
    "Replace with backup",
    async () => {
      await store.replace(data);
      toast("Backup restored. Pre-import recovery is available in Settings.");
    },
  );
});
$("recover").onclick = run(() => {
  const r = store.recovery();
  let savedBackup = null;
  try {
    savedBackup = M.backup(M.validate(JSON.parse(r.saved)));
  } catch {
    /* Original raw remains downloadable below. */
  }
  openDialog(
    "Pre-import recovery",
    [
      h(
        "p",
        {},
        "Download the previous tab backup, then use Import / restore to review and restore it. This includes any unsaved session changes. The separate saved-storage copy may include changes from another tab. Recovery is a single local slot replaced by the next import—not a permanent backup.",
      ),
      textButton("Download previous backup", () =>
        download(r.session, "adhkaar-before-import.json"),
      ),
      savedBackup
        ? textButton("Download previous saved backup", () =>
            download(savedBackup, "adhkaar-before-import-saved.json"),
          )
        : null,
      r.saved
        ? textButton("Download exact previous storage", () =>
            download(r.saved, "adhkaar-previous-storage-raw.json"),
          )
        : null,
    ].filter(Boolean),
    "Done",
    () => {},
  );
});
$("raw-recovery").onclick = () =>
  download(store.raw, "adhkaar-original-storage-raw.json");
$("clear-history").onclick = () =>
  confirm(
    "Delete all recorded history?",
    "This erases all dates, including legacy activity, and removes undo for prior taps. Current progress and routine lists stay. Export a backup first if you might want this history later.",
    "Delete history",
    () => mutate(M.clearHistory),
  );
window.addEventListener("storage", (event) => {
  if (event.key === KEY || event.key === null) store.sync();
});
window.addEventListener("focus", () => {
  if (store.initialized) {
    store.sync();
    render();
  }
});
window.addEventListener("beforeunload", (event) => {
  if (store.needsLeaveWarning) {
    event.preventDefault();
    event.returnValue = "";
  }
});
setInterval(() => {
  if (document.visibilityState === "visible") render();
}, 60000);
await store.init();
renderPresetLibrary();
go(location.hash.slice(1), false);
if (store.mode === "saved" && store.message) toast(store.message);
setupPWA({ store, toast });
