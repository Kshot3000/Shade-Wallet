import { NetworkError } from "./errors.js";
import {
  type AddressKind,
  type MidnightNetworkId,
  type ShadeNetworkId,
  getNetwork,
} from "./networks.js";

export type ParsedAddressPrefix = {
  kind: AddressKind | "shielded-viewing-key";
  networkId: MidnightNetworkId;
  prefix: string;
};

const KIND_BY_TYPE: Record<string, ParsedAddressPrefix["kind"]> = {
  addr: "unshielded",
  "shield-addr": "shielded",
  dust: "dust",
  "shield-esk": "shielded-viewing-key",
};

const TYPE_BY_KIND: Record<AddressKind, string> = {
  unshielded: "addr",
  shielded: "shield-addr",
  dust: "dust",
};

/**
 * Official Bech32m HRP for a Midnight address kind on a network.
 * Mainnet uses the bare prefix (`mn_addr`); every other network
 * appends its id (`mn_addr_preview`).
 */
export function addressPrefix(networkId: MidnightNetworkId, kind: AddressKind): string {
  const network = getNetwork(networkId);
  if (!network.prefixes) {
    throw new NetworkError(`No address prefixes are defined for ${networkId}.`);
  }
  return network.prefixes[kind];
}

/**
 * Read the kind and network from a Bech32m-looking Midnight address
 * by its human-readable prefix only. This does **not** check the
 * checksum or payload length — that needs
 * `@midnightntwrk/wallet-sdk-address-format` in a follow-up.
 */
export function parseAddressPrefix(address: string): ParsedAddressPrefix {
  if (typeof address !== "string") {
    throw new NetworkError("Address is required.");
  }
  const trimmed = address.trim();
  // mn_<type>[_<network>]1<data>
  const match = /^mn_(addr|shield-addr|dust|shield-esk)(?:_([a-z0-9-]+))?1[0-9a-z]+$/.exec(
    trimmed,
  );
  if (!match) {
    throw new NetworkError("Not a Midnight Bech32m address prefix.");
  }
  const type = match[1]!;
  const networkSegment = match[2];
  const kind = KIND_BY_TYPE[type];
  if (!kind) {
    throw new NetworkError("Not a Midnight Bech32m address prefix.");
  }
  const networkId: MidnightNetworkId = networkSegment
    ? (networkSegment as MidnightNetworkId)
    : "mainnet";
  if (
    networkId !== "mainnet" &&
    networkId !== "preview" &&
    networkId !== "preprod" &&
    networkId !== "undeployed"
  ) {
    throw new NetworkError(`Unknown address network segment: ${networkSegment}.`);
  }
  const prefix = networkSegment ? `mn_${type}_${networkSegment}` : `mn_${type}`;
  return { kind, networkId, prefix };
}

export function assertAddressMatchesNetwork(
  address: string,
  networkId: MidnightNetworkId,
  kind?: AddressKind,
): ParsedAddressPrefix {
  const parsed = parseAddressPrefix(address);
  if (parsed.networkId !== networkId) {
    throw new NetworkError(
      `Address is for ${parsed.networkId}, not ${networkId}. Networks must not be mixed.`,
    );
  }
  if (kind && parsed.kind !== kind) {
    throw new NetworkError(`Address is ${parsed.kind}, expected ${kind}.`);
  }
  return parsed;
}

/**
 * Simulated mode has no chain and therefore no real address.
 * Callers should not invent a Midnight-looking address for it.
 */
export function assertCanEncodeAddress(networkId: ShadeNetworkId): asserts networkId is MidnightNetworkId {
  if (networkId === "simulated") {
    throw new NetworkError(
      "Simulated (simulated) has no Midnight addresses — it is offline and is not a chain.",
    );
  }
}

export function typeNameForKind(kind: AddressKind): string {
  return TYPE_BY_KIND[kind];
}
