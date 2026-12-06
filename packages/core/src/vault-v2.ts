import { gcm } from "@noble/ciphers/aes.js";
import { bytesToUtf8, utf8ToBytes } from "@noble/ciphers/utils.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { scryptAsync } from "@noble/hashes/scrypt.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { VaultError } from "./errors.js";
import { normalizeMnemonic, wipeBytes } from "./mnemonic.js";
import { assertShadeZone, type ShadeZone } from "./shade-zone.js";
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

/**
 * Public grid for a "live zone" vault (see deriveZoneShare*). It holds the cell
 * size and the radius only, never a location. Cells are at least as large as
 * the radius, so any fix inside the zone falls in the centre cell or one of its
 * eight neighbours.
 */
export type ZoneGrid = { version: 1; cellLat: number; cellLon: number; radiusMeters: number };

export type VaultKeySplit = {
  version: 1;
  kdf: "hkdf-sha256";
  /** Present when the zone share comes from the live location (no zone record is stored). */
  zoneGrid?: ZoneGrid;
  /** base64, 16 bytes */
  salt: string;
  /** Names of the shares needed to open the vault, in canonical order. Always starts with "password". */
  shares: VaultShareName[];
  /**
   * Device-share recovery wrap (additive). Present when the vault has passkey, zone
   * and device shares: the device share sealed under HKDF(password key, passkey or
   * recovery share, zone share). Opening it needs password + recovery code + zone,
   * so the recovery code stands in for BOTH the passkey and the device share.
   */
  deviceRecovery?: { nonce: string; ciphertext: string };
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
  /** Pending live-zone move (see zone-move.ts). */
  pendingZoneMove?: unknown;
};

/** Payload of a live-zone vault: v1 payload plus the exact zone (only ever inside the ciphertext). */
export type VaultPayloadV2 = VaultPayloadV1 & { shadeZone?: ShadeZone };

/** Any stored vault format this build can open. */
export type EncryptedVaultAny = EncryptedVaultV1 | EncryptedVaultV2;

export type VaultShares = {
  /** PRF output or decoded recovery code. */
  passkey?: Uint8Array;
  /** From deriveZoneSecret(zone) (legacy zone vaults only). */
  zone?: Uint8Array;
  /** Live-zone vaults: candidate shares from zoneSecretCandidates(fix, grid). Each is tried in turn. */
  zoneCandidates?: Uint8Array[];
  device?: Uint8Array;
};

export type EncryptVaultV2Options = {
  accountIndex?: number;
  createdAt?: Date;
  testOnlyKdf?: { N: number };
  shares: VaultShares;
  /**
   * Live zone: the zone share is derived from this zone's grid cell and the
   * exact zone is stored only INSIDE the encrypted payload. No zone record
   * with a stored key is written. Do not combine with shares.zone.
   */
  zone?: ShadeZone;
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

function gridInfo(grid: ZoneGrid | undefined): string {
  return grid ? `|grid:${grid.cellLat},${grid.cellLon},${grid.radiusMeters}` : "";
}

/** Combine the password key with the present shares. Exported for tests and the PC port. */
export function combineVaultShares(
  passwordKey: Uint8Array,
  shares: VaultShares,
  names: readonly VaultShareName[],
  salt: Uint8Array,
  zoneGrid?: ZoneGrid,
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
    return hkdf(sha256, ikm, salt, utf8ToBytes(INFO_PREFIX + names.join("+") + gridInfo(zoneGrid)), 32);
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
    validShareList(split.shares) &&
    (split.zoneGrid === undefined || (split.shares.includes("zone") && validZoneGrid(split.zoneGrid)))
  );
}

function validZoneGrid(grid: unknown): grid is ZoneGrid {
  if (typeof grid !== "object" || grid === null) return false;
  const g = grid as Partial<ZoneGrid>;
  return g.version === 1 && Number.isFinite(g.cellLat) && Number.isFinite(g.cellLon) &&
    (g.cellLat as number) > 0 && (g.cellLon as number) > 0 && Number.isFinite(g.radiusMeters);
}

/** True for a vault whose zone share comes from the live location (no zone record). */
export function hasLiveZone(vault: EncryptedVaultAny): vault is EncryptedVaultV2 & { keySplit: { zoneGrid: ZoneGrid } } {
  return vault.version === 2 && vault.keySplit.zoneGrid !== undefined;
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

const METERS_PER_DEGREE = 111_320;

/** Build the public grid for a zone. Cells are 1.1x the radius (at least 0.005 deg of latitude). */
export function zoneGridFor(zone: ShadeZone): ZoneGrid {
  if (!Number.isFinite(zone.latitude) || !Number.isFinite(zone.longitude) || !Number.isFinite(zone.radiusMeters) ||
      zone.radiusMeters <= 0 || Math.abs(zone.latitude) > 90 || Math.abs(zone.longitude) > 180) {
    throw new VaultError("Shade Zone is invalid.");
  }
  const cellLat = Math.max(0.005, (zone.radiusMeters * 1.1) / METERS_PER_DEGREE);
  const cos = Math.max(Math.cos((zone.latitude * Math.PI) / 180), 0.05);
  const round = (n: number) => Math.round(n * 1e7) / 1e7;
  return { version: 1, cellLat: round(cellLat), cellLon: round(cellLat / cos), radiusMeters: Math.round(zone.radiusMeters) };
}

function cellSecret(row: number, col: number, grid: ZoneGrid): Uint8Array {
  return hkdf(
    sha256,
    utf8ToBytes(`${row},${col}@${grid.cellLat},${grid.cellLon}`),
    utf8ToBytes("shade-zone-secret-v2"),
    utf8ToBytes("shade-wallet-vault-v2|zone"),
    32,
  );
}

function cellOf(point: { latitude: number; longitude: number }, grid: ZoneGrid): [number, number] {
  if (!Number.isFinite(point.latitude) || !Number.isFinite(point.longitude)) throw new VaultError("Shade Zone is invalid.");
  return [Math.round(point.latitude / grid.cellLat), Math.round(point.longitude / grid.cellLon)];
}

/**
 * Zone share for a live-zone vault, from the zone centre. Used at creation and
 * migration. The share is never stored; to open the vault again the device
 * must produce a real location fix in the zone (zoneSecretCandidates).
 */
export function deriveZoneShareForGrid(zone: ShadeZone, grid: ZoneGrid = zoneGridFor(zone)): Uint8Array {
  const [row, col] = cellOf(zone, grid);
  return cellSecret(row, col, grid);
}

/**
 * Candidate zone shares for a live fix: its own cell first, then the eight
 * neighbours. Callers should have passed the fix through the zone gate
 * (provider, mock, age, accuracy) first. Wipe the returned arrays after use.
 */
export function zoneSecretCandidates(fix: { latitude: number; longitude: number }, grid: ZoneGrid): Uint8Array[] {
  if (!validZoneGrid(grid)) throw new VaultError("Shade Zone is invalid.");
  const [row, col] = cellOf(fix, grid);
  const out = [cellSecret(row, col, grid)];
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr !== 0 || dc !== 0) out.push(cellSecret(row + dr, col + dc, grid));
    }
  }
  return out;
}

function recoveryWrapKey(passwordKey: Uint8Array, passkey: Uint8Array, zone: Uint8Array, salt: Uint8Array, grid?: ZoneGrid): Uint8Array {
  const ikm = new Uint8Array(SHARE_LENGTH * 3);
  ikm.set(passwordKey, 0);
  ikm.set(passkey, SHARE_LENGTH);
  ikm.set(zone, SHARE_LENGTH * 2);
  try {
    return hkdf(sha256, ikm, salt, utf8ToBytes(INFO_PREFIX + "device-recovery" + gridInfo(grid)), 32);
  } finally {
    wipeBytes(ikm);
  }
}

function wrapDeviceShare(passwordKey: Uint8Array, shares: VaultShares, salt: Uint8Array, grid?: ZoneGrid): { nonce: string; ciphertext: string } {
  const wrapKey = recoveryWrapKey(passwordKey, shares.passkey!, shares.zone!, salt, grid);
  const nonce = randomBytes(NONCE_LENGTH);
  try {
    return { nonce: toB64(nonce), ciphertext: toB64(gcm(wrapKey, nonce).encrypt(shares.device!)) };
  } finally {
    wipeBytes(wrapKey);
  }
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
  let { shares } = options;
  let zoneGrid: ZoneGrid | undefined;
  let liveZoneShare: Uint8Array | undefined;
  if (options.zone) {
    if (shares.zone || shares.zoneCandidates) throw new VaultError("A key share is invalid.");
    zoneGrid = zoneGridFor(options.zone);
    liveZoneShare = deriveZoneShareForGrid(options.zone, zoneGrid);
    shares = { ...shares, zone: liveZoneShare };
  }
  const names: VaultShareName[] = ["password"];
  for (const name of ["passkey", "zone", "device"] as const) {
    if (checkShare(shares[name])) names.push(name);
  }
  if (names.includes("passkey") !== Boolean(options.secondFactor)) {
    throw new VaultError("A key share is invalid.");
  }
  const payload: VaultPayloadV2 = {
    version: 1,
    mnemonic: phrase,
    createdAt: (options.createdAt ?? new Date()).toISOString(),
    accountIndex: options.accountIndex ?? 0,
    ...(options.zone ? { shadeZone: assertShadeZone(options.zone) } : {}),
  };
  const salt = randomBytes(SALT_LENGTH);
  const splitSalt = randomBytes(SALT_LENGTH);
  const nonce = randomBytes(NONCE_LENGTH);
  const passwordKey = await derivePasswordKey(password, salt, params);
  let key: Uint8Array | undefined;
  try {
    key = combineVaultShares(passwordKey, shares, names, splitSalt, zoneGrid);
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
      keySplit: {
        version: 1, kdf: "hkdf-sha256", salt: toB64(splitSalt), shares: names,
        ...(zoneGrid ? { zoneGrid } : {}),
      },
    };
    if (options.secondFactor) {
      vault.secondFactor = { ...options.secondFactor, hkdfSalt: vault.keySplit.salt };
    }
    if (names.includes("passkey") && names.includes("zone") && names.includes("device")) {
      vault.keySplit.deviceRecovery = wrapDeviceShare(passwordKey, shares, splitSalt, zoneGrid);
    }
    return vault;
  } finally {
    wipeBytes(passwordKey);
    if (key) wipeBytes(key);
    wipeBytes(liveZoneShare);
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
): Promise<VaultPayloadV2> {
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
    const grid = vault.keySplit.zoneGrid;
    const zoneOptions: (Uint8Array | undefined)[] = !names.includes("zone")
      ? [undefined]
      : grid && shares.zoneCandidates?.length
        ? shares.zoneCandidates
        : shares.zone ? [shares.zone] : [];
    if (zoneOptions.length === 0) throw new Error("missing share");
    for (const name of names) {
      if (name !== "password" && name !== "zone" && !shares[name]) throw new Error("missing share");
    }
    const salt = fromB64(saltB64);
    const splitSalt = fromB64(vault.keySplit.salt);
    const nonce = fromB64(vault.nonce);
    const ciphertext = fromB64(vault.ciphertext);
    if (nonce.length !== NONCE_LENGTH || splitSalt.length !== SALT_LENGTH) throw new Error("format");
    const passwordKey = await derivePasswordKey(password, salt, params);
    let key: Uint8Array | undefined;
    try {
      let plaintext: Uint8Array | undefined;
      for (const zoneShare of zoneOptions) {
        key = combineVaultShares(passwordKey, { ...shares, ...(zoneShare ? { zone: zoneShare } : {}) }, names, splitSalt, grid);
        try {
          plaintext = gcm(key, nonce).decrypt(ciphertext);
          break;
        } catch {
          wipeBytes(key);
          key = undefined;
        }
      }
      if (!plaintext) throw new Error("auth");
      const parsed = JSON.parse(bytesToUtf8(plaintext)) as VaultPayloadV2;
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
): Promise<VaultPayloadV2> {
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
  options: {
    testOnlyKdf?: { N: number };
    /**
     * Move to a live-zone vault: the zone share comes from this zone's grid
     * cell and the v1 zone record (key stored beside it) is dropped. Do not
     * also pass shares.zone. Refused while a zone change is pending.
     */
    zone?: ShadeZone;
  } = {},
): Promise<EncryptedVaultV2> {
  if (options.zone && vault.pendingZoneChange) throw new VaultError("Finish or cancel the pending Shade Zone change first.");
  const payload = await decryptVault(vault, password, shares.passkey ? { secondFactorShare: shares.passkey } : {});
  const next = await encryptVaultV2(payload.mnemonic, password, {
    createdAt: new Date(payload.createdAt),
    accountIndex: payload.accountIndex,
    ...(options.testOnlyKdf ? { testOnlyKdf: options.testOnlyKdf } : {}),
    shares,
    ...(options.zone ? { zone: options.zone } : {}),
    ...(vault.secondFactor
      ? { secondFactor: { version: 1 as const, kind: vault.secondFactor.kind, credentialId: vault.secondFactor.credentialId, prfSalt: vault.secondFactor.prfSalt } }
      : {}),
  });
  if (vault.shadeZone && !options.zone) next.shadeZone = vault.shadeZone;
  if (vault.pendingZoneChange) next.pendingZoneChange = vault.pendingZoneChange;
  return next;
}

/**
 * Recover the device share from the recovery wrap. Needs the password, the
 * recovery code (passkey share) and the zone (candidates for live zones). Wrong
 * inputs fail with the generic vault error. Wipe the result after use.
 */
async function unwrapDeviceShare(vault: EncryptedVaultV2, password: string, shares: VaultShares): Promise<Uint8Array> {
  const wrap = vault.keySplit.deviceRecovery;
  const grid = vault.keySplit.zoneGrid;
  const zones = grid && shares.zoneCandidates?.length ? shares.zoneCandidates : shares.zone ? [shares.zone] : [];
  if (!wrap || !shares.passkey || shares.passkey.length !== SHARE_LENGTH || zones.length === 0) {
    throw new VaultError("Vault could not be opened.");
  }
  const { salt: saltB64, ...params } = vault.kdfParams;
  const passwordKey = await derivePasswordKey(password, fromB64(saltB64), params);
  try {
    for (const zone of zones) {
      const k = recoveryWrapKey(passwordKey, shares.passkey, zone, fromB64(vault.keySplit.salt), grid);
      try {
        return gcm(k, fromB64(wrap.nonce)).decrypt(fromB64(wrap.ciphertext));
      } catch {
        // try the next candidate
      } finally {
        wipeBytes(k);
      }
    }
  } finally {
    wipeBytes(passwordKey);
  }
  throw new VaultError("Vault could not be opened.");
}

/**
 * #145-era vaults were sealed before the recovery wrap existed. On any unlock
 * that already holds the password, the passkey/recovery share, the zone and the
 * device share (no recovery code typing needed: the passkey share IS the
 * recovery-code share), add `keySplit.deviceRecovery`. Verifies the shares by
 * opening the vault first. Returns the vault unchanged if it already has the
 * wrap or cannot take one (needs passkey + zone + device). Additive only.
 */
export async function addDeviceRecoveryWrap(vault: EncryptedVaultV2, password: string, shares: VaultShares): Promise<EncryptedVaultV2> {
  const names = vault.keySplit.shares;
  if (vault.keySplit.deviceRecovery || !names.includes("passkey") || !names.includes("zone") || !names.includes("device")) return vault;
  if (!shares.passkey || shares.passkey.length !== SHARE_LENGTH || !shares.device) throw new VaultError("Vault could not be opened.");
  const grid = vault.keySplit.zoneGrid;
  const zones = grid && shares.zoneCandidates?.length ? shares.zoneCandidates : shares.zone ? [shares.zone] : [];
  const { salt: saltB64, ...params } = vault.kdfParams;
  const splitSalt = fromB64(vault.keySplit.salt);
  const passwordKey = await derivePasswordKey(password, fromB64(saltB64), params);
  try {
    for (const zone of zones) {
      const key = combineVaultShares(passwordKey, { ...shares, zone }, names, splitSalt, grid);
      let ok = false;
      try {
        gcm(key, fromB64(vault.nonce)).decrypt(fromB64(vault.ciphertext));
        ok = true;
      } catch {
        // try the next candidate
      } finally {
        wipeBytes(key);
      }
      if (ok) {
        const deviceRecovery = wrapDeviceShare(passwordKey, { ...shares, zone }, splitSalt, grid);
        return { ...vault, keySplit: { ...vault.keySplit, deviceRecovery } };
      }
    }
  } finally {
    wipeBytes(passwordKey);
  }
  throw new VaultError("Vault could not be opened.");
}

/**
 * Lost device share (new phone, Keystore reset): re-enroll a new one. Needs the
 * password, the recovery code and the zone; nothing else is relaxed. The vault
 * is re-sealed under the new device share with fresh salts. Returns the new
 * vault and the envelope the host must persist. Honest trade-off: after this,
 * the recovery code alone stands in for both the passkey and the device share.
 */
export async function reenrollDeviceShare(
  vault: EncryptedVaultV2,
  password: string,
  shares: VaultShares,
  provider: Pick<DeviceShareProvider, "enroll">,
  options: { testOnlyKdf?: { N: number } } = {},
): Promise<{ vault: EncryptedVaultV2; deviceShare: DeviceShareEnvelope; payload: VaultPayloadV2 }> {
  if (!vault.keySplit.shares.includes("device") || !vault.keySplit.shares.includes("passkey") || !hasLiveZone(vault)) {
    throw new VaultError("Vault could not be opened.");
  }
  const oldDevice = await unwrapDeviceShare(vault, password, shares);
  let fresh: { share: Uint8Array; envelope: DeviceShareEnvelope } | undefined;
  try {
    const payload = await decryptVaultV2(vault, password, { ...shares, device: oldDevice });
    if (!payload.shadeZone) throw new VaultError("Vault could not be opened.");
    fresh = await provider.enroll();
    const { zoneCandidates: _c, zone: _z, ...rest } = shares;
    const next = await encryptVaultV2(payload.mnemonic, password, {
      accountIndex: payload.accountIndex,
      createdAt: new Date(payload.createdAt),
      ...(options.testOnlyKdf ? { testOnlyKdf: options.testOnlyKdf } : {}),
      shares: { ...rest, device: fresh.share },
      zone: payload.shadeZone,
      ...(vault.secondFactor
        ? { secondFactor: { version: 1 as const, kind: vault.secondFactor.kind, credentialId: vault.secondFactor.credentialId, prfSalt: vault.secondFactor.prfSalt } }
        : {}),
    });
    if (vault.pendingZoneChange) next.pendingZoneChange = vault.pendingZoneChange;
    if (vault.pendingZoneMove) next.pendingZoneMove = vault.pendingZoneMove;
    return { vault: next, deviceShare: fresh.envelope, payload };
  } finally {
    wipeBytes(oldDevice);
    wipeBytes(fresh?.share);
  }
}
