import { DustSecretKey } from "@midnightntwrk/ledger-v9";
import { ZswapSecretKeys } from "@midnightntwrk/ledger-v9";
import { WalletSeeds } from "@midnightntwrk/wallet-sdk-hd";
import { createKeystore } from "@midnightntwrk/wallet-sdk-unshielded-wallet";
import { describe, expect, it } from "vitest";
import { encodeWalletAddresses } from "../src/address-codec.js";
import { deriveWalletSeeds, wipeDerivedSeeds } from "../src/derive.js";
import { mnemonicToMasterSeed, wipeBytes } from "../src/mnemonic.js";
import { buildPreviewSyncConfig } from "../src/preview-config.js";
import { openFacade } from "../src/preview-send.js";

// Live regression test (Preview testnet only; runs solely with
// SHADE_LIVE_PREVIEW=1): the facade's operative DUST and shielded
// identities must be the wallet's own seed-derived ones — the same
// addresses Shade derives locally and displays.
//
// This pins the 2026-12-01 defect: a facade whose shielded/dust wallets
// were built with `startEmpty` reported a fixed, seed-independent dust
// address (identical for every mnemonic) and placeholder shielded keys
// even after `facade.start(seeds)`. DUST generation registered for the
// wallet accrued to that placeholder address, which the wallet never
// watched, so spendable DUST stayed at zero and no send could proceed.
const LIVE = process.env.SHADE_LIVE_PREVIEW === "1";

// Fixed 24-word test mnemonic (the public BIP39 test vector). Testnet
// only; never a real wallet.
const TEST_MNEMONIC = `${"abandon ".repeat(23)}art`;

const hex = (value: unknown): string =>
  typeof value === "string" ? value : Buffer.from(value as Uint8Array).toString("hex");

describe.skipIf(!LIVE)("facade operative addresses (live Preview)", () => {
  it(
    "dust and shielded identities match the locally derived wallet",
    async () => {
      const masterSeed = await mnemonicToMasterSeed(TEST_MNEMONIC, "");
      const roleSeeds = await deriveWalletSeeds(TEST_MNEMONIC, { passphrase: "" });
      try {
        const local = encodeWalletAddresses(roleSeeds, "preview");
        const seeds = WalletSeeds.fromMasterSeed(masterSeed);
        const expectedDustPublicKey = DustSecretKey.fromSeed(seeds.dust).publicKey;
        const expectedShielded = ZswapSecretKeys.fromSeed(seeds.shielded);

        const keystore = createKeystore({ kind: "schnorr", secret: roleSeeds.unshielded }, "preview");
        const facade = await openFacade(buildPreviewSyncConfig({}), keystore, roleSeeds);
        try {
          await facade.start(seeds);

          const dustAddress = (await facade.dust.getAddress()) as unknown as { data: bigint };
          expect(dustAddress.data).toBe(expectedDustPublicKey);
          expect(local.dust.length).toBeGreaterThan(0);

          const shieldedAddress = (await facade.shielded.getAddress()) as unknown as {
            coinPublicKey: { data: unknown };
            encryptionPublicKey: { data: unknown };
          };
          expect(hex(shieldedAddress.coinPublicKey.data)).toBe(hex(expectedShielded.coinPublicKey));
          expect(hex(shieldedAddress.encryptionPublicKey.data)).toBe(
            hex(expectedShielded.encryptionPublicKey),
          );
          expect(local.shielded.length).toBeGreaterThan(0);
        } finally {
          await facade.stop();
        }
      } finally {
        wipeBytes(masterSeed);
        wipeDerivedSeeds(roleSeeds);
      }
    },
    180_000,
  );
});
