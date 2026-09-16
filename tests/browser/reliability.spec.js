import { test, expect } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";
import { initialState, addEntry, tap } from "../../src/model.js";
const KEY = "adhkaar_app_v2";
async function seed(page, state) {
  await page.addInitScript(
    ({ KEY, state }) => {
      if (!localStorage.getItem(KEY))
        localStorage.setItem(KEY, JSON.stringify(state));
    },
    { KEY, state },
  );
  await page.goto("./");
  await expect(page.locator("#tap")).toBeVisible();
}
test("midnight uses local activity days and undo corrects the original date", async ({
  browser,
}) => {
  const context = await browser.newContext({
    timezoneId: "Asia/Kolkata",
    baseURL: "http://127.0.0.1:4173/Azkaar-counter/",
  });
  const page = await context.newPage();
  await page.clock.install({ time: new Date("2026-09-15T18:29:59Z") });
  const s = initialState();
  addEntry(s, s.selectedRoutine, "Midnight");
  await seed(page, s);
  await page.locator("#tap").click();
  await expect(page.locator("#count-value")).toHaveText("1");
  await page.clock.setSystemTime(new Date("2026-09-15T18:30:01Z"));
  await page.locator("#tap").click();
  await expect(page.locator("#count-value")).toHaveText("2");
  let data = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)),
    KEY,
  );
  expect(data.history.map((h) => h.date)).toEqual(["2026-09-15", "2026-09-16"]);
  await page.locator("#undo").click();
  await expect(page.locator("#count-value")).toHaveText("1");
  data = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)),
    KEY,
  );
  expect(data.history.map((h) => h.date)).toEqual(["2026-09-15"]);
  await context.close();
});
test("negative UTC offset displays the selected calendar day, not previous day", async ({
  browser,
}) => {
  const context = await browser.newContext({
    timezoneId: "America/Los_Angeles",
    locale: "en-US",
    baseURL: "http://127.0.0.1:4173/Azkaar-counter/",
  });
  const page = await context.newPage();
  const s = initialState(),
    e = addEntry(s, s.selectedRoutine, "A local day");
  tap(s, e.id, "2026-01-01");
  await seed(page, s);
  await page.locator("[data-view=history]").click();
  await page.getByRole("button", { name: "Choose date", exact: true }).click();
  await page.locator("#history-date").fill("2026-01-01");
  await expect(page.locator(".history-day h2")).toContainText("Jan 1, 2026");
  await expect(page.locator("#history-total")).toHaveText("1");
  await context.close();
});
test("real DOM storage quota failure retains unsaved taps and reports it", async ({
  page,
}) => {
  const s = initialState();
  addEntry(s, s.selectedRoutine, "Quota");
  await seed(page, s);
  await page.evaluate((key) => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, value) {
      if (k === key)
        throw new DOMException("Quota exceeded", "QuotaExceededError");
      return original.call(this, k, value);
    };
  }, KEY);
  await page.locator("#tap").click();
  await expect(page.locator("#count-value")).toHaveText("1");
  await expect(page.locator("#storage-warning")).toContainText(
    "only in this tab",
  );
  expect(
    await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)).entries[0].count,
      KEY,
    ),
  ).toBe(0);
  await page.locator("#tap").click();
  await expect(page.locator("#count-value")).toHaveText("2");
  await expect(page.locator("#save-status")).toContainText("Not saved");
});
test("unsupported Web Locks is explicitly session-only, not unsafe last-writer wins", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "locks", { value: undefined }),
  );
  await page.goto("./");
  await expect(page.locator("#storage-warning")).toContainText("Session only");
  await page.locator("#first-dhikr").click();
  await page.getByLabel("Dhikr name", { exact: true }).fill("Temporary");
  await page.locator("#dialog-submit").click();
  await page.locator("#tap").click();
  await expect(page.locator("#count-value")).toHaveText("1");
  expect(
    await page.evaluate((key) => localStorage.getItem(key), KEY),
  ).toBeNull();
});
test("service worker update waits for explicit acceptance and retains saved progress", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "chromium",
    "One serial Chromium test mutates only the ignored production build.",
  );
  const s = initialState(),
    e = addEntry(s, s.selectedRoutine, "Update safety");
  tap(s, e.id);
  await seed(page, s);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller)
      await new Promise((resolve) =>
        navigator.serviceWorker.addEventListener("controllerchange", resolve, {
          once: true,
        }),
      );
  });
  const path = "dist/sw.js",
    original = await readFile(path, "utf8");
  try {
    await writeFile(path, `${original}\n// test-update-${Date.now()}\n`);
    await page.evaluate(async () =>
      (await navigator.serviceWorker.getRegistration()).update(),
    );
    await expect(page.locator("#update-banner")).toBeVisible();
    await expect(page.locator("#count-value")).toHaveText("1");
    await page.locator("#tap").click();
    await expect(page.locator("#count-value")).toHaveText("2");
    await page.locator("#update-app").click();
    await expect(page.locator("#update-banner")).not.toBeVisible();
    await expect(page.locator("#count-value")).toHaveText("2");
  } finally {
    await writeFile(path, original);
  }
});
test("production loads only local assets without uncaught runtime errors", async ({
  page,
}) => {
  const errors = [],
    external = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (req) => {
    if (!req.url().startsWith("http://127.0.0.1:4173/"))
      external.push(req.url());
  });
  await page.goto("./");
  await expect(page.locator("#first-dhikr")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  for (const view of ["routines", "history", "settings", "count"])
    await page.locator(`[data-view=${view}]`).click();
  expect(errors).toEqual([]);
  expect(external).toEqual([]);
});
