import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  defaultSimulatedConnectorProver,
  deriveWalletSeeds,
  encodeConnectorAddresses,
  encryptVault,
  mnemonicToMasterSeed,
} from "@shade-wallet/core";
import { ConnectorHost } from "../src/connector/host.js";
import { APPROVALS_KEY, BALANCES_KEY, STORAGE_KEY } from "../src/storage.js";
import { TEST_ONLY_MNEMONIC_24, TEST_PASSWORD } from "./helpers.js";

/** Fast scrypt for the vault-blob test (same value as core's TEST_KDF). */
const TEST_KDF = { N: 1024 } as const;

/**
 * GROK-SHADE-38 — seed / password exposure audit, mechanical half.
 *
 * The audit doc (docs/qa/seed-exposure-audit.md) records the
 * grep-level sweep. This file pins the two claims that can be made
 * mechanical:
 *
 * 1. Driving the connector host exactly as a connected dApp can —
 *    every read method, the connect decision, transaction summaries
 *    and decisions, the proving grant, and the error paths — never
 *    produces a page-visible payload containing the unlocked test
 *    wallet's seed phrase, vault password, master seed, or derived
 *    role seeds (hex or base64). The wallet is the official BIP39
 *    test vector only; the executor is the labelled simulated one.
 * 2. Source pins: the connector surface never names secret
 *    material, no shipped source logs to the console, storage uses
 *    exactly the three known keys, and the only URL parameter the
 *    extension builds is the approval window's requestId.
 */

const hex = (bytes: Uint8Array): string => Buffer.from(bytes).toString("hex");
const b64 = (bytes: Uint8Array): string => Buffer.from(bytes).toString("base64");

function stringifyPageVisible(value: unknown): string {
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

function expectNoSecrets(label: string, payload: unknown, secrets: readonly string[]): void {
  const text = stringifyPageVisible(payload);
  for (const secret of secrets) {
    expect(text.includes(secret), `${label} leaked secret material`).toBe(false);
  }
}

describe("connector page-visible payloads carry no secret material (GROK-SHADE-38)", () => {
  it("scans the connect decision, every read, tx summaries/decisions, proving, and errors", async () => {
    const secrets = await secretStrings();
    const seeds = await deriveWalletSeeds(TEST_ONLY_MNEMONIC_24);
    const addresses = encodeConnectorAddresses(seeds, "preview");
    const prover = defaultSimulatedConnectorProver();

    let n = 0;
    const host = new ConnectorHost({
      id: () => `exp-${n++}`,
      prover,
      balances: () => ({
        networkId: "preview",
        networkLabel: "Preview (testnet)",
        kind: "testnet",
        source: "preview-indexer",
        synced: true,
        asOf: "2026-12-08T00:00:00.000Z",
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

    const payloads: Array<[string, unknown]> = [];

    // Connect: the decision a page receives, plus the approvals list
    // the popup reads back (origins + public addresses only).
    const connect = host.requestConnect("https://dapp.example", "preview");
    payloads.push(["pending connect request", connect.request]);
    host.approve(connect.request!.requestId, addresses);
    const decision = await connect.decision;
    payloads.push(["connect decision", decision]);
    payloads.push(["approvals list", host.listApprovals()]);
    // Sanity: the scan is not vacuous — the public address IS page-visible.
    expect(stringifyPageVisible(decision)).toContain(addresses.unshielded);

    // Every read method a connected dApp can call.
    for (const method of [
      "getShieldedBalances",
      "getUnshieldedBalances",
      "getDustBalance",
      "getShieldedAddresses",
      "getUnshieldedAddress",
      "getDustAddress",
      "getTxHistory",
      "getConfiguration",
      "getConnectionStatus",
      "hintUsage",
    ]) {
      payloads.push([`read ${method}`, host.dispatchRpc("https://dapp.example", method, [0, 10])]);
    }

    // Error paths are page-visible too.
    payloads.push(["unknown method error", host.dispatchRpc("https://dapp.example", "notAMethod")]);
    payloads.push(["disconnected read error", host.dispatchRpc("https://stranger.example", "getUnshieldedAddress")]);
    const mainnet = host.requestConnect("https://dapp.example", "mainnet");
    payloads.push(["mainnet connect refusal", await mainnet.decision]);

    // Transaction flow: the pending request (summary + dApp-supplied
    // args), an approved decision, and a rejected decision.
    const transfer = host.requestTransaction("https://dapp.example", "makeTransfer", [
      [
        {
          kind: "unshielded",
          type: "0000000000000000000000000000000000000000000000000000000000000000",
          value: 5n,
          recipient: addresses.unshielded,
        },
      ],
      { payFees: true },
    ]);
    payloads.push(["pending transfer request", transfer.request]);
    host.completeTransaction(transfer.request!.requestId, {
      ok: true,
      result: { kind: "simulated", stage: "Finalized" },
    });
    payloads.push(["transfer decision", await transfer.decision]);

    const rejected = host.requestTransaction("https://dapp.example", "submitTransaction", ["00"]);
    payloads.push(["pending submit request", rejected.request]);
    host.reject(rejected.request!.requestId);
    payloads.push(["rejected decision", await rejected.decision]);

    // Proving: grant, then the simulated prover's page-visible results.
    const grant = host.requestTransaction("https://dapp.example", "getProvingProvider");
    host.completeTransaction(grant.request!.requestId, {
      ok: true,
      result: { kind: "simulated", granted: true, networkId: "preview" },
    });
    payloads.push(["proving grant decision", await grant.decision]);
    payloads.push(["checkCircuit result", await host.dispatchProve("https://dapp.example", "checkCircuit", ["aabbcc", "circuit-a"])]);
    payloads.push(["proveCircuit result", await host.dispatchProve("https://dapp.example", "proveCircuit", ["aabbcc", "circuit-a"])]);

    for (const [label, payload] of payloads) {
      expectNoSecrets(label, payload, secrets);
    }
  });

  it("the persisted vault blob contains no plaintext mnemonic, password, or seed material", async () => {
    const secrets = await secretStrings();
    const vault = await encryptVault(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, { testOnlyKdf: TEST_KDF });
    const stored = JSON.stringify(vault);
    // Sanity: we really serialized the encrypted vault document.
    expect(stored).toContain("shade-wallet-vault");
    for (const secret of secrets) {
      expect(stored.includes(secret), "stored vault blob leaked secret material").toBe(false);
    }
  });
});

const repoRoot = join(__dirname, "..", "..", "..");

function readRepoFile(rel: string): string {
  return readFileSync(join(repoRoot, rel), "utf8");
}

function* tsFiles(dir: string): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* tsFiles(path);
    else if (entry.name.endsWith(".ts")) yield path;
  }
}

describe("seed-exposure source pins (GROK-SHADE-38)", () => {
  it("the connector surface never names secret material", () => {
    for (const rel of [
      "apps/extension/src/connector/host.ts",
      "apps/extension/src/connector/content.ts",
      "apps/extension/src/connector/inject.ts",
      "apps/extension/src/connector/messages.ts",
      "apps/extension/src/background.ts",
    ]) {
      expect(readRepoFile(rel), rel).not.toMatch(/mnemonic|password|master ?seed|seed ?phrase|private ?key/i);
    }
  });

  it("no shipped source writes to the console", () => {
    for (const rel of ["packages/core/src", "apps/extension/src", "apps/desktop/src"]) {
      for (const file of tsFiles(join(repoRoot, rel))) {
        expect(readFileSync(file, "utf8"), file).not.toMatch(/console\./);
      }
    }
  });

  it("storage uses exactly the three known keys, none of them a secret", () => {
    expect([STORAGE_KEY, BALANCES_KEY, APPROVALS_KEY]).toEqual([
      "shade-wallet/v1",
      "shade-wallet/v1/preview-balances",
      "shade-wallet/v1/connector-approvals",
    ]);
    const storageSource = readRepoFile("apps/extension/src/storage.ts");
    const setCalls = storageSource.match(/chrome\.storage\.local\.set\([^)]*\)/g) ?? [];
    expect(setCalls.length).toBeGreaterThan(0);
    for (const call of setCalls) {
      expect(call).toMatch(/STORAGE_KEY|BALANCES_KEY|APPROVALS_KEY/);
    }
  });

  it("the only URL parameter the extension builds is the approval requestId", () => {
    const background = readRepoFile("apps/extension/src/background.ts");
    const urlTemplates = background.match(/getURL\(`[^`]*`\)/g) ?? [];
    expect(urlTemplates.length).toBeGreaterThan(0);
    for (const template of urlTemplates) {
      if (template.includes("?")) {
        expect(template).toContain("approve.html?requestId=${encodeURIComponent(request.requestId)}");
      }
    }
    const approve = readRepoFile("apps/extension/src/approve/approve.ts");
    expect(approve).toContain('params.get("requestId")');
    expect(approve).not.toMatch(/params\.get\("(?!requestId")/);
  });
});
