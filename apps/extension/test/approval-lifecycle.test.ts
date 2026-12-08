import { describe, expect, it } from "vitest";
import {
  ErrorCodes,
  createAPIError,
  defaultSimulatedConnectorProver,
  deriveWalletSeeds,
  encodeConnectorAddresses,
  mnemonicToMasterSeed,
  serializeAPIError,
  type ConnectorAddresses,
} from "@shade-wallet/core";
import { ConnectorHost } from "../src/connector/host.js";
import { MemoryWalletStore } from "../src/storage.js";
import { TEST_ONLY_MNEMONIC_24, TEST_PASSWORD } from "./helpers.js";

/**
 * GROK-SHADE-42 — stored-approval + proving-grant lifecycle tests.
 *
 * Pins the lifecycle of the two connector trust records:
 *
 * 1. The persisted connected-sites record (what the service worker
 *    stores via `writeApprovals(host.listApprovals())`) carries
 *    exactly the public fields — origin, network id / label, the
 *    public connector addresses, and the approval timestamp — and
 *    no secret material from the test wallet (official BIP39 test
 *    vector only).
 * 2. Proving grants are memory-only: rehydrating approvals through
 *    `loadApprovals` (the service-worker restart path) clears any
 *    existing grant, so proving refuses until a fresh
 *    `getProvingProvider` approval is granted in the new session.
 * 3. Revoke is complete: after `revoke(origin)`, reads, transaction
 *    requests, and proving for that origin all refuse as
 *    disconnected, and the origin's proving grant is gone.
 *
 * Simulated prover only; no live network. Any secret material in a
 * persisted approval, or a grant surviving rehydration, would be a
 * red alert — these tests failing is exactly that signal.
 */

const ORIGIN_A = "https://dapp-a.example";
const ORIGIN_B = "https://dapp-b.example";
const FIXED_NOW = 1_765_000_000_000;

const hex = (bytes: Uint8Array): string => Buffer.from(bytes).toString("hex");
const b64 = (bytes: Uint8Array): string => Buffer.from(bytes).toString("base64");

function stringify(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) => (typeof v === "bigint" ? `bigint:${v.toString()}` : v)) ?? "";
}

async function secretStrings(): Promise<string[]> {
  const seeds = await deriveWalletSeeds(TEST_ONLY_MNEMONIC_24);
  const masterSeed = await mnemonicToMasterSeed(TEST_ONLY_MNEMONIC_24, "");
  const words = TEST_ONLY_MNEMONIC_24.split(" ");
  const wordWindows: string[] = [];
  for (let i = 0; i + 3 <= words.length; i += 1) wordWindows.push(words.slice(i, i + 3).join(" "));
  return [
    TEST_PASSWORD,
    TEST_ONLY_MNEMONIC_24,
    ...wordWindows,
    hex(masterSeed),
    b64(masterSeed),
    hex(seeds.shielded),
    b64(seeds.shielded),
    hex(seeds.unshielded),
    b64(seeds.unshielded),
    hex(seeds.dust),
    b64(seeds.dust),
  ];
}

function makeHost(): ConnectorHost {
  let n = 0;
  return new ConnectorHost({
    id: () => `life-${n++}`,
    now: () => FIXED_NOW,
    prover: defaultSimulatedConnectorProver(),
  });
}

async function testAddresses(): Promise<ConnectorAddresses> {
  const seeds = await deriveWalletSeeds(TEST_ONLY_MNEMONIC_24);
  return encodeConnectorAddresses(seeds, "preview");
}

async function connectAndApprove(
  host: ConnectorHost,
  origin: string,
  addresses: ConnectorAddresses,
): Promise<void> {
  const connect = host.requestConnect(origin, "preview");
  expect(connect.request).not.toBeNull();
  host.approve(connect.request!.requestId, addresses);
  const decision = await connect.decision;
  expect(decision.ok).toBe(true);
}

async function grantProving(host: ConnectorHost, origin: string): Promise<void> {
  const grant = host.requestTransaction(origin, "getProvingProvider");
  expect(grant.request).not.toBeNull();
  host.completeTransaction(grant.request!.requestId, {
    ok: true,
    result: { kind: "simulated", granted: true, networkId: "preview" },
  });
  const decision = await grant.decision;
  expect(decision.ok).toBe(true);
  expect(host.hasProvingGrant(origin)).toBe(true);
}

describe("stored approvals carry only public fields (GROK-SHADE-42)", () => {
  it("the persisted record has exactly the public keys and no secret material", async () => {
    const secrets = await secretStrings();
    const addresses = await testAddresses();
    const host = makeHost();
    await connectAndApprove(host, ORIGIN_A, addresses);

    // The service-worker persistence path: listApprovals out,
    // through the store, and back — the record that actually sits
    // in chrome.storage under APPROVALS_KEY.
    const store = new MemoryWalletStore();
    await store.writeApprovals(host.listApprovals());
    const persisted = await store.readApprovals();

    expect(persisted).toHaveLength(1);
    const record = persisted[0]!;
    expect(Object.keys(record).sort()).toEqual(
      ["addresses", "approvedAt", "networkId", "networkLabel", "origin"].sort(),
    );
    expect(Object.keys(record.addresses).sort()).toEqual(
      ["dust", "networkId", "shielded", "shieldedCoinPublicKey", "shieldedEncryptionPublicKey", "unshielded"].sort(),
    );
    expect(record.origin).toBe(ORIGIN_A);
    expect(record.networkId).toBe("preview");
    expect(record.networkLabel).toBe("Preview (testnet)");
    expect(record.approvedAt).toBe(new Date(FIXED_NOW).toISOString());
    expect(record.addresses).toEqual(addresses);

    const text = stringify(persisted);
    // Sanity: the scan is not vacuous — the public address IS stored.
    expect(text).toContain(addresses.unshielded);
    for (const secret of secrets) {
      expect(text.includes(secret), "persisted approval leaked secret material").toBe(false);
    }
  });
});

describe("proving grants are memory-only (GROK-SHADE-42)", () => {
  it("a grant does not survive loadApprovals rehydration (service-worker restart)", async () => {
    const addresses = await testAddresses();
    const host = makeHost();
    await connectAndApprove(host, ORIGIN_A, addresses);
    await grantProving(host, ORIGIN_A);
    const before = await host.dispatchProve(ORIGIN_A, "checkCircuit", ["aabbcc", "circuit-a"]);
    expect(before.ok).toBe(true);

    // Restart: a fresh host rehydrates only the persisted approvals.
    const store = new MemoryWalletStore();
    await store.writeApprovals(host.listApprovals());
    const restarted = makeHost();
    restarted.loadApprovals(await store.readApprovals());

    // The connection itself is restored…
    expect(restarted.approvalFor(ORIGIN_A)).not.toBeNull();
    const status = restarted.dispatchRpc(ORIGIN_A, "getConnectionStatus");
    expect(status).toEqual({ ok: true, result: { status: "connected", networkId: "preview" } });
    // …but the proving grant is gone, and proving refuses until a
    // fresh getProvingProvider approval in the new session.
    expect(restarted.hasProvingGrant(ORIGIN_A)).toBe(false);
    const prove = await restarted.dispatchProve(ORIGIN_A, "checkCircuit", ["aabbcc", "circuit-a"]);
    expect(prove.ok).toBe(false);
    if (!prove.ok) {
      expect(prove.error.message).toContain("approved as a proving provider");
    }

    // A fresh grant in the new session restores proving.
    await grantProving(restarted, ORIGIN_A);
    const after = await restarted.dispatchProve(ORIGIN_A, "checkCircuit", ["aabbcc", "circuit-a"]);
    expect(after.ok).toBe(true);
  });

  it("loadApprovals on the live host clears an existing grant too", async () => {
    const addresses = await testAddresses();
    const host = makeHost();
    await connectAndApprove(host, ORIGIN_A, addresses);
    await grantProving(host, ORIGIN_A);

    host.loadApprovals(host.listApprovals());

    expect(host.approvalFor(ORIGIN_A)).not.toBeNull();
    expect(host.hasProvingGrant(ORIGIN_A)).toBe(false);
    const prove = await host.dispatchProve(ORIGIN_A, "proveCircuit", ["aabbcc", "circuit-a"]);
    expect(prove.ok).toBe(false);
    if (!prove.ok) {
      expect(prove.error.message).toContain("approved as a proving provider");
    }
  });

  it("a rejected or failed getProvingProvider completion grants nothing", async () => {
    const addresses = await testAddresses();
    const host = makeHost();
    await connectAndApprove(host, ORIGIN_A, addresses);

    const rejected = host.requestTransaction(ORIGIN_A, "getProvingProvider");
    host.reject(rejected.request!.requestId);
    const rejectedDecision = await rejected.decision;
    expect(rejectedDecision.ok).toBe(false);
    expect(host.hasProvingGrant(ORIGIN_A)).toBe(false);

    const failed = host.requestTransaction(ORIGIN_A, "getProvingProvider");
    host.completeTransaction(failed.request!.requestId, {
      ok: false,
      error: serializeAPIError(createAPIError(ErrorCodes.Rejected, "test-only failure")),
    });
    const failedDecision = await failed.decision;
    expect(failedDecision.ok).toBe(false);
    expect(host.hasProvingGrant(ORIGIN_A)).toBe(false);

    const prove = await host.dispatchProve(ORIGIN_A, "checkCircuit", ["aabbcc", "circuit-a"]);
    expect(prove.ok).toBe(false);
  });

  it("a grant is per-origin: a second connected origin has no grant", async () => {
    const addresses = await testAddresses();
    const host = makeHost();
    await connectAndApprove(host, ORIGIN_A, addresses);
    await connectAndApprove(host, ORIGIN_B, addresses);
    await grantProving(host, ORIGIN_A);

    const proveB = await host.dispatchProve(ORIGIN_B, "checkCircuit", ["aabbcc", "circuit-a"]);
    expect(proveB.ok).toBe(false);
    if (!proveB.ok) {
      expect(proveB.error.message).toContain("approved as a proving provider");
    }
    const proveA = await host.dispatchProve(ORIGIN_A, "checkCircuit", ["aabbcc", "circuit-a"]);
    expect(proveA.ok).toBe(true);
  });
});

describe("revoke is complete (GROK-SHADE-42)", () => {
  it("after revoke, reads, transaction requests, and proving all refuse as disconnected", async () => {
    const addresses = await testAddresses();
    const host = makeHost();
    await connectAndApprove(host, ORIGIN_A, addresses);
    await connectAndApprove(host, ORIGIN_B, addresses);
    await grantProving(host, ORIGIN_A);

    expect(host.revoke(ORIGIN_A)).toBe(true);
    expect(host.approvalFor(ORIGIN_A)).toBeNull();
    expect(host.listApprovals().map((a) => a.origin)).toEqual([ORIGIN_B]);
    expect(host.hasProvingGrant(ORIGIN_A)).toBe(false);

    const status = host.dispatchRpc(ORIGIN_A, "getConnectionStatus");
    expect(status).toEqual({ ok: true, result: { status: "disconnected" } });

    const read = host.dispatchRpc(ORIGIN_A, "getUnshieldedAddress");
    expect(read.ok).toBe(false);
    if (!read.ok) {
      expect(read.error.message).toContain("not connected");
    }

    const tx = host.requestTransaction(ORIGIN_A, "submitTransaction", ["00"]);
    expect(tx.request).toBeNull();
    const txDecision = await tx.decision;
    expect(txDecision.ok).toBe(false);
    if (!txDecision.ok) {
      expect(txDecision.error.message).toContain("not connected");
    }

    const prove = await host.dispatchProve(ORIGIN_A, "checkCircuit", ["aabbcc", "circuit-a"]);
    expect(prove.ok).toBe(false);
    if (!prove.ok) {
      expect(prove.error.message).toContain("not connected");
    }

    // Revoking again is a no-op, and the other origin is untouched.
    expect(host.revoke(ORIGIN_A)).toBe(false);
    const statusB = host.dispatchRpc(ORIGIN_B, "getConnectionStatus");
    expect(statusB).toEqual({ ok: true, result: { status: "connected", networkId: "preview" } });
    const readB = host.dispatchRpc(ORIGIN_B, "getUnshieldedAddress");
    expect(readB.ok).toBe(true);
  });

  it("revoking an origin that never connected changes nothing", async () => {
    const addresses = await testAddresses();
    const host = makeHost();
    await connectAndApprove(host, ORIGIN_A, addresses);

    expect(host.revoke("https://never-connected.example")).toBe(false);
    expect(host.listApprovals().map((a) => a.origin)).toEqual([ORIGIN_A]);
    const read = host.dispatchRpc(ORIGIN_A, "getUnshieldedAddress");
    expect(read.ok).toBe(true);
  });
});
