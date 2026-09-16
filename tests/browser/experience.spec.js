import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createPreviewServer } from "../../scripts/serve-preview.js";
import {
  initialState,
  addEntry,
  addRoutine,
  tap,
  backup,
} from "../../src/model.js";
const KEY = "adhkaar_app_v2";
const add = async (page, name = "My quiet moment", target = "3") => {
  await page.locator("#add-dhikr").click();
  await page.getByLabel("Dhikr name", { exact: true }).fill(name);
  await page
    .getByLabel("Personal target (optional)", { exact: true })
    .fill(target);
  await page.locator("#dialog-submit").click();
  await expect(page.locator("#dialog")).not.toBeVisible();
};
const nav = (page, name) => page.locator(`[data-view="${name}"]`).click();
const taps = (page, n) =>
  page.locator("#tap").evaluate((button, count) => {
    for (let i = 0; i < count; i++) button.click();
  }, n);
const readState = (page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key)), KEY);
test.beforeEach(async ({ page }) => {
  await page.goto("./");
  await expect(page.locator("#routine-select")).toHaveValue(/.+/);
});

test("first-use, keyboard counting, target, undo, reset and reload", async ({
  page,
}) => {
  await expect(
    page.getByRole("heading", { name: "Make this space your own." }),
  ).toBeVisible();
  await add(page);
  await page.locator("#tap").focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("Enter");
  await expect(page.locator("#count-value")).toHaveText("2");
  await page.locator("#tap").click();
  await expect(page.locator("#target-feedback")).toContainText(
    "Target reached",
  );
  await expect(page.locator("#dialog")).not.toBeVisible();
  await page.locator("#tap").click();
  await expect(page.locator("#count-value")).toHaveText("4");
  await page.locator("#undo").click();
  await expect(page.locator("#count-value")).toHaveText("3");
  await page.reload();
  await expect(page.locator("#count-value")).toHaveText("3");
  await page.locator("#reset").click();
  await page.locator("#dialog-cancel").click();
  await expect(page.locator("#count-value")).toHaveText("3");
  await page.locator("#reset").click();
  await page.locator("#dialog-submit").click();
  await expect(page.locator("#count-value")).toHaveText("0");
  await nav(page, "history");
  await expect(page.locator("#history-total")).toHaveText("3");
});
test("rapid DOM taps are not dropped and duplicate labels are separate", async ({
  page,
}) => {
  await add(page, "Same");
  await taps(page, 125);
  // WebKit on this host drains the serialized lock/checkpoint queue at
  // roughly 10 writes/s. Await the complete flood, not an 8-second slice.
  await expect(page.locator("#count-value")).toHaveText("125", { timeout: 20000 });
  await add(page, "Same", "");
  await taps(page, 7);
  await expect(page.locator("#count-value")).toHaveText("7");
  await nav(page, "history");
  await expect(page.locator(".history-row")).toHaveCount(2);
  await expect(page.locator("#history-total")).toHaveText("132");
});
test("routine creation, apostrophes, reorder, duplicate, resume and fresh", async ({
  page,
}) => {
  await add(page, "First");
  await taps(page, 4);
  await expect(page.locator("#count-value")).toHaveText("4");
  await add(page, "Second");
  await nav(page, "routines");
  await page.getByRole("button", { name: "Edit list", exact: true }).click();
  await page
    .getByLabel("Routine name", { exact: true })
    .fill("Qhizer's quiet list");
  await page
    .getByRole("button", { name: "Move Second up", exact: true })
    .click();
  await page.locator("#dialog-submit").click();
  await expect(page.locator(".routine-preview li").first()).toContainText(
    "Second",
  );
  await page.getByRole("button", { name: "Duplicate", exact: true }).click();
  await expect(page.locator("#routine-list .routine-card")).toHaveCount(2);
  await expect(page.locator("#routine-list .routine-card").nth(1)).toContainText(
    "0 in current progress",
  );
  await page
    .locator("#routine-list .routine-card")
    .first()
    .getByRole("button", { name: "Resume", exact: true })
    .click();
  await page.locator(".entry-choice").filter({ hasText: "First" }).click();
  await expect(page.locator("#count-value")).toHaveText("4");
  await page
    .locator("#routine-select")
    .selectOption({ label: "Qhizer's quiet list (copy)" });
  await expect(page.locator("#count-value")).toHaveText("0");
  await page
    .locator("#routine-select")
    .selectOption({ label: "Qhizer's quiet list" });
  await nav(page, "routines");
  await page
    .locator("#routine-list .routine-card")
    .first()
    .getByRole("button", { name: "Start fresh", exact: true })
    .click();
  await page.locator("#dialog-submit").click();
  await expect(page.locator("#count-value")).toHaveText("0");
  await nav(page, "history");
  await expect(page.locator("#history-total")).toHaveText("4");
  await nav(page, "routines");
  await page.locator("#new-routine").click();
  await page
    .getByLabel("Routine name", { exact: true })
    .fill("New empty routine");
  await page.locator("#dialog-submit").click();
  await expect(page.locator("#routine-list .routine-card")).toHaveCount(3);
});
test("cross-tab concurrent writes and undo converge without lost updates", async ({
  page,
  context,
}) => {
  await add(page, "Shared", "");
  const other = await context.newPage();
  await other.goto("./");
  await expect(other.locator("#active-name")).toHaveText("Shared");
  await Promise.all([taps(page, 50), taps(other, 50)]);
  await expect(page.locator("#count-value")).toHaveText("100");
  await expect(other.locator("#count-value")).toHaveText("100");
  await other.locator("#undo").click();
  await expect(page.locator("#count-value")).toHaveText("99");
  await other.close();
});
test("legacy migration preserves original, ambiguous history and string layouts", async ({
  page,
}) => {
  const old = JSON.stringify({
    counters: [
      { id: 1, name: "Same", count: 4, target: null },
      { id: 1, name: "Same", count: 6, target: 10 },
    ],
    history: { "2026-09-15": { Same: 10 } },
    presets: { "Name's list": ["ذكري الخاص"] },
  });
  await page.evaluate(
    ({ old, KEY }) => {
      localStorage.removeItem(KEY);
      localStorage.setItem("azkaar_app_v1", old);
    },
    { old, KEY },
  );
  await page.reload();
  await expect(page.locator("#entry-list .entry-choice")).toHaveCount(2);
  await expect(page.locator("#count-value")).toHaveText("6");
  expect(await page.evaluate(() => localStorage.getItem("azkaar_app_v1"))).toBe(
    old,
  );
  expect(
    await page.evaluate(() =>
      localStorage.getItem("azkaar_app_v1_original_backup"),
    ),
  ).toBe(old);
  await nav(page, "history");
  await page.getByRole("button", { name: "Choose date", exact: true }).click();
  await page.locator("#history-date").fill("2026-09-15");
  await expect(page.locator(".history-row")).toContainText("Legacy");
  await expect(page.locator("#history-total")).toHaveText("10");
  await nav(page, "routines");
  await expect(page.locator(".routine-card").nth(1)).toContainText(
    "Name's list",
  );
});
test("corrupt storage boots safely, warns and preserves original bytes", async ({
  page,
}) => {
  await page.evaluate((key) => localStorage.setItem(key, "{bad data"), KEY);
  await page.reload();
  await expect(page.locator("#storage-warning")).toContainText(
    "not overwritten",
  );
  await add(page, "Session-only");
  await taps(page, 2);
  await expect(page.locator("#count-value")).toHaveText("2");
  expect(await page.evaluate((key) => localStorage.getItem(key), KEY)).toBe(
    "{bad data",
  );
  await nav(page, "settings");
  await expect(page.locator("#raw-recovery")).toBeVisible();
});
test("backup validation, cancel, explicit replacement and recovery download", async ({
  page,
}) => {
  await add(page, "Before import");
  await taps(page, 2);
  await expect(page.locator("#count-value")).toHaveText("2");
  await nav(page, "settings");
  const downloadEvent = page.waitForEvent("download");
  await page.locator("#export").click();
  const downloaded = await downloadEvent;
  expect(downloaded.suggestedFilename()).toMatch(/adhkaar-backup/);
  await page.locator("#import-file").setInputFiles({
    name: "bad.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"format":"nope"}'),
  });
  await expect(page.locator("#toast")).toContainText("Choose an Adhkaar v2");
  const s = initialState();
  addEntry(s, s.selectedRoutine, "Restored");
  const file = {
    name: "valid.json",
    mimeType: "application/json",
    buffer: Buffer.from(backup(s)),
  };
  await page.locator("#import-file").setInputFiles(file);
  await expect(page.locator("#dialog-body")).toContainText(
    "1 routines, 1 adhkaar",
  );
  await page.locator("#dialog-cancel").click();
  expect((await readState(page)).entries[0].name).toBe("Before import");
  await page.locator("#import-file").setInputFiles(file);
  await page.locator("#dialog-submit").click();
  await expect(page.locator("#dialog")).not.toBeVisible();
  expect((await readState(page)).entries[0].name).toBe("Restored");
  await page.locator("#recover").click();
  const recoveryDownload = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Download previous backup", exact: true })
    .click();
  expect((await recoveryDownload).suggestedFilename()).toBe(
    "adhkaar-before-import.json",
  );
});
test("safe text, Arabic direction, accessible modal keyboard and dark mode", async ({
  page,
}) => {
  const malicious = '<img src=x onerror="window.hacked=true">';
  await add(page, malicious);
  await expect(page.locator("#active-name")).toHaveText(malicious);
  expect(await page.evaluate(() => window.hacked)).toBeUndefined();
  await expect(page.locator("#entry-list img")).toHaveCount(0);
  await page.locator("#edit-active").click();
  await page.getByLabel("Dhikr name", { exact: true }).fill("ذكري الخاص");
  await page.locator("#dialog-submit").click();
  await expect(page.locator("#active-name")).toHaveAttribute("dir", "auto");
  await expect(page.locator("#active-name")).toHaveCSS("direction", "rtl");
  await page.locator("#add-dhikr").click();
  await expect(page.getByLabel("Dhikr name", { exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator("#dialog")).not.toBeVisible();
  await nav(page, "settings");
  await page.locator("#theme").selectOption("dark");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});
test("history deletion guarded separately from reset and current progress", async ({
  page,
}) => {
  await add(page);
  await taps(page, 5);
  await expect(page.locator("#count-value")).toHaveText("5");
  await nav(page, "settings");
  await page.locator("#clear-history").click();
  await page.locator("#dialog-cancel").click();
  expect((await readState(page)).history[0].count).toBe(5);
  await page.locator("#clear-history").click();
  await page.locator("#dialog-submit").click();
  await nav(page, "count");
  await expect(page.locator("#count-value")).toHaveText("5");
  await expect(page.locator("#undo")).toBeDisabled();
  await nav(page, "history");
  await expect(page.locator("#history-total")).toHaveText("0");
});
test("production shell, manifest, assets and offline reload at Pages subpath", async ({
  page,
  context,
  request,
  browserName,
}) => {
  // Playwright WebKit setOffline/reload raises an internal engine error on this host.
  // Stop an isolated real origin instead: no server remains to supply uncached bytes.
  let originServer;
  if (browserName === "webkit") {
    originServer = createPreviewServer();
    await new Promise((resolve) =>
      originServer.listen(0, "127.0.0.1", resolve),
    );
    await page.goto(
      `http://127.0.0.1:${originServer.address().port}/Azkaar-counter/`,
    );
  }
  try {
    await add(page, "Offline companion");
    await taps(page, 8);
    await expect(page.locator("#count-value")).toHaveText("8");
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller)
        await new Promise((resolve) =>
          navigator.serviceWorker.addEventListener(
            "controllerchange",
            resolve,
            { once: true },
          ),
        );
    });
    const manifest = await (await request.get("manifest.webmanifest")).json();
    expect(manifest.start_url).toBe("./");
    expect(manifest.scope).toBe("./");
    for (const icon of manifest.icons) {
      const res = await request.get(icon.src);
      expect(res.status()).toBe(200);
      expect(res.headers()["content-type"]).toBe("image/png");
    }
    const sw = await (await request.get("sw.js")).text();
    expect(sw).toContain("index.html");
    expect(sw).toContain("Manrope");
    if (originServer)
      await new Promise((resolve) => originServer.close(resolve));
    else await context.setOffline(true);
    await page.reload();
    await expect(page.locator("#count-value")).toHaveText("8");
    await page.locator("#tap").click();
    await expect(page.locator("#count-value")).toHaveText("9");
    await nav(page, "settings");
    await expect(page.locator("#offline-status")).toContainText(
      "Ready offline",
    );
  } finally {
    if (originServer?.listening)
      await new Promise((resolve) => originServer.close(resolve));
    await context.setOffline(false);
  }
});
test("axe accessibility on all screens and dialog in light and dark", async ({
  page,
}) => {
  await add(page, "A moment of gratitude", "50");
  for (const theme of ["light", "dark"]) {
    await nav(page, "settings");
    await page.locator("#theme").selectOption(theme);
    for (const screen of ["count", "routines", "history", "settings"]) {
      await nav(page, screen);
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      expect(results.violations, `${theme} ${screen}`).toEqual([]);
    }
  }
  await nav(page, "count");
  await page.locator("#add-dhikr").click();
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(results.violations).toEqual([]);
});
test("narrow screens, long names, zoom-equivalent reflow and reduced motion", async ({
  page,
}) => {
  await add(
    page,
    "ذكري الخاص — a personal label with a very long unbrokenword".repeat(2),
    "999999999",
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const width of [320, 375, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const screen of ["count", "routines", "history", "settings"]) {
      await nav(page, screen);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        `${width} ${screen}`,
      ).toBeTruthy();
    }
  }
  await page.setViewportSize({ width: 320, height: 600 });
  await nav(page, "count");
  await page.locator("#tap").click();
  await expect(page.locator("#count-value")).toHaveText("1");
  const viewport = await page
    .locator("meta[name=viewport]")
    .getAttribute("content");
  expect(viewport).not.toContain("user-scalable=no");
});
