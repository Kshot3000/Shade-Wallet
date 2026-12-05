/**
 * Extension pages load the Midnight ledger WASM (~10 MB per module). Chrome
 * refuses synchronous compile AND synchronous instantiation of modules that
 * large on the main thread, and the ledger packages wire themselves with a
 * circular ESM import (glue -> wasm -> snippets -> glue) that rules out
 * top-level await. So the page entry does the async work first:
 *
 *   1. stream-compile every .wasm,
 *   2. instantiate it with forwarding stubs for its (function-only) imports,
 *   3. park the instance on globalThis,
 *
 * and only then imports the real page script. The build's wasm-esm plugin
 * (build.mjs) turns each `import "./x.wasm"` into a module that re-exports
 * that instance's exports and fills in the real import targets
 * (`slot.late`) once the glue modules have been evaluated.
 */
export interface WasmSlot {
  instance: WebAssembly.Instance;
  /** Real import namespaces, set by the wasm-esm plugin's generated module. */
  late: Record<string, Record<string, (...args: unknown[]) => unknown>>;
}

export async function precompileWasm(): Promise<void> {
  const manifestUrl = new URL("wasm-manifest.json", import.meta.url);
  const files = (await (await fetch(manifestUrl)).json()) as string[];
  const slots: Record<string, WasmSlot> = {};
  await Promise.all(
    files.map(async (file) => {
      const mod = await WebAssembly.compileStreaming(fetch(new URL(file, import.meta.url)));
      const slot = { late: {} } as WasmSlot;
      const imports: Record<string, Record<string, (...args: unknown[]) => unknown>> = {};
      for (const { module, name, kind } of WebAssembly.Module.imports(mod)) {
        if (kind !== "function") throw new Error(`unsupported ledger WASM import kind: ${kind}`);
        (imports[module] ??= {})[name] = (...args: unknown[]) => slot.late[module]![name]!(...args);
      }
      slot.instance = await WebAssembly.instantiate(mod, imports);
      slots[file] = slot;
    }),
  );
  (globalThis as { __shadeWasm?: Record<string, WasmSlot> }).__shadeWasm = slots;
}
