import { defineConfig } from "vitest/config";

/** Live Preview (testnet) indexer tests. Not used by default `npm test`. */
export default defineConfig({
  test: {
    include: ["packages/*/test-live/**/*.test.ts"],
    environment: "node",
    reporters: ["default"],
    testTimeout: 200_000,
    hookTimeout: 200_000,
  },
});
