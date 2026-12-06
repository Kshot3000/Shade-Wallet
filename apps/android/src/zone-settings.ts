import {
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
  let requesting = false;

  function unlocked(): Uint8Array {
    if (!key) throw new Error("Unlock the wallet before changing your Shade Zone.");
    return key;
  }

  function close(): void {
    wipeBytes(key);
    key = undefined;
  }

  function status() {
    const state = evaluateZoneChange(read(), unlocked(), now());
    return (state.status === "pending" || state.status === "due") && state.action === "remove"
      ? { status: "invalid" as const }
      : state;
  }

  return {
    open(mnemonic: string): void {
      close();
      key = deriveZoneChangeKey(mnemonic);
    },
    close,
    status,
    async move(radiusMeters: number): Promise<void> {
      const originalKey = unlocked();
      if (hasLiveZone(read())) {
        // The zone of a live-zone vault is part of its key. Moving it needs a re-seal that is not built yet.
        throw new Error("Moving the Shade Zone is not available for this wallet version yet.");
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
      save(cancelZoneChange(read()));
    },
    applyDue(): boolean {
      if (status().status !== "due") return false;
      const result = applyDueZoneChange(read(), unlocked(), now());
      if (result.applied) save(result.vault);
      return result.applied;
    },
  };
}
