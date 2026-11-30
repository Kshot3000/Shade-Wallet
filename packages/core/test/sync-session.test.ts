import { describe, expect, it, vi } from "vitest";

import {
  type SyncEngine,
  type SyncEngineConfig,
  createBalanceSyncSession,
} from "../src/sync-session.js";
import { MainnetGatedError, NetworkError, SyncError } from "../src/errors.js";
import { type DerivedSeeds } from "../src/derive.js";

const SEEDS: DerivedSeeds = {
  shielded: new Uint8Array(32),
  unshielded: new Uint8Array(32),
  dust: new Uint8Array(32),
  account: 0,
  addressIndex: 0,
};

const NIGHT = "night-token-type";

function fakeEngine(overrides: Partial<SyncEngine> = {}): SyncEngine {
  const base: SyncEngine = {
    start: vi.fn(async () => {}),
    stop: vi.fn(async () => {}),
    waitForSyncedState: vi.fn(async () => ({
      isSynced: true,
      unshieldedAvailable: { [NIGHT]: 100n },
      unshieldedPending: { [NIGHT]: 11n },
      shieldedAvailable: { [NIGHT]: 40n },
      shieldedPending: { [NIGHT]: 2n },
      dustAvailableSpecks: 777n,
      nightUtxos: [
        { registeredForDustGeneration: true },
        { registeredForDustGeneration: false },
      ],
    })),
  };
  return { ...base, ...overrides };
}

describe("createBalanceSyncSession gating", () => {
  it("refuses mainnet before any engine is built", () => {
    const factory = vi.fn(async () => fakeEngine());
    expect(() =>
      createBalanceSyncSession("mainnet", { engineFactory: factory }),
    ).toThrow(MainnetGatedError);
    expect(factory).not.toHaveBeenCalled();
  });

  it("refuses simulated mode", () => {
    expect(() => createBalanceSyncSession("simulated")).toThrow(NetworkError);
  });

  it("requires a runtime Blockfrost token for Preprod", () => {
    expect(() => createBalanceSyncSession("preprod")).toThrow(NetworkError);
  });

  it("rejects a non-positive sync timeout", () => {
    expect(() =>
      createBalanceSyncSession("preview", { syncTimeoutMs: 0 }),
    ).toThrow(SyncError);
  });

  it("rejects the official-docs proof-server port 6300", () => {
    expect(() =>
      createBalanceSyncSession("preview", {
        proofServerUrl: "http://127.0.0.1:6300",
      }),
    ).toThrow(/6300/);
  });
});

describe("createBalanceSyncSession sync flow", () => {
  it("builds the engine with the Preview catalog endpoints and reads a snapshot", async () => {
    let seenConfig: SyncEngineConfig | null = null;
    const engine = fakeEngine();
    const session = createBalanceSyncSession("preview", {
      engineFactory: async (config) => {
        seenConfig = config;
        return engine;
      },
    });

    const snapshot = await session.syncAndSnapshot(SEEDS);

    expect(seenConfig).not.toBeNull();
    expect(seenConfig!.networkId).toBe("preview");
    expect(seenConfig!.indexerHttpUrl).toBe(
      "https://indexer.preview.midnight.network/api/v4/graphql",
    );
    expect(seenConfig!.indexerWsUrl).toBe(
      "wss://indexer.preview.midnight.network/api/v4/graphql/ws",
    );
    expect(seenConfig!.nodeWsUrl).toBe("wss://rpc.preview.midnight.network");
    // Shade's local proof server is port 6301, never 6300.
    expect(seenConfig!.proofServerUrl.port).toBe("6301");

    expect(engine.start).toHaveBeenCalledWith(SEEDS);
    expect(snapshot.synced).toBe(true);
    expect(snapshot.label).toBe("Preview (testnet)");
    expect(snapshot.unshielded.available[NIGHT]).toBe(100n);
    expect(snapshot.unshielded.pending[NIGHT]).toBe(11n);
    expect(snapshot.shielded.available[NIGHT]).toBe(40n);
    expect(snapshot.shielded.pending[NIGHT]).toBe(2n);
    expect(snapshot.dustAvailableSpecks).toBe(777n);
    expect(snapshot.dustRegistration.status).toBe("partially-registered");

    await session.close();
    expect(engine.stop).toHaveBeenCalledTimes(1);
    // Closing twice is safe and does not stop twice.
    await session.close();
    expect(engine.stop).toHaveBeenCalledTimes(1);
  });

  it("surfaces a sync timeout as a SyncError and does not read a snapshot", async () => {
    const engine = fakeEngine({
      waitForSyncedState: vi.fn(() => new Promise<never>(() => {})),
    });
    const session = createBalanceSyncSession("preview", {
      syncTimeoutMs: 25,
      engineFactory: async () => engine,
    });
    await expect(session.syncAndSnapshot(SEEDS)).rejects.toThrow(SyncError);
    await expect(session.syncAndSnapshot(SEEDS)).rejects.toThrow(/Timed out/);
  });

  it("wraps engine failures in a SyncError that names the network", async () => {
    const engine = fakeEngine({
      start: vi.fn(async () => {
        throw new Error("indexer unreachable");
      }),
    });
    const session = createBalanceSyncSession("preview", {
      engineFactory: async () => engine,
    });
    await expect(session.syncAndSnapshot(SEEDS)).rejects.toThrow(
      /Preview \(testnet\)/,
    );
  });

  it("refuses to sync after close", async () => {
    const session = createBalanceSyncSession("preview", {
      engineFactory: async () => fakeEngine(),
    });
    await session.close();
    await expect(session.syncAndSnapshot(SEEDS)).rejects.toThrow(SyncError);
  });
});
