import {
  baselineStatus, decodeRecoveryCode, decryptShadeZone, decryptVault,
  evaluatePrfShare, readEncryptedShadeZone, wipeBytes, type PrfProvider,
} from "@shade-wallet/core";
import { checkNativeZone } from "./native-location.js";
import type { AndroidWalletRecord } from "./enrollment.js";

export type UnlockStage = "closed" | "password" | "second-factor" | "open";

export function androidUnlock(
  record: AndroidWalletRecord,
  prf: PrfProvider,
  check = checkNativeZone,
  onUnlocked: (mnemonic: string) => void = () => {},
) {
  let stage: UnlockStage = "closed";
  let password: string | undefined;
  let busy = false;
  let generation = 0;

  async function requireZone(): Promise<void> {
    const zone = readEncryptedShadeZone(record.vault);
    if (!zone || !baselineStatus(record.vault).complete) {
      throw new Error("This wallet is missing a required Shade baseline layer.");
    }
    const decision = await check(await decryptShadeZone(zone));
    if (decision.allowed) return;
    switch (decision.reason) {
      case "mock-location":
        throw new Error("Mock location detected. The wallet stays locked.");
      case "outside-zone":
        throw new Error("You are outside your Shade Zone. Return to it to unlock.");
      default:
        throw new Error("Shade needs a fresh, precise location fix to unlock.");
    }
  }

  function lock(): void {
    generation++;
    stage = "closed";
    password = undefined;
  }

  return {
    get stage(): UnlockStage { return stage; },
    lock,
    async checkLocation(): Promise<void> {
      if (busy || stage !== "closed") throw new Error("The wallet cannot check location right now.");
      const ticket = generation;
      busy = true;
      try {
        await requireZone();
        if (ticket === generation) stage = "password";
      } finally {
        busy = false;
      }
    },
    enterPassword(value: string): void {
      if (stage !== "password" || busy || !value) throw new Error("Enter your password in Shade Mode.");
      password = value;
      stage = "second-factor";
    },
    async finish(recoveryCode?: string): Promise<void> {
      if (stage !== "second-factor" || busy || !password) throw new Error("Enter your password before verification.");
      const submittedPassword = password;
      password = undefined;
      const ticket = generation;
      busy = true;
      let share: Uint8Array | undefined;
      try {
        await requireZone();
        if (ticket !== generation) return;
        share = recoveryCode === undefined
          ? await evaluatePrfShare(record.vault, prf)
          : decodeRecoveryCode(recoveryCode);
        if (ticket !== generation) return;
        const payload = await decryptVault(record.vault, submittedPassword, { secondFactorShare: share });
        await requireZone();
        if (ticket === generation) {
          onUnlocked(payload.mnemonic);
          stage = "open";
        }
      } catch (error) {
        if (ticket === generation) lock();
        throw error;
      } finally {
        wipeBytes(share);
        busy = false;
      }
    },
  };
}
