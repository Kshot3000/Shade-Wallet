import { describe, expect, it } from "vitest";
import { MainnetGatedError } from "../src/errors.js";
import { deriveWalletSeeds } from "../src/derive.js";
import { encodeWalletAddresses } from "../src/address-codec.js";
import { buildPreviewSyncConfig } from "../src/preview-config.js";
import { sendUnshieldedPreview } from "../src/preview-send.js";
import { sendShieldedPreview, estimateShieldedPreviewFee } from "../src/preview-shielded-send.js";
import { estimateUnshieldedPreviewFee } from "../src/preview-send.js";
import { executePreviewConnectorTransaction } from "../src/connector-tx-execute.js";
import { createWallet, unlockWallet } from "../src/session.js";
import { TEST_KDF, TEST_ONLY_MNEMONIC_24, TEST_PASSWORD } from "./helpers.js";

/**
 * GROK-SHADE-39 — mainnet-refusal regression sweep.
 *
 * Every product entry point that can sync, sign, or broadcast must
 * refuse mainnet BEFORE any network or proving work, and the gate
 * must fire before credential checks too (no "unlock first, refuse
 * later"). The Preview entry points take no network parameter at
 * all — they are Preview-only by construction — so their mainnet
 * surface is the destination address, pinned here on the live
 * (non-simulated) functions with a status spy proving no send
 * phase was ever entered. Official BIP39 test vector only; no
 * live network is touched because every refusal precedes it.
 */

const MAINNET_UNSHIELDED =
  "mn_addr19kxg8sxrsty37elmm6yd68tuy7prryjst2r48eapf2fdtd8z4gpqunjqeq";
const ZERO_TYPE =
  "0000000000000000000000000000000000000000000000000000000000000000";

async function mainnetShieldedAddress(): Promise<string> {
  const seeds = await deriveWalletSeeds(TEST_ONLY_MNEMONIC_24);
  return encodeWalletAddresses(seeds, "mainnet").shielded;
}

describe("mainnet refusal — live send entry points refuse before any phase runs", () => {
  it("sendUnshieldedPreview refuses a mainnet destination with no status reported", async () => {
    const statuses: string[] = [];
    await expect(
      sendUnshieldedPreview(TEST_ONLY_MNEMONIC_24, MAINNET_UNSHIELDED, 1_000_000n, {
        onStatus: (s) => statuses.push(s),
      }),
    ).rejects.toThrow(MainnetGatedError);
    expect(statuses).toEqual([]);
  });

  it("sendShieldedPreview refuses a mainnet destination with no status reported", async () => {
    const statuses: string[] = [];
    await expect(
      sendShieldedPreview(TEST_ONLY_MNEMONIC_24, await mainnetShieldedAddress(), 1_000_000n, {
        onStatus: (s) => statuses.push(s),
      }),
    ).rejects.toThrow(MainnetGatedError);
    expect(statuses).toEqual([]);
  });

  it("both live fee estimators refuse a mainnet destination", async () => {
    await expect(
      estimateUnshieldedPreviewFee(TEST_ONLY_MNEMONIC_24, MAINNET_UNSHIELDED, 1_000_000n),
    ).rejects.toThrow(MainnetGatedError);
    await expect(
      estimateShieldedPreviewFee(TEST_ONLY_MNEMONIC_24, await mainnetShieldedAddress(), 1_000_000n),
    ).rejects.toThrow(MainnetGatedError);
  });
});

describe("mainnet refusal — connector executor", () => {
  it("executePreviewConnectorTransaction refuses a mainnet makeTransfer recipient", async () => {
    await expect(
      executePreviewConnectorTransaction(TEST_ONLY_MNEMONIC_24, "makeTransfer", [
        [
          {
            kind: "unshielded",
            type: ZERO_TYPE,
            value: 1_000_000n,
            recipient: MAINNET_UNSHIELDED,
          },
        ],
      ]),
    ).rejects.toThrow(MainnetGatedError);
  });

  it("executePreviewConnectorTransaction refuses a mainnet address inside submitTransaction", async () => {
    await expect(
      executePreviewConnectorTransaction(TEST_ONLY_MNEMONIC_24, "submitTransaction", [
        { to: MAINNET_UNSHIELDED },
      ]),
    ).rejects.toThrow(MainnetGatedError);
  });
});

describe("mainnet refusal — session unlock checks the gate before credentials", () => {
  it("unlock onto mainnet is refused even with the WRONG password (gate precedes decrypt)", async () => {
    const { vault } = await createWallet(TEST_PASSWORD, { testOnlyKdf: TEST_KDF });
    await expect(
      unlockWallet(vault, "definitely-the-wrong-password", { networkId: "mainnet" }),
    ).rejects.toThrow(MainnetGatedError);
  });

  it("unlock onto mainnet is refused before a malformed vault is even parsed", async () => {
    await expect(
      unlockWallet({} as never, TEST_PASSWORD, { networkId: "mainnet" }),
    ).rejects.toThrow(MainnetGatedError);
  });
});

describe("mainnet refusal — Preview sync surface is Preview-only by construction", () => {
  it("buildPreviewSyncConfig always yields the Preview (testnet) config", () => {
    const config = buildPreviewSyncConfig();
    expect(config.networkId).toBe("preview");
    expect(config.kind).toBe("testnet");
    expect(config.endpoints.networkId).toBe("preview");
  });
});
