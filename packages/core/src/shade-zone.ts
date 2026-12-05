import { gcm } from "@noble/ciphers/aes.js";
import { bytesToUtf8, utf8ToBytes } from "@noble/ciphers/utils.js";
import { NetworkError, VaultError } from "./errors.js";
import { wipeBytes } from "./mnemonic.js";
import type { EncryptedVaultV1 } from "./vault.js";

/** Mean Earth radius in meters (IUGG / common haversine value). */
const EARTH_RADIUS_M = 6_371_000;
const KEY_LENGTH = 32;
const NONCE_LENGTH = 12;

export const SHADE_ZONE_MIN_RADIUS_M = 50;
export const SHADE_ZONE_DEFAULT_RADIUS_M = 100;
export const SHADE_ZONE_MAX_RADIUS_M = 5_000;
export const SHADE_ZONE_KIND = "shade-zone-v1" as const;

export const SHADE_ZONE_SPOOF_NOTICE =
  "Browser location can be spoofed. A Shade Zone check on this device is not a guarantee that you are physically there.";

export type ShadeZone = {
  latitude: number;
  longitude: number;
  radiusMeters: number;
};

export type GeoFix = {
  latitude: number;
  longitude: number;
  /** Horizontal accuracy in meters. Required for a passing gate check. */
  accuracyMeters: number | null;
};

export type ShadeZoneGateReason = "permission-denied" | "unavailable" | "low-accuracy" | "outside-zone";

export type ShadeZoneGateResult =
  | {
      ok: true;
      shadeMode: true;
      reason: null;
      message: string;
      distanceMeters: number;
      accuracyMeters: number;
    }
  | {
      ok: false;
      shadeMode: false;
      reason: ShadeZoneGateReason;
      message: string;
      distanceMeters: number | null;
      accuracyMeters: number | null;
    };

/**
 * Encrypted Shade Zone record stored as a field on the vault blob.
 * Coordinates are never plaintext. The wrapping key is stored beside
 * the ciphertext so the zone can be checked *before* the password is
 * entered. That hides the point from logs and casual inspection; it
 * is not secrecy against someone who already has the full vault file.
 * The mnemonic stays sealed with the password (and 2FA, when enabled).
 */
export type EncryptedShadeZone = {
  version: 1;
  kind: typeof SHADE_ZONE_KIND;
  cipher: "aes-256-gcm";
  key: string;
  nonce: string;
  ciphertext: string;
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
    throw new VaultError(`Shade Zone field "${label}" is not valid base64.`);
  }
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** Great-circle distance in meters. */
export function haversineMeters(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
): number {
  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;
  const dLat = lat2 - lat1;
  const dLon = ((b.longitude - a.longitude) * Math.PI) / 180;
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLon * sinLon;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function assertShadeZone(zone: ShadeZone): ShadeZone {
  if (!isFiniteNumber(zone.latitude) || zone.latitude < -90 || zone.latitude > 90) {
    throw new NetworkError("Shade Zone latitude is invalid.");
  }
  if (!isFiniteNumber(zone.longitude) || zone.longitude < -180 || zone.longitude > 180) {
    throw new NetworkError("Shade Zone longitude is invalid.");
  }
  if (!isFiniteNumber(zone.radiusMeters) || !Number.isInteger(Math.round(zone.radiusMeters))) {
    throw new NetworkError("Shade Zone radius is invalid.");
  }
  const radius = Math.round(zone.radiusMeters);
  if (radius < SHADE_ZONE_MIN_RADIUS_M) {
    throw new NetworkError(
      `Shade Zone radius must be at least ${SHADE_ZONE_MIN_RADIUS_M} meters (default ${SHADE_ZONE_DEFAULT_RADIUS_M}).`,
    );
  }
  if (radius > SHADE_ZONE_MAX_RADIUS_M) {
    throw new NetworkError(`Shade Zone radius must be at most ${SHADE_ZONE_MAX_RADIUS_M} meters.`);
  }
  return { latitude: zone.latitude, longitude: zone.longitude, radiusMeters: radius };
}

function refused(
  reason: ShadeZoneGateReason,
  message: string,
  distanceMeters: number | null = null,
  accuracyMeters: number | null = null,
): ShadeZoneGateResult {
  return { ok: false, shadeMode: false, reason, message, distanceMeters, accuracyMeters };
}

export function shadeZoneGateMessage(reason: ShadeZoneGateReason): string {
  switch (reason) {
    case "permission-denied":
      return "Shade cannot open the wallet because location permission was denied. The Shade Zone is required to unlock. Grant location access and try again.";
    case "unavailable":
      return "Shade cannot open the wallet because your location is unavailable. The Shade Zone is required to unlock.";
    case "low-accuracy":
      return "Shade cannot open the wallet because this location fix is too inaccurate to confirm you are inside your Shade Zone. Try again outdoors, or increase the zone radius.";
    case "outside-zone":
      return "You are outside your Shade Zone, so Shade will not show unlock. Move into the zone you chose and try again.";
  }
}

/**
 * Decide whether a fix is inside the Shade Zone.
 * The device is inside only when distance + reported accuracy is still
 * within the radius (accuracy margin). Missing or oversized accuracy is
 * refused as low-accuracy — a huge accuracy circle must not be used to
 * walk past the gate.
 */
export function evaluateShadeZone(zone: ShadeZone, fix: GeoFix): ShadeZoneGateResult {
  const checked = assertShadeZone(zone);
  if (!isFiniteNumber(fix.latitude) || fix.latitude < -90 || fix.latitude > 90) {
    return refused("unavailable", shadeZoneGateMessage("unavailable"));
  }
  if (!isFiniteNumber(fix.longitude) || fix.longitude < -180 || fix.longitude > 180) {
    return refused("unavailable", shadeZoneGateMessage("unavailable"));
  }
  if (!isFiniteNumber(fix.accuracyMeters) || fix.accuracyMeters <= 0) {
    return refused("low-accuracy", shadeZoneGateMessage("low-accuracy"));
  }
  const accuracy = fix.accuracyMeters;
  const distance = haversineMeters(checked, fix);
  if (accuracy > checked.radiusMeters) {
    return refused("low-accuracy", shadeZoneGateMessage("low-accuracy"), distance, accuracy);
  }
  if (distance + accuracy <= checked.radiusMeters) {
    return {
      ok: true,
      shadeMode: true,
      reason: null,
      message: "Shade Mode — you are inside your Shade Zone.",
      distanceMeters: distance,
      accuracyMeters: accuracy,
    };
  }
  return refused("outside-zone", shadeZoneGateMessage("outside-zone"), distance, accuracy);
}

export function evaluateShadeZoneError(reason: Exclude<ShadeZoneGateReason, "outside-zone" | "low-accuracy">): ShadeZoneGateResult {
  return refused(reason, shadeZoneGateMessage(reason));
}

export async function encryptShadeZone(zone: ShadeZone): Promise<EncryptedShadeZone> {
  const checked = assertShadeZone(zone);
  const key = randomBytes(KEY_LENGTH);
  const nonce = randomBytes(NONCE_LENGTH);
  try {
    const aes = gcm(key, nonce);
    const plaintext = utf8ToBytes(JSON.stringify(checked));
    const ciphertext = aes.encrypt(plaintext);
    wipeBytes(plaintext);
    return {
      version: 1,
      kind: SHADE_ZONE_KIND,
      cipher: "aes-256-gcm",
      key: toB64(key),
      nonce: toB64(nonce),
      ciphertext: toB64(ciphertext),
    };
  } finally {
    wipeBytes(key);
    wipeBytes(nonce);
  }
}

export async function decryptShadeZone(record: EncryptedShadeZone): Promise<ShadeZone> {
  try {
    if (!record || record.kind !== SHADE_ZONE_KIND || record.version !== 1 || record.cipher !== "aes-256-gcm") {
      throw new Error("format");
    }
    const key = fromB64(record.key, "key");
    const nonce = fromB64(record.nonce, "nonce");
    const ciphertext = fromB64(record.ciphertext, "ciphertext");
    if (key.length !== KEY_LENGTH || nonce.length !== NONCE_LENGTH) {
      throw new Error("format");
    }
    try {
      const aes = gcm(key, nonce);
      const plaintext = aes.decrypt(ciphertext);
      const parsed = JSON.parse(bytesToUtf8(plaintext)) as ShadeZone;
      wipeBytes(plaintext);
      return assertShadeZone(parsed);
    } finally {
      wipeBytes(key);
    }
  } catch (err) {
    if (err instanceof NetworkError || err instanceof VaultError) {
      throw new VaultError("Shade Zone could not be read.");
    }
    throw new VaultError("Shade Zone could not be read.");
  }
}

export function isEncryptedShadeZone(value: unknown): value is EncryptedShadeZone {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Partial<EncryptedShadeZone>;
  return (
    v.kind === SHADE_ZONE_KIND &&
    v.version === 1 &&
    v.cipher === "aes-256-gcm" &&
    typeof v.key === "string" &&
    typeof v.nonce === "string" &&
    typeof v.ciphertext === "string"
  );
}

export function readEncryptedShadeZone(vault: EncryptedVaultV1): EncryptedShadeZone | null {
  const record = (vault as EncryptedVaultV1 & { shadeZone?: unknown }).shadeZone;
  return isEncryptedShadeZone(record) ? record : null;
}

export function hasShadeZone(vault: EncryptedVaultV1): boolean {
  return readEncryptedShadeZone(vault) !== null;
}

/** Attach an encrypted Shade Zone to a vault document. Does not change the mnemonic ciphertext. */
export function attachEncryptedShadeZone(vault: EncryptedVaultV1, shadeZone: EncryptedShadeZone): EncryptedVaultV1 {
  if (!isEncryptedShadeZone(shadeZone)) {
    throw new VaultError("Shade Zone record is invalid.");
  }
  return { ...vault, shadeZone };
}

export async function attachShadeZone(vault: EncryptedVaultV1, zone: ShadeZone): Promise<EncryptedVaultV1> {
  const encrypted = await encryptShadeZone(zone);
  return attachEncryptedShadeZone(vault, encrypted);
}
