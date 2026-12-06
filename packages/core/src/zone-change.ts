import { hkdf } from "@noble/hashes/hkdf.js";
import { hmac } from "@noble/hashes/hmac.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { utf8ToBytes } from "@noble/ciphers/utils.js";
import { VaultError } from "./errors.js";
import { wipeBytes } from "./mnemonic.js";
import {
  encryptShadeZone,
  isEncryptedShadeZone,
  readEncryptedShadeZone,
  type EncryptedShadeZone,
  type ShadeZone,
} from "./shade-zone.js";
import type { EncryptedVaultV1 } from "./vault.js";
import type { EncryptedVaultV2 } from "./vault-v2.js";

/** A stored vault document of any supported format version. */
type AnyVault = EncryptedVaultV1 | EncryptedVaultV2;

/**
 * Default delay before a Shade Zone change or removal takes effect: 48 hours.
 * See docs/ZONE-HARDENING.md for what this does and does not protect.
 */
export const SHADE_ZONE_CHANGE_DELAY_MS = 48 * 60 * 60 * 1000;
export const SHADE_ZONE_CHANGE_KIND = "shade-zone-change-v1" as const;

export type ZoneChangeAction = "replace" | "remove";

/**
 * A pending zone change stored on the vault document. `mac` is an
 * HMAC-SHA256 under a key derived from the wallet secret (so only someone
 * who unlocked the wallet can create or alter it). It covers every field
 * plus a digest of the zone record it replaces, so a storage editor cannot
 * backdate it, shorten the delay, swap the new zone, or replay it against a
 * different zone state.
 */
export type PendingZoneChange = {
  version: 1;
  kind: typeof SHADE_ZONE_CHANGE_KIND;
  action: ZoneChangeAction;
  /** Epoch ms when the change was requested (device clock). */
  requestedAt: number;
  /** Epoch ms when it takes effect. */
  effectiveAt: number;
  /** Hex SHA-256 of the canonical current zone record this change replaces. */
  baseZoneDigest: string;
  /** New encrypted zone (action "replace" only). */
  newZone: EncryptedShadeZone | null;
  /** Hex HMAC-SHA256 tag. */
  mac: string;
};

export type ZoneChangeInvalidReason =
  | "format"
  | "bad-mac"
  | "base-mismatch"
  | "bad-timing"
  | "clock-backwards";

export type ZoneChangeState =
  | { status: "none" }
  | { status: "pending"; action: ZoneChangeAction; requestedAt: number; effectiveAt: number }
  | { status: "due"; action: ZoneChangeAction; requestedAt: number; effectiveAt: number }
  | { status: "invalid"; reason: ZoneChangeInvalidReason; message: string };

const KEY_INFO = "shade-wallet/zone-change-mac/v1";

/** Derive the MAC key from the wallet secret (mnemonic). Wipe it after use. */
export function deriveZoneChangeKey(mnemonic: string): Uint8Array {
  const ikm = utf8ToBytes(mnemonic.trim().toLowerCase().split(/\s+/).join(" "));
  try {
    return hkdf(sha256, ikm, utf8ToBytes("shade-zone-change-salt-v1"), utf8ToBytes(KEY_INFO), 32);
  } finally {
    wipeBytes(ikm);
  }
}

function hex(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("hex");
}

function zoneDigest(zone: EncryptedShadeZone): string {
  const canonical = JSON.stringify([zone.version, zone.kind, zone.cipher, zone.key, zone.nonce, zone.ciphertext]);
  return hex(sha256(utf8ToBytes(canonical)));
}

function macInput(c: Omit<PendingZoneChange, "mac">): Uint8Array {
  const nz = c.newZone ? [c.newZone.version, c.newZone.kind, c.newZone.cipher, c.newZone.key, c.newZone.nonce, c.newZone.ciphertext] : null;
  return utf8ToBytes(
    JSON.stringify([c.version, c.kind, c.action, c.requestedAt, c.effectiveAt, c.baseZoneDigest, nz]),
  );
}

function tag(key: Uint8Array, c: Omit<PendingZoneChange, "mac">): string {
  return hex(hmac(sha256, key, macInput(c)));
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function isPending(value: unknown): value is PendingZoneChange {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Partial<PendingZoneChange>;
  const baseOk =
    v.version === 1 &&
    v.kind === SHADE_ZONE_CHANGE_KIND &&
    (v.action === "replace" || v.action === "remove") &&
    typeof v.requestedAt === "number" &&
    Number.isFinite(v.requestedAt) &&
    typeof v.effectiveAt === "number" &&
    Number.isFinite(v.effectiveAt) &&
    typeof v.baseZoneDigest === "string" &&
    typeof v.mac === "string";
  if (!baseOk) return false;
  if (v.action === "replace") return isEncryptedShadeZone(v.newZone);
  return v.newZone === null;
}

export function readPendingZoneChange(vault: AnyVault): PendingZoneChange | null {
  const record = (vault as EncryptedVaultV1 & { pendingZoneChange?: unknown }).pendingZoneChange;
  return isPending(record) ? record : null;
}

/** True when the vault carries a pendingZoneChange field, valid or not. */
export function hasPendingZoneChangeField(vault: AnyVault): boolean {
  return (vault as EncryptedVaultV1 & { pendingZoneChange?: unknown }).pendingZoneChange !== undefined;
}

const INVALID_MESSAGES: Record<ZoneChangeInvalidReason, string> = {
  format: "A pending Shade Zone change record is unreadable and was ignored. Your current zone still applies.",
  "bad-mac":
    "A pending Shade Zone change failed its integrity check and was ignored. Your current zone still applies. Cancel it and, if this wasn't you, treat the device as tampered with.",
  "base-mismatch":
    "A pending Shade Zone change does not match your current zone and was ignored. Your current zone still applies.",
  "bad-timing": "A pending Shade Zone change has inconsistent timing and was ignored. Your current zone still applies.",
  "clock-backwards":
    "The device clock is earlier than when a Shade Zone change was requested, so it will not be applied. Fix the device clock or cancel the change. Your current zone still applies.",
};

function invalid(reason: ZoneChangeInvalidReason): ZoneChangeState {
  return { status: "invalid", reason, message: INVALID_MESSAGES[reason] };
}

/**
 * Inspect the pending change (if any) without applying it. A record that fails
 * verification, or a device clock earlier than `requestedAt`, is never applied.
 */
export function evaluateZoneChange(vault: AnyVault, key: Uint8Array, nowMs: number): ZoneChangeState {
  if (!hasPendingZoneChangeField(vault)) return { status: "none" };
  const pending = readPendingZoneChange(vault);
  if (!pending) return invalid("format");
  const current = readEncryptedShadeZone(vault);
  if (!current) return invalid("base-mismatch");
  const { mac, ...body } = pending;
  if (!timingSafeEqualHex(tag(key, body), mac)) return invalid("bad-mac");
  if (pending.baseZoneDigest !== zoneDigest(current)) return invalid("base-mismatch");
  if (pending.effectiveAt < pending.requestedAt) return invalid("bad-timing");
  if (nowMs < pending.requestedAt) return invalid("clock-backwards");
  const info = { action: pending.action, requestedAt: pending.requestedAt, effectiveAt: pending.effectiveAt };
  return nowMs >= pending.effectiveAt ? { status: "due", ...info } : { status: "pending", ...info };
}

/**
 * Record a pending change. `zone: null` means remove the zone. Requires an
 * existing zone (first-time setup is immediate and is not a "change") and no
 * other change already pending (cancel it first).
 */
export async function requestZoneChange<V extends AnyVault = EncryptedVaultV1>(
  vault: V,
  key: Uint8Array,
  zone: ShadeZone | null,
  nowMs: number,
  delayMs: number = SHADE_ZONE_CHANGE_DELAY_MS,
): Promise<V> {
  const current = readEncryptedShadeZone(vault);
  if (!current) throw new VaultError("This wallet has no Shade Zone to change.");
  if (hasPendingZoneChangeField(vault)) {
    throw new VaultError("A Shade Zone change is already pending. Cancel it first.");
  }
  if (!Number.isFinite(nowMs) || !Number.isFinite(delayMs) || delayMs < 0) {
    throw new VaultError("Shade Zone change timing is invalid.");
  }
  const newZone = zone ? await encryptShadeZone(zone) : null;
  const body: Omit<PendingZoneChange, "mac"> = {
    version: 1,
    kind: SHADE_ZONE_CHANGE_KIND,
    action: zone ? "replace" : "remove",
    requestedAt: nowMs,
    effectiveAt: nowMs + delayMs,
    baseZoneDigest: zoneDigest(current),
    newZone,
  };
  return { ...vault, pendingZoneChange: { ...body, mac: tag(key, body) } } as unknown as V;
}

/** Remove any pending change (valid or not). The current zone is untouched. */
export function cancelZoneChange<V extends AnyVault>(vault: V): V {
  const { pendingZoneChange: _drop, ...rest } = vault as AnyVault & { pendingZoneChange?: unknown };
  return rest as unknown as V;
}

/**
 * Apply the pending change if, and only if, it verifies and its delay has
 * passed. Otherwise the vault is returned unchanged.
 */
export function applyDueZoneChange<V extends AnyVault>(
  vault: V,
  key: Uint8Array,
  nowMs: number,
): { vault: V; applied: boolean; state: ZoneChangeState } {
  const state = evaluateZoneChange(vault, key, nowMs);
  if (state.status !== "due") return { vault, applied: false, state };
  const pending = readPendingZoneChange(vault)!;
  const { shadeZone: _old, ...rest } = cancelZoneChange(vault);
  const next = (pending.newZone ? { ...rest, shadeZone: pending.newZone } : rest) as unknown as V;
  return { vault: next, applied: true, state: { status: "none" } };
}
