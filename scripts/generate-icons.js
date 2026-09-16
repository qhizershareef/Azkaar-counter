// Reproducible, locally rendered app artwork (not a screenshot of the app).
import { chromium } from "@playwright/test";
import { readFile } from "node:fs/promises";
const svg = await readFile(
  new URL("../public/icons/mark.svg", import.meta.url),
  "utf8",
);
const browser = await chromium.launch();
for (const size of [192, 512]) {
  const page = await browser.newPage({
    viewport: { width: size, height: size },
    deviceScaleFactor: 1,
  });
  await page.setContent(
    `<style>body{margin:0;background:#173f35}svg{display:block;width:100%;height:100%}</style>${svg}`,
  );
  await page.screenshot({ path: `public/icons/icon-${size}.png` });
  await page.close();
}
await browser.close();
