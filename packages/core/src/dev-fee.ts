/**
 * Shade Wallet dev fee — Kyle's decision, 2026-12-01.
 *
 * Every transaction made through Shade Wallet carries a flat dev fee
 * of **0.01 NIGHT**, paid to the designated Shade fee address below.
 * The address is Kyle's own, supplied by him character-for-character;
 * it is a **mainnet shielded** address (verified by decoding it with
 * the official address codec — it decodes on mainnet and is rejected
 * on preview/testnet).
 *
 * Rules that follow from that:
 * - The fee is charged in NIGHT (the Midnight token), never in DUST —
 *   DUST is a non-transferable network resource, not revenue.
 * - Collection applies only where the fee address lives: **mainnet**.
 *   Preview (testnet) transactions never carry the fee — a testnet
 *   transaction cannot pay a mainnet address, and testnet tokens are
 *   not revenue. `devFeeForNetwork` is the single gate every fee
 *   collection path must go through.
 * - The fee is **disclosed before signing**, as its own line in the
 *   send / approval flow (`devFeeDisclosureLine`), in line with the
 *   Phase 6 disclosure rule in docs/PLAN.md.
 * - The amount and the address change only on Kyle's direction
 *   (pricing is a Kyle-only gate). The unit test pins both
 *   character-for-character.
 */

import { NIGHT_SUBUNITS_PER_UNIT } from "./balances.js";
import type { ShadeNetworkId } from "./networks.js";

/** Flat dev fee per transaction: 0.01 NIGHT, in subunits (10,000). */
export const SHADE_DEV_FEE_SUBUNITS = NIGHT_SUBUNITS_PER_UNIT / 100n;

/** The designated Shade dev-fee address (mainnet, shielded). Kyle, 2026-12-01. */
export const SHADE_DEV_FEE_ADDRESS =
  "mn_shield-addr1k5vrk8kh4cj9l6cetlumrjy3w0l9p5tt9mux4mnn2pxn6ck70hlrxasc88v202l8w0c4ne5r03du7s4pxawd6r54a2sw0rgnq253lgsdksa2q";

export type ShadeDevFee = {
  /** Fee amount in NIGHT subunits. */
  amountSubunits: bigint;
  /** Receiving address (shielded). */
  address: string;
  /** Network the fee is collected on. */
  networkId: "mainnet";
};

/**
 * The dev fee that applies to a transaction on the given network, or
 * `undefined` when no fee is collected there. Only mainnet collects:
 * the designated address is a mainnet address, and testnet tokens are
 * not revenue.
 */
export function devFeeForNetwork(networkId: ShadeNetworkId): ShadeDevFee | undefined {
  if (networkId !== "mainnet") return undefined;
  return {
    amountSubunits: SHADE_DEV_FEE_SUBUNITS,
    address: SHADE_DEV_FEE_ADDRESS,
    networkId: "mainnet",
  };
}

/** The disclosure line shown before signing wherever the fee is collected. */
export function devFeeDisclosureLine(networkId: ShadeNetworkId): string | undefined {
  const fee = devFeeForNetwork(networkId);
  if (!fee) return undefined;
  return `Shade dev fee: 0.01 NIGHT to the Shade fee address`;
}
