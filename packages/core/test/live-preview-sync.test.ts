import { describe, expect, it } from "vitest";

import { TEST_ONLY_MNEMONIC_24 } from "./helpers.js";

/**
 * LIVE test — skipped unless SHADE_LIVE_SYNC=1.
 *
 * Syncs a fresh wallet derived from the official BIP39 test-vector
 * mnemonic (public fixture, never funded, never used with real
 * funds) against the real Preview (testnet) indexer and node, and
 * reads back its balance snapshot. This is Shade's own test wallet,
 * not the Midnight team's shared Preview wallet: no funds are
 * requested, moved, or spent, and no shared-wallet reservation is
 * needed.
 *
 * A fresh test-vector wallet must sync fully and show zero balances
 * and a "no-night" DUST registration status. Anything else is a bug.
 *
 * Sandbox note (test harness only, never shipped code): in Muse's
 * Linux sandbox, direct WebSocket egress is blocked and traffic must
 * go through the HTTPS proxy in the environment — the same issue the
 * Midnight Dapps live runners documented. When HTTPS_PROXY is set,
 * this test installs a proxy-aware WebSocket global before importing
 * the SDK. A browser extension uses the browser's native WebSocket
 * and needs no shim.
 */
const LIVE = process.env.SHADE_LIVE_SYNC === "1";

async function installProxyWebSocketIfNeeded(): Promise<void> {
  const proxyUrl = process.env.HTTPS_PROXY ?? process.env.https_proxy;
  if (!proxyUrl) return;
  const { HttpsProxyAgent } = await import("https-proxy-agent");
  const { default: WsWebSocket } = await import("ws");
  const agent = new HttpsProxyAgent(proxyUrl);
  class ProxiedWebSocket extends WsWebSocket {
    constructor(address: string, protocols?: string | string[]) {
      super(address, protocols, { agent });
    }
  }
  (globalThis as { WebSocket?: unknown }).WebSocket =
    ProxiedWebSocket as unknown;
}

describe.skipIf(!LIVE)("live Preview balance sync (SHADE_LIVE_SYNC=1)", () => {
  it(
    "syncs the test-vector wallet on Preview and reads zero balances",
    async () => {
      await installProxyWebSocketIfNeeded();
      const { createBalanceSyncSession } = await import("../src/sync-session.js");
      const { deriveWalletSeeds } = await import("../src/derive.js");

      const seeds = await deriveWalletSeeds(TEST_ONLY_MNEMONIC_24);
      // A fresh wallet syncs from genesis. On 2026-11-30 the
      // unshielded wallet synced in under 20 s, but the shielded and
      // DUST wallets were still advancing when a 9-minute budget ran
      // out (shielded applied index 177,437 and DUST 13,718 at the
      // 240 s diagnostic mark, both climbing). 25 minutes is the
      // observed-evidence budget for this sandbox, not a promise.
      const session = createBalanceSyncSession("preview", {
        syncTimeoutMs: 25 * 60 * 1000,
      });
      try {
        const snapshot = await session.syncAndSnapshot(seeds);
        console.log("live snapshot:", {
          networkId: snapshot.networkId,
          label: snapshot.label,
          synced: snapshot.synced,
          unshieldedAvailable: snapshot.unshielded.available,
          shieldedAvailable: snapshot.shielded.available,
          dustAvailableSpecks: snapshot.dustAvailableSpecks.toString(),
          dustStatus: snapshot.dustRegistration.status,
          takenAt: snapshot.takenAt,
        });
        expect(snapshot.networkId).toBe("preview");
        expect(snapshot.synced).toBe(true);
        expect(snapshot.unshielded.available).toEqual({});
        expect(snapshot.shielded.available).toEqual({});
        expect(snapshot.dustAvailableSpecks).toBe(0n);
        expect(snapshot.dustRegistration.status).toBe("no-night");
      } finally {
        await session.close();
      }
    },
    30 * 60 * 1000,
  );
});
