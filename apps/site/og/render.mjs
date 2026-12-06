#!/usr/bin/env node
/**
 * Render apps/site/og/shade-share-card.html to a 1200×630 PNG under 300 KB.
 *
 * Uses system Chrome (CHROME_PATH or /usr/bin/google-chrome) at deviceScaleFactor 1,
 * injects the local Inter font, then palettizes with Pillow median-cut (256 colors)
 * so the file stays small without visible banding on this art.
 *
 * Usage, from the repository root: node apps/site/og/render.mjs
 *
 * shady.png is a 800×800 copy of design/shady.png (same art, resized for the site).
 */
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const dir = path.dirname(fileURLToPath(import.meta.url));
const htmlPath = path.join(dir, "shade-share-card.html");
const outPath = path.join(dir, "shade-share-card.png");
const shadyPath = path.join(dir, "shady.png");
const fontPath =
  process.env.INTER_FONT ||
  "/usr/share/fonts/truetype/sand-box/google/Inter/Inter-VariableFont_opsz,wght.ttf";

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const candidates = [
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ];
  return candidates.find((file) => existsSync(file)) || "google-chrome";
}

if (!existsSync(htmlPath) || !existsSync(shadyPath)) {
  console.error("missing shade-share-card.html or shady.png");
  process.exit(1);
}

const fontFace = existsSync(fontPath)
  ? `@font-face{font-family:"Inter";src:url("file://${fontPath}") format("truetype");font-weight:100 900;font-style:normal;font-display:block;}`
  : "";

const work = mkdtempSync(path.join(tmpdir(), "shade-og-"));
const stagedHtml = path.join(work, "shade-share-card.html");
copyFileSync(shadyPath, path.join(work, "shady.png"));
writeFileSync(
  stagedHtml,
  readFileSync(htmlPath, "utf8").replace("<style>", `<style>\n    ${fontFace}\n    `),
);

const browser = await chromium.launch({
  executablePath: findChrome(),
  args: ["--disable-gpu", "--hide-scrollbars"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 630 },
    deviceScaleFactor: 1,
  });
  await page.goto(`file://${stagedHtml}`, { waitUntil: "networkidle" });
  await page.waitForFunction(() => {
    const img = document.querySelector("img.shady");
    return Boolean(img && img.complete && img.naturalWidth > 0);
  });
  if (await page.evaluate(() => Boolean(document.fonts))) {
    await page.evaluate(() => document.fonts.ready);
  }
  await page.screenshot({ path: outPath, type: "png", animations: "disabled" });
} finally {
  await browser.close();
  rmSync(work, { recursive: true, force: true });
}

const quantize = spawnSync(
  "python3",
  [
    "-c",
    `
from PIL import Image
from pathlib import Path
path = Path(${JSON.stringify(outPath)})
image = Image.open(path)
if image.size != (1200, 630):
    raise SystemExit(f"expected 1200x630, got {image.size}")
image = image.convert("RGB")
palette = image.quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
palette.save(path, format="PNG", optimize=True, compress_level=9)
print(path.stat().st_size)
`,
  ],
  { encoding: "utf8" },
);
if (quantize.status !== 0) {
  console.error(quantize.stderr || "pillow quantize failed");
  process.exit(quantize.status ?? 1);
}
const bytes = Number(quantize.stdout.trim());
if (!Number.isFinite(bytes) || bytes > 300 * 1024) {
  console.error(`share card is ${bytes} bytes; keep it under 300 KB`);
  process.exit(1);
}
console.log(`wrote ${outPath} (${bytes} bytes)`);
