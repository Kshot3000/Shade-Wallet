import { cpSync, mkdirSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const root = dirname(fileURLToPath(import.meta.url));
const dist = resolve(root, "dist");
const src = resolve(root, "src");

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

await esbuild.build({
  absWorkingDir: root,
  entryPoints: [
    resolve(src, "popup/popup.ts"),
    resolve(src, "background.ts"),
    resolve(src, "approve/approve.ts"),
    resolve(src, "connector/content.ts"),
    resolve(src, "connector/inject.ts"),
  ],
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "chrome114",
  outdir: dist,
  entryNames: "[name]",
  assetNames: "[name]",
  loader: { ".wasm": "file" },
  alias: {
    assert: resolve(root, "src/assert-shim.js"),
    buffer: "buffer/",
  },
  define: {
    global: "globalThis",
  },
  logLevel: "info",
  sourcemap: false,
});

cpSync(resolve(src, "popup/popup.html"), resolve(dist, "popup.html"));
cpSync(resolve(src, "popup/popup.css"), resolve(dist, "popup.css"));
cpSync(resolve(src, "ui/shade-tokens.css"), resolve(dist, "shade-tokens.css"));
cpSync(resolve(src, "ui/shade-polish.css"), resolve(dist, "shade-polish.css"));
cpSync(resolve(src, "approve/approve.html"), resolve(dist, "approve.html"));
cpSync(resolve(src, "approve/approve.css"), resolve(dist, "approve.css"));
cpSync(resolve(root, "manifest.json"), resolve(dist, "manifest.json"));
cpSync(resolve(root, "icons"), resolve(dist, "icons"), { recursive: true });

console.log("Shade Wallet extension written to", dist);
console.log("Load unpacked in Chrome / Brave from this folder. Preview (testnet) only.");
