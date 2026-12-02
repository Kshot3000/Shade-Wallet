import { Roles, WalletSeeds } from "@midnightntwrk/wallet-sdk-hd";
import { DerivationError } from "./errors.js";
import { mnemonicToMasterSeed, wipeBytes } from "./mnemonic.js";

export { Roles, WalletSeeds };
export type { WalletSeeds as WalletSeedsValue } from "@midnightntwrk/wallet-sdk-hd";

export type DerivedSeeds = {
  shielded: Uint8Array;
  unshielded: Uint8Array;
  dust: Uint8Array;
  account: number;
  addressIndex: number;
};

export type DeriveOptions = {
  /** BIP44 account. Default 0. */
  account?: number;
  /** Address index. Default 0. */
  addressIndex?: number;
  /**
   * Optional BIP39 passphrase. Never stored in the vault; must be
   * supplied again to get the same seeds.
   */
  passphrase?: string;
};

/**
 * Derive the three Midnight wallet seeds (shielded / unshielded / DUST)
 * from a mnemonic, using `@midnightntwrk/wallet-sdk-hd` 4.0.0.
 *
 * Path: m / 44' / 2400' / account' / role / index
 * Default unshielded role is NightExternal (0), which works on both
 * sides of the ledger 8/9 boundary.
 *
 * The master seed buffer is wiped before this returns. The official
 * HD package also wipes its BIP32 tree. Neither is a guarantee that
 * the bytes have left process memory.
 */
export async function deriveWalletSeeds(
  mnemonic: string,
  options: DeriveOptions = {},
): Promise<DerivedSeeds> {
  const account = options.account ?? 0;
  const addressIndex = options.addressIndex ?? 0;
  if (!Number.isInteger(account) || account < 0) {
    throw new DerivationError("Account index is invalid.");
  }
  if (!Number.isInteger(addressIndex) || addressIndex < 0) {
    throw new DerivationError("Address index is invalid.");
  }

  const masterSeed = await mnemonicToMasterSeed(mnemonic, options.passphrase ?? "");
  try {
    const seeds = WalletSeeds.fromMasterSeed(masterSeed, {
      account,
      addressIndex,
      unshieldedRole: Roles.NightExternal,
    });
    return {
      shielded: seeds.shielded,
      unshielded: seeds.unshielded,
      dust: seeds.dust,
      account,
      addressIndex,
    };
  } catch (err) {
    const message = err instanceof Error ? "Seed derivation failed." : "Seed derivation failed.";
    throw new DerivationError(message);
  } finally {
    wipeBytes(masterSeed);
  }
}

/**
 * The ONLY material a WalletFacade may be started with: the exact role
 * seeds the facade's wallets were built from (the `startWithSeed`
 * factories in `openFacade` and friends).
 *
 * Why this exists (root cause found live on Preview, 2026-12-01):
 * `WalletFacade.start(material)` re-keys every wallet from the
 * material — the dust wallet's secret key is re-derived as
 * `DustSecretKey.fromSeed(material.dust)` — silently overriding
 * whatever seed a factory used. Callers used to pass
 * `WalletSeeds.fromMasterSeed(masterSeed)` with NO derivation options,
 * while the factories used `deriveWalletSeeds(...)` output. The two
 * agree only at the default account / address index, and nothing
 * checked that they agreed at all: a facade could report one dust
 * address (`getAddress()`, from the factory seed) while syncing and
 * generating DUST for a different one (from the start material). That
 * split is how the 2026-11-30 registration designated an address the
 * wallet never watched, stranding its DUST generation.
 *
 * Building the start material from the same `DerivedSeeds` the
 * factories consumed makes the three identities — factory seed,
 * start material, and the addresses Shade derives locally — agree
 * by construction, at any account / address index.
 */
export function facadeStartMaterial(seeds: DerivedSeeds): WalletSeeds {
  return {
    shielded: seeds.shielded,
    unshielded: seeds.unshielded,
    dust: seeds.dust,
  };
}

/** Wipe the three derived seed buffers. */
export function wipeDerivedSeeds(seeds: DerivedSeeds | undefined | null): void {
  if (!seeds) return;
  wipeBytes(seeds.shielded);
  wipeBytes(seeds.unshielded);
  wipeBytes(seeds.dust);
}
