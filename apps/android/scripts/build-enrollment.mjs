import { build } from "esbuild";
import { fileURLToPath } from "node:url";

const resolve = file => fileURLToPath(new URL(file, import.meta.url));
const result = await build({
  absWorkingDir: resolve("../"),
  entryPoints: ["src/enrollment-view.ts"],
  outfile: "www/enrollment.js",
  platform: "browser",
  target: "chrome114",
  format: "esm",
  bundle: true,
  inject: [resolve("../../extension/src/buffer-shim.js")],
  alias: { "@shade-wallet/core": resolve("../src/core-enrollment.ts"), buffer: "buffer/" },
  define: { SHADE_ANDROID_RP_ID: JSON.stringify(process.env.SHADE_ANDROID_RP_ID ?? "") },
  metafile: true,
});
if (Object.keys(result.metafile.inputs).some(input => input.endsWith(".wasm"))) {
  throw new Error("The enrollment shell must not load ledger WASM.");
}
