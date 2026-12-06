/**
 * Stage the extension UI into apps/desktop/ui for packaging.
 *
 * The desktop shell hosts the SAME popup bundle as the browser
 * extension (see src/main.ts — it loads ../ui/popup.html). The
 * bundle is built by the root `npm run build:extension`; this
 * script copies the fresh build into this package so
 * electron-builder can pack it. Run as part of `npm run build`.
 *
 * The popup detects its host at runtime (host-storage.ts): inside
 * the Electron shell it uses the window.shadeStorage preload bridge
 * instead of chrome.storage, so the same bundle serves both hosts.
 */
import { cpSync, rmSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const source = join(desktopDir, "..", "extension", "dist");
const target = join(desktopDir, "ui");

if (!existsSync(join(source, "popup.html"))) {
  console.error(
    `[stage-ui] missing ${source}/popup.html — run "npm run build:extension" at the repo root first.`,
  );
  process.exit(1);
}

rmSync(target, { recursive: true, force: true });
cpSync(source, target, { recursive: true });
console.log(`[stage-ui] staged extension UI -> ${target}`);