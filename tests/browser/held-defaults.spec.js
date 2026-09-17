import { test, expect } from "@playwright/test";
const KEY = "adhkaar_app_v2";
const saved = (page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key)), KEY);
const pose = (page) =>
  page
    .locator("#focus-card")
    .evaluate(
      (el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).m41,
    );
async function createRoutine(page) {
  await page.goto("./");
  await expect(page.locator("#empty-counter")).toBeVisible();
  for (const name of ["SubhanAllah", "Alhamdulillah", "Allahu Akbar"]) {
    await page.locator("#add-dhikr").click();
    await page.locator('[name="dhikr-name"]').fill(name);
    await page.locator('[name="dhikr-target"]').fill("10");
    await page.locator('#dialog-form button[type="submit"]').click();
    await expect(page.locator("#active-name")).toHaveText(name);
  }
  await page.locator(".entry-choice").first().click();
  await page.evaluate(() => {
    window.heldInputs = [];
    document.addEventListener("pointermove", (e) =>
      window.heldInputs.push({ trusted: e.isTrusted, type: e.pointerType }),
    );
  });
}
async function hold(page, touch, selector, dx, checkMovement = true) {
  await page
    .locator(selector)
    .evaluate((el) =>
      el.scrollIntoView({ block: "center", behavior: "instant" }),
    );
  const b = await page.locator(selector).boundingBox();
  const x = b.x + b.width / 2,
    y = selector === "#focus-card" ? b.y + 8 : b.y + b.height / 2;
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
  for (const distance of [30, 70, Math.abs(dx)]) {
    const mx = x + Math.sign(dx) * distance;
    if (touch)
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: mx, y, id: 1 }],
      });
    else await page.mouse.move(mx, y);
    if (checkMovement)
      await expect
        .poll(() => pose(page))
        .toBeCloseTo(Math.sign(dx) * distance, 0);
    else await page.waitForTimeout(40);
  }
  return async () => {
    if (touch) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
      await cdp.detach();
    } else await page.mouse.up();
  };
}
async function idle(page, name) {
  await expect(page.locator("#active-name")).toHaveText(name);
  await expect(page.locator("#focus-scene")).toHaveAttribute(
    "data-phase",
    "idle",
  );
}

test("unseeded defaults: held circle, title, target text and card visibly track every move", async ({
  page,
  isMobile,
}, info) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await createRoutine(page);
  await expect(page.locator("#card-motion-hint")).toContainText(
    "Full card motion (system setting)",
  );
  for (const selector of [
    "#tap",
    "#active-name",
    "#target-label",
    "#focus-card",
  ]) {
    const before = await saved(page);
    const release = await hold(page, isMobile, selector, -140);
    await expect(page.locator(".preview-near .preview-peek-name")).toHaveText(
      "Alhamdulillah",
    );
    await expect(page.locator(".preview-near .preview-peek")).toHaveCSS(
      "opacity",
      "1",
    );
    await expect(page.locator(".swipe-next")).toHaveCSS("opacity", "1");
    expect(await saved(page)).toEqual(before);
    await page.screenshot({
      path: info.outputPath(`held-${selector.slice(1)}.png`),
    });
    expect(await pose(page)).toBeCloseTo(-140, 0);
    await release();
    await idle(page, "Alhamdulillah");
    await expect(page.locator("#previous-dhikr")).toBeEnabled();
    await page.locator("#previous-dhikr").click();
    await idle(page, "SubhanAllah");
  }
  const inputs = await page.evaluate(() => window.heldInputs);
  expect(
    inputs.some((e) => e.trusted && e.type === (isMobile ? "touch" : "mouse")),
  ).toBe(true);
  expect(inputs.every((e) => e.trusted)).toBe(true);
  // Native taps, not dispatchEvent: exact target and history after all drags.
  await page.locator("#tap").scrollIntoViewIfNeeded();
  for (let i = 0; i < 10; i++) {
    if (isMobile) await page.locator("#tap").tap();
    else await page.locator("#tap").click();
  }
  await expect(page.locator("#count-value")).toHaveText("10");
  expect((await saved(page)).history.reduce((n, h) => n + h.count, 0)).toBe(10);
  const release = await hold(page, isMobile, "#tap", 140, false);
  expect(await pose(page)).toBeGreaterThan(15);
  expect(await pose(page)).toBeLessThan(24);
  await expect(page.locator(".swipe-previous")).toHaveText("FIRST");
  await expect(page.locator(".card-preview:not([hidden])")).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("first-boundary.png") });
  await release();
  await idle(page, "SubhanAllah");
  await page.locator(".entry-choice").last().click();
  const last = await hold(page, isMobile, "#active-name", -140, false);
  expect(await pose(page)).toBeLessThan(-15);
  await expect(page.locator(".swipe-next")).toHaveText("LAST");
  await expect(page.locator(".card-preview:not([hidden])")).toHaveCount(0);
  await last();
  await idle(page, "Allahu Akbar");
  await expect(page.locator("#next-dhikr")).toBeDisabled();
  expect((await saved(page)).entries.map((e) => e.count)).toEqual([10, 0, 0]);
});

test("system reduced motion explains static swipes; explicit full override survives reload without disabling other protection", async ({
  page,
  isMobile,
}, info) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await createRoutine(page);
  await expect(page.locator("#card-motion-hint")).toContainText(
    "Reduced card motion (system setting)",
  );
  let release = await hold(page, isMobile, "#tap", -140, false);
  expect(await pose(page)).toBe(0);
  await release();
  await idle(page, "Alhamdulillah");
  await page
    .getByRole("button", { name: "Card motion settings", exact: true })
    .click();
  await expect(page.locator("#card-motion")).toHaveValue("system");
  await page.locator("#card-motion").selectOption("full");
  await page.locator("#sound").uncheck();
  await page.locator("#theme").selectOption("dark");
  await expect
    .poll(async () => (await saved(page)).settings.cardMotion)
    .toBe("full");
  const before = await saved(page);
  await page.reload();
  await expect(page.locator("#card-motion")).toHaveValue("full");
  await page.locator('[data-view="count"]').click();
  await expect(page.locator("#card-motion-hint")).toContainText(
    "Full card motion (your choice)",
  );
  release = await hold(page, isMobile, "#active-name", 140);
  await expect(page.locator(".preview-near .preview-peek-name")).toHaveText(
    "SubhanAllah",
  );
  await page.screenshot({
    path: info.outputPath("os-reduced-explicit-full-held.png"),
  });
  expect(await pose(page)).toBeCloseTo(140, 0);
  expect((await saved(page)).entries).toEqual(before.entries);
  await release();
  await idle(page, "SubhanAllah");
  expect(
    await page.evaluate(
      () => matchMedia("(prefers-reduced-motion: reduce)").matches,
    ),
  ).toBe(true);
  await page.locator("#tap").scrollIntoViewIfNeeded();
  for (let i = 0; i < 10; i++) {
    if (isMobile) await page.locator("#tap").tap();
    else await page.locator("#tap").click();
  }
  await expect(page.locator("#count-value")).toHaveText("10");
  await expect(page.locator(".target-confetti")).toHaveCount(0);
  await page.locator('[data-view="settings"]').click();
  await page.locator("#card-motion").selectOption("reduced");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.locator('[data-view="count"]').click();
  release = await hold(page, isMobile, "#active-name", -140, false);
  expect(await pose(page)).toBe(0);
  await release();
  await idle(page, "Alhamdulillah");
  expect((await saved(page)).settings).toEqual({
    theme: "dark",
    sound: false,
    vibration: false,
    cardMotion: "reduced",
  });
});

test("preexisting settings without motion field stay saved and follow system", async ({
  page,
  isMobile,
}) => {
  await createRoutine(page);
  await page.evaluate((key) => {
    const s = JSON.parse(localStorage.getItem(key));
    s.settings = { theme: "dark", sound: false, vibration: true };
    localStorage.setItem(key, JSON.stringify(s));
  }, KEY);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await expect(page.locator("#card-motion-hint")).toContainText(
    "Reduced card motion (system setting)",
  );
  await page
    .getByRole("button", { name: "Card motion settings", exact: true })
    .click();
  await expect(page.locator("#theme")).toHaveValue("dark");
  await expect(page.locator("#sound")).not.toBeChecked();
  await expect(page.locator("#vibration")).toBeChecked();
  await page.locator("#card-motion").selectOption("full");
  await page.locator('[data-view="count"]').click();
  const release = await hold(page, isMobile, "#tap", -140);
  await release();
  await idle(page, "Alhamdulillah");
  expect((await saved(page)).entries.map((e) => e.count)).toEqual([0, 0, 0]);
});
