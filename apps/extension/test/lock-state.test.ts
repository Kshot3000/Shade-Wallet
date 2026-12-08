import { describe, expect, it } from "vitest";
import {
  type PrfProvider,
  type PreviewDustRegistrationResult,
  type PreviewFeeEstimate,
  type PreviewSendResult,
  type WalletBalances,
  encryptVaultV2,
  importWallet,
  unlockWallet,
} from "@shade-wallet/core";
import { ExtensionWallet } from "../src/controller.js";
import { ConnectorHost } from "../src/connector/host.js";
import { MemoryWalletStore } from "../src/storage.js";
import { TEST_ONLY_MNEMONIC_24, TEST_PASSWORD } from "./helpers.js";
import { encodeConnectorAddresses, deriveWalletSeeds } from "@shade-wallet/core";

/**
 * GROK-SHADE-41 — Phase 5 prep: lock-state + approval-replay tests.
 *
 * Pins three properties from the packet:
 *  1. After a lock (manual or auto-lock), every controller entry point
 *     that can sync, sign, or broadcast refuses without an unlock, and
 *     none of the injected network functions is even called — no path
 *     keeps a usable key from the unlocked session.
 *  2. A connector approval is single-use: a consumed, rejected,
 *     cancelled, or expired request id cannot be replayed after the
 *     wallet re-locks / re-unlocks (the host is the service-worker's;
 *     its request ids are the approval's binding).
 *  3. Locking clears the retained in-memory location fix (H13
 *     slice 4 state): a post-lock unlock of a live-zone v2 vault
 *     starts from no retained fix and refuses without a fresh check.
 *
 * Tests only — simulated / injected functions, official BIP39 test
 * vector only, no live network.
 */

const ZONE = { latitude: 41.8781, longitude: -87.6298, radiusMeters: 100 };
const INSIDE = { latitude: ZONE.latitude, longitude: ZONE.longitude, accuracyMeters: 10 };
const DEST =
  "mn_addr_preview19kxg8sxrsty37elmm6yd68tuy7prryjst2r48eapf2fdtd8z4gpq8xczf2";

function mockPrf(share = new Uint8Array(32).fill(5)): PrfProvider {
  return {
    async create() {
      return { credentialId: new Uint8Array([9, 9, 9]), share: new Uint8Array(share) };
    },
    async evaluate() {
      return new Uint8Array(share);
    },
  };
}

const BALANCES: WalletBalances = {
  networkId: "preview",
  networkLabel: "Preview (testnet)",
  kind: "testnet",
  source: "preview-indexer",
  synced: true,
  asOf: "2026-12-08T00:00:00.000Z",
  unshielded: { tokens: [] },
  shielded: { tokens: [] },
  dust: {
    amount: "0",
    coinCount: 0,
    registration: "no-night",
    registeredNightCount: 0,
    unregisteredNightCount: 0,
    generation: null,
  },
  progress: { unshielded: null, shielded: null, dust: null },
  activity: [],
}

function sendResult(channel: "unshielded" | "shielded"): PreviewSendResult {
  return {
    networkId: "preview",
    networkLabel: "Preview (testnet)",
    kind: "testnet",
    channel,
    from: "mn_addr_preview1from",
    to: DEST,
    amount: "1",
    tokenType: "0".repeat(64),
    txId: "00abc123",
    transaction: {
      networkId: "preview",
      networkLabel: "Preview (testnet)",
      kind: "testnet",
      identifier: "00abc123",
      hash: "aa".repeat(32),
      indexerId: 1,
      protocolVersion: 2001100,
      blockHeight: 10,
      blockHash: "bb".repeat(32),
      blockTimestampMs: 1796036250000,
      createdOutputs: [],
      spentOutputs: [],
    },
  }
}

const FEE: PreviewFeeEstimate = {
  networkId: "preview",
  networkLabel: "Preview (testnet)",
  kind: "simulated",
  source: "simulated",
  fee: "42000000000000",
  to: DEST,
  amount: "1",
}

/** A wallet wired with counting spies for every network entry point. */
function spiedWallet(options: { autoLockMs?: number; now?: () => number } = {}) {
  const calls = {
    sync: 0,
    sendUnshielded: 0,
    sendShielded: 0,
    feeUnshielded: 0,
    feeShielded: 0,
    registerDust: 0,
    connectorTx: 0,
  };
  const wallet = new ExtensionWallet(new MemoryWalletStore(), {
    autoLockMs: options.autoLockMs ?? 15 * 60 * 1000,
    ...(options.now ? { now: options.now } : {}),
    syncBalances: async () => {
      calls.sync += 1;
      return BALANCES;
    },
    sendUnshielded: async () => {
      calls.sendUnshielded += 1;
      return sendResult("unshielded");
    },
    sendShielded: async () => {
      calls.sendShielded += 1;
      return sendResult("shielded");
    },
    estimateFee: async () => {
      calls.feeUnshielded += 1;
      return FEE;
    },
    estimateShieldedFee: async () => {
      calls.feeShielded += 1;
      return FEE;
    },
    registerDust: async (): Promise<PreviewDustRegistrationResult> => {
      calls.registerDust += 1;
      return {
        networkId: "preview",
        networkLabel: "Preview (testnet)",
        kind: "testnet",
        outcome: "registered",
        registeredNightCount: 0,
        unregisteredNightCount: 1,
        txId: "00dustreg123",
      }
    },
    executeConnectorTx: async () => {
      calls.connectorTx += 1;
      return { ok: true };
    },
  });
  return { wallet, calls };
}

async function importAndOpen(wallet: ExtensionWallet): Promise<void> {
  await wallet.importFromMnemonic(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, {
    shadeZone: ZONE,
    prf: mockPrf(),
  });
  wallet.confirmRecoveryCodeSaved();
  await wallet.checkShadeZone(INSIDE);
  await wallet.unlockWithPasskey(TEST_PASSWORD, mockPrf());
}

/** Every key-using controller entry point must refuse with this. */
async function expectAllRefuseWhileLocked(wallet: ExtensionWallet): Promise<void> {
  await expect(wallet.syncBalances()).rejects.toThrow(/Unlock the wallet first/);
  await expect(wallet.sendUnshielded(DEST, 1n)).rejects.toThrow(/Unlock the wallet first/);
  await expect(wallet.sendShielded(DEST, 1n)).rejects.toThrow(/Unlock the wallet first/);
  await expect(wallet.estimateUnshieldedFee(DEST, 1n)).rejects.toThrow(/Unlock the wallet first/);
  await expect(wallet.estimateShieldedFee(DEST, 1n)).rejects.toThrow(/Unlock the wallet first/);
  await expect(wallet.registerDust()).rejects.toThrow(/Unlock the wallet first/);
  await expect(wallet.executeConnectorTransaction("makeTransfer", [])).rejects.toThrow(
    /Unlock the wallet first/,
  );
  expect(() => wallet.connectorAddresses()).toThrow(/Unlock the wallet first/);
  await expect(wallet.enablePasskey(TEST_PASSWORD, mockPrf())).rejects.toThrow(
    /Unlock the wallet first/,
  );
  await expect(wallet.requestZoneChange(ZONE)).rejects.toThrow(/Unlock the wallet first/);
  await expect(wallet.cancelZoneChange()).rejects.toThrow(/Unlock the wallet first/);
}

const NO_CALLS = {
  sync: 0,
  sendUnshielded: 0,
  sendShielded: 0,
  feeUnshielded: 0,
  feeShielded: 0,
  registerDust: 0,
  connectorTx: 0,
};

describe("GROK-SHADE-41 — lock state (controller)", () => {
  it("after a manual lock every entry point refuses and no injected network fn runs", async () => {
    const { wallet, calls } = spiedWallet();
    await importAndOpen(wallet);
    // Sanity: unlocked, the paths really do reach the injected fns.
    await wallet.syncBalances();
    await wallet.sendUnshielded(DEST, 1n);
    expect(calls.sync).toBe(1);
    expect(calls.sendUnshielded).toBe(1);

    wallet.lock();
    expect(wallet.snapshot().locked).toBe(true);
    expect(wallet.snapshot().addresses).toBeNull();
    const before = { ...calls };
    await expectAllRefuseWhileLocked(wallet);
    // The refusals happen before any key use: spy counts unchanged.
    expect(calls).toEqual(before);
  });

  it("after an auto-lock timeout the same refusals hold, with zero network calls", async () => {
    let now = 1_000_000;
    const { wallet, calls } = spiedWallet({ autoLockMs: 1_000, now: () => now });
    await importAndOpen(wallet);
    now += 1_001;
    expect(wallet.checkAutoLock()).toBe(true);
    expect(wallet.snapshot().locked).toBe(true);
    await expectAllRefuseWhileLocked(wallet);
    expect(calls).toEqual(NO_CALLS);
  });

  it("a never-unlocked wallet refuses the same way (no session to fall back on)", async () => {
    const { wallet, calls } = spiedWallet();
    await wallet.importFromMnemonic(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, {
      shadeZone: ZONE,
      prf: mockPrf(),
    });
    wallet.confirmRecoveryCodeSaved();
    expect(wallet.snapshot().locked).toBe(true);
    await expectAllRefuseWhileLocked(wallet);
    expect(calls).toEqual(NO_CALLS);
  });
});

describe("GROK-SHADE-41 — lock state (core session)", () => {
  it("lock() wipes the session: addresses, seeds, and mnemonic are all refused after", async () => {
    const vault = await importWallet(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD);
    const session = await unlockWallet(vault, TEST_PASSWORD);
    expect(session.locked).toBe(false);
    expect(session.addresses().unshielded.startsWith("mn_addr_preview1")).toBe(true);

    session.lock();
    expect(session.locked).toBe(true);
    expect(() => session.addresses()).toThrow(/locked/);
    expect(() => session.connectorAddresses()).toThrow(/locked/);
    expect(() => session.exportSeeds()).toThrow(/locked/);
    expect(() => session.revealMnemonic()).toThrow(/locked/);
    expect(() => session.switchNetwork("preprod")).toThrow(/locked/);
    // Locking twice is a no-op, not an error path back in.
    session.lock();
    expect(session.locked).toBe(true);
  });
});

async function testAddresses() {
  const seeds = await deriveWalletSeeds(TEST_ONLY_MNEMONIC_24);
  return encodeConnectorAddresses(seeds, "preview");
}

describe("GROK-SHADE-41 — approval replay (connector host)", () => {
  it("an approved connect id is consumed: a second approve of the same id is refused", async () => {
    const addresses = await testAddresses();
    const host = new ConnectorHost({ id: () => "req-lock-1" });
    const { request, decision } = host.requestConnect("https://dapp.example", "preview");
    expect(request?.requestId).toBe("req-lock-1");
    host.approve("req-lock-1", addresses);
    const result = await decision;
    expect(result.ok).toBe(true);
    expect(host.pendingRequest("req-lock-1")).toBeNull();
    // Replay of the consumed id — e.g. after the wallet re-locks and
    // re-unlocks — cannot grant a second connection.
    expect(() => host.approve("req-lock-1", addresses)).toThrow(/No pending connection request/);
  });

  it("a completed transaction id is consumed: later completions / rejections are no-ops", async () => {
    const addresses = await testAddresses();
    let n = 0;
    const host = new ConnectorHost({ id: () => `req-lock-tx-${++n}` });
    const connect = host.requestConnect("https://dapp.example", "preview");
    host.approve(connect.request!.requestId, addresses);
    await connect.decision;

    const tx = host.requestTransaction("https://dapp.example", "submitTransaction", ["abcd"]);
    expect(tx.request).not.toBeNull();
    const txId = tx.request!.requestId;
    host.completeTransaction(txId, { ok: true, result: "first-result" });
    const settled = await tx.decision;
    expect(settled).toEqual({ ok: true, result: "first-result" });
    expect(host.pendingRequest(txId)).toBeNull();
    // Replay attempts cannot change the settled outcome.
    host.completeTransaction(txId, { ok: true, result: "replayed-result" });
    host.reject(txId);
    expect(await tx.decision).toEqual({ ok: true, result: "first-result" });
  });

  it("a rejected or cancelled request id cannot be approved afterwards", async () => {
    const addresses = await testAddresses();
    let n = 0;
    const host = new ConnectorHost({ id: () => `req-lock-r-${++n}` });

    const rejected = host.requestConnect("https://dapp.example", "preview");
    host.reject(rejected.request!.requestId);
    const rejectedResult = await rejected.decision;
    expect(rejectedResult.ok).toBe(false);
    expect(() => host.approve(rejected.request!.requestId, addresses)).toThrow(
      /No pending connection request/,
    );

    const connect = host.requestConnect("https://dapp.example", "preview");
    host.approve(connect.request!.requestId, addresses);
    await connect.decision;
    const tx = host.requestTransaction("https://dapp.example", "submitTransaction", ["abcd"]);
    host.cancel(tx.request!.requestId);
    const cancelled = await tx.decision;
    expect(cancelled.ok).toBe(false);
    expect(host.pendingRequest(tx.request!.requestId)).toBeNull();
    host.completeTransaction(tx.request!.requestId, { ok: true, result: "replayed" });
    expect((await tx.decision).ok).toBe(false);
  });

  it("an expired request id is refused: the timeout settles it closed and a late approve throws", async () => {
    const addresses = await testAddresses();
    const host = new ConnectorHost({ id: () => "req-lock-exp", timeoutMs: 20 });
    const { decision } = host.requestConnect("https://dapp.example", "preview");
    const settled = await decision;
    expect(settled.ok).toBe(false);
    if (!settled.ok) expect(settled.error.code).toBe("Rejected");
    expect(host.pendingRequest("req-lock-exp")).toBeNull();
    expect(() => host.approve("req-lock-exp", addresses)).toThrow(/No pending connection request/);
  });
});

describe("GROK-SHADE-41 — lock clears the retained location fix", () => {
  it("a post-lock unlock of a live-zone v2 vault starts from no retained fix", async () => {
    const store = new MemoryWalletStore();
    const vault = await encryptVaultV2(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, {
      shares: {},
      zone: ZONE,
    });
    await store.write({ vault, backupConfirmed: true, networkId: "preview" });
    const wallet = new ExtensionWallet(store);
    await wallet.hydrate();
    expect(wallet.snapshot().liveZone).toBe(true);

    // Passing check retains the fix; unlock consumes it with no argument.
    const gate = await wallet.checkShadeZone(INSIDE);
    expect(gate.ok).toBe(true);
    await wallet.unlock(TEST_PASSWORD);
    expect(wallet.snapshot().locked).toBe(false);

    // Lock clears the retained fix (and the gate state): the next
    // unlock must run a fresh zone check first.
    wallet.lock();
    expect(wallet.snapshot().shadeZoneGate).toBeNull();
    await expect(wallet.unlock(TEST_PASSWORD)).rejects.toThrow(/fresh, precise location fix/);
    await wallet.checkShadeZone(INSIDE);
    await wallet.unlock(TEST_PASSWORD);
    expect(wallet.snapshot().locked).toBe(false);
  });
});
