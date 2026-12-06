import { VaultError } from "./errors.js";
import { normalizeMnemonic, wipeBytes } from "./mnemonic.js";
import { assertShadeZone, attachShadeZone, hasShadeZone, type ShadeZone } from "./shade-zone.js";
import { MIN_PASSWORD_LENGTH, type EncryptVaultOptions, type EncryptedVaultV1, type VaultSecondFactor, encryptVault, hasSecondFactor } from "./vault.js";
import { encryptVaultV2, type EncryptedVaultV2 } from "./vault-v2.js";
import { PRF_UNAVAILABLE_MESSAGE, encodeRecoveryCode, type PrfProvider } from "./vault-2fa.js";

/**
 * Required baseline for every new Shade wallet (white paper v0.2,
 * section 4): Shade Zone + password + passkey (WebAuthn PRF). There is
 * no Basic or Standard tier, no password-only wallet and no TOTP.
 */
export const PRF_REQUIRED_FOR_NEW_WALLET_MESSAGE =
  "This device or passkey does not support the WebAuthn PRF extension, so it cannot create a Shade wallet. Every Shade wallet needs a Shade Zone, a password and a PRF passkey. There is no TOTP or password-only option.";

export const SHADE_ZONE_REQUIRED_MESSAGE =
  "Every Shade wallet needs a Shade Zone. Use your current location to set it before continuing.";

export type BaselineLayer = "shade-zone" | "password" | "passkey";

export type BaselineStatus = {
  /** True when the vault has all three required layers. */
  complete: boolean;
  shadeZone: boolean;
  /** Always true: every vault is password-encrypted. */
  password: true;
  passkey: boolean;
  /** Required layers this vault does not have (older wallets only). */
  missing: BaselineLayer[];
};

/**
 * Which required layers a stored vault has. A vault made before the
 * baseline was required may be missing the Shade Zone or the passkey; it
 * still opens with what it has (the upgrade prompt is a later change).
 */
export function baselineStatus(vault: { shadeZone?: unknown; secondFactor?: VaultSecondFactor }): BaselineStatus {
  const split = (vault as { keySplit?: { zoneGrid?: unknown } }).keySplit;
  const shadeZone = hasShadeZone(vault) || (split?.zoneGrid !== undefined && typeof split.zoneGrid === "object");
  const passkey = hasSecondFactor(vault);
  const missing: BaselineLayer[] = [];
  if (!shadeZone) missing.push("shade-zone");
  if (!passkey) missing.push("passkey");
  return { complete: missing.length === 0, shadeZone, password: true, passkey, missing };
}

const SHARE_LENGTH = 32;
const PRF_SALT_LENGTH = 32;

function toB64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64");
}

export type BaselineVaultInput = {
  shadeZone: ShadeZone | undefined;
  prf: PrfProvider | undefined;
};

/**
 * Encrypt a mnemonic into a vault that has the full required baseline:
 * the password and a WebAuthn PRF share are both key material, and the
 * Shade Zone is attached encrypted. Cheap checks (password length,
 * phrase, zone) run BEFORE the passkey prompt so a typo never leaves an
 * orphan passkey. If the authenticator has no PRF, nothing is created.
 * The recovery code (the PRF share) is returned once and never stored.
 */
export async function encryptBaselineVault(
  mnemonic: string,
  password: string,
  input: BaselineVaultInput,
  options: Pick<EncryptVaultOptions, "createdAt" | "accountIndex" | "testOnlyKdf"> = {},
): Promise<{ vault: EncryptedVaultV1; recoveryCode: string }> {
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
    throw new VaultError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  }
  normalizeMnemonic(mnemonic);
  if (!input.shadeZone) {
    throw new VaultError(SHADE_ZONE_REQUIRED_MESSAGE);
  }
  const zone = assertShadeZone(input.shadeZone);
  if (!input.prf) {
    throw new VaultError(PRF_REQUIRED_FOR_NEW_WALLET_MESSAGE);
  }

  const prfSalt = new Uint8Array(PRF_SALT_LENGTH);
  crypto.getRandomValues(prfSalt);
  let created: { credentialId: Uint8Array; share: Uint8Array };
  try {
    created = await input.prf.create({ prfSalt });
  } catch (err) {
    wipeBytes(prfSalt);
    const message = err instanceof Error ? err.message : "";
    // A cancelled / refused passkey keeps its own message; a missing PRF
    // extension is reported plainly as "this device cannot create a wallet".
    if (!message || message === PRF_UNAVAILABLE_MESSAGE || /PRF/.test(message)) {
      throw new VaultError(PRF_REQUIRED_FOR_NEW_WALLET_MESSAGE);
    }
    throw err;
  }
  try {
    if (!created?.share || created.share.length !== SHARE_LENGTH || !created.credentialId?.length) {
      throw new VaultError(PRF_REQUIRED_FOR_NEW_WALLET_MESSAGE);
    }
    const vault = await encryptVault(mnemonic, password, {
      ...options,
      secondFactorShare: created.share,
      secondFactor: {
        version: 1,
        kind: "webauthn-prf",
        credentialId: toB64(created.credentialId),
        prfSalt: toB64(prfSalt),
      },
    });
    const withZone = await attachShadeZone(vault, zone);
    return { vault: withZone, recoveryCode: encodeRecoveryCode(created.share) };
  } finally {
    if (created?.share) wipeBytes(created.share);
    if (created?.credentialId) wipeBytes(created.credentialId);
    wipeBytes(prfSalt);
  }
}

export type BaselineVaultV2Input = BaselineVaultInput & {
  /** Optional 32-byte device (Keystore) share. The caller wipes it and persists its envelope. */
  deviceShare?: Uint8Array;
};

/**
 * Create a new wallet as a v2 vault with the full baseline: password, PRF
 * passkey, live Shade Zone (the zone share comes from the zone's grid cell and
 * no zone record or stored zone key is written; the exact zone sits inside the
 * ciphertext) and, when given, a device share. Same ordering and recovery-code
 * rules as encryptBaselineVault. Opening it needs a real fix in the zone.
 */
export async function encryptBaselineVaultV2(
  mnemonic: string,
  password: string,
  input: BaselineVaultV2Input,
  options: { createdAt?: Date; accountIndex?: number; testOnlyKdf?: { N: number } } = {},
): Promise<{ vault: EncryptedVaultV2; recoveryCode: string }> {
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
    throw new VaultError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  }
  normalizeMnemonic(mnemonic);
  if (!input.shadeZone) throw new VaultError(SHADE_ZONE_REQUIRED_MESSAGE);
  const zone = assertShadeZone(input.shadeZone);
  if (!input.prf) throw new VaultError(PRF_REQUIRED_FOR_NEW_WALLET_MESSAGE);
  const prfSalt = new Uint8Array(PRF_SALT_LENGTH);
  crypto.getRandomValues(prfSalt);
  let created: { credentialId: Uint8Array; share: Uint8Array };
  try {
    created = await input.prf.create({ prfSalt });
  } catch (err) {
    wipeBytes(prfSalt);
    const message = err instanceof Error ? err.message : "";
    if (!message || message === PRF_UNAVAILABLE_MESSAGE || /PRF/.test(message)) {
      throw new VaultError(PRF_REQUIRED_FOR_NEW_WALLET_MESSAGE);
    }
    throw err;
  }
  try {
    if (!created?.share || created.share.length !== SHARE_LENGTH || !created.credentialId?.length) {
      throw new VaultError(PRF_REQUIRED_FOR_NEW_WALLET_MESSAGE);
    }
    const vault = await encryptVaultV2(mnemonic, password, {
      ...options,
      zone,
      shares: { passkey: created.share, ...(input.deviceShare ? { device: input.deviceShare } : {}) },
      secondFactor: {
        version: 1,
        kind: "webauthn-prf",
        credentialId: toB64(created.credentialId),
        prfSalt: toB64(prfSalt),
      },
    });
    return { vault, recoveryCode: encodeRecoveryCode(created.share) };
  } finally {
    if (created?.share) wipeBytes(created.share);
    if (created?.credentialId) wipeBytes(created.credentialId);
    wipeBytes(prfSalt);
  }
}
