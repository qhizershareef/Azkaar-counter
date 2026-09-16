// Focused checks against the already-running Vite server; no server/config changes.
// Run: node tests/browser/presets-check.js
import { chromium, devices, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { initialState, addEntry, tap } from "../../src/model.js";
import { PRESETS } from "../../src/presets.js";
const URL = process.env.PREVIEW_URL || "http://127.0.0.1:5173/";
const KEY = "adhkaar_app_v2";
await mkdir("test-results", { recursive: true });
const browser = await chromium.launch();
let passed = 0;
const saved = (page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key)), KEY);
const narrow = async (page) =>
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
    "no horizontal overflow",
  );
async function axe(page) {
  const result = await new AxeBuilder({ page }).analyze();
  assert.deepEqual(
    result.violations.map((v) => ({
      id: v.id,
      nodes: v.nodes.map((n) => n.target),
    })),
    [],
  );
}
function seedState() {
  const s = initialState();
  const e = addEntry(s, s.selectedRoutine, "My existing dhikr", 7);
  tap(s, e.id);
  tap(s, e.id);
  return s;
}
try {
  for (const [profile, options] of [
    ["desktop", { viewport: { width: 1440, height: 1000 } }],
    ["mobile", { ...devices["Pixel 7"] }],
  ]) {
    for (const failure of ["missing", "denied"]) {
      const context = await browser.newContext(options);
      const state = seedState();
      await context.addInitScript(
        ({ state, failure, KEY }) => {
          if (!localStorage.getItem(KEY))
            localStorage.setItem(KEY, JSON.stringify(state));
          Object.defineProperty(navigator, "locks", {
            configurable: true,
            value:
              failure === "missing"
                ? undefined
                : {
                    request() {
                      throw Error("denied");
                    },
                  },
          });
          Object.defineProperty(crypto, "randomUUID", {
            configurable: true,
            value: undefined,
          });
        },
        { state, failure, KEY },
      );
      const page = await context.newPage();
      const dialogs = [],
        errors = [];
      page.on("dialog", async (d) => {
        dialogs.push(d.type());
        await d.dismiss();
      });
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(URL);
      await expect(page.locator("#count-value")).toHaveText("2");
      await expect(page.locator("#storage-warning")).toHaveAttribute(
        "role",
        "status",
      );
      await expect(page.locator("#storage-warning")).toHaveAttribute(
        "aria-live",
        "polite",
      );
      await expect(page.locator("#storage-warning")).toContainText(
        "Session only",
      );
      await expect(page.locator("#dialog")).not.toBeVisible();
      assert.equal(
        await page.evaluate(() => {
          const e = new Event("beforeunload", { cancelable: true });
          window.dispatchEvent(e);
          return e.defaultPrevented;
        }),
        false,
      );
      await page.reload();
      await expect(page.locator("#count-value")).toHaveText("2");
      // Same status node must not keep re-announcing when count changes.
      await page.evaluate(() => {
        window.warningMutations = 0;
        new MutationObserver(
          (r) => (window.warningMutations += r.length),
        ).observe(document.getElementById("storage-warning"), {
          childList: true,
          characterData: true,
          subtree: true,
        });
      });
      await page.locator("#tap").click();
      await expect(page.locator("#count-value")).toHaveText("3");
      assert.equal(await page.evaluate(() => window.warningMutations), 0);
      assert.equal(
        await page.evaluate(() => {
          const e = new Event("beforeunload", { cancelable: true });
          window.dispatchEvent(e);
          return e.defaultPrevented;
        }),
        true,
      );
      assert.deepEqual(await saved(page), state);
      await page.locator("[data-view=settings]").click();
      const downloadPromise = page.waitForEvent("download");
      await page.locator("#export").click();
      const download = await downloadPromise;
      const backup = JSON.parse(await readFile(await download.path(), "utf8"));
      assert.equal(backup.data.entries[0].count, 3);
      const other = await context.newPage();
      await other.goto(URL);
      await expect(other.locator("#count-value")).toHaveText("2");
      assert.deepEqual(await saved(other), state);
      await narrow(page);
      await axe(page);
      assert.deepEqual(dialogs, []);
      assert.deepEqual(errors, []);
      await context.close();
      console.log(
        `PASS ${profile}: ${failure} locks, quiet status, saved bytes, export and leave guard`,
      );
      passed++;
    }
    const context = await browser.newContext(options);
    const state = seedState();
    await context.addInitScript(
      ({ state, KEY }) => {
        if (!localStorage.getItem(KEY))
          localStorage.setItem(KEY, JSON.stringify(state));
      },
      { state, KEY },
    );
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(URL);
    await expect(page.locator("#count-value")).toHaveText("2");
    assert.equal((await saved(page)).routines.length, 1);
    await page.locator("[data-view=routines]").click();
    await expect(page.locator(".preset-card")).toHaveCount(4);
    await narrow(page);
    await axe(page);
    const review = (id) => page.locator(`[data-preset="${id}"] button`).click();
    await review(PRESETS[0].id);
    await page
      .locator("#dialog .reading-details")
      .last()
      .locator("summary")
      .click();
    await expect(page.locator("#dialog .arabic-reading").last()).toHaveText(
      PRESETS[0].items[3].arabic,
    );
    await expect(
      page.locator("#dialog .arabic-reading").last(),
    ).toHaveAttribute("dir", "rtl");
    await axe(page);
    await page.locator("#dialog-cancel").click();
    assert.equal((await saved(page)).routines.length, 1);
    await review(PRESETS[0].id);
    await page.locator("#dialog-submit").click();
    await expect(page.locator("#active-name")).toHaveText("Subhanallah");
    await page.locator("#tap").click();
    await expect(page.locator("#count-value")).toHaveText("1");
    const firstId = (await saved(page)).selectedEntry;
    await page.locator("#entry-list button").last().click();
    await expect(page.locator("#active-name")).toHaveText("Final tahlil");
    await page.locator("#active-reading summary").click();
    await expect(page.locator("#active-reading .arabic-reading")).toHaveText(
      PRESETS[0].items[3].arabic,
    );
    await page.locator("#tap").click();
    await expect(page.locator("#target-feedback")).toHaveText(
      "Sourced count completed.",
    );
    await expect(page.locator("#active-reading details")).toHaveAttribute(
      "open",
      "",
    );
    await narrow(page);
    await page.locator("#active-name").click();
    await page.screenshot({
      path: `test-results/preset-tahlil-${profile}.png`,
      fullPage: true,
    });
    await page.locator("[data-view=routines]").click();
    await review(PRESETS[0].id);
    await expect(page.locator("#dialog-submit")).toHaveText(
      "Use existing routine",
    );
    await page.locator("#dialog-submit").click();
    await expect(page.locator("#dialog")).not.toBeVisible();
    await expect(page.locator("#active-name")).toHaveText("Subhanallah");
    await expect(page.locator("#count-value")).toHaveText("1");
    assert.equal((await saved(page)).selectedEntry, firstId);
    for (const preset of PRESETS.slice(1)) {
      await page.locator("[data-view=routines]").click();
      await review(preset.id);
      await page
        .locator("#dialog .reading-details")
        .first()
        .locator("summary")
        .click();
      await expect(
        page.locator("#dialog .arabic-reading").first(),
      ).toBeVisible();
      await narrow(page);
      await page.locator("#dialog-submit").click();
      await expect(page.locator("#dialog")).not.toBeVisible();
      await expect(page.locator("#active-name")).toHaveText(
        preset.items[0].name,
      );
    }
    await page.reload();
    await expect(page.locator("#active-name")).toHaveText("Al-Ikhlas");
    let data = await saved(page);
    assert.equal(data.routines.length, 5);
    assert.equal(data.entries.length, 15);
    assert.deepEqual(data.entries[0], state.entries[0]);
    assert.deepEqual(data.history[0], state.history[0]);
    assert.equal(data.entries.find((e) => e.id === firstId).count, 1);
    const ids = [...data.entries, ...data.routines].map((x) => x.id);
    assert.equal(new Set(ids).size, ids.length);
    await page.locator("#active-reading summary").click();
    await expect(page.locator("#active-reading .arabic-reading p")).toHaveCount(
      4,
    );
    await page.locator("#active-name").click();
    await page.screenshot({
      path: `test-results/preset-surah-${profile}.png`,
      fullPage: true,
    });
    await axe(page);
    // Editing a sourced target makes it personal, without resetting it.
    await page.locator("#tap").click();
    await expect(page.locator("#count-value")).toHaveText("1");
    await page.locator("#edit-active").click();
    // openDialog intentionally focuses its first field on the next frame.
    await expect(page.locator('[name="dhikr-name"]')).toBeFocused();
    await page.locator('[name="dhikr-target"]').fill("9");
    await expect(page.locator('[name="dhikr-target"]')).toHaveValue("9");
    await expect(page.locator('[name="dhikr-name"]')).toHaveValue("Al-Ikhlas");
    await page.locator("#dialog-submit").click();
    await expect(page.locator("#dialog")).not.toBeVisible();
    await expect(page.locator("#target-label")).toHaveText(
      "Personal target · 9",
    );
    await expect(page.locator("#active-reading")).not.toBeVisible();
    await expect(page.locator("#count-value")).toHaveText("1");
    // Exercise real import UI, not only pure serialization.
    await page.locator("[data-view=settings]").click();
    const downloading = page.waitForEvent("download");
    await page.locator("#export").click();
    const exported = await downloading;
    const bytes = await readFile(await exported.path());
    await page.locator("#import-file").setInputFiles({
      name: "presets.json",
      mimeType: "application/json",
      buffer: bytes,
    });
    await expect(page.locator("#dialog-title")).toHaveText(
      "Restore this backup?",
    );
    await page.locator("#dialog-submit").click();
    await expect(page.locator("#dialog")).not.toBeVisible();
    await page.reload();
    data = await saved(page);
    assert.equal(data.routines.length, 5);
    assert.equal(data.entries.length, 15);
    assert.equal(data.entries.find((e) => e.id === firstId).count, 1);
    await page.locator("[data-view=routines]").click();
    await page.screenshot({
      path: `test-results/preset-library-${profile}.png`,
      fullPage: true,
    });
    await narrow(page);
    if (profile === "mobile") {
      await page.setViewportSize({ width: 320, height: 780 });
      await review(PRESETS[1].id);
      await page
        .locator("#dialog .reading-details")
        .first()
        .locator("summary")
        .click();
      await expect(page.locator("#dialog .arabic-reading")).toHaveCount(4);
      await narrow(page);
      assert.ok(
        await page
          .locator("#dialog")
          .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        "dialog fits at 320px",
      );
      await axe(page);
      await page.locator("#dialog-title").click();
      await page.screenshot({
        path: "test-results/preset-review-320.png",
        fullPage: true,
      });
    }
    assert.deepEqual(errors, []);
    await context.close();
    console.log(
      `PASS ${profile}: opt-in/cancel, Arabic/sources, repeated use, IDs, preserved custom data, reload, editing and export/import`,
    );
    passed++;
  }
  console.log(
    `${passed} focused browser scenarios passed; accessibility checks and screenshots included.`,
  );
} finally {
  await browser.close();
}
