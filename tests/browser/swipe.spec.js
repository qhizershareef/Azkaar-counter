import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { initialState, addEntry } from "../../src/model.js";
import { PRESETS, addPreset } from "../../src/presets.js";
const KEY = "adhkaar_app_v2";

async function setup(
  page,
  {
    settings,
    reading = false,
    empty = false,
    names = ["First dhikr", "Second dhikr", "Third dhikr"],
  } = {},
) {
  const s = initialState();
  if (reading) addPreset(s, PRESETS[1].id);
  else if (!empty)
    for (const name of names) addEntry(s, s.selectedRoutine, name, 50);
  s.selectedEntry =
    s.routines.find((r) => r.id === s.selectedRoutine).items[0] || null;
  if (settings !== undefined) s.settings = settings;
  await page.addInitScript(
    ({ state, key }) => {
      if (!localStorage.getItem(key))
        localStorage.setItem(key, JSON.stringify(state));
      window.inputs = [];
      for (const type of [
        "pointerdown",
        "pointermove",
        "pointerup",
        "pointercancel",
        "click",
      ])
        document.addEventListener(
          type,
          (e) => {
            if (e.target.closest?.("#focus-card"))
              window.inputs.push({
                type,
                id: e.pointerId,
                trusted: e.isTrusted,
                pointer: e.pointerType,
              });
          },
          true,
        );
      window.audioEvidence = { contexts: 0, resumes: 0, tones: 0 };
      const Native = window.AudioContext || window.webkitAudioContext;
      window.AudioContext = class extends Native {
        constructor() {
          super();
          window.audioEvidence.contexts++;
        }
        resume() {
          window.audioEvidence.resumes++;
          return super.resume();
        }
        createOscillator() {
          window.audioEvidence.tones++;
          return super.createOscillator();
        }
      };
    },
    { state: s, key: KEY },
  );
  await page.goto("./");
  await expect(page.locator("#routine-select")).toHaveValue(s.selectedRoutine);
  return s;
}
const saved = (page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key)), KEY);

test("long Arabic titles wrap at 320px without shifting navigation or duplicating live content", async ({
  page,
  isMobile,
}, testInfo) => {
  test.skip(!isMobile, "Narrow touch layout");
  await page.setViewportSize({ width: 320, height: 740 });
  const names = [
    "سُبْحَانَ اللَّهِ وَبِحَمْدِهِ سُبْحَانَ اللَّهِ الْعَظِيمِ "
      .repeat(2)
      .trim(),
    "الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ",
    "Third dhikr",
  ];
  await setup(page, { names });
  const navHeight = await page
    .locator(".dhikr-navigation")
    .evaluate((el) => el.offsetHeight);
  const release = await holdDrag(page, true, -140);
  await expect(page.locator(".preview-near .preview-name")).toHaveText(
    names[1],
  );
  await expect(page.locator(".preview-near .preview-name")).toHaveAttribute(
    "dir",
    "auto",
  );
  await release();
  await selected(page, 1, names);
  expect(
    await page.locator(".dhikr-navigation").evaluate((el) => el.offsetHeight),
  ).toBe(navHeight);
  await page.locator("#previous-dhikr").click();
  await selected(page, 0, names);
  expect(
    await page
      .locator("#active-name")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await point(page, "#active-name");
  await page.screenshot({
    path: testInfo.outputPath("stack-long-arabic-320.png"),
  });
});

// Pause with a real finger/mouse still down so intermediate art is asserted,
// not merely a final selection or a synthetic DOM pointer event.
async function holdDrag(page, touch, dx) {
  const { x, y } = await point(page);
  const cdp = touch ? await page.context().newCDPSession(page) : null;
  if (touch)
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y, id: 1 }],
    });
  else {
    await page.mouse.move(x, y);
    await page.mouse.down();
  }
  for (let i = 1; i <= 5; i++) {
    const mx = x + (dx * i) / 5;
    if (touch)
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: mx, y, id: 1 }],
      });
    else await page.mouse.move(mx, y);
    await page.waitForTimeout(40);
  }
  return async (cancel = false) => {
    if (touch) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: cancel ? "touchCancel" : "touchEnd",
        touchPoints: [],
      });
      await cdp.detach();
    } else await page.mouse.up();
  };
}
const pose = (page) =>
  page.locator("#focus-card").evaluate((el) => {
    const m = new DOMMatrixReadOnly(getComputedStyle(el).transform);
    return { x: m.m41, tilt: m.m12 };
  });

test("progress-driven stack follows input, reveals adjacent content and glides to a clean resting scene", async ({
  page,
  isMobile,
}, testInfo) => {
  await setup(page);
  await taps(page, isMobile, 10);
  await expect(page.locator("#count-value")).toHaveText("10");
  const before = await saved(page);
  const rest = await page.locator("#focus-scene").evaluate((scene) => {
    const card = scene.querySelector("#focus-card");
    const front = card.getBoundingClientRect();
    return {
      width: front.width,
      radius: getComputedStyle(card).borderRadius,
      background: getComputedStyle(card).backgroundColor,
      layers: [...scene.querySelectorAll(".card-preview")].map((el) => ({
        opacity: getComputedStyle(el).opacity,
        width: el.getBoundingClientRect().width / front.width,
        exposed: el.getBoundingClientRect().bottom - front.bottom,
      })),
    };
  });
  expect(rest.width).toBeLessThanOrEqual(420);
  expect(rest.radius).toBe("28px");
  expect(rest.background).toBe("rgb(255, 255, 255)");
  expect(rest.layers.map((v) => v.opacity)).toEqual(["0.35", "0.65"]);
  expect(rest.layers[0].width).toBeCloseTo(0.92, 2);
  expect(rest.layers[1].width).toBeCloseTo(0.96, 2);
  expect(rest.layers.every((v) => v.exposed > 8)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("stack-at-rest.png") });
  const release = await holdDrag(page, isMobile, -140);
  await expect(page.locator("#focus-scene")).toHaveAttribute(
    "data-phase",
    "dragging",
  );
  await expect(page.locator(".swipe-next")).toHaveCSS("opacity", "1");
  await expect(page.locator(".swipe-next")).toHaveCSS(
    "color",
    "rgb(22, 128, 74)",
  );
  await expect(page.locator(".swipe-previous")).toHaveCSS("opacity", "0");
  expect(
    await page
      .locator("#focus-card")
      .evaluate((el) =>
        el.hasPointerCapture(
          window.inputs.findLast((e) => e.type === "pointerdown")?.id || 1,
        ),
      ),
  ).toBe(true);
  const held = await pose(page);
  expect(held.x).toBeCloseTo(-140, 0);
  expect(held.tilt).toBeCloseTo(Math.sin((-11.2 * Math.PI) / 180), 4);
  await expect(page.locator(".preview-near .preview-name")).toHaveText(
    "Second dhikr",
  );
  await expect(page.locator(".preview-near .preview-direction")).toContainText(
    "Up next",
  );
  await expect(page.locator("#active-name")).toHaveText("First dhikr");
  await expect(page.locator("#count-value")).toHaveText("10");
  expect(await saved(page)).toEqual(before);
  expect(
    await page
      .locator(
        ".card-preview [id], .card-preview button, .card-preview [aria-live]",
      )
      .count(),
  ).toBe(0);
  await expect(page.locator(".preview-near")).toHaveAttribute(
    "aria-hidden",
    "true",
  );
  await expect(page.locator(".preview-near")).toHaveAttribute("inert", "");
  // fullPage capture resizes the viewport, correctly cancelling live art.
  await page.screenshot({
    path: testInfo.outputPath("stack-mid-drag.png"),
    fullPage: false,
  });
  expect((await pose(page)).x).toBeCloseTo(-140, 0);
  await release();
  await expect(page.locator("#focus-scene")).toHaveAttribute(
    "data-phase",
    "leaving",
  );
  const flight = await page.locator("#focus-card").evaluate((el) =>
    el.getAnimations().map((a) => ({
      duration: a.effect.getTiming().duration,
      easing: a.effect.getTiming().easing,
      last: a.effect.getKeyframes().at(-1),
    })),
  );
  expect(flight).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        duration: 450,
        easing: "cubic-bezier(0.22, 0.8, 0.25, 1)",
        last: expect.objectContaining({
          transform: "translateX(-130%) rotate(-25deg)",
        }),
      }),
      expect.objectContaining({
        duration: 450,
        easing: "ease",
        last: expect.objectContaining({ opacity: "0" }),
      }),
    ]),
  );
  await page.screenshot({ path: testInfo.outputPath("stack-release.png") });
  await selected(page, 1);
  expect(await pose(page)).toEqual({ x: 0, tilt: 0 });
  await expect(page.locator(".preview-near")).toBeVisible();
  await expect(page.locator(".preview-near .preview-name")).toHaveText(
    "Third dhikr",
  );
  expect(
    await page.locator("#focus-card").evaluate((el) => el.style.cssText),
  ).toBe("");
  expect(
    await page
      .locator("#focus-scene")
      .evaluate((el) => el.getAnimations({ subtree: true }).length),
  ).toBe(0);
  await page.screenshot({
    path: testInfo.outputPath("stack-settled.png"),
    fullPage: true,
  });
  const back = await holdDrag(page, isMobile, 140);
  expect((await pose(page)).x).toBeCloseTo(140, 0);
  expect((await pose(page)).tilt).toBeGreaterThan(0);
  await expect(page.locator(".preview-near .preview-name")).toHaveText(
    "First dhikr",
  );
  await expect(page.locator(".preview-near .preview-count")).toContainText(
    "10",
  );
  await expect(page.locator(".preview-near .preview-direction")).toContainText(
    "Previous",
  );
  await expect(page.locator(".swipe-previous")).toHaveCSS("opacity", "1");
  await expect(page.locator(".swipe-previous")).toHaveCSS(
    "color",
    "rgb(193, 62, 62)",
  );
  await page.screenshot({
    path: testInfo.outputPath("stack-previous-drag.png"),
  });
  await back();
  await selected(page, 0);
  expect((await saved(page)).entries.map((e) => e.count)).toEqual([10, 0, 0]);
});

test("short and boundary drags resist/snap back; navigation buttons share card animation", async ({
  page,
  isMobile,
}) => {
  await setup(page);
  const original = await page.locator("#focus-card").boundingBox();
  let release = await holdDrag(page, isMobile, -30);
  expect((await pose(page)).x).toBeCloseTo(-30, 0);
  await release();
  await expect(page.locator("#focus-scene")).toHaveAttribute(
    "data-phase",
    "returning",
  );
  const returning = await page
    .locator("#focus-card")
    .evaluate((el) => el.getAnimations()[0].effect.getTiming());
  expect(returning.duration).toBe(350);
  expect(returning.easing).toBe("cubic-bezier(0.22, 0.8, 0.25, 1)");
  await selected(page, 0);
  expect(await pose(page)).toEqual({ x: 0, tilt: 0 });
  const settled = await page.locator("#focus-card").boundingBox();
  expect(settled.height).toBe(original.height);
  release = await holdDrag(page, isMobile, 140);
  const boundary = await pose(page);
  expect(boundary.x).toBeGreaterThan(0);
  expect(boundary.x).toBeLessThan(24);
  await expect(page.locator(".preview-near")).toBeHidden();
  await expect(page.locator(".swipe-previous")).toHaveText("FIRST");
  await release();
  await selected(page, 0);
  await page.locator("#next-dhikr").click();
  await expect(page.locator("#focus-scene")).toHaveAttribute(
    "data-phase",
    "leaving",
  );
  await expect(page.locator(".preview-near .preview-name")).toHaveText(
    "Second dhikr",
  );
  await selected(page, 1);
  await page.locator("#tap").focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#focus-scene")).toHaveAttribute(
    "data-phase",
    "leaving",
  );
  await selected(page, 0);
  await taps(page, isMobile, 10);
  await expect(page.locator("#count-value")).toHaveText("10");
  expect((await saved(page)).history.reduce((n, e) => n + e.count, 0)).toBe(10);
});

test("reduced motion has no translating layers, and live preference changes clear a held scene", async ({
  page,
  isMobile,
}) => {
  await setup(page);
  let release = await holdDrag(page, isMobile, -140);
  expect((await pose(page)).x).toBeLessThan(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await pose(page)).toEqual({ x: 0, tilt: 0 });
  await expect(page.locator(".preview-near")).toBeVisible();
  await release();
  await selected(page, 1);
  release = await holdDrag(page, isMobile, 140);
  expect(await pose(page)).toEqual({ x: 0, tilt: 0 });
  await expect(page.locator(".preview-near")).toBeVisible();
  await release();
  await selected(page, 0);
  await page.locator("#next-dhikr").click();
  await selected(page, 1);
  expect(
    await page
      .locator("#focus-scene")
      .evaluate((el) => el.getAnimations({ subtree: true }).length),
  ).toBe(0);
  expect((await saved(page)).entries.map((e) => e.count)).toEqual([0, 0, 0]);
});

test("cancelled touch and changed selection remove stale art without delayed navigation", async ({
  page,
  isMobile,
}) => {
  test.skip(
    !isMobile,
    "Native touch cancellation is tested with CDP mobile emulation",
  );
  await setup(page);
  let release = await holdDrag(page, true, -140);
  await release(true);
  await expect(page.locator("#focus-scene")).toHaveAttribute(
    "data-phase",
    "returning",
  );
  await selected(page, 0);
  release = await holdDrag(page, true, -140);
  // Explicit fault injection: external state replacement during a held gesture.
  await page.evaluate((key) => {
    const s = JSON.parse(localStorage.getItem(key));
    s.selectedEntry = s.entries[2].id;
    s.revision++;
    localStorage.setItem(key, JSON.stringify(s));
    window.dispatchEvent(new StorageEvent("storage", { key }));
  }, KEY);
  await expect(page.locator("#active-name")).toHaveText("Third dhikr");
  await expect(page.locator(".preview-near")).toBeVisible();
  await release();
  await selected(page, 2);
  await page.waitForTimeout(450);
  await selected(page, 2);
  await taps(page, true, 10);
  await expect(page.locator("#count-value")).toHaveText("10");
});

test("fresh rapid taps interrupt snapback/entry without being debounced", async ({
  page,
  isMobile,
}) => {
  await setup(page);
  const release = await holdDrag(page, isMobile, -30);
  await release();
  await expect(page.locator("#focus-scene")).toHaveAttribute(
    "data-phase",
    "returning",
  );
  await taps(page, isMobile, 10);
  await expect(page.locator("#count-value")).toHaveText("10");
  await page.locator("#next-dhikr").click();
  await expect(page.locator("#active-name")).toHaveText("Second dhikr");
  // Do not wait for entry to settle before beginning the next real gesture.
  await taps(page, isMobile, 10);
  await expect(page.locator("#count-value")).toHaveText("10");
  expect((await saved(page)).entries.map((e) => e.count)).toEqual([10, 10, 0]);
});

test("external change during exit and leaving Count cancel pending navigation and layers", async ({
  page,
  isMobile,
}) => {
  await setup(page);
  const release = await holdDrag(page, isMobile, -140);
  await release();
  await expect(page.locator("#focus-scene")).toHaveAttribute(
    "data-phase",
    "leaving",
  );
  await page.evaluate((key) => {
    const s = JSON.parse(localStorage.getItem(key));
    s.selectedEntry = s.entries[2].id;
    s.revision++;
    localStorage.setItem(key, JSON.stringify(s));
    window.dispatchEvent(new StorageEvent("storage", { key }));
  }, KEY);
  await selected(page, 2);
  await page.waitForTimeout(450);
  await selected(page, 2);
  await page.locator("#previous-dhikr").click();
  await expect(page.locator("#focus-scene")).toHaveAttribute(
    "data-phase",
    "leaving",
  );
  await page.locator('[data-view="settings"]').click();
  await expect(page.locator(".card-preview > *")).toHaveCount(0);
  await expect(page.locator("#focus-scene")).toHaveAttribute(
    "data-phase",
    "idle",
  );
  await page.waitForTimeout(450);
  await page.locator('[data-view="count"]').click();
  await selected(page, 2);
  expect((await saved(page)).entries.map((e) => e.count)).toEqual([0, 0, 0]);
});

test("320px expanded Arabic reading keeps its height through snapback and returns intact", async ({
  page,
  isMobile,
}, testInfo) => {
  test.skip(!isMobile, "Narrow touch reading is a mobile-emulation check");
  await page.setViewportSize({ width: 320, height: 740 });
  await setup(page, { reading: true });
  const names = (await saved(page)).entries.map((e) => e.name);
  await page.locator("#active-reading summary").click();
  const arabic = await page
    .locator("#active-reading .arabic-reading")
    .textContent();
  const height = await page
    .locator("#focus-scene")
    .evaluate((el) => el.offsetHeight);
  const release = await holdDrag(page, true, -30);
  expect(
    await page.locator("#focus-scene").evaluate((el) => el.offsetHeight),
  ).toBe(height);
  await release();
  await selected(page, 0, names);
  await expect(page.locator("#active-reading details")).toHaveAttribute(
    "open",
    "",
  );
  await expect(page.locator("#active-reading .arabic-reading")).toHaveText(
    arabic,
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const completed = await holdDrag(page, true, -140);
  await expect(page.locator(".preview-near .preview-name")).toHaveText(
    names[1],
  );
  await completed();
  await selected(page, 1, names);
  await page.locator("#previous-dhikr").click();
  await selected(page, 0, names);
  await page.locator("#active-reading summary").click();
  await expect(page.locator("#active-reading .arabic-reading")).toHaveText(
    arabic,
  );
  await point(page, "#active-reading summary");
  await page.screenshot({ path: testInfo.outputPath("stack-arabic-320.png") });
});
async function selected(
  page,
  index,
  names = ["First dhikr", "Second dhikr", "Third dhikr"],
) {
  await expect(page.locator("#active-name")).toHaveText(names[index]);
  await expect(page.locator("#focus-scene")).toHaveAttribute(
    "data-phase",
    "idle",
  );
  await expect(page.locator('.entry-choice[aria-pressed="true"]')).toHaveCount(
    1,
  );
  await expect(
    page.locator('.entry-choice[aria-pressed="true"] .entry-text b'),
  ).toHaveText(names[index]);
  await expect(page.locator("#dhikr-position")).toHaveText(
    `${index + 1} of ${names.length} · ${names[index]}`,
  );
  if (index === 0) await expect(page.locator("#previous-dhikr")).toBeDisabled();
  else await expect(page.locator("#previous-dhikr")).toBeEnabled();
  if (index === names.length - 1)
    await expect(page.locator("#next-dhikr")).toBeDisabled();
  else await expect(page.locator("#next-dhikr")).toBeEnabled();
}
async function point(page, selector = "#tap") {
  await page
    .locator(selector)
    .evaluate((el) =>
      el.scrollIntoView({ block: "center", behavior: "instant" }),
    );
  const b = await page.locator(selector).boundingBox();
  return {
    x: b.x + b.width / 2,
    y: selector === "#focus-card" ? b.y + 8 : b.y + b.height / 2,
  };
}
// Mouse API and CDP Input generate browser-trusted pointer/touch streams, not DOM dispatchEvent.
async function gesture(
  page,
  touch,
  dx,
  dy = 0,
  { selector = "#tap", cancel = false, path } = {},
) {
  const { x, y } = await point(page, selector);
  const positions =
    path ||
    Array.from({ length: 6 }, (_, i) => [
      (dx * (i + 1)) / 6,
      (dy * (i + 1)) / 6,
    ]);
  if (touch) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y, id: 1 }],
    });
    for (const [mx, my] of positions) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: x + mx, y: y + my, id: 1 }],
      });
      // Model a ~240ms finger stroke, not a zero-duration CDP fling. On this
      // Chromium build unpaced moves swallow the next native click even on a
      // plain button with no app handlers. This paces movement, never taps.
      await page.waitForTimeout(40);
    }
    await cdp.send("Input.dispatchTouchEvent", {
      type: cancel ? "touchCancel" : "touchEnd",
      touchPoints: [],
    });
    await cdp.detach();
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (const [mx, my] of positions) await page.mouse.move(x + mx, y + my);
    await page.mouse.up();
  }
}
async function taps(page, touch, n) {
  const { x, y } = await point(page);
  for (let i = 0; i < n; i++) {
    if (touch) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
  }
}

test("trusted swipes, navigation, boundaries and rapid taps keep exact counts", async ({
  page,
  isMobile,
}) => {
  await setup(page);
  await selected(page, 0);
  expect(await page.evaluate(() => window.audioEvidence.contexts)).toBe(0);
  await taps(page, isMobile, 10);
  await expect(page.locator("#count-value")).toHaveText("10");
  await gesture(page, isMobile, -140); // LEFT => NEXT, starting on count circle.
  await selected(page, 1);
  await expect(page.locator("#count-value")).toHaveText("0");
  await taps(page, isMobile, 7);
  await expect(page.locator("#count-value")).toHaveText("7");
  await gesture(page, isMobile, 140);
  await selected(page, 0);
  await expect(page.locator("#count-value")).toHaveText("10");
  await gesture(page, isMobile, 140); // boundary must not count or wrap
  await selected(page, 0);
  await expect(page.locator("#count-value")).toHaveText("10");
  await page.locator("#next-dhikr").click();
  await selected(page, 1);
  await page.locator("#tap").focus();
  await page.keyboard.press("ArrowLeft");
  await selected(page, 2);
  await gesture(page, isMobile, -140);
  await selected(page, 2);
  await expect(page.locator("#count-value")).toHaveText("0");
  await page.locator("#tap").focus();
  await page.keyboard.press("ArrowRight");
  await selected(page, 1);
  await page.locator("#previous-dhikr").click();
  await selected(page, 0);
  await page.locator(".entry-choice").nth(2).click();
  await selected(page, 2);
  await gesture(page, isMobile, 140, 0, { selector: "#focus-card" });
  await selected(page, 1);
  await taps(page, isMobile, 20);
  await expect(page.locator("#count-value")).toHaveText("27");
  const state = await saved(page);
  expect(state.entries.map((e) => e.count)).toEqual([10, 27, 0]);
  expect(state.history.reduce((total, h) => total + h.count, 0)).toBe(37);
  const input = await page.evaluate(() => window.inputs);
  expect(
    input.some(
      (e) =>
        e.type === "pointermove" &&
        e.trusted &&
        e.pointer === (isMobile ? "touch" : "mouse"),
    ),
  ).toBe(true);
  expect(
    input.filter((e) => e.type === "pointerdown").every((e) => e.trusted),
  ).toBe(true);
  expect(await page.evaluate(() => window.audioEvidence.tones)).toBeGreaterThan(
    0,
  );
  await page.reload();
  await selected(page, 1);
  await expect(page.locator("#count-value")).toHaveText("27");
});

test("jitter taps count once; short/diagonal/vertical drags do not count or navigate", async ({
  page,
  isMobile,
}) => {
  await setup(page, { settings: { sound: false } });
  await gesture(page, isMobile, -4, 2);
  await expect(page.locator("#count-value")).toHaveText("1");
  for (const [dx, dy] of [
    [25, 0],
    [65, -55],
    [0, -90],
  ]) {
    await gesture(page, isMobile, dx, dy);
    await selected(page, 0);
    await expect(page.locator("#count-value")).toHaveText("1");
  }
  // An initially vertical path may not turn into a horizontal swipe.
  await gesture(page, isMobile, -140, -25, {
    path: [
      [0, -20],
      [40, -25],
      [90, -25],
    ],
  });
  await selected(page, 0);
  await expect(page.locator("#count-value")).toHaveText("1");
  await taps(page, isMobile, 3);
  await expect(page.locator("#count-value")).toHaveText("4");
  expect(await page.evaluate(() => window.audioEvidence.contexts)).toBe(0);
});

test("touch scroll, cancel and multitouch preserve counts and navigation", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "Trusted CDP touch emulation requires mobile Chromium");
  await setup(page, { reading: true });
  const names = (await saved(page)).entries.map((e) => e.name);
  await page.locator("#active-reading summary").click();
  await point(page);
  const before = await page.evaluate(() => scrollY);
  await gesture(page, true, 0, -100);
  await expect
    .poll(() => page.evaluate(() => scrollY))
    .toBeGreaterThan(before + 20);
  await selected(page, 0, names);
  await expect(page.locator("#count-value")).toHaveText("0");
  expect(
    await page.evaluate(() =>
      window.inputs.some((e) => e.type === "pointercancel" && e.trusted),
    ),
  ).toBe(true);
  await gesture(page, true, -140, 0, { cancel: true });
  await selected(page, 0, names);
  const { x, y } = await point(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x, y, id: 1 }],
  });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [
      { x, y, id: 1 },
      { x: x + 40, y, id: 2 },
    ],
  });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [
      { x: x + 70, y, id: 1 },
      { x: x + 110, y, id: 2 },
    ],
  });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await cdp.detach();
  await selected(page, 0, names);
  await expect(page.locator("#count-value")).toHaveText("0");
  await taps(page, true, 2);
  await expect(page.locator("#count-value")).toHaveText("2");
});

test("reading and controls stay interactive, text selection is not navigation", async ({
  page,
  isMobile,
}) => {
  await setup(page, { reading: true });
  const names = (await saved(page)).entries.map((e) => e.name);
  await page.locator("#active-reading summary").click();
  await expect(page.locator("#active-reading details")).toHaveAttribute(
    "open",
    "",
  );
  await gesture(page, isMobile, -140, 0, {
    selector: "#active-reading .arabic-reading",
  });
  await selected(page, 0, names);
  await page.evaluate(() => getSelection().removeAllRanges());
  await gesture(page, isMobile, 140, 0, {
    selector: "#active-reading .arabic-reading",
  });
  await selected(page, 0, names);
  await page.evaluate(() => getSelection().removeAllRanges());
  await page.locator("#edit-active").click();
  await expect(page.locator("#dialog")).toBeVisible();
  await page.locator("#dialog-cancel").click();
  await expect(page.locator("#count-value")).toHaveText("0");
  await taps(page, isMobile, 1);
  await page.locator("#undo").click();
  await expect(page.locator("#count-value")).toHaveText("0");
});

test("light/sound defaults, explicit muted/dark persistence, narrow accents and reduced motion", async ({
  page,
  isMobile,
}, testInfo) => {
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await setup(page, { settings: {} });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect(await page.evaluate(() => window.audioEvidence.contexts)).toBe(0);
  await gesture(page, isMobile, -140);
  await selected(page, 1);
  expect(await page.evaluate(() => window.audioEvidence.contexts)).toBe(0); // navigation never plays audio
  await taps(page, isMobile, 1);
  await expect(page.locator("#count-value")).toHaveText("1");
  expect(await page.evaluate(() => window.audioEvidence.contexts)).toBe(1);
  await expect(page.locator(".target-confetti")).toHaveCount(0);
  expect(
    await page
      .locator("#focus-card")
      .evaluate((el) => el.getAnimations({ subtree: true }).length),
  ).toBe(0);
  expect(
    (
      await new AxeBuilder({ page })
        .include("#view-count")
        .withTags(["wcag2a", "wcag2aa"])
        .analyze()
    ).violations,
  ).toEqual([]);
  await page.screenshot({
    path: testInfo.outputPath("soft-accents-light.png"),
    fullPage: true,
  });
  await page.locator('[data-view="settings"]').click();
  await expect(page.locator("#sound")).toBeChecked();
  await expect(page.locator("#theme")).toHaveValue("light");
  await page.locator("#sound").uncheck();
  await page.locator("#theme").selectOption("dark");
  await expect
    .poll(async () => (await saved(page)).settings)
    .toEqual({
      theme: "dark",
      sound: false,
      vibration: false,
      cardMotion: "system",
    });
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("#sound")).not.toBeChecked();
  await page.locator('[data-view="count"]').click();
  await taps(page, isMobile, 1);
  await expect(page.locator("#count-value")).toHaveText("2");
  expect(await page.evaluate(() => window.audioEvidence.contexts)).toBe(0);
  if (isMobile) await page.setViewportSize({ width: 320, height: 740 });
  await expect
    .poll(() =>
      page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    )
    .toBe(true);
  expect(
    (
      await new AxeBuilder({ page })
        .include("#view-count")
        .withTags(["wcag2a", "wcag2aa"])
        .analyze()
    ).violations,
  ).toEqual([]);
  await page.screenshot({
    path: testInfo.outputPath("soft-accents-dark.png"),
    fullPage: true,
  });
});

test("empty and single-item boundaries are disabled and never wrap", async ({
  page,
  isMobile,
}) => {
  await setup(page, { empty: true });
  await expect(page.locator("#previous-dhikr")).toBeDisabled();
  await expect(page.locator("#next-dhikr")).toBeDisabled();
  await page.locator("#first-dhikr").click();
  await page.getByLabel("Dhikr name", { exact: true }).fill("Only one");
  await page.locator("#dialog-submit").click();
  await selected(page, 0, ["Only one"]);
  await expect(page.locator(".card-preview:not([hidden])")).toHaveCount(0);
  for (const direction of [140, -140]) await gesture(page, isMobile, direction);
  await expect(page.locator("#count-value")).toHaveText("0");
  await selected(page, 0, ["Only one"]);
  await taps(page, isMobile, 2);
  await expect(page.locator("#count-value")).toHaveText("2");
});

test("served production shell and assets are the actual refreshed dist at the deployment subpath", async ({
  page,
}) => {
  const responses = [];
  page.on("response", (r) => {
    if (/\/Azkaar-counter\/assets\/.*\.(js|css)$/.test(r.url()))
      responses.push(r);
  });
  await setup(page);
  expect(new URL(page.url()).pathname).toBe("/Azkaar-counter/");
  const localHTML = await readFile("dist/index.html", "utf8");
  const html = await page.request.get(page.url());
  expect(await html.text()).toBe(localHTML);
  expect(localHTML).toContain("preview-far");
  expect(localHTML).toContain("Swipe left for next");
  expect(responses.length).toBeGreaterThanOrEqual(2);
  for (const response of responses) {
    const path = new URL(response.url()).pathname.replace(
      "/Azkaar-counter/",
      "dist/",
    );
    expect(await response.body()).toEqual(await readFile(path));
  }
  const worker = await page.request.get("./sw.js");
  expect(await worker.text()).toBe(await readFile("dist/sw.js", "utf8"));
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect(page.locator(".preview-near")).toBeVisible();
  await expect(page.locator("#swipe-hint")).toContainText(
    "Swipe left for next",
  );
});

test("two entries create only one genuine rear card, including at the last boundary", async ({
  page,
  isMobile,
}) => {
  const names = ["SubhanAllah", "Alhamdulillah"];
  await setup(page, { names });
  await expect(page.locator(".card-preview:not([hidden])")).toHaveCount(1);
  await expect(page.locator(".preview-near .preview-name")).toHaveText(
    names[1],
  );
  await gesture(page, isMobile, -140);
  await selected(page, 1, names);
  await expect(page.locator(".card-preview:not([hidden])")).toHaveCount(1);
  await expect(page.locator(".preview-near .preview-name")).toHaveText(
    names[0],
  );
  await gesture(page, isMobile, -140);
  await selected(page, 1, names);
  await expect(page.locator(".swipe-next")).toHaveCSS("opacity", "0");
  expect((await saved(page)).entries.map((e) => e.count)).toEqual([0, 0]);
});
