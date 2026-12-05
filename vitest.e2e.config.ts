import { defineConfig } from "vitest/config";

/**
 * Real-browser end-to-end tests: headless Chromium loads the packed
 * (dist) extension. Slow, so NOT part of `npm test`. Run `npm run test:e2e`.
 */
export default defineConfig({
  test: {
    include: ["apps/*/e2e/**/*.e2e.test.ts"],
    environment: "node",
    reporters: ["default"],
    testTimeout: 90_000,
    hookTimeout: 120_000,
    fileParallelism: false,
    bail: 1,
  },
});
