import {
  DustAddress,
  MidnightBech32m,
  ShieldedAddress,
  ShieldedCoinPublicKey,
  ShieldedEncryptionPublicKey,
  UnshieldedAddress,
  mainnet as MAINNET_ID,
} from "@midnightntwrk/wallet-sdk-address-format";
import {
  DustSecretKey,
  ZswapSecretKeys,
  addressFromKey,
  signatureVerifyingKey,
} from "@midnightntwrk/ledger-v9";
import { type DerivedSeeds } from "./derive.js";
import { NetworkError } from "./errors.js";
import {
  type AddressKind,
  type MidnightNetworkId,
  type ShadeNetworkId,
} from "./networks.js";
import { assertCanEncodeAddress, parseAddressPrefix } from "./addresses.js";

export type WalletAddresses = {
  networkId: MidnightNetworkId;
  unshielded: string;
  shielded: string;
  dust: string;
};

/** Addresses plus shielded public keys, all official Bech32m, for the DApp Connector. */
export type ConnectorAddresses = WalletAddresses & {
  shieldedCoinPublicKey: string;
  shieldedEncryptionPublicKey: string;
};

export type DecodedAddress = {
  encoded: string;
  kind: AddressKind;
  networkId: MidnightNetworkId;
  prefix: string;
};

/** Official codec network id: the unique `mainnet` symbol, or the test/local name. */
export function codecNetworkId(networkId: MidnightNetworkId): typeof MAINNET_ID | MidnightNetworkId {
  return networkId === "mainnet" ? MAINNET_ID : networkId;
}

export function midnightNetworkFromCodec(
  network: string | typeof MAINNET_ID | symbol,
): MidnightNetworkId {
  if (network === MAINNET_ID) return "mainnet";
  if (network === "preview" || network === "preprod" || network === "undeployed") {
    return network;
  }
  throw new NetworkError(`Unknown address network: ${String(network)}.`);
}

function encodeUnshielded(secret: Uint8Array, networkId: MidnightNetworkId): string {
  const ledgerSigningKey = {
    tag: "schnorr" as const,
    value: Buffer.from(secret).toString("hex"),
  };
  const verifyingKey = signatureVerifyingKey(ledgerSigningKey);
  const userAddress = addressFromKey(verifyingKey);
  const encoded = UnshieldedAddress.codec.encode(
    codecNetworkId(networkId),
    new UnshieldedAddress(Buffer.from(userAddress, "hex")),
  );
  return encoded.asString();
}

function encodeShielded(seed: Uint8Array, networkId: MidnightNetworkId): string {
  const keys = ZswapSecretKeys.fromSeed(seed);
  try {
    const address = new ShieldedAddress(
      ShieldedCoinPublicKey.fromHexString(keys.coinPublicKey),
      ShieldedEncryptionPublicKey.fromHexString(keys.encryptionPublicKey),
    );
    return ShieldedAddress.codec.encode(codecNetworkId(networkId), address).asString();
  } finally {
    keys.clear();
  }
}

function encodeShieldedPublicKeys(
  seed: Uint8Array,
  networkId: MidnightNetworkId,
): { coin: string; encryption: string } {
  const keys = ZswapSecretKeys.fromSeed(seed);
  try {
    const coin = ShieldedCoinPublicKey.codec.encode(
      codecNetworkId(networkId),
      ShieldedCoinPublicKey.fromHexString(keys.coinPublicKey),
    );
    const encryption = ShieldedEncryptionPublicKey.codec.encode(
      codecNetworkId(networkId),
      ShieldedEncryptionPublicKey.fromHexString(keys.encryptionPublicKey),
    );
    return { coin: coin.asString(), encryption: encryption.asString() };
  } finally {
    keys.clear();
  }
}

function encodeDust(seed: Uint8Array, networkId: MidnightNetworkId): string {
  const key = DustSecretKey.fromSeed(seed);
  try {
    return DustAddress.codec.encode(codecNetworkId(networkId), new DustAddress(key.publicKey)).asString();
  } finally {
    key.clear();
  }
}

/**
 * Encode the three payment addresses for a set of HD seeds.
 * Offline only — this does not talk to a chain. Mainnet format is
 * produced so the bare `mn_addr` prefix can be tested; it is not a
 * live mainnet action.
 *
 * Unshielded keys use the Schnorr / NightExternal scheme, matching
 * `WalletSeeds` default `Roles.NightExternal`.
 */
export function encodeWalletAddresses(
  seeds: DerivedSeeds,
  networkId: ShadeNetworkId,
): WalletAddresses {
  assertCanEncodeAddress(networkId);
  try {
    return {
      networkId,
      unshielded: encodeUnshielded(seeds.unshielded, networkId),
      shielded: encodeShielded(seeds.shielded, networkId),
      dust: encodeDust(seeds.dust, networkId),
    };
  } catch (err) {
    if (err instanceof NetworkError) throw err;
    throw new NetworkError("Address encoding failed.");
  }
}

/** Payment addresses plus official Bech32m shielded public keys. */
export function encodeConnectorAddresses(
  seeds: DerivedSeeds,
  networkId: ShadeNetworkId,
): ConnectorAddresses {
  const addresses = encodeWalletAddresses(seeds, networkId);
  try {
    const keys = encodeShieldedPublicKeys(seeds.shielded, addresses.networkId);
    return {
      ...addresses,
      shieldedCoinPublicKey: keys.coin,
      shieldedEncryptionPublicKey: keys.encryption,
    };
  } catch (err) {
    if (err instanceof NetworkError) throw err;
    throw new NetworkError("Address encoding failed.");
  }
}

function kindFromType(type: string): AddressKind {
  if (type === "addr") return "unshielded";
  if (type === "shield-addr") return "shielded";
  if (type === "dust") return "dust";
  throw new NetworkError(`Unsupported address type: ${type}.`);
}

/**
 * Parse and checksum-verify a Midnight Bech32m payment address with
 * the official codec. Does not accept `mn_shield-esk` viewing keys.
 */
export function decodeAddress(
  encoded: string,
  options: { expectedNetwork?: MidnightNetworkId; expectedKind?: AddressKind } = {},
): DecodedAddress {
  if (typeof encoded !== "string" || encoded.trim() === "") {
    throw new NetworkError("Address is required.");
  }
  const trimmed = encoded.trim();
  let parsed: MidnightBech32m;
  try {
    parsed = MidnightBech32m.parse(trimmed);
  } catch (err) {
    throw new NetworkError("Address failed Bech32m checksum or format checks.");
  }

  const networkId = midnightNetworkFromCodec(parsed.network);
  const kind = kindFromType(parsed.type);
  const codecId = codecNetworkId(networkId);

  try {
    if (kind === "unshielded") parsed.decode(UnshieldedAddress, codecId);
    else if (kind === "shielded") parsed.decode(ShieldedAddress, codecId);
    else parsed.decode(DustAddress, codecId);
  } catch (err) {
    if (err instanceof NetworkError) throw err;
    throw new NetworkError("Address could not be decoded for that network and type.");
  }

  const prefix = parseAddressPrefix(parsed.asString()).prefix;
  if (options.expectedNetwork && options.expectedNetwork !== networkId) {
    throw new NetworkError(
      `Address is for ${networkId}, not ${options.expectedNetwork}. Networks must not be mixed.`,
    );
  }
  if (options.expectedKind && options.expectedKind !== kind) {
    throw new NetworkError(`Address is ${kind}, expected ${options.expectedKind}.`);
  }
  return { encoded: parsed.asString(), kind, networkId, prefix };
}
