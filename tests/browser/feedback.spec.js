import { test, expect } from "@playwright/test";
import { initialState, addEntry } from "../../src/model.js";
import { PRESETS, addPreset } from "../../src/presets.js";

async function setup(
  page,
  { sound = false, count = 0, target = 2, reading = false } = {},
) {
  const state = initialState();
  if (reading) addPreset(state, PRESETS[1].id);
  const entry = reading
    ? state.entries.find((e) => e.id === state.selectedEntry)
    : addEntry(state, state.selectedRoutine, "Feedback test", target);
  entry.count = count;
  state.settings.sound = sound;
  await page.addInitScript((state) => {
    if (!localStorage.getItem("adhkaar_app_v2"))
      localStorage.setItem("adhkaar_app_v2", JSON.stringify(state));
    window.audioEvidence = { contexts: 0, resumes: 0, frequencies: [] };
    const NativeAudio = window.AudioContext || window.webkitAudioContext;
    window.AudioContext = class extends NativeAudio {
      constructor() {
        super();
        window.audioEvidence.contexts++;
      }
      resume() {
        window.audioEvidence.resumes++;
        return super.resume();
      }
      createOscillator() {
        const osc = super.createOscillator();
        const set = osc.frequency.setValueAtTime.bind(osc.frequency);
        osc.frequency.setValueAtTime = (value, time) => {
          window.audioEvidence.frequencies.push(value);
          return set(value, time);
        };
        return osc;
      }
    };
    window.activations = [];
    for (const type of [
      "pointerdown",
      "pointerup",
      "touchstart",
      "touchend",
      "click",
      "keydown",
    ])
      document.addEventListener(
        type,
        (event) => {
          if (event.target.closest?.("#tap"))
            window.activations.push({
              type,
              pointerId: event.pointerId,
              detail: event.detail,
              trusted: event.isTrusted,
            });
        },
        true,
      );
    window.bursts = 0;
    new MutationObserver((records) => {
      for (const record of records)
        for (const node of record.addedNodes)
          if (node.nodeType === 1 && node.classList.contains("target-confetti"))
            window.bursts++;
    }).observe(document, { childList: true, subtree: true });
  }, state);
  await page.goto("./");
  await expect(page.locator("#count-value")).toHaveText(String(count));
}
const burstCount = (page) => page.evaluate(() => window.bursts);
const click = (page) => page.locator("#tap").click();

async function fixedActivation(page, touch) {
  await page
    .locator("#tap")
    .evaluate((el) => el.scrollIntoView({ block: "center" }));
  const box = await page.locator("#tap").boundingBox();
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  return () => (touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
}
async function geometry(page) {
  return page.evaluate(() =>
    Object.fromEntries(
      ["tap", "count-stage", "target-feedback", "undo"].map((id) => {
        const r = document.getElementById(id).getBoundingClientRect();
        return [id, { x: r.x, y: r.y, width: r.width, height: r.height }];
      }),
    ),
  );
}
function unchanged(before, after) {
  for (const id of Object.keys(before))
    for (const key of ["x", "y", "width", "height"])
      expect(
        Math.abs(after[id][key] - before[id][key]),
        `${id}.${key} must not shift`,
      ).toBeLessThan(0.5);
}
async function visibleBurst(page, testInfo) {
  const layer = page.locator(".target-confetti");
  await expect(layer).toBeVisible();
  // Seek the actual CSS animations to their visible middle, avoiding a test
  // screenshot race on slow runners. No replacement DOM/effect implementation.
  await layer.evaluate((el) => {
    for (const piece of el.children)
      for (const animation of piece.getAnimations()) {
        animation.pause();
        animation.currentTime = 650;
      }
  });
  const evidence = await layer.evaluate((el) => {
    const r = el.getBoundingClientRect(),
      tap = document.querySelector("#tap").getBoundingClientRect();
    const pieces = [...el.children].map((p) => ({
      r: p.getBoundingClientRect(),
      s: getComputedStyle(p),
    }));
    return {
      dx: r.left + r.width / 2 - (tap.left + tap.width / 2),
      dy: r.top + r.height / 2 - (tap.top + tap.height / 2),
      z: getComputedStyle(el).zIndex,
      visible: pieces.filter(
        ({ r: p, s }) =>
          Number(s.opacity) > 0.5 &&
          p.width > 3 &&
          p.height > 3 &&
          p.right > Math.max(r.left, 0) &&
          p.left < Math.min(r.right, innerWidth) &&
          p.bottom > Math.max(r.top, 0) &&
          p.top < Math.min(r.bottom, innerHeight),
      ).length,
      spread:
        Math.max(...pieces.map((p) => p.r.right)) -
        Math.min(...pieces.map((p) => p.r.left)),
      hit: document
        .elementFromPoint(tap.left + tap.width / 2, tap.top + tap.height / 2)
        ?.closest("#tap")?.id,
      horizontalOverflow: document.documentElement.scrollWidth > innerWidth,
    };
  });
  expect(Math.abs(evidence.dx)).toBeLessThan(0.5);
  expect(Math.abs(evidence.dy)).toBeLessThan(0.5);
  expect(evidence.visible).toBeGreaterThanOrEqual(24);
  expect(evidence.spread).toBeGreaterThan(200);
  expect(evidence.z).toBe("2");
  expect(evidence.hit).toBe("tap");
  expect(evidence.horizontalOverflow).toBe(false);
  await page.screenshot({ path: testInfo.outputPath("target-confetti.png") });
}

test("target 10: ten real activations, stable visible completion, eleventh and rapid taps", async ({
  page,
  isMobile,
}, testInfo) => {
  await setup(page, { target: 10, sound: true });
  const activate = await fixedActivation(page, isMobile);
  for (let i = 1; i <= 9; i++) {
    await activate();
    await expect(page.locator("#count-value")).toHaveText(String(i));
  }
  const before = await geometry(page);
  await activate();
  await expect(page.locator("#count-value")).toHaveText("10");
  unchanged(before, await geometry(page));
  const actual = await page.evaluate(() => window.activations);
  expect(actual.filter((e) => e.type === "click" && e.trusted)).toHaveLength(
    10,
  );
  expect(
    actual.filter((e) => e.type === "pointerup" && e.trusted),
  ).toHaveLength(10);
  if (isMobile)
    expect(
      actual.filter((e) => e.type === "touchend" && e.trusted),
    ).toHaveLength(10);
  await visibleBurst(page, testInfo);
  await expect(page.locator("#dialog")).not.toBeVisible();
  await expect(page.locator("#tap")).toBeFocused();
  await activate();
  await expect(page.locator("#count-value")).toHaveText("11");
  for (let i = 0; i < 20; i++) await activate(); // Real input, no DOM .click() loop.
  await expect(page.locator("#count-value")).toHaveText("31");
  expect(await burstCount(page)).toBe(1);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window.audioEvidence.frequencies.filter((hz) => hz === 659.25).length,
      ),
    )
    .toBe(1);
  expect(
    await page.evaluate(
      () =>
        window.audioEvidence.frequencies.filter((hz) => hz === 987.77).length,
    ),
  ).toBe(1);
  await expect(page.locator(".target-confetti")).toHaveCount(0);
  // Real LAN origin naturally exercises both insecure fallbacks, without mocks.
  if (new URL(page.url()).hostname === "192.168.0.228") {
    expect(
      await page.evaluate(() => ({
        secure: isSecureContext,
        locks: !!navigator.locks,
        uuid: !!crypto.randomUUID,
      })),
    ).toEqual({ secure: false, locks: false, uuid: false });
    await expect(page.locator("#storage-warning")).toContainText(
      "Session only",
    );
    expect(
      await page.evaluate(
        () =>
          JSON.parse(localStorage.getItem("adhkaar_app_v2")).entries[0].count,
      ),
    ).toBe(0);
  }
});

test("duplicate compatibility clicks are consumed without losing the next real gesture", async ({
  page,
  isMobile,
}) => {
  await setup(page, { target: 10 });
  const activate = await fixedActivation(page, isMobile);
  for (let i = 0; i < 10; i++) await activate();
  await expect(page.locator("#count-value")).toHaveText("10");
  // Explicit fault injection, NOT a claim the physical phone emitted duplicates.
  await page.locator("#count-value").evaluate((el) => {
    const last = window.activations.filter((e) => e.type === "click").at(-1);
    el.dispatchEvent(
      new PointerEvent("click", {
        bubbles: true,
        detail: 1,
        pointerId: last.pointerId,
      }),
    );
    el.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
  });
  await expect(page.locator("#count-value")).toHaveText("10");
  await activate();
  await expect(page.locator("#count-value")).toHaveText("11");
});

test("native Space/Enter count once; held keys do not repeat at target", async ({
  page,
}) => {
  await setup(page, { target: 10 });
  await page.locator("#tap").focus();
  for (let i = 0; i < 9; i++)
    await page.keyboard.press(i % 2 ? "Enter" : "Space");
  await expect(page.locator("#count-value")).toHaveText("9");
  await page.keyboard.down("Enter");
  await expect(page.locator("#count-value")).toHaveText("10");
  await page.keyboard.down("Enter");
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await expect(page.locator("#count-value")).toHaveText("10");
  await page.keyboard.press("Space");
  await expect(page.locator("#count-value")).toHaveText("11");
  expect(await burstCount(page)).toBe(1);
});

test("expanded sourced reading keeps confetti centered on the visible circle", async ({
  page,
  isMobile,
}, testInfo) => {
  await setup(page, { reading: true });
  await page.locator("#active-reading summary").click();
  const activate = await fixedActivation(page, isMobile);
  const before = await geometry(page);
  await activate();
  await expect(page.locator("#count-value")).toHaveText("1");
  unchanged(before, await geometry(page));
  await visibleBurst(page, testInfo);
  await page.locator('[data-view="settings"]').click();
  await expect(page.locator(".target-confetti")).toHaveCount(0);
});

test("restored and synchronized target do not trigger transient feedback", async ({
  page,
}) => {
  await setup(page, { target: 10, count: 10, sound: true });
  expect(await burstCount(page)).toBe(0);
  expect((await page.evaluate(() => window.audioEvidence)).contexts).toBe(0);
  await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem("adhkaar_app_v2"));
    state.entries[0].count = 11;
    state.revision++;
    localStorage.setItem("adhkaar_app_v2", JSON.stringify(state));
    window.dispatchEvent(
      new StorageEvent("storage", { key: "adhkaar_app_v2" }),
    );
  });
  const saved = await page.evaluate(() => !!navigator.locks);
  await expect(page.locator("#count-value")).toHaveText(saved ? "11" : "10");
  expect(await burstCount(page)).toBe(0);
  expect((await page.evaluate(() => window.audioEvidence)).contexts).toBe(0);
  await page.reload();
  await expect(page.locator("#count-value")).toHaveText("11");
  expect(await burstCount(page)).toBe(0);
  await click(page);
  await expect(page.locator("#count-value")).toHaveText("12");
  expect(await burstCount(page)).toBe(0);
  expect(
    await page.evaluate(() =>
      window.audioEvidence.frequencies.includes(659.25),
    ),
  ).toBe(false);
});

test("silent target celebration, rapid taps, undo re-crossing and cleanup", async ({
  page,
}) => {
  await setup(page);
  await click(page);
  await click(page);
  await expect(page.locator("#target-feedback")).toContainText(
    "Target reached",
  );
  await expect(page.locator("#target-feedback")).toHaveAttribute(
    "aria-live",
    "polite",
  );
  await expect(page.locator(".target-confetti i")).toHaveCount(32);
  expect(
    await page
      .locator(".target-confetti")
      .evaluate((el) => getComputedStyle(el).pointerEvents),
  ).toBe("none");
  await expect(page.locator("#dialog")).not.toBeVisible();
  await expect(page.locator("#tap")).toBeFocused();
  await page.locator("#tap").evaluate((el) => {
    for (let i = 0; i < 20; i++) el.click();
  });
  await expect(page.locator("#count-value")).toHaveText("22");
  expect(await burstCount(page)).toBe(1);
  expect((await page.evaluate(() => window.audioEvidence)).contexts).toBe(0);
  await expect(page.locator(".target-confetti")).toHaveCount(0);
  await page.locator("#undo").evaluate((el) => {
    for (let i = 0; i < 20; i++) el.click();
  });
  await expect(page.locator("#count-value")).toHaveText("2");
  expect(await burstCount(page)).toBe(1);
  await page.locator("#undo").click();
  await expect(page.locator("#active-counter")).toHaveAttribute(
    "data-reached",
    "false",
  );
  await click(page);
  await expect.poll(() => burstCount(page)).toBe(2);
  await page.locator('[data-view="settings"]').click();
  await expect(page.locator(".target-confetti")).toHaveCount(0);
  await page.reload();
  expect(await burstCount(page)).toBe(0);
});

test("reduced motion and restored target retain static feedback without celebration", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await setup(page, { count: 2, sound: true });
  await expect(page.locator("#target-feedback")).toContainText(
    "Target reached",
  );
  expect(await burstCount(page)).toBe(0);
  expect((await page.evaluate(() => window.audioEvidence)).contexts).toBe(0);
  await click(page); // Beyond a restored target: tap only, no chime.
  expect(
    await page.evaluate(() =>
      window.audioEvidence.frequencies.includes(659.25),
    ),
  ).toBe(false);
  await page.locator("#reset").click();
  await page.locator("#dialog-submit").click();
  await click(page);
  await click(page);
  await expect(page.locator("#active-counter")).toHaveAttribute(
    "data-reached",
    "true",
  );
  expect(await burstCount(page)).toBe(0);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window.audioEvidence.frequencies.filter((x) => x === 659.25).length,
      ),
    )
    .toBe(1);
});

test("real Web Audio tap/chime, sound toggle and live reduced-motion cleanup", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await setup(page);
  await page.locator('[data-view="settings"]').click();
  await page.locator("#sound").check();
  await page.locator('[data-view="count"]').click();
  await click(page);
  await click(page);
  await expect
    .poll(() =>
      page.evaluate(() => window.audioEvidence.frequencies.includes(987.77)),
    )
    .toBe(true);
  const evidence = await page.evaluate(() => window.audioEvidence);
  expect(evidence.contexts).toBe(1);
  expect(evidence.frequencies).toContain(740);
  await page.locator("#undo").click();
  await expect(page.locator("#count-value")).toHaveText("1");
  await click(page);
  await expect.poll(() => burstCount(page)).toBe(2);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window.audioEvidence.frequencies.filter((hz) => hz === 987.77).length,
      ),
    )
    .toBe(2);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator(".target-confetti")).toHaveCount(0);
  await page.locator('[data-view="settings"]').click();
  await page.locator("#sound").uncheck();
  await page.locator('[data-view="count"]').click();
  const before = await page.evaluate(
    () => window.audioEvidence.frequencies.length,
  );
  await click(page);
  await expect(page.locator("#count-value")).toHaveText("3");
  expect(
    await page.evaluate(() => window.audioEvidence.frequencies.length),
  ).toBe(before);
  expect(errors).toEqual([]);
});
