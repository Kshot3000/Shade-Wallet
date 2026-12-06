import { gcm } from "@noble/ciphers/aes.js";
import { bytesToUtf8, utf8ToBytes } from "@noble/ciphers/utils.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { scryptAsync } from "@noble/hashes/scrypt.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { VaultError } from "./errors.js";
import { normalizeMnemonic, wipeBytes } from "./mnemonic.js";
import type { ShadeZone } from "./shade-zone.js";
import {
  DEFAULT_SCRYPT_PARAMS,
  MIN_PASSWORD_LENGTH,
  MIN_SCRYPT_N,
  VAULT_KIND,
  decryptVault,
  type EncryptedVaultV1,
  type ScryptParams,
  type VaultPayloadV1,
  type VaultSecondFactor,
} from "./vault.js";

/**
 * Vault format v2: the AES-256-GCM key is derived from independent shares.
 * Every share that the vault lists is required to open it; a missing or
 * wrong share changes the key and the GCM tag check fails.
 *
 *   password : scrypt(password, salt)            (memory-hard KDF, as in v1)
 *   passkey  : 32-byte WebAuthn PRF output       (or the recovery code, the same bytes)
 *   zone     : 32-byte secret from the Shade Zone cell (see deriveZoneSecret)
 *   device   : optional 32-byte share held by a hardware keystore
 *
 * key = HKDF-SHA256(ikm = concat(share outputs in canonical order),
 *                   salt = keySplit.salt, info = "shade-wallet-vault-v2|" + share names)
 * All share outputs are exactly 32 bytes, so the concatenation is unambiguous.
 * See docs/PQ-AUDIT.md for honest per-share strengths.
 */
export const VAULT_VERSION_V2 = 2 as const;

export type VaultShareName = "password" | "passkey" | "zone" | "device";
const SHARE_ORDER: readonly VaultShareName[] = ["password", "passkey", "zone", "device"];
const SHARE_LENGTH = 32;
const SALT_LENGTH = 16;
const NONCE_LENGTH = 12;
const INFO_PREFIX = "shade-wallet-vault-v2|";
const PASSKEY_REQUIRED = "This wallet requires a passkey or recovery code to open.";

/** Opaque wrapped device share kept by the host app next to the vault (Android Keystore envelope today). */
export type DeviceShareEnvelope = { version: 1; iv: string; ciphertext: string };

/**
 * Pluggable device share. Android Keystore implements it on the phone
 * (apps/android/src/device-keystore.ts). The PC side can implement it later
 * with a DPAPI/TPM-backed store such as Electron safeStorage. Implementations
 * return exactly 32 bytes and must never log them.
 */
export type DeviceShareProvider = {
  /** Create a fresh random 32-byte share and an envelope the host can persist. */
  enroll(): Promise<{ share: Uint8Array; envelope: DeviceShareEnvelope }>;
  /** Read the share back from a stored envelope (may require user authentication). */
  read(envelope: DeviceShareEnvelope): Promise<Uint8Array>;
};

export type VaultKeySplit = {
  version: 1;
  kdf: "hkdf-sha256";
  /** base64, 16 bytes */
  salt: string;
  /** Names of the shares needed to open the vault, in canonical order. Always starts with "password". */
  shares: VaultShareName[];
};

export type EncryptedVaultV2 = {
  version: typeof VAULT_VERSION_V2;
  kind: typeof VAULT_KIND;
  kdf: "scrypt";
  kdfParams: ScryptParams & { salt: string };
  cipher: "aes-256-gcm";
  nonce: string;
  ciphertext: string;
  keySplit: VaultKeySplit;
  /** Public passkey metadata, same shape as v1 (hkdfSalt mirrors keySplit.salt). */
  secondFactor?: VaultSecondFactor;
  shadeZone?: EncryptedVaultV1["shadeZone"];
  pendingZoneChange?: unknown;
};

/** Any stored vault format this build can open. */
export type EncryptedVaultAny = EncryptedVaultV1 | EncryptedVaultV2;

export type VaultShares = {
  /** PRF output or decoded recovery code. */
  passkey?: Uint8Array;
  /** From deriveZoneSecret(zone). */
  zone?: Uint8Array;
  device?: Uint8Array;
};

export type EncryptVaultV2Options = {
  accountIndex?: number;
  createdAt?: Date;
  testOnlyKdf?: { N: number };
  shares: VaultShares;
  /** Required with shares.passkey (credential id + PRF salt). */
  secondFactor?: Omit<VaultSecondFactor, "hkdfSalt">;
};

function randomBytes(length: number): Uint8Array {
  const out = new Uint8Array(length);
  crypto.getRandomValues(out);
  return out;
}

function toB64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64");
}

function fromB64(value: string): Uint8Array {
  if (typeof value !== "string") throw new Error("format");
  const buf = Buffer.from(value, "base64");
  if (buf.length === 0 && value.length > 0) throw new Error("format");
  return new Uint8Array(buf);
}

function checkShare(share: Uint8Array | undefined): share is Uint8Array {
  if (share === undefined) return false;
  if (!(share instanceof Uint8Array) || share.length !== SHARE_LENGTH) {
    throw new VaultError("A key share is invalid.");
  }
  return true;
}

/** Combine the password key with the present shares. Exported for tests and the PC port. */
export function combineVaultShares(
  passwordKey: Uint8Array,
  shares: VaultShares,
  names: readonly VaultShareName[],
  salt: Uint8Array,
): Uint8Array {
  if (passwordKey.length !== SHARE_LENGTH || salt.length !== SALT_LENGTH) {
    throw new VaultError("A key share is invalid.");
  }
  const parts: Uint8Array[] = [];
  for (const name of names) {
    const part = name === "password" ? passwordKey : shares[name];
    if (!part || part.length !== SHARE_LENGTH) throw new VaultError("A key share is invalid.");
    parts.push(part);
  }
  const ikm = new Uint8Array(parts.length * SHARE_LENGTH);
  parts.forEach((part, i) => ikm.set(part, i * SHARE_LENGTH));
  try {
    return hkdf(sha256, ikm, salt, utf8ToBytes(INFO_PREFIX + names.join("+")), 32);
  } finally {
    wipeBytes(ikm);
  }
}

/** Names of the shares a stored vault needs (v1: password and, if enabled, passkey). */
export function requiredVaultShares(vault: EncryptedVaultAny): VaultShareName[] {
  if (vault.version === 2) return [...vault.keySplit.shares];
  return vault.secondFactor ? ["password", "passkey"] : ["password"];
}

export function isEncryptedVaultV2(value: unknown): value is EncryptedVaultV2 {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Partial<EncryptedVaultV2>;
  const split = v.keySplit;
  return (
    v.kind === VAULT_KIND &&
    v.version === VAULT_VERSION_V2 &&
    v.kdf === "scrypt" &&
    typeof split === "object" &&
    split !== null &&
    split.version === 1 &&
    split.kdf === "hkdf-sha256" &&
    typeof split.salt === "string" &&
    validShareList(split.shares)
  );
}

function validShareList(list: unknown): list is VaultShareName[] {
  if (!Array.isArray(list) || list[0] !== "password") return false;
  let last = -1;
  for (const name of list) {
    const idx = SHARE_ORDER.indexOf(name);
    if (idx <= last) return false;
    last = idx;
  }
  return true;
}

/** True for any vault (v1 or v2) this build can open. */
export function isEncryptedVaultAny(value: unknown): value is EncryptedVaultAny {
  if (isEncryptedVaultV2(value)) return true;
  if (typeof value !== "object" || value === null) return false;
  const v = value as Partial<EncryptedVaultV1>;
  return v.kind === VAULT_KIND && v.version === 1 && v.kdf === "scrypt";
}

/**
 * Derive the 32-byte zone share from a Shade Zone. The centre is snapped to a
 * grid cell (default 0.005 degrees, roughly 550 m) so the value does not depend
 * on sub-cell noise. Honest strength: a location cell is only about 10 to 22
 * bits of guessing work, so this share binds the vault to a place; it does not
 * add real entropy against an attacker who knows the area.
 */
export function deriveZoneSecret(zone: ShadeZone, cellDegrees = 0.005): Uint8Array {
  if (!Number.isFinite(zone.latitude) || !Number.isFinite(zone.longitude) || !(cellDegrees > 0)) {
    throw new VaultError("Shade Zone is invalid.");
  }
  const row = Math.round(zone.latitude / cellDegrees);
  const col = Math.round(zone.longitude / cellDegrees);
  return hkdf(
    sha256,
    utf8ToBytes(`${row},${col}@${cellDegrees}`),
    utf8ToBytes("shade-zone-secret-v1"),
    utf8ToBytes("shade-wallet-vault-v2|zone"),
    32,
  );
}

async function derivePasswordKey(password: string, salt: Uint8Array, params: ScryptParams): Promise<Uint8Array> {
  return scryptAsync(password, salt, { N: params.N, r: params.r, p: params.p, dkLen: params.dkLen });
}

/** Encrypt a mnemonic into a v2 vault. The password share is always present. */
export async function encryptVaultV2(
  mnemonic: string,
  password: string,
  options: EncryptVaultV2Options,
): Promise<EncryptedVaultV2> {
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
    throw new VaultError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  }
  const { phrase } = normalizeMnemonic(mnemonic);
  const params: ScryptParams = { ...DEFAULT_SCRYPT_PARAMS, ...(options.testOnlyKdf ? { N: options.testOnlyKdf.N } : {}) };
  const minN = options.testOnlyKdf ? 1024 : MIN_SCRYPT_N;
  if (!Number.isInteger(params.N) || params.N < minN || (params.N & (params.N - 1)) !== 0) {
    throw new VaultError("Unsupported scrypt N.");
  }
  const { shares } = options;
  const names: VaultShareName[] = ["password"];
  for (const name of ["passkey", "zone", "device"] as const) {
    if (checkShare(shares[name])) names.push(name);
  }
  if (names.includes("passkey") !== Boolean(options.secondFactor)) {
    throw new VaultError("A key share is invalid.");
  }
  const payload: VaultPayloadV1 = {
    version: 1,
    mnemonic: phrase,
    createdAt: (options.createdAt ?? new Date()).toISOString(),
    accountIndex: options.accountIndex ?? 0,
  };
  const salt = randomBytes(SALT_LENGTH);
  const splitSalt = randomBytes(SALT_LENGTH);
  const nonce = randomBytes(NONCE_LENGTH);
  const passwordKey = await derivePasswordKey(password, salt, params);
  let key: Uint8Array | undefined;
  try {
    key = combineVaultShares(passwordKey, shares, names, splitSalt);
    const plaintext = utf8ToBytes(JSON.stringify(payload));
    const ciphertext = gcm(key, nonce).encrypt(plaintext);
    wipeBytes(plaintext);
    const vault: EncryptedVaultV2 = {
      version: VAULT_VERSION_V2,
      kind: VAULT_KIND,
      kdf: "scrypt",
      kdfParams: { ...params, salt: toB64(salt) },
      cipher: "aes-256-gcm",
      nonce: toB64(nonce),
      ciphertext: toB64(ciphertext),
      keySplit: { version: 1, kdf: "hkdf-sha256", salt: toB64(splitSalt), shares: names },
    };
    if (options.secondFactor) {
      vault.secondFactor = { ...options.secondFactor, hkdfSalt: vault.keySplit.salt };
    }
    return vault;
  } finally {
    wipeBytes(passwordKey);
    if (key) wipeBytes(key);
  }
}

/**
 * Decrypt a v2 vault. Needs the password and every share the vault lists.
 * Errors do not say which share was wrong.
 */
export async function decryptVaultV2(
  vault: EncryptedVaultV2,
  password: string,
  shares: VaultShares = {},
): Promise<VaultPayloadV1> {
  if (typeof password !== "string" || password.length === 0) {
    throw new VaultError("Vault could not be opened.");
  }
  try {
    if (!isEncryptedVaultV2(vault) || vault.cipher !== "aes-256-gcm") throw new Error("format");
    const { salt: saltB64, ...params } = vault.kdfParams;
    if (params.r !== 8 || params.p !== 1 || params.dkLen !== 32 || !Number.isInteger(params.N) ||
        params.N < 1024 || (params.N & (params.N - 1)) !== 0) {
      throw new Error("format");
    }
    const names = vault.keySplit.shares;
    if (names.includes("passkey") && !shares.passkey) throw new VaultError(PASSKEY_REQUIRED);
    for (const name of names) {
      if (name !== "password" && !shares[name]) throw new Error("missing share");
    }
    const salt = fromB64(saltB64);
    const splitSalt = fromB64(vault.keySplit.salt);
    const nonce = fromB64(vault.nonce);
    const ciphertext = fromB64(vault.ciphertext);
    if (nonce.length !== NONCE_LENGTH || splitSalt.length !== SALT_LENGTH) throw new Error("format");
    const passwordKey = await derivePasswordKey(password, salt, params);
    let key: Uint8Array | undefined;
    try {
      key = combineVaultShares(passwordKey, shares, names, splitSalt);
      const plaintext = gcm(key, nonce).decrypt(ciphertext);
      const parsed = JSON.parse(bytesToUtf8(plaintext)) as VaultPayloadV1;
      wipeBytes(plaintext);
      if (parsed.version !== 1 || typeof parsed.mnemonic !== "string") throw new Error("format");
      normalizeMnemonic(parsed.mnemonic);
      if (typeof parsed.createdAt !== "string" || typeof parsed.accountIndex !== "number") throw new Error("format");
      return parsed;
    } finally {
      wipeBytes(passwordKey);
      if (key) wipeBytes(key);
    }
  } catch (err) {
    if (err instanceof VaultError && err.message === PASSKEY_REQUIRED) throw err;
    throw new VaultError("Vault could not be opened.");
  }
}

/** Open a v1 or v2 vault. v1 uses shares.passkey as its second-factor share. */
export async function decryptVaultAny(
  vault: EncryptedVaultAny,
  password: string,
  shares: VaultShares = {},
): Promise<VaultPayloadV1> {
  if (vault && vault.version === 2) return decryptVaultV2(vault, password, shares);
  return decryptVault(vault as EncryptedVaultV1, password, shares.passkey ? { secondFactorShare: shares.passkey } : {});
}

/** True when the vault is an older format that should be upgraded on the next unlock. */
export function needsVaultMigration(vault: EncryptedVaultAny): vault is EncryptedVaultV1 {
  return vault.version === 1;
}

/**
 * Migrate a v1 vault to v2 at unlock time. Opens the v1 vault (password +
 * passkey share, if it has one), then re-encrypts under a fresh salt with the
 * given shares. The Shade Zone record, any pending zone change and the passkey
 * metadata carry over unchanged. Pass `shares.zone` and `shares.device` to add
 * those layers. The caller persists the result only after it returns.
 */
export async function migrateVaultV1ToV2(
  vault: EncryptedVaultV1,
  password: string,
  shares: VaultShares,
  options: { testOnlyKdf?: { N: number } } = {},
): Promise<EncryptedVaultV2> {
  const payload = await decryptVault(vault, password, shares.passkey ? { secondFactorShare: shares.passkey } : {});
  const next = await encryptVaultV2(payload.mnemonic, password, {
    createdAt: new Date(payload.createdAt),
    accountIndex: payload.accountIndex,
    ...(options.testOnlyKdf ? { testOnlyKdf: options.testOnlyKdf } : {}),
    shares,
    ...(vault.secondFactor
      ? { secondFactor: { version: 1 as const, kind: vault.secondFactor.kind, credentialId: vault.secondFactor.credentialId, prfSalt: vault.secondFactor.prfSalt } }
      : {}),
  });
  if (vault.shadeZone) next.shadeZone = vault.shadeZone;
  if (vault.pendingZoneChange) next.pendingZoneChange = vault.pendingZoneChange;
  return next;
}
