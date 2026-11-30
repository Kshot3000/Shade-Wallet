import { describe, expect, it } from "vitest";
import { TEST_ONLY_MNEMONIC_24 } from "../test/helpers.js";
import { readPreviewChainHead } from "../src/preview-config.js";
import { syncPreviewBalances } from "../src/preview-sync.js";

/**
 * Live Preview (testnet) checks. Not part of default `npm test`.
 * Enable with: SHADE_LIVE_PREVIEW=1 npm run test:preview
 *
 * Uses the public BIP39 24-word test vector only. That wallet is not
 * expected to be funded. This file never signs up for a faucet.
 */
const LIVE = process.env.SHADE_LIVE_PREVIEW === "1";

describe.skipIf(!LIVE)("Preview (testnet) live indexer", () => {
  it("reads the public Preview chain head without an account", async () => {
    const head = await readPreviewChainHead();
    expect(head.networkLabel).toBe("Preview (testnet)");
    expect(head.kind).toBe("testnet");
    expect(head.chain.toLowerCase()).toMatch(/preview/);
    expect(head.height).toBeGreaterThan(0);
    expect(head.hash).toMatch(/^[0-9a-f]{64}$/i);
    // eslint-disable-next-line no-console
    console.log("Preview (testnet) chain head", JSON.stringify(head, null, 2));
  });

  it(
    "runs a read-only WalletFacade sync of the test-vector wallet",
    async () => {
      const balances = await syncPreviewBalances(TEST_ONLY_MNEMONIC_24, {
        timeoutMs: 180_000,
      });
      expect(balances.networkLabel).toBe("Preview (testnet)");
      expect(balances.kind).toBe("testnet");
      expect(balances.source).toBe("preview-indexer");
      expect(typeof balances.dust.amount).toBe("string");
      // eslint-disable-next-line no-console
      console.log("Preview (testnet) test-vector balances", JSON.stringify(balances, null, 2));
    },
    200_000,
  );
});
