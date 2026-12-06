import { gcm } from "@noble/ciphers/aes.js";
import { scryptAsync } from "@noble/hashes/scrypt.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToUtf8, utf8ToBytes } from "@noble/ciphers/utils.js";
import { VaultError } from "./errors.js";
import { normalizeMnemonic, wipeBytes } from "./mnemonic.js";

export const VAULT_KIND = "shade-wallet-vault" as const;
export const VAULT_VERSION = 1 as const;

/** Production scrypt parameters: ~32k iterations of the mixing loop (N). */
export const DEFAULT_SCRYPT_PARAMS = {
  N: 32_768,
  r: 8,
  p: 1,
  dkLen: 32,
} as const;

/** Reject vaults whose stored N is below this (trivial KDF). */
export const MIN_SCRYPT_N = 16_384;

export const MIN_PASSWORD_LENGTH = 8;

const SALT_LENGTH = 16;
const NONCE_LENGTH = 12;

export type ScryptParams = {
  N: number;
  r: number;
  p: number;
  dkLen: number;
};

export type EncryptedVaultV1 = {
  version: typeof VAULT_VERSION;
  kind: typeof VAULT_KIND;
  kdf: "scrypt";
  kdfParams: ScryptParams & { salt: string };
  cipher: "aes-256-gcm";
  nonce: string;
  ciphertext: string;
  /**
   * Optional encrypted Shade Zone (center + radius). Never plaintext.
   * Present only when the owner opted in at create or import.
   */
  shadeZone?: {
    version: 1;
    kind: "shade-zone-v1";
    cipher: "aes-256-gcm";
    key: string;
    nonce: string;
    ciphertext: string;
  };
  /**
   * Optional pending Shade Zone change (delayed, MAC-protected). See
   * zone-change.ts and docs/ZONE-HARDENING.md. Opaque to the vault layer.
   */
  pendingZoneChange?: unknown;
  /**
   * Present when opt-in passkey 2FA is enabled. Public metadata only
   * (credential id, salts). The PRF share is never stored.
   */
  secondFactor?: VaultSecondFactor;
};

export type VaultSecondFactor = {
  version: 1;
  kind: "webauthn-prf";
  credentialId: string;
  prfSalt: string;
  hkdfSalt: string;
};

export type VaultPayloadV1 = {
  version: 1;
  mnemonic: string;
  createdAt: string;
  accountIndex: number;
};

export type EncryptVaultOptions = {
  accountIndex?: number;
  createdAt?: Date;
  /**
   * Weaker scrypt N, only for unit tests that need many round-trips.
   * Production create/import must leave this unset.
   */
  testOnlyKdf?: { N: number };
  /**
   * 32-byte second-factor share (WebAuthn PRF output or recovery code).
   * When set, the AES key is HKDF(scrypt(password) || share).
   */
  secondFactorShare?: Uint8Array;
  /** Required together with secondFactorShare (credential id + PRF salt). */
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

function assertPassword(password: string): void {
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
    throw new VaultError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  }
}

function assertScryptParams(params: ScryptParams, mode: "encrypt" | "decrypt"): void {
  const minN = mode === "encrypt" ? MIN_SCRYPT_N : 1024;
  if (!Number.isInteger(params.N) || params.N < minN || (params.N & (params.N - 1)) !== 0) {
    throw new VaultError("Unsupported scrypt N.");
  }
  if (params.r !== 8 || params.p !== 1 || params.dkLen !== 32) {
    throw new VaultError("Unsupported scrypt parameters.");
  }
}

const HKDF_INFO = utf8ToBytes("shade-wallet-vault-2fa-v1");
const SHARE_LENGTH = 32;
const HKDF_SALT_LENGTH = 16;

async function deriveKey(
  password: string,
  salt: Uint8Array,
  params: ScryptParams,
): Promise<Uint8Array> {
  return scryptAsync(password, salt, {
    N: params.N,
    r: params.r,
    p: params.p,
    dkLen: params.dkLen,
  });
}

/** Combine the scrypt password key with a 32-byte second-factor share. */
export function wrapVaultKey(passwordKey: Uint8Array, share: Uint8Array, hkdfSalt: Uint8Array): Uint8Array {
  if (share.length !== SHARE_LENGTH || hkdfSalt.length !== HKDF_SALT_LENGTH) {
    throw new VaultError("Second-factor share is invalid.");
  }
  const ikm = new Uint8Array(passwordKey.length + share.length);
  ikm.set(passwordKey);
  ikm.set(share, passwordKey.length);
  try {
    return hkdf(sha256, ikm, hkdfSalt, HKDF_INFO, 32);
  } finally {
    wipeBytes(ikm);
  }
}

async function deriveVaultAesKey(
  password: string,
  salt: Uint8Array,
  params: ScryptParams,
  share: Uint8Array | undefined,
  hkdfSalt: Uint8Array | undefined,
): Promise<Uint8Array> {
  const passwordKey = await deriveKey(password, salt, params);
  if (!share) {
    return passwordKey;
  }
  if (!hkdfSalt) {
    wipeBytes(passwordKey);
    throw new VaultError("Second-factor share is invalid.");
  }
  try {
    return wrapVaultKey(passwordKey, share, hkdfSalt);
  } finally {
    wipeBytes(passwordKey);
  }
}

export function hasSecondFactor(vault: { secondFactor?: VaultSecondFactor }): boolean {
  const f = vault.secondFactor;
  return Boolean(
    f &&
      f.version === 1 &&
      f.kind === "webauthn-prf" &&
      typeof f.credentialId === "string" &&
      typeof f.prfSalt === "string" &&
      typeof f.hkdfSalt === "string",
  );
}

/**
 * Encrypt a mnemonic into a versioned vault document.
 * The returned object is safe to persist; it does not contain the phrase
 * or the password. Never log the mnemonic or password.
 */
export async function encryptVault(
  mnemonic: string,
  password: string,
  options: EncryptVaultOptions = {},
): Promise<EncryptedVaultV1> {
  assertPassword(password);
  const { phrase } = normalizeMnemonic(mnemonic);

  const params: ScryptParams = {
    ...DEFAULT_SCRYPT_PARAMS,
    ...(options.testOnlyKdf ? { N: options.testOnlyKdf.N } : {}),
  };
  if (options.testOnlyKdf) {
    // Tests may go below MIN_SCRYPT_N, but not into a trivial range.
    if (!Number.isInteger(params.N) || params.N < 1024 || (params.N & (params.N - 1)) !== 0) {
      throw new VaultError("Unsupported scrypt N.");
    }
  } else {
    assertScryptParams(params, "encrypt");
  }

  const payload: VaultPayloadV1 = {
    version: 1,
    mnemonic: phrase,
    createdAt: (options.createdAt ?? new Date()).toISOString(),
    accountIndex: options.accountIndex ?? 0,
  };

  const share = options.secondFactorShare;
  if (share && (share.length !== SHARE_LENGTH || !options.secondFactor)) {
    throw new VaultError("Second-factor share is invalid.");
  }
  const salt = randomBytes(SALT_LENGTH);
  const nonce = randomBytes(NONCE_LENGTH);
  const hkdfSalt = share ? randomBytes(HKDF_SALT_LENGTH) : undefined;
  const key = await deriveVaultAesKey(password, salt, params, share, hkdfSalt);
  try {
    const aes = gcm(key, nonce);
    const plaintext = utf8ToBytes(JSON.stringify(payload));
    const ciphertext = aes.encrypt(plaintext);
    wipeBytes(plaintext);
    const vault: EncryptedVaultV1 = {
      version: VAULT_VERSION,
      kind: VAULT_KIND,
      kdf: "scrypt",
      kdfParams: { ...params, salt: toB64(salt) },
      cipher: "aes-256-gcm",
      nonce: toB64(nonce),
      ciphertext: toB64(ciphertext),
    };
    if (share && options.secondFactor && hkdfSalt) {
      vault.secondFactor = { ...options.secondFactor, hkdfSalt: toB64(hkdfSalt) };
    }
    return vault;
  } finally {
    wipeBytes(key);
    wipeBytes(salt);
    wipeBytes(nonce);
    if (hkdfSalt) wipeBytes(hkdfSalt);
  }
}

/**
 * Decrypt a vault with the password. Throws VaultError on a wrong
 * password, a tampered document, or an unsupported format. The error
 * does not say which of those happened, so it cannot be used to
 * distinguish a bad password from a corrupted file.
 */
export type DecryptVaultOptions = {
  /** 32-byte PRF output or decoded recovery code. Required when 2FA is enabled. */
  secondFactorShare?: Uint8Array;
};

export async function decryptVault(
  vault: EncryptedVaultV1,
  password: string,
  options: DecryptVaultOptions = {},
): Promise<VaultPayloadV1> {
  if (typeof password !== "string" || password.length === 0) {
    throw new VaultError("Vault could not be opened.");
  }
  try {
    if (!vault || vault.kind !== VAULT_KIND || vault.version !== VAULT_VERSION) {
      throw new Error("format");
    }
    if (vault.kdf !== "scrypt" || vault.cipher !== "aes-256-gcm") {
      throw new Error("format");
    }
    const { salt: saltB64, ...params } = vault.kdfParams;
    assertScryptParams(params, "decrypt");
    const salt = fromB64(saltB64, "salt");
    const nonce = fromB64(vault.nonce, "nonce");
    const ciphertext = fromB64(vault.ciphertext, "ciphertext");
    if (nonce.length !== NONCE_LENGTH) {
      throw new Error("format");
    }
    const needsShare = hasSecondFactor(vault);
    if (needsShare && !options.secondFactorShare) {
      throw new VaultError("This wallet requires a passkey or recovery code to open.");
    }
    const hkdfSalt = needsShare && vault.secondFactor ? fromB64(vault.secondFactor.hkdfSalt, "hkdfSalt") : undefined;
    const key = await deriveVaultAesKey(
      password,
      salt,
      params,
      needsShare ? options.secondFactorShare : undefined,
      hkdfSalt,
    );
    try {
      const aes = gcm(key, nonce);
      const plaintext = aes.decrypt(ciphertext);
      const parsed = JSON.parse(bytesToUtf8(plaintext)) as VaultPayloadV1;
      wipeBytes(plaintext);
      if (parsed.version !== 1 || typeof parsed.mnemonic !== "string") {
        throw new Error("format");
      }
      normalizeMnemonic(parsed.mnemonic);
      if (typeof parsed.createdAt !== "string" || typeof parsed.accountIndex !== "number") {
        throw new Error("format");
      }
      return parsed;
    } finally {
      wipeBytes(key);
    }
  } catch (err) {
    if (err instanceof VaultError && err.message.includes("passkey or recovery code")) {
      throw err;
    }
    throw new VaultError("Vault could not be opened.");
  }
}

/** True if the value looks like a Shade vault document (not if it decrypts). */
export function isEncryptedVault(value: unknown): value is EncryptedVaultV1 {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Partial<EncryptedVaultV1>;
  return v.kind === VAULT_KIND && v.version === VAULT_VERSION && v.kdf === "scrypt";
}
