import { precompileWasm } from "../wasm-boot.js";

await precompileWasm();
await import("./approve.js");
