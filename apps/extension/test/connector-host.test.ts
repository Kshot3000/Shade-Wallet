import { describe, expect, it } from "vitest";
import { ErrorCodes, encodeConnectorAddresses, deriveWalletSeeds } from "@shade-wallet/core";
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

  it("refuses sign and send methods and disconnects after revoke", async () => {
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
      expect(sign.error.reason).toMatch(/does not sign or send/i);
    }
    const submit = host.dispatchRpc("https://dapp.example", "submitTransaction", ["tx"]);
    expect(submit.ok).toBe(false);
    expect(host.revoke("https://dapp.example")).toBe(true);
    const after = host.dispatchRpc("https://dapp.example", "getUnshieldedAddress");
    expect(after.ok).toBe(false);
    if (!after.ok) expect(after.error.code).toBe(ErrorCodes.Disconnected);
    expect(host.dispatchRpc("https://dapp.example", "getConnectionStatus")).toEqual({
      ok: true,
      result: { status: "disconnected" },
    });
  });
});
