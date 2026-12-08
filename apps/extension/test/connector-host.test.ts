import { describe, expect, it } from "vitest";
import {
  ErrorCodes,
  encodeConnectorAddresses,
  deriveWalletSeeds,
  defaultSimulatedConnectorProver,
} from "@shade-wallet/core";
import { ConnectorHost } from "../src/connector/host.js";
import { TEST_ONLY_MNEMONIC_24 } from "./helpers.js";

async function testAddresses() {
  const seeds = await deriveWalletSeeds(TEST_ONLY_MNEMONIC_24);
  return encodeConnectorAddresses(seeds, "preview");
}

describe("DApp Connector approval host", () => {
  it("refuses connect('mainnet') immediately and does not open a pending request", async () => {
    const host = new ConnectorHost({ id: () => "req-1" });
    const { request, decision } = host.requestConnect("https://dapp.example", "mainnet");
    expect(request).toBeNull();
    expect(host.pendingRequest("req-1")).toBeNull();
    const result = await decision;
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("expected refusal");
    expect(result.error.type).toBe("DAppConnectorAPIError");
    expect(result.error.code).toBe(ErrorCodes.InvalidRequest);
    expect(result.error.reason).toMatch(/mainnet/i);
  });

  it("opens a Preview (testnet) approval and grants a connected snapshot on approve", async () => {
    const addresses = await testAddresses();
    const host = new ConnectorHost({ id: () => "req-2" });
    const { request, decision } = host.requestConnect("https://dapp.example", "preview");
    expect(request?.networkId).toBe("preview");
    expect(request?.networkLabel).toBe("Preview (testnet)");
    expect(request?.origin).toBe("https://dapp.example");
    const connection = host.approve("req-2", addresses);
    const result = await decision;
    expect(result.ok).toBe(true);
    expect(connection.origin).toBe("https://dapp.example");
    expect(connection.addresses.unshielded.startsWith("mn_addr_preview1")).toBe(true);
    expect(host.dispatchRpc("https://dapp.example", "getConnectionStatus")).toEqual({
      ok: true,
      result: { status: "connected", networkId: "preview" },
    });
    expect(host.dispatchRpc("https://dapp.example", "getUnshieldedAddress")).toEqual({
      ok: true,
      result: { unshieldedAddress: addresses.unshielded },
    });
    const shielded = host.dispatchRpc("https://dapp.example", "getShieldedAddresses");
    expect(shielded.ok).toBe(true);
    if (shielded.ok) {
      const value = shielded.result as { shieldedAddress: string };
      expect(value.shieldedAddress).toBe(addresses.shielded);
    }
    const config = host.dispatchRpc("https://dapp.example", "getConfiguration");
    expect(config.ok).toBe(true);
    if (config.ok) {
      const value = config.result as { networkId: string; indexerUri: string };
      expect(value.networkId).toBe("preview");
      expect(value.indexerUri).toContain("indexer.preview.midnight.network");
    }
  });

  it("records a rejection when the user declines, and a close as Rejected", async () => {
    const host = new ConnectorHost({ id: () => "req-3" });
    const first = host.requestConnect("https://dapp.example", "preview");
    host.reject("req-3");
    const declined = await first.decision;
    expect(declined.ok).toBe(false);
    if (!declined.ok) expect(declined.error.code).toBe(ErrorCodes.Rejected);

    const host2 = new ConnectorHost({ id: () => "req-4" });
    const second = host2.requestConnect("https://dapp.example", "preview");
    host2.cancel("req-4");
    const closed = await second.decision;
    expect(closed.ok).toBe(false);
    if (!closed.ok) expect(closed.error.code).toBe(ErrorCodes.Rejected);
  });

  it("still serves reads, refuses unsupported sign methods, and disconnects after revoke", async () => {
    const addresses = await testAddresses();
    const host = new ConnectorHost({
      id: () => "req-5",
      balances: () => ({
        networkId: "preview",
        networkLabel: "Preview (testnet)",
        kind: "testnet",
        source: "preview-indexer",
        synced: true,
        asOf: "2026-11-30T10:22:00.000Z",
        unshielded: {
          tokens: [
            {
              tokenType: "0000000000000000000000000000000000000000000000000000000000000000",
              amount: "5000",
              isNight: true,
            },
          ],
        },
        shielded: { tokens: [] },
        dust: { amount: "1", coinCount: 0, registration: "no-night", registeredNightCount: 0, unregisteredNightCount: 0, generation: null },
        progress: { unshielded: null, shielded: null, dust: null },
        activity: [],
      }),
    });
    const pending = host.requestConnect("https://dapp.example", "preview");
    host.approve("req-5", addresses);
    await pending.decision;
    const unshielded = host.dispatchRpc("https://dapp.example", "getUnshieldedBalances");
    expect(unshielded.ok).toBe(true);
    if (unshielded.ok) {
      expect(
        (unshielded.result as Record<string, bigint>)[
          "0000000000000000000000000000000000000000000000000000000000000000"
        ],
      ).toBe(5000n);
    }
    const sign = host.dispatchRpc("https://dapp.example", "signData", ["00", { encoding: "hex", keyType: "unshielded" }]);
    expect(sign.ok).toBe(false);
    if (!sign.ok) {
      expect(sign.error.code).toBe(ErrorCodes.InvalidRequest);
      expect(sign.error.reason).toMatch(/approval screen/i);
    }
    const intent = host.dispatchRpc("https://dapp.example", "makeIntent", []);
    expect(intent.ok).toBe(false);
    if (!intent.ok) {
      expect(intent.error.reason).toMatch(/does not support makeIntent/i);
    }
    const submitDirect = host.dispatchRpc("https://dapp.example", "submitTransaction", ["tx"]);
    expect(submitDirect.ok).toBe(false);
    if (!submitDirect.ok) {
      expect(submitDirect.error.reason).toMatch(/approval screen/i);
    }
    expect(host.revoke("https://dapp.example")).toBe(true);
    const after = host.dispatchRpc("https://dapp.example", "getUnshieldedAddress");
    expect(after.ok).toBe(false);
    if (!after.ok) expect(after.error.code).toBe(ErrorCodes.Disconnected);
    expect(host.dispatchRpc("https://dapp.example", "getConnectionStatus")).toEqual({
      ok: true,
      result: { status: "disconnected" },
    });
  });
  it("opens a per-origin Preview transaction approval with a clear summary", async () => {
    const addresses = await testAddresses();
    const host = new ConnectorHost({ id: () => "tx-1" });
    const connect = host.requestConnect("https://dapp.example", "preview");
    host.approve("tx-1", addresses);
    await connect.decision;

    const wire = JSON.stringify({
      wireFormat: 1,
      protocolVersion: "2001100",
      stage: "Unproven",
      transaction: "aabbccdd",
      to: "mn_addr_preview16hw3laqds8ew9vplwfk7rxm3ge3kel953e2vdy95lf50ucakaqjqq773td",
    });
    const ids = ["tx-1", "tx-2"];
    let n = 0;
    const txHost = new ConnectorHost({
      id: () => ids[n++] ?? `tx-${n}`,
      approvals: host.listApprovals(),
    });
    const pending = txHost.requestTransaction("https://dapp.example", "balanceUnsealedTransaction", [
      wire,
      { payFees: true },
    ]);
    expect(pending.request?.kind).toBe("transaction");
    expect(pending.request?.networkId).toBe("preview");
    expect(pending.request?.summary.methodLabel).toMatch(/balance unsealed/i);
    expect(pending.request?.summary.recipient).toMatch(/^mn_addr_preview1/);
    expect(pending.request?.summary.payFees).toBe(true);
    expect(pending.request?.summary.fee).toMatch(/DUST/i);
    expect(pending.request?.summary.action).toMatch(/:6301/);
    expect(txHost.pendingRequest("tx-1")?.kind).toBe("transaction");
    txHost.completeTransaction("tx-1", { ok: true, result: { kind: "simulated", stage: "Finalized" } });
    const result = await pending.decision;
    expect(result).toEqual({ ok: true, result: { kind: "simulated", stage: "Finalized" } });
    expect(txHost.pendingRequest("tx-2")).toBeNull();
  });

  it("refuses mainnet destinations and disconnected origins without opening a transaction screen", async () => {
    const addresses = await testAddresses();
    const host = new ConnectorHost({ id: () => "req-main" });
    const connect = host.requestConnect("https://dapp.example", "preview");
    host.approve("req-main", addresses);
    await connect.decision;

    const mainnet = host.requestTransaction("https://dapp.example", "submitTransaction", [
      { to: "mn_addr1qtestmainnetaddress0000000000000000000000000000000000000000000000" },
    ]);
    expect(mainnet.request).toBeNull();
    const refused = await mainnet.decision;
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.error.code).toBe(ErrorCodes.InvalidRequest);
      expect(refused.error.reason).toMatch(/mainnet/i);
    }

    const stranger = host.requestTransaction("https://other.example", "submitTransaction", ["00"]);
    expect(stranger.request).toBeNull();
    const disconnected = await stranger.decision;
    expect(disconnected.ok).toBe(false);
    if (!disconnected.ok) expect(disconnected.error.code).toBe(ErrorCodes.Disconnected);
  });

  it("refuses connect for unknown and other non-Preview networks with no approval screen", async () => {
    for (const networkId of ["preprod", "undeployed", "not-a-network", ""]) {
      const host = new ConnectorHost({ id: () => "req-net" });
      const { request, decision } = host.requestConnect("https://dapp.example", networkId);
      expect(request).toBeNull();
      expect(host.pendingRequest("req-net")).toBeNull();
      const result = await decision;
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.code).toBe(ErrorCodes.InvalidRequest);
    }
  });

  it("refuses connect from a missing, opaque, or file:// origin with no approval screen", async () => {
    for (const origin of ["", "null", "file://"]) {
      const host = new ConnectorHost({ id: () => "req-origin" });
      const { request, decision } = host.requestConnect(origin, "preview");
      expect(request).toBeNull();
      expect(host.pendingRequest("req-origin")).toBeNull();
      const result = await decision;
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe(ErrorCodes.InvalidRequest);
        expect(result.error.reason).toMatch(/origin/i);
      }
    }
  });

  it("refuses a transaction request from an origin whose connection was revoked", async () => {
    const addresses = await testAddresses();
    const host = new ConnectorHost({ id: () => "req-revoke" });
    const connect = host.requestConnect("https://dapp.example", "preview");
    host.approve("req-revoke", addresses);
    await connect.decision;
    expect(host.revoke("https://dapp.example")).toBe(true);

    const tx = host.requestTransaction("https://dapp.example", "submitTransaction", ["00"]);
    expect(tx.request).toBeNull();
    const refused = await tx.decision;
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.error.code).toBe(ErrorCodes.Disconnected);
  });

  it("times out a connect approval closed, never open, and ignores a late approval", async () => {
    const addresses = await testAddresses();
    const host = new ConnectorHost({ id: () => "req-timeout", timeoutMs: 20 });
    const { request, decision } = host.requestConnect("https://dapp.example", "preview");
    expect(request).not.toBeNull();
    const result = await decision;
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe(ErrorCodes.Rejected);
      expect(result.error.reason).toMatch(/timed out/i);
    }
    expect(host.pendingRequest("req-timeout")).toBeNull();
    expect(() => host.approve("req-timeout", addresses)).toThrow(/No pending connection request/);
    expect(host.approvalFor("https://dapp.example")).toBeNull();
  });

  it("times out a transaction approval closed, never open", async () => {
    const addresses = await testAddresses();
    const first = new ConnectorHost({ id: () => "req-txtimeout" });
    const connect = first.requestConnect("https://dapp.example", "preview");
    first.approve("req-txtimeout", addresses);
    await connect.decision;

    const host = new ConnectorHost({
      id: () => "tx-timeout",
      timeoutMs: 20,
      approvals: first.listApprovals(),
    });
    const { request, decision } = host.requestTransaction("https://dapp.example", "submitTransaction", ["00"]);
    expect(request).not.toBeNull();
    const result = await decision;
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe(ErrorCodes.Rejected);
      expect(result.error.reason).toMatch(/timed out/i);
    }
    expect(host.pendingRequest("tx-timeout")).toBeNull();
  });

  it("keeps the shielded/unshielded label and the DUST fee line in every transfer summary", async () => {
    const addresses = await testAddresses();
    const first = new ConnectorHost({ id: () => "req-summary" });
    const connect = first.requestConnect("https://dapp.example", "preview");
    first.approve("req-summary", addresses);
    await connect.decision;

    let n = 0;
    const host = new ConnectorHost({
      id: () => `sum-${n++}`,
      approvals: first.listApprovals(),
    });
    const shielded = host.requestTransaction("https://dapp.example", "makeTransfer", [
      [
        {
          kind: "shielded",
          type: "0000000000000000000000000000000000000000000000000000000000000000",
          value: 5n,
          recipient: addresses.shielded,
        },
      ],
      { payFees: true },
    ]);
    expect(shielded.request?.summary.outputs[0]?.type).toBe("shielded");
    expect(shielded.request?.summary.outputs[0]?.recipient).toBe(addresses.shielded);
    expect(shielded.request?.summary.fee).toMatch(/DUST/);
    host.cancel(shielded.request!.requestId);
    await shielded.decision;

    const unpaid = host.requestTransaction("https://dapp.example", "balanceUnsealedTransaction", [
      "aabb",
      { payFees: false },
    ]);
    expect(unpaid.request?.summary.fee).toBe("Not paid by Shade");
    expect(unpaid.request?.summary.notes.some((note) => /not to pay fees/i.test(note))).toBe(true);
    host.cancel(unpaid.request!.requestId);
    await unpaid.decision;
  });

  it("records a transaction rejection and grants a simulated proving provider after approval", async () => {
    const addresses = await testAddresses();
    const prover = defaultSimulatedConnectorProver();
    const host = new ConnectorHost({
      id: () => "prove-1",
      prover,
    });
    const connect = host.requestConnect("https://dapp.example", "preview");
    host.approve("prove-1", addresses);
    await connect.decision;

    const rejectedHost = new ConnectorHost({ id: () => "rej-1", approvals: host.listApprovals() });
    const rejected = rejectedHost.requestTransaction("https://dapp.example", "submitTransaction", ["00"]);
    rejectedHost.reject("rej-1");
    const declined = await rejected.decision;
    expect(declined.ok).toBe(false);
    if (!declined.ok) {
      expect(declined.error.code).toBe(ErrorCodes.Rejected);
      expect(declined.error.reason).toMatch(/rejected the transaction/i);
    }

    const ids = ["prove-1", "prove-2"];
    let n = 0;
    const proveHost = new ConnectorHost({
      id: () => ids[n++] ?? `id-${n}`,
      approvals: host.listApprovals(),
      prover,
    });
    // The first id is unused because approvals are preloaded; requestTransaction uses the id factory.
    const grant = proveHost.requestTransaction("https://dapp.example", "getProvingProvider");
    expect(grant.request?.summary.methodLabel).toMatch(/proving provider/i);
    expect(grant.request?.summary.action).toMatch(/:6301/);
    proveHost.completeTransaction(grant.request!.requestId, {
      ok: true,
      result: { kind: "simulated", granted: true, networkId: "preview" },
    });
    const granted = await grant.decision;
    expect(granted.ok).toBe(true);
    expect(proveHost.hasProvingGrant("https://dapp.example")).toBe(true);

    const proof = await proveHost.dispatchProve("https://dapp.example", "proveCircuit", ["aabbcc", "circuit-a"]);
    expect(proof.ok).toBe(true);
    if (proof.ok) expect(proof.result).toMatch(/^[0-9a-f]{64}$/);

    proveHost.revoke("https://dapp.example");
    const after = await proveHost.dispatchProve("https://dapp.example", "proveCircuit", ["aabbcc", "circuit-a"]);
    expect(after.ok).toBe(false);
    if (!after.ok) expect(after.error.code).toBe(ErrorCodes.Disconnected);
  });
});
