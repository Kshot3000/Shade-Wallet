import {
  cancelLiveZoneMove, completeLiveZoneMove, evaluateLiveZoneMove, requestLiveZoneMove,
  hasPendingZoneMoveField, isEncryptedVaultV2, type GeoFix, type VaultShares,
  applyDueZoneChange, cancelZoneChange, deriveZoneChangeKey, evaluateZoneChange, hasLiveZone, hasPendingZoneChangeField,
  requestZoneChange, wipeBytes, type EncryptedVaultAny,
} from "@shade-wallet/core";
import { captureNativeZone } from "./native-location.js";

export function androidZoneSettings<V extends EncryptedVaultAny = EncryptedVaultAny>(
  read: () => V,
  save: (vault: V) => void,
  capture = captureNativeZone,
  now = Date.now,
) {
  let key: Uint8Array | undefined;
  let mnemonic: string | undefined;
  let requesting = false;

  function unlocked(): Uint8Array {
    if (!key) throw new Error("Unlock the wallet before changing your Shade Zone.");
    return key;
  }

  function close(): void {
    wipeBytes(key);
    key = undefined;
    mnemonic = undefined;
  }

  function liveVault() {
    const v = read();
    return isEncryptedVaultV2(v) && hasLiveZone(v) ? v : undefined;
  }

  function status() {
    const live = liveVault();
    if (live) {
      unlocked();
      return evaluateLiveZoneMove(live, mnemonic!, now());
    }
    const state = evaluateZoneChange(read(), unlocked(), now());
    return (state.status === "pending" || state.status === "due") && state.action === "remove"
      ? { status: "invalid" as const }
      : state;
  }

  return {
    open(m: string): void {
      close();
      key = deriveZoneChangeKey(m);
      mnemonic = m;
    },
    close,
    status,
    async move(radiusMeters: number): Promise<void> {
      const originalKey = unlocked();
      const live = liveVault();
      if (live) {
        // Live zone: the zone is part of the key, so a move is a 48-hour pending record and a later re-seal.
        if (requesting || hasPendingZoneMoveField(live)) throw new Error("Cancel the pending move before starting a new one.");
        requesting = true;
        try {
          const zone = await capture(radiusMeters);
          if (originalKey !== key) throw new Error("Unlock again to move your Shade Zone.");
          const previous = read();
          const next = requestLiveZoneMove(live, mnemonic!, zone, now());
          if (originalKey !== key || read() !== previous) throw new Error("The wallet changed. Start the move again.");
          save(next as unknown as V);
        } finally {
          requesting = false;
        }
        return;
      }
      if (requesting || hasPendingZoneChangeField(read())) throw new Error("Cancel the pending move before starting a new one.");
      requesting = true;
      try {
        const zone = await capture(radiusMeters);
        if (originalKey !== key) throw new Error("Unlock again to move your Shade Zone.");
        const previous = read();
        const next = await requestZoneChange(previous, originalKey, zone, now());
        if (originalKey !== key || read() !== previous) throw new Error("The wallet changed. Start the move again.");
        save(next);
      } finally {
        requesting = false;
      }
    },
    cancel(): void {
      unlocked();
      const live = liveVault();
      save(live ? (cancelLiveZoneMove(live) as unknown as V) : cancelZoneChange(read()));
    },
    /**
     * Live-zone only: after the 48-hour delay, re-seal under the new zone. Needs the
     * password, recovery/passkey share, device share and a fix in the OLD zone
     * (as `shares.zoneCandidates`), plus an optional fix inside the NEW zone (not needed for far moves).
     */
    async completeMove(input: { password: string; shares: VaultShares; newFix?: GeoFix; testOnlyKdf?: { N: number } }): Promise<boolean> {
      unlocked();
      const live = liveVault();
      if (!live || status().status !== "due") return false;
      const result = await completeLiveZoneMove(live, { ...input, nowMs: now() });
      save(result.vault as unknown as V);
      return true;
    },
    applyDue(): boolean {
      if (liveVault()) return false; // live-zone moves finish through completeMove
      if (status().status !== "due") return false;
      const result = applyDueZoneChange(read(), unlocked(), now());
      if (result.applied) save(result.vault);
      return result.applied;
    },
  };
}
