import { copyFileSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const root = dirname(fileURLToPath(import.meta.url));
const dist = resolve(root, "dist");
const src = resolve(root, "src");

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

/**
 * The Midnight ledger packages ship `import * as wasm from "./x.wasm"`
 * (WebAssembly ESM integration). esbuild cannot bundle that: its "file"
 * loader yields a URL string, so `wasm.__wbindgen_start()` crashed the
 * popup at load (found by the real-browser e2e test).
 *
 * This plugin turns each .wasm import into a module that references the
 * copied .wasm next to the bundle and binds it to an instance that
 * src/wasm-boot.ts already compiled and instantiated (no top-level await: the
 * ledger's glue -> wasm -> snippets -> glue import cycle would deadlock
 * esbuild's async module wrapper). Service workers cannot load it, so the
 * service worker / content scripts are built with `forbid` and must not
 * import the ledger (the build fails loudly if they do).
 */
const copiedWasm = new Set();

function wasmEsm({ forbid = false } = {}) {
  return {
    name: "wasm-esm",
    setup(build) {
      build.onResolve({ filter: /\.wasm$/ }, (args) => {
        if (forbid) {
          return {
            errors: [
              {
                text: `${args.path} would put ledger WASM in a bundle that cannot load it (service worker / content script). Import ledger-free @shade-wallet/core subpaths there.`,
              },
            ],
          };
        }
        return { path: resolve(args.resolveDir, args.path), namespace: "wasm-esm" };
      });
      build.onLoad({ filter: /.*/, namespace: "wasm-esm" }, (args) => {
        const bytes = readFileSync(args.path);
        const mod = new WebAssembly.Module(bytes);
        const importModules = [...new Set(WebAssembly.Module.imports(mod).map((i) => i.module))];
        const exportNames = WebAssembly.Module.exports(mod).map((e) => e.name);
        const file = basename(args.path);
        copyFileSync(args.path, resolve(dist, file));
        copiedWasm.add(file);
        const lines = [];
        importModules.forEach((m, i) => lines.push(`import * as imp${i} from ${JSON.stringify(m)};`));
        const importObject = importModules.map((m, i) => `${JSON.stringify(m)}: imp${i}`).join(", ");
        lines.push(`const slot = globalThis.__shadeWasm?.[${JSON.stringify(file)}];`);
        lines.push(`if (!slot) throw new Error("ledger WASM ${file} was not instantiated (wasm-boot)");`);
        lines.push(`slot.late = { ${importObject} };`);
        lines.push("const instance = slot.instance;");
        lines.push("const ex = instance.exports;");
        exportNames.forEach((n, i) => lines.push(`const e${i} = ex[${JSON.stringify(n)}];`));
        lines.push(`export { ${exportNames.map((n, i) => `e${i} as ${JSON.stringify(n)}`).join(", ")} };`);
        return { contents: lines.join("\n"), loader: "js", resolveDir: dirname(args.path) };
      });
    },
  };
}

const common = {
  absWorkingDir: root,
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "chrome114",
  outdir: dist,
  entryNames: "[name]",
  assetNames: "[name]",
  alias: {
    assert: resolve(root, "src/assert-shim.js"),
    buffer: "buffer/",
  },
  define: {
    global: "globalThis",
  },
  logLevel: "info",
  sourcemap: false,
};

// Extension pages: may load the ledger WASM (top-level await allowed).
await esbuild.build({
  ...common,
  inject: [resolve(src, "buffer-shim.js")],
  entryPoints: {
    popup: resolve(src, "popup/boot.ts"),
    approve: resolve(src, "approve/boot.ts"),
  },
  plugins: [wasmEsm()],
});

writeFileSync(resolve(dist, "wasm-manifest.json"), JSON.stringify([...copiedWasm].sort()) + "\n");

// Service worker + content scripts: must stay free of the ledger WASM.
await esbuild.build({
  ...common,
  entryPoints: [
    resolve(src, "background.ts"),
    resolve(src, "connector/content.ts"),
    resolve(src, "connector/inject.ts"),
  ],
  plugins: [wasmEsm({ forbid: true })],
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
