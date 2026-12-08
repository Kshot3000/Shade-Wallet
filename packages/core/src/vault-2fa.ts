import { VaultError } from "./errors.js";
import { wipeBytes } from "./mnemonic.js";
import {
  type EncryptedVaultV1,
  type EncryptVaultOptions,
  type VaultSecondFactor,
  decryptVault,
  encryptVault,
  hasSecondFactor,
} from "./vault.js";
import {
  type EncryptedVaultV2,
  type VaultShares,
  decryptVaultV2,
  encryptVaultV2,
} from "./vault-v2.js";

export const PRF_UNAVAILABLE_MESSAGE =
  "This authenticator does not support the WebAuthn PRF extension. Shade will not enable 2FA without PRF, and does not offer TOTP.";

export const RECOVERY_CODE_PREFIX = "shade-rc1:";
const SHARE_LENGTH = 32;
const PRF_SALT_LENGTH = 32;

/**
 * Authenticator operations used to turn a passkey into a 32-byte key
 * share. The browser adapter lives in the extension; unit tests inject
 * a mock. Implementations must refuse (throw PRF_UNAVAILABLE_MESSAGE)
 * when the authenticator has no PRF extension — never fall back to TOTP
 * or to an accept/reject-only passkey.
 */
export type PrfProvider = {
  create(input: { prfSalt: Uint8Array }): Promise<{ credentialId: Uint8Array; share: Uint8Array }>;
  evaluate(input: { credentialId: Uint8Array; prfSalt: Uint8Array }): Promise<Uint8Array>;
};

function toB64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64");
}

function fromB64(value: string, label: string): Uint8Array {
  try {
    const buf = Buffer.from(value, "base64");
    if (buf.length === 0 && value.length > 0) {
      throw new Error("empty");
    }
    return new Uint8Array(buf);
  } catch {
    throw new VaultError(`Vault field "${label}" is not valid base64.`);
  }
}

function randomBytes(length: number): Uint8Array {
  const out = new Uint8Array(length);
  crypto.getRandomValues(out);
  return out;
}

export function encodeRecoveryCode(share: Uint8Array): string {
  if (share.length !== SHARE_LENGTH) {
    throw new VaultError("Recovery share is invalid.");
  }
  return RECOVERY_CODE_PREFIX + toB64(share);
}

export function decodeRecoveryCode(code: string): Uint8Array {
  const trimmed = code.trim();
  if (!trimmed.startsWith(RECOVERY_CODE_PREFIX)) {
    throw new VaultError("That recovery code is not valid.");
  }
  const share = fromB64(trimmed.slice(RECOVERY_CODE_PREFIX.length), "recovery");
  if (share.length !== SHARE_LENGTH) {
    throw new VaultError("That recovery code is not valid.");
  }
  return share;
}

export function readSecondFactor(vault: { secondFactor?: VaultSecondFactor }): VaultSecondFactor | null {
  return hasSecondFactor(vault) && vault.secondFactor ? vault.secondFactor : null;
}

/**
 * Re-encrypt a password-only vault so that opening it needs the
 * password and a second-factor share (PRF or recovery code).
 * Preserves an existing Shade Zone field. The recovery code is the
 * PRF share and is returned once — it is never stored.
 */
export async function enableWebAuthnPrf(
  vault: EncryptedVaultV1,
  password: string,
  prf: PrfProvider,
  options: { testOnlyKdf?: EncryptVaultOptions["testOnlyKdf"] } = {},
): Promise<{ vault: EncryptedVaultV1; recoveryCode: string }> {
  if (hasSecondFactor(vault)) {
    throw new VaultError("Passkey 2FA is already enabled on this wallet.");
  }
  const payload = await decryptVault(vault, password);
  const prfSalt = randomBytes(PRF_SALT_LENGTH);
  let created: { credentialId: Uint8Array; share: Uint8Array };
  try {
    created = await prf.create({ prfSalt });
  } catch (err) {
    const message = err instanceof Error ? err.message : PRF_UNAVAILABLE_MESSAGE;
    throw new VaultError(message.includes("PRF") || message.includes("TOTP") ? message : PRF_UNAVAILABLE_MESSAGE);
  }
  if (!created.share || created.share.length !== SHARE_LENGTH || !created.credentialId.length) {
    wipeBytes(created.share ?? new Uint8Array());
    throw new VaultError(PRF_UNAVAILABLE_MESSAGE);
  }
  try {
    const encrypted = await encryptVault(payload.mnemonic, password, {
      createdAt: new Date(payload.createdAt),
      accountIndex: payload.accountIndex,
      ...(options.testOnlyKdf ? { testOnlyKdf: options.testOnlyKdf } : {}),
      secondFactorShare: created.share,
      secondFactor: {
        version: 1,
        kind: "webauthn-prf",
        credentialId: toB64(created.credentialId),
        prfSalt: toB64(prfSalt),
      },
    });
    if (vault.shadeZone) {
      encrypted.shadeZone = vault.shadeZone;
    }
    if (vault.pendingZoneChange) {
      encrypted.pendingZoneChange = vault.pendingZoneChange;
    }
    return { vault: encrypted, recoveryCode: encodeRecoveryCode(created.share) };
  } finally {
    wipeBytes(created.share);
    wipeBytes(prfSalt);
    wipeBytes(created.credentialId);
  }
}

/**
 * H13 slice 3: post-hoc passkey opt-in for a v2 vault (the v1 path above
 * cannot re-encrypt v2). Opens the vault with the shares it already
 * requires (`currentShares`: zone / zoneCandidates / device, as at
 * unlock), creates the passkey, and re-seals under the same shares plus
 * the new passkey share. A live-zone vault is re-sealed from the exact
 * zone inside its payload, so no candidate guessing is involved. When
 * the vault then has passkey + zone + device, `encryptVaultV2` adds the
 * device-recovery wrap automatically. Pending zone change / move
 * records and a legacy zone record carry over unchanged. The recovery
 * code is the PRF share and is returned once — it is never stored.
 */
export async function enableWebAuthnPrfV2(
  vault: EncryptedVaultV2,
  password: string,
  currentShares: VaultShares,
  prf: PrfProvider,
  options: { testOnlyKdf?: { N: number } } = {},
): Promise<{ vault: EncryptedVaultV2; recoveryCode: string }> {
  if (hasSecondFactor(vault) || vault.keySplit.shares.includes("passkey")) {
    throw new VaultError("Passkey 2FA is already enabled on this wallet.");
  }
  if (currentShares.passkey) {
    throw new VaultError("A key share is invalid.");
  }
  const payload = await decryptVaultV2(vault, password, currentShares);
  const prfSalt = randomBytes(PRF_SALT_LENGTH);
  let created: { credentialId: Uint8Array; share: Uint8Array };
  try {
    created = await prf.create({ prfSalt });
  } catch (err) {
    const message = err instanceof Error ? err.message : PRF_UNAVAILABLE_MESSAGE;
    throw new VaultError(message.includes("PRF") || message.includes("TOTP") ? message : PRF_UNAVAILABLE_MESSAGE);
  }
  if (!created.share || created.share.length !== SHARE_LENGTH || !created.credentialId.length) {
    wipeBytes(created.share ?? new Uint8Array());
    throw new VaultError(PRF_UNAVAILABLE_MESSAGE);
  }
  try {
    const liveZone = vault.keySplit.zoneGrid !== undefined;
    if (liveZone && !payload.shadeZone) {
      throw new VaultError("Vault could not be opened.");
    }
    const { zoneCandidates: _candidates, zone: _zone, ...rest } = currentShares;
    const encrypted = await encryptVaultV2(payload.mnemonic, password, {
      createdAt: new Date(payload.createdAt),
      accountIndex: payload.accountIndex,
      ...(options.testOnlyKdf ? { testOnlyKdf: options.testOnlyKdf } : {}),
      shares: {
        ...rest,
        ...(!liveZone && currentShares.zone ? { zone: currentShares.zone } : {}),
        passkey: created.share,
      },
      ...(liveZone ? { zone: payload.shadeZone } : {}),
      secondFactor: {
        version: 1,
        kind: "webauthn-prf",
        credentialId: toB64(created.credentialId),
        prfSalt: toB64(prfSalt),
      },
    });
    if (vault.shadeZone) encrypted.shadeZone = vault.shadeZone;
    if (vault.pendingZoneChange) encrypted.pendingZoneChange = vault.pendingZoneChange;
    if (vault.pendingZoneMove) encrypted.pendingZoneMove = vault.pendingZoneMove;
    return { vault: encrypted, recoveryCode: encodeRecoveryCode(created.share) };
  } finally {
    wipeBytes(created.share);
    wipeBytes(prfSalt);
    wipeBytes(created.credentialId);
  }
}

export async function evaluatePrfShare(vault: { secondFactor?: VaultSecondFactor }, prf: PrfProvider): Promise<Uint8Array> {
  const factor = readSecondFactor(vault);
  if (!factor) {
    throw new VaultError("This wallet does not have passkey 2FA enabled.");
  }
  const credentialId = fromB64(factor.credentialId, "credentialId");
  const prfSalt = fromB64(factor.prfSalt, "prfSalt");
  const share = await prf.evaluate({ credentialId, prfSalt });
  if (share.length !== SHARE_LENGTH) {
    wipeBytes(share);
    throw new VaultError("The passkey did not return a usable PRF share.");
  }
  return share;
}
