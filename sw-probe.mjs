// Probe: why doesn't the MV3 service worker register under Playwright?
import { chromium } from "playwright-core";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";

const EXT = process.argv[2] ?? "C:/Users/kyleb_ypppor6/Shade-Wallet/apps/extension/dist";
const userDataDir = mkdtempSync(resolve(tmpdir(), "shade-probe-"));
const context = await chromium.launchPersistentContext(userDataDir, {
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: false,
  args: [
    `--disable-extensions-except=${EXT}`,
    `--load-extension=${EXT}`,
    "--no-sandbox",
    "--enable-logging=stderr",
    "--v=1",
  ],
});
await new Promise((r) => setTimeout(r, 12000));
console.log("serviceWorkers:", JSON.stringify(context.serviceWorkers().map((w) => w.url())));
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
const { targetInfos } = await cdp.send("Target.getTargets");
for (const t of targetInfos) console.log("TARGET", t.type, "|", t.url, "|", t.title ?? "");
// Try to reach the extension page directly to surface any error UI
try {
  const sws = context.serviceWorkers();
  if (sws.length > 0) {
    const sp = await sws[0].page?.() ?? null;
    console.log("sw page:", sp ? "yes" : "no");
  }
} catch (e) { console.log("sw probe err:", e.message); }
await context.close();
console.log("PROBE_DONE");
