import {
  baselineStatus, decodeRecoveryCode, decryptShadeZone, decryptVaultAny, deriveZoneSecret,
  evaluatePrfShare, migrateVaultV1ToV2, needsVaultMigration, readEncryptedShadeZone, requiredVaultShares,
  wipeBytes, type DeviceShareProvider, type EncryptedVaultV2, type PrfProvider, type ShadeZone, type VaultShares,
} from "@shade-wallet/core";
import { checkNativeZone } from "./native-location.js";
import type { AndroidWalletRecord } from "./enrollment.js";

export type UnlockStage = "closed" | "password" | "second-factor" | "open";

export type AndroidUnlockOptions = {
  /** Reads the Keystore device share (record.deviceShare). Enables v2 vaults and v1 to v2 migration. */
  device?: Pick<DeviceShareProvider, "read">;
  /** Called with the migrated v2 vault after a successful unlock so the caller can persist it. */
  onVaultUpgraded?: (vault: EncryptedVaultV2) => void;
  /** Tests only. */
  testOnlyKdf?: { N: number };
};

export function androidUnlock(
  record: AndroidWalletRecord,
  prf: PrfProvider,
  check = checkNativeZone,
  onUnlocked: (mnemonic: string) => void = () => {},
  options: AndroidUnlockOptions = {},
) {
  let stage: UnlockStage = "closed";
  let password: string | undefined;
  let busy = false;
  let generation = 0;

  async function requireZone(): Promise<ShadeZone> {
    const zone = readEncryptedShadeZone(record.vault);
    if (!zone || !baselineStatus(record.vault).complete) {
      throw new Error("This wallet is missing a required Shade baseline layer.");
    }
    const shadeZone = await decryptShadeZone(zone);
    const decision = await check(shadeZone);
    if (decision.allowed) return shadeZone;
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
      let zoneSecret: Uint8Array | undefined;
      let deviceShare: Uint8Array | undefined;
      try {
        const zone = await requireZone();
        if (ticket !== generation) return;
        share = recoveryCode === undefined
          ? await evaluatePrfShare(record.vault, prf)
          : decodeRecoveryCode(recoveryCode);
        if (ticket !== generation) return;
        const shares: VaultShares = { passkey: share };
        const needs = requiredVaultShares(record.vault);
        if (needs.includes("zone") || (options.device && needsVaultMigration(record.vault))) {
          zoneSecret = deriveZoneSecret(zone);
          shares.zone = zoneSecret;
        }
        if (options.device && (needs.includes("device") || needsVaultMigration(record.vault))) {
          deviceShare = await options.device.read(record.deviceShare);
          shares.device = deviceShare;
        }
        if (ticket !== generation) return;
        // A v1 vault opens with the password and passkey only; zone and device shares are for v2.
        const payload = await decryptVaultAny(
          record.vault,
          submittedPassword,
          needsVaultMigration(record.vault) ? { passkey: share } : shares,
        );
        if (options.device && options.onVaultUpgraded && needsVaultMigration(record.vault)) {
          try {
            const upgraded = await migrateVaultV1ToV2(record.vault, submittedPassword, shares, {
              ...(options.testOnlyKdf ? { testOnlyKdf: options.testOnlyKdf } : {}),
            });
            if (ticket === generation) options.onVaultUpgraded(upgraded);
          } catch {
            // Migration is best-effort; the v1 vault stays valid and is retried on the next unlock.
          }
        }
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
        wipeBytes(zoneSecret);
        wipeBytes(deviceShare);
        busy = false;
      }
    },
  };
}
