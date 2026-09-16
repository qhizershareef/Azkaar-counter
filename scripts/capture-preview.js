// Captures actual production pages with explicitly illustrative local test data.
import { chromium, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { initialState, addEntry, addRoutine, tap } from "../src/model.js";
const url = process.env.PREVIEW_URL || "http://127.0.0.1:4173/Azkaar-counter/";
const out = "docs/screenshots";
await mkdir(out, { recursive: true });
const state = initialState();
state.routines[0].name = "A moment for myself";
const a = addEntry(state, state.selectedRoutine, "A moment of gratitude", 50);
const b = addEntry(state, state.selectedRoutine, "Quiet reflection");
addEntry(state, state.selectedRoutine, "ذكري الخاص", 20);
for (let i = 0; i < 24; i++) tap(state, a.id);
for (let i = 0; i < 8; i++) tap(state, b.id);
const r = addRoutine(state, "An evening pause");
addEntry(state, r.id, "My own remembrance");
state.selectedEntry = a.id;
state.settings.theme = "light";
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1440, height: 1040 },
  deviceScaleFactor: 1,
});
await context.addInitScript((s) => {
  if (!localStorage.getItem("adhkaar_app_v2"))
    localStorage.setItem("adhkaar_app_v2", JSON.stringify(s));
}, state);
const page = await context.newPage();
await page.goto(url);
await expect(page.locator("#count-value")).toHaveText("24");
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: `${out}/count-desktop.png`, fullPage: true });
await page.locator("[data-view=routines]").click();
await page.screenshot({ path: `${out}/routines-desktop.png`, fullPage: true });
await page.locator("[data-view=history]").click();
await page.screenshot({ path: `${out}/history-desktop.png`, fullPage: true });
await page.setViewportSize({ width: 390, height: 844 });
await page.locator("[data-view=count]").click();
await page.screenshot({ path: `${out}/count-mobile.png`, fullPage: true });
await page.locator("[data-view=settings]").click();
await page.locator("#theme").selectOption("dark");
await page.locator("[data-view=count]").click();
await page.screenshot({ path: `${out}/count-mobile-dark.png`, fullPage: true });
await context.close();
const empty = await browser.newPage({ viewport: { width: 390, height: 844 } });
await empty.goto(url);
await expect(empty.locator("#first-dhikr")).toBeVisible();
await empty.evaluate(() => document.fonts.ready);
await empty.screenshot({ path: `${out}/first-use-mobile.png`, fullPage: true });
await browser.close();
console.log(
  `Captured six real-browser production screenshots in ${out}. Demo labels/counts are illustrative, not default app content.`,
);
