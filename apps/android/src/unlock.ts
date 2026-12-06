import {
  addDeviceRecoveryWrap, completeLiveZoneMove, evaluateLiveZoneMove, isEncryptedVaultV2,
  baselineStatus, decodeRecoveryCode, decryptShadeZone, decryptVaultAny, deriveZoneSecret, hasLiveZone,
  evaluatePrfShare, migrateVaultV1ToV2, needsVaultMigration, readEncryptedShadeZone, requiredVaultShares,
  wipeBytes, zoneSecretCandidates, type DeviceShareProvider, type EncryptedVaultV2, type GeoFix, type PrfProvider,
  type ShadeZone, type VaultShares,
} from "@shade-wallet/core";
import { checkNativeZone, locateNativeFix } from "./native-location.js";
import type { ZoneDecision } from "./score-zone.js";
import type { AndroidWalletRecord } from "./enrollment.js";

export type UnlockStage = "closed" | "password" | "second-factor" | "open";

export type AndroidUnlockOptions = {
  /** Reads the Keystore device share (record.deviceShare). Enables v2 vaults and v1 to v2 migration. */
  device?: Pick<DeviceShareProvider, "read">;
  /** Called with the migrated v2 vault after a successful unlock so the caller can persist it. */
  onVaultUpgraded?: (vault: EncryptedVaultV2) => void;
  /** Called with the re-sealed vault after a due Shade Zone move completed automatically in this unlock. */
  onZoneMoved?: (vault: EncryptedVaultV2) => void;
  /** Clock for the 48-hour move check. Tests only. */
  now?: () => number;
  /** Live-zone vaults (no zone record): returns a gated raw fix. Defaults to the native location plugin. */
  locate?: (radiusMeters: number) => Promise<{ decision: ZoneDecision; fix?: GeoFix }>;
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

  let openedZone: ShadeZone | undefined;
  let moved = false;
  const locate = options.locate ?? locateNativeFix;

  async function requireZone(): Promise<{ zone?: ShadeZone; fix?: GeoFix }> {
    if (!baselineStatus(record.vault).complete) {
      throw new Error("This wallet is missing a required Shade baseline layer.");
    }
    if (hasLiveZone(record.vault)) {
      // Live-zone vault: there is no stored centre. The vault key must match the cell of a real fix.
      const located = await locate(record.vault.keySplit.zoneGrid.radiusMeters);
      if (located.decision.allowed && located.fix) return { fix: located.fix };
      refuse(located.decision.allowed ? { allowed: false, reason: "unavailable" } : located.decision);
    }
    const zone = readEncryptedShadeZone(record.vault);
    if (!zone) throw new Error("This wallet is missing a required Shade baseline layer.");
    const shadeZone = await decryptShadeZone(zone);
    const decision = await check(shadeZone);
    if (decision.allowed) return { zone: shadeZone };
    return refuse(decision);
  }

  function refuse(decision: Extract<ZoneDecision, { allowed: false }>): never {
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
    openedZone = undefined;
    moved = false;
  }

  return {
    get stage(): UnlockStage { return stage; },
    /** Exact Shade Zone, available only while the wallet is open (live-zone vaults keep it inside the ciphertext). */
    get zone(): ShadeZone | undefined { return stage === "open" ? openedZone : undefined; },
    lock,
    /** True when a pending Shade Zone move finished automatically during this unlock. */
    get zoneMoved(): boolean { return stage === "open" && moved; },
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
      let candidates: Uint8Array[] | undefined;
      try {
        const { zone, fix } = await requireZone();
        if (ticket !== generation) return;
        share = recoveryCode === undefined
          ? await evaluatePrfShare(record.vault, prf)
          : decodeRecoveryCode(recoveryCode);
        if (ticket !== generation) return;
        const shares: VaultShares = { passkey: share };
        const needs = requiredVaultShares(record.vault);
        if (needs.includes("zone")) {
          if (hasLiveZone(record.vault) && fix) {
            candidates = zoneSecretCandidates(fix, record.vault.keySplit.zoneGrid);
            shares.zoneCandidates = candidates;
          } else if (zone) {
            zoneSecret = deriveZoneSecret(zone);
            shares.zone = zoneSecret;
          }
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
        if (options.device && options.onVaultUpgraded && needsVaultMigration(record.vault) && zone) {
          try {
            // Upgrade to a live-zone v2 vault: the v1 zone record (key stored beside it) is dropped.
            const upgraded = await migrateVaultV1ToV2(record.vault, submittedPassword, shares, {
              zone,
              ...(options.testOnlyKdf ? { testOnlyKdf: options.testOnlyKdf } : {}),
            });
            if (ticket === generation) options.onVaultUpgraded(upgraded);
          } catch {
            // Migration is best-effort; the v1 vault stays valid and is retried on the next unlock.
          }
        }
        let sealedZone = payload.shadeZone;
        const current = record.vault;
        if (isEncryptedVaultV2(current) && hasLiveZone(current) && fix) {
          const nowMs = (options.now ?? Date.now)();
          if (evaluateLiveZoneMove(current, payload.mnemonic, nowMs).status === "due") {
            try {
              // The old zone is proven (this unlock just opened the vault with it) and the 48 h wait is over:
              // re-seal to the new zone now. No fix at the new place is needed, so faraway moves complete.
              const done = await completeLiveZoneMove(current, {
                password: submittedPassword, shares, nowMs,
                ...(options.testOnlyKdf ? { testOnlyKdf: options.testOnlyKdf } : {}),
              });
              if (ticket === generation) {
                record.vault = done.vault;
                sealedZone = done.payload.shadeZone;
                moved = true;
                options.onZoneMoved?.(done.vault);
              }
            } catch {
              // Not verifiable (tampered or invalid record): the move stays pending and the banner says so.
            }
          }
        }
        if (!moved && isEncryptedVaultV2(record.vault) && !record.vault.keySplit.deviceRecovery && options.onVaultUpgraded && shares.device) {
          try {
            // #145-era vault: add the recovery wrap from the shares this unlock already holds (no recovery code needed).
            const wrapped = await addDeviceRecoveryWrap(record.vault, submittedPassword, shares);
            if (ticket === generation && wrapped !== record.vault) {
              record.vault = wrapped;
              options.onVaultUpgraded(wrapped);
            }
          } catch {
            // Best-effort; retried on the next unlock.
          }
        }
        await requireZone();
        if (ticket === generation) {
          openedZone = sealedZone ?? zone;
          onUnlocked(payload.mnemonic);
          stage = "open";
        }
      } catch (error) {
        if (ticket === generation) lock();
        throw error;
      } finally {
        wipeBytes(share);
        wipeBytes(zoneSecret);
        candidates?.forEach(wipeBytes);
        wipeBytes(deviceShare);
        busy = false;
      }
    },
  };
}
