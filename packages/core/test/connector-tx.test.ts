import { describe, expect, it } from "vitest";
import {
  ErrorCodes,
  MainnetGatedError,
  assertConnectorTxAllowed,
  bytesToHex,
  defaultSimulatedConnectorProver,
  executeConnectorTransactionSimulated,
  hexToBytes,
  isConnectorTxMethod,
  isUnsupportedConnectorSignMethod,
  parseConnectorTxArg,
  parseDesiredOutputs,
  prefixMidnightSignedMessage,
  summarizeConnectorTransaction,
  unsupportedConnectorSignRefusal,
} from "../src/index.js";

const ORIGIN = "https://dapp.example";
const PREVIEW_TO = "mn_addr_preview16hw3laqds8ew9vplwfk7rxm3ge3kel953e2vdy95lf50ucakaqjqq773td";
const WIRE = {
  wireFormat: 1 as const,
  protocolVersion: "2001100",
  stage: "Unproven" as const,
  transaction: "aabbccdd",
};

describe("DApp Connector transaction summary and simulated execute", () => {
  it("accepts the 4.1.0 balance, prove, and submit methods and refuses the others", () => {
    expect(isConnectorTxMethod("balanceUnsealedTransaction")).toBe(true);
    expect(isConnectorTxMethod("balanceSealedTransaction")).toBe(true);
    expect(isConnectorTxMethod("submitTransaction")).toBe(true);
    expect(isConnectorTxMethod("getProvingProvider")).toBe(true);
    expect(isConnectorTxMethod("makeTransfer")).toBe(true);
    expect(isConnectorTxMethod("signData")).toBe(true);
    expect(isUnsupportedConnectorSignMethod("signData")).toBe(false);
    expect(isUnsupportedConnectorSignMethod("makeIntent")).toBe(true);
    const refusal = unsupportedConnectorSignRefusal("makeIntent");
    expect(refusal.code).toBe(ErrorCodes.InvalidRequest);
    expect(refusal.reason).toMatch(/does not support makeIntent/i);
    expect(refusal.reason).toMatch(/intentId/);
    expect(refusal.reason).toMatch(/WalletFacade 5\.0\.1/);
  });

  it("summarises a dapp-provided unsealed transaction in plain language", () => {
    const summary = summarizeConnectorTransaction(ORIGIN, "balanceUnsealedTransaction", [
      JSON.stringify(WIRE),
      { payFees: true },
    ]);
    expect(summary.networkId).toBe("preview");
    expect(summary.networkLabel).toBe("Preview (testnet)");
    expect(summary.kind).toBe("testnet");
    expect(summary.origin).toBe(ORIGIN);
    expect(summary.methodLabel).toMatch(/balance unsealed/i);
    expect(summary.action).toMatch(/proof server at :6301/i);
    expect(summary.action).toMatch(/Preview \(testnet\)/);
    expect(summary.payFees).toBe(true);
    expect(summary.stage).toBe("Unproven");
    expect(summary.protocolVersion).toBe("2001100");
    expect(summary.txPreview).toMatch(/aabbccdd/);
    expect(summary.txLength).toBe(4);
    expect(summary.fee).toMatch(/DUST/i);
    expect(summary.notes.some((note) => /Mainnet is refused/i.test(note))).toBe(true);
    expect(summary.notes.some((note) => /pay fees from your spendable DUST/i.test(note))).toBe(true);
  });

  it("picks a Preview recipient and contract out of the request for the approval screen", () => {
    const summary = summarizeConnectorTransaction(ORIGIN, "submitTransaction", [
      { wireFormat: 1, protocolVersion: "2001100", stage: "Finalized", transaction: "00", memo: PREVIEW_TO },
    ]);
    expect(summary.recipient).toBe(PREVIEW_TO);
    expect(summary.outputs[0]?.type).toBe("unshielded");
    expect(summary.outputs[0]?.recipient).toBe(PREVIEW_TO);

    const withContract = summarizeConnectorTransaction(ORIGIN, "balanceSealedTransaction", [
      "00",
      { contract: "mn_contract_preview1abcdefghijklmnopqrstuvwxyz234567" },
    ]);
    expect(withContract.contract).toMatch(/^mn_contract_preview1/);
  });

  it("parses a wire envelope or raw hex, and refuses mainnet destinations before approval", () => {
    expect(parseConnectorTxArg(JSON.stringify(WIRE))).toMatchObject({
      form: "wire",
      stage: "Unproven",
      txHex: "aabbccdd",
      txLength: 4,
    });
    expect(parseConnectorTxArg("aabb")).toMatchObject({ form: "hex", txHex: "aabb", txLength: 2 });
    expect(() =>
      assertConnectorTxAllowed("submitTransaction", [
        { to: "mn_addr1qtestmainnetaddress0000000000000000000000000000000000000000000000" },
      ]),
    ).toThrow(MainnetGatedError);
    expect(() => assertConnectorTxAllowed("makeIntent", [])).toThrow(/does not support makeIntent/i);
    expect(() => assertConnectorTxAllowed("signData", ["00"])).toThrow(/encoding and keyType/i);
  });

  it("executes balance and submit through a labelled simulated executor", async () => {
    const balanced = await executeConnectorTransactionSimulated(ORIGIN, "balanceUnsealedTransaction", [
      JSON.stringify(WIRE),
      { payFees: true },
    ]);
    expect(balanced.kind).toBe("simulated");
    expect(balanced.networkId).toBe("preview");
    expect(typeof balanced.result).toBe("string");
    const parsed = JSON.parse(String(balanced.result)) as { kind: string; stage: string; balancedBy: string };
    expect(parsed.kind).toBe("simulated");
    expect(parsed.stage).toBe("Finalized");
    expect(parsed.balancedBy).toBe("shade-wallet");

    const submitted = await executeConnectorTransactionSimulated(
      ORIGIN,
      "submitTransaction",
      [JSON.stringify({ ...WIRE, stage: "Finalized" })],
      {
        kind: "simulated",
        run: async ({ method, summary }) => {
          expect(method).toBe("submitTransaction");
          expect(summary.kind).toBe("testnet");
          return undefined;
        },
      },
    );
    expect(submitted.kind).toBe("simulated");
    expect(submitted.result).toBeUndefined();

    await expect(
      executeConnectorTransactionSimulated(ORIGIN, "submitTransaction", [
        { to: "mn_addr1qtestmainnetaddress0000000000000000000000000000000000000000000000" },
      ]),
    ).rejects.toBeInstanceOf(MainnetGatedError);
  });

  it("returns a labelled simulated proving grant and simulated proofs", async () => {
    const granted = await executeConnectorTransactionSimulated(ORIGIN, "getProvingProvider");
    expect(granted.kind).toBe("simulated");
    expect(granted.result).toMatchObject({
      kind: "simulated",
      granted: true,
      networkId: "preview",
    });

    const prover = defaultSimulatedConnectorProver();
    expect(prover.kind).toBe("simulated");
    const proof = await prover.prove(bytesToHex(new Uint8Array([1, 2, 3])), "circuit-a");
    expect(proof).toMatch(/^[0-9a-f]{64}$/);
    expect(hexToBytes(proof).byteLength).toBe(32);
    await expect(prover.check("01", "circuit-a")).resolves.toEqual([null]);
  });
});


describe("DApp Connector makeTransfer and signData", () => {
  it("summarises makeTransfer outputs and refuses a mainnet recipient", () => {
    const outputs = [
      {
        kind: "unshielded" as const,
        type: "0000000000000000000000000000000000000000000000000000000000000000",
        value: 1_000_000n,
        recipient: PREVIEW_TO,
      },
    ];
    expect(parseDesiredOutputs(outputs)).toEqual([
      { kind: "unshielded", type: outputs[0]!.type, value: 1_000_000n, recipient: PREVIEW_TO },
    ]);
    const summary = summarizeConnectorTransaction(ORIGIN, "makeTransfer", [outputs, { payFees: true }]);
    expect(summary.methodLabel).toMatch(/create a transfer/i);
    expect(summary.recipient).toBe(PREVIEW_TO);
    expect(summary.outputs[0]).toMatchObject({
      type: "unshielded",
      amount: "1000000",
      token: "tNIGHT",
      recipient: PREVIEW_TO,
    });
    expect(summary.payFees).toBe(true);
    expect(summary.action).toMatch(/:6301/);
    expect(() =>
      assertConnectorTxAllowed("makeTransfer", [
        [
          {
            kind: "unshielded",
            type: "0000000000000000000000000000000000000000000000000000000000000000",
            value: 1n,
            recipient: "mn_addr1qtestmainnetaddress0000000000000000000000000000000000000000000000",
          },
        ],
      ]),
    ).toThrow(MainnetGatedError);
  });

  it("executes makeTransfer and signData through a labelled simulated executor", async () => {
    const transfer = await executeConnectorTransactionSimulated(ORIGIN, "makeTransfer", [
      [
        {
          kind: "unshielded",
          type: "0000000000000000000000000000000000000000000000000000000000000000",
          value: "1000000",
          recipient: PREVIEW_TO,
        },
      ],
    ]);
    expect(transfer.kind).toBe("simulated");
    const payload = transfer.result as { tx: string };
    expect(typeof payload.tx).toBe("string");
    const parsed = JSON.parse(payload.tx) as { kind: string; outputs: { recipient: string }[] };
    expect(parsed.kind).toBe("simulated");
    expect(parsed.outputs[0]?.recipient).toBe(PREVIEW_TO);

    const signed = await executeConnectorTransactionSimulated(ORIGIN, "signData", [
      "hello",
      { encoding: "text", keyType: "unshielded" },
    ]);
    expect(signed.kind).toBe("simulated");
    expect(signed.result).toMatchObject({
      kind: "simulated",
      scheme: "schnorr_bip340",
      data: "hello",
    });
    const prefix = prefixMidnightSignedMessage(new TextEncoder().encode("hello"));
    expect(new TextDecoder().decode(prefix.subarray(0, 24))).toBe("midnight_signed_message:");
    expect(new TextDecoder().decode(prefix)).toBe("midnight_signed_message:5:hello");
  });
});
