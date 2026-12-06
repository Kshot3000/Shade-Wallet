import {
  encryptBaselineVaultV2, generateWalletMnemonic, MIN_PASSWORD_LENGTH, normalizeMnemonic, wipeBytes,
  type EncryptedVaultAny, type PrfProvider, type ShadeZone,
} from "@shade-wallet/core";
import { wrapDeviceShare, type DeviceShareEnvelope } from "./device-keystore.js";
import { captureNativeZone, checkNativeZone } from "./native-location.js";

import type { NfcAnchor } from "./nfc-anchor.js";

export type AndroidWalletRecord = {
  version: 1;
  walletId: string;
  network: "preview";
  vault: EncryptedVaultAny;
  deviceShare: DeviceShareEnvelope;
  nfcAnchor?: NfcAnchor;
};

export type EnrollmentStorage = {
  hasWallet(): boolean;
  create(record: AndroidWalletRecord): void;
};

export type EnrollmentRequest = {
  mode: "create" | "import";
  mnemonic?: string;
  password: string;
  radiusMeters: number;
};

type Dependencies = {
  capture: typeof captureNativeZone;
  check: typeof checkNativeZone;
  wrap: typeof wrapDeviceShare;
  encrypt: typeof encryptBaselineVaultV2;
};

const defaults: Dependencies = {
  capture: captureNativeZone,
  check: checkNativeZone,
  wrap: wrapDeviceShare,
  encrypt: encryptBaselineVaultV2,
};

export function androidEnrollment(storage: EnrollmentStorage, prf: PrfProvider, impl = defaults) {
  let enrolling = false;
  let recovery: string | undefined;
  return {
    async enroll(request: EnrollmentRequest): Promise<void> {
      if (enrolling || storage.hasWallet()) throw new Error("A Shade wallet already exists or setup is in progress.");
      if (request.password.length < MIN_PASSWORD_LENGTH) {
        throw new Error(`Use at least ${MIN_PASSWORD_LENGTH} password characters.`);
      }
      const mnemonic = request.mode === "import"
        ? normalizeMnemonic(request.mnemonic ?? "").phrase
        : generateWalletMnemonic();
      enrolling = true;
      try {
        const zone: ShadeZone = await impl.capture(request.radiusMeters);
        const walletId = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join("");
        // New wallets are vault v2: password + passkey + live zone + Keystore device share.
        const share = crypto.getRandomValues(new Uint8Array(32));
        let vault: EncryptedVaultAny;
        let recoveryCode: string;
        let deviceShare: DeviceShareEnvelope;
        try {
          ({ vault, recoveryCode } = await impl.encrypt(mnemonic, request.password, { shadeZone: zone, prf, deviceShare: share }));
          deviceShare = await impl.wrap(walletId, share);
        } finally {
          wipeBytes(share);
        }
        const confirmed = await impl.check(zone);
        if (!confirmed.allowed) throw new Error("Return to your Shade Zone to finish wallet setup.");
        storage.create({ version: 1, walletId, network: "preview", vault, deviceShare });
        recovery = recoveryCode;
      } finally {
        enrolling = false;
      }
    },
    takeRecoveryCode(): string | undefined {
      const code = recovery;
      recovery = undefined;
      return code;
    },
  };
}
