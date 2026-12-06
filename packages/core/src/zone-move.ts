import { gcm } from "@noble/ciphers/aes.js";
import { bytesToUtf8, utf8ToBytes } from "@noble/ciphers/utils.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { hmac } from "@noble/hashes/hmac.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { VaultError } from "./errors.js";
import { wipeBytes } from "./mnemonic.js";
import { assertShadeZone, evaluateShadeZone, type GeoFix, type ShadeZone } from "./shade-zone.js";
import {
  decryptVaultV2,
  deriveZoneShareForGrid,
  encryptVaultV2,
  hasLiveZone,
  zoneGridFor,
  zoneSecretCandidates,
  type EncryptedVaultV2,
  type VaultPayloadV2,
  type VaultShares,
  type ZoneGrid,
} from "./vault-v2.js";
import { SHADE_ZONE_CHANGE_DELAY_MS } from "./zone-change.js";

/**
 * Moving the Shade Zone of a live-zone (vault v2) wallet.
 *
 * The zone share is part of the vault key, so a move is a re-seal, not a
 * record swap. Product rule (same as the legacy zone change): the move waits
 * 48 hours, the app shows a banner, and the owner can cancel at any time.
 *
 *  1. request: unlocked wallet. Stores `pendingZoneMove` on the vault: the new
 *     PUBLIC grid (cell size + radius, no location), the timing, and the exact
 *     new zone sealed (AES-256-GCM) under a key derived from the wallet secret,
 *     so the new location is never plaintext and no key sits beside it. An
 *     HMAC under a second derived key covers every field, so storage edits
 *     cannot shorten the delay or swap the target.
 *  2. complete: after the delay, on an unlock that proves the OLD zone (the old
 *     vault key opens only with a fix in the old zone). The new zone is read from
 *     the sealed pending record and the vault key is re-sealed under the new zone
 *     share at once (fresh salt and nonce), so faraway moves complete. The move is
 *     authorized by the old zone, not proven at the new place; see
 *     docs/SECURITY_LAYERS.md. Passing `newFix` still enforces the strict
 *     "must be inside the new zone" check.
 *  3. cancel: removes the pending record; the current zone is untouched.
 *
 * The record leaks what the live-zone grid already leaks (cell size and
 * radius, which depend loosely on latitude). It never holds a coordinate.
 */
export const SHADE_ZONE_MOVE_KIND = "shade-zone-move-v1" as const;
export const SHADE_ZONE_MOVE_DELAY_MS = SHADE_ZONE_CHANGE_DELAY_MS;

export type PendingZoneMove = {
  version: 1;
  kind: typeof SHADE_ZONE_MOVE_KIND;
  requestedAt: number;
  effectiveAt: number;
  /** Hex SHA-256 of the current zone grid this move replaces. */
  baseGridDigest: string;
  /** Public grid of the target zone (cell size and radius only). */
  newGrid: ZoneGrid;
  /** base64 AES-GCM nonce and ciphertext of the exact new zone, sealed under a key from the wallet secret. */
  sealed: { nonce: string; ciphertext: string };
  mac: string;
};

export type ZoneMoveInvalidReason = "format" | "bad-mac" | "base-mismatch" | "bad-timing" | "clock-backwards";

export type ZoneMoveState =
  | { status: "none" }
  | { status: "pending"; requestedAt: number; effectiveAt: number; newGrid: ZoneGrid }
  | { status: "due"; requestedAt: number; effectiveAt: number; newGrid: ZoneGrid }
  | { status: "invalid"; reason: ZoneMoveInvalidReason; message: string };

type MoveVault = EncryptedVaultV2 & { pendingZoneMove?: unknown };

const MESSAGES: Record<ZoneMoveInvalidReason, string> = {
  format: "A pending Shade Zone move is unreadable and was ignored. Your current zone still applies.",
  "bad-mac": "A pending Shade Zone move failed its integrity check and was ignored. Your current zone still applies. Cancel it and, if this wasn't you, treat the device as tampered with.",
  "base-mismatch": "A pending Shade Zone move does not match your current zone and was ignored. Your current zone still applies.",
  "bad-timing": "A pending Shade Zone move has inconsistent timing and was ignored. Your current zone still applies.",
  "clock-backwards": "The device clock is earlier than when the Shade Zone move was requested, so it will not be applied. Fix the clock or cancel the move. Your current zone still applies.",
};

const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");

function deriveKey(mnemonic: string, info: string): Uint8Array {
  const ikm = utf8ToBytes(mnemonic.trim().toLowerCase().split(/\s+/).join(" "));
  try {
    return hkdf(sha256, ikm, utf8ToBytes("shade-zone-move-salt-v1"), utf8ToBytes(info), 32);
  } finally {
    wipeBytes(ikm);
  }
}

const gridDigest = (g: ZoneGrid) => hex(sha256(utf8ToBytes(JSON.stringify([g.version, g.cellLat, g.cellLon, g.radiusMeters]))));

function macBody(m: Omit<PendingZoneMove, "mac">): Uint8Array {
  const g = m.newGrid;
  return utf8ToBytes(JSON.stringify([
    m.version, m.kind, m.requestedAt, m.effectiveAt, m.baseGridDigest,
    [g.version, g.cellLat, g.cellLon, g.radiusMeters], m.sealed.nonce, m.sealed.ciphertext,
  ]));
}

function macOf(mnemonic: string, m: Omit<PendingZoneMove, "mac">): string {
  const key = deriveKey(mnemonic, "shade-wallet/zone-move-mac/v1");
  try {
    return hex(hmac(sha256, key, macBody(m)));
  } finally {
    wipeBytes(key);
  }
}

function equalHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

function isGrid(g: unknown): g is ZoneGrid {
  if (typeof g !== "object" || g === null) return false;
  const x = g as Partial<ZoneGrid>;
  return x.version === 1 && Number.isFinite(x.cellLat) && Number.isFinite(x.cellLon) && (x.cellLat as number) > 0 &&
    (x.cellLon as number) > 0 && Number.isFinite(x.radiusMeters);
}

function isPending(v: unknown): v is PendingZoneMove {
  if (typeof v !== "object" || v === null) return false;
  const p = v as Partial<PendingZoneMove>;
  return p.version === 1 && p.kind === SHADE_ZONE_MOVE_KIND && Number.isFinite(p.requestedAt) &&
    Number.isFinite(p.effectiveAt) && typeof p.baseGridDigest === "string" && isGrid(p.newGrid) &&
    typeof p.sealed === "object" && p.sealed !== null && typeof p.sealed.nonce === "string" &&
    typeof p.sealed.ciphertext === "string" && typeof p.mac === "string";
}

export function hasPendingZoneMoveField(vault: EncryptedVaultV2): boolean {
  return (vault as MoveVault).pendingZoneMove !== undefined;
}

export function readPendingZoneMove(vault: EncryptedVaultV2): PendingZoneMove | null {
  const r = (vault as MoveVault).pendingZoneMove;
  return isPending(r) ? r : null;
}

/** Record a pending move to `newZone`. Needs the unlocked wallet secret. Live-zone vaults only. */
export function requestLiveZoneMove<V extends EncryptedVaultV2>(
  vault: V, mnemonic: string, newZone: ShadeZone, nowMs: number, delayMs: number = SHADE_ZONE_MOVE_DELAY_MS,
): V {
  if (!hasLiveZone(vault)) throw new VaultError("This wallet has no live Shade Zone to move.");
  if (hasPendingZoneMoveField(vault)) throw new VaultError("A Shade Zone move is already pending. Cancel it first.");
  if (!Number.isFinite(nowMs) || !Number.isFinite(delayMs) || delayMs < 0) throw new VaultError("Shade Zone change timing is invalid.");
  const zone = assertShadeZone(newZone);
  const newGrid = zoneGridFor(zone);
  const sealKey = deriveKey(mnemonic, "shade-wallet/zone-move-seal/v1");
  const nonce = new Uint8Array(12);
  crypto.getRandomValues(nonce);
  try {
    const plaintext = utf8ToBytes(JSON.stringify(zone));
    const ct = gcm(sealKey, nonce).encrypt(plaintext);
    wipeBytes(plaintext);
    const body: Omit<PendingZoneMove, "mac"> = {
      version: 1, kind: SHADE_ZONE_MOVE_KIND, requestedAt: nowMs, effectiveAt: nowMs + delayMs,
      baseGridDigest: gridDigest(vault.keySplit.zoneGrid), newGrid,
      sealed: { nonce: Buffer.from(nonce).toString("base64"), ciphertext: Buffer.from(ct).toString("base64") },
    };
    return { ...vault, pendingZoneMove: { ...body, mac: macOf(mnemonic, body) } };
  } finally {
    wipeBytes(sealKey);
  }
}

/** Inspect the pending move without applying it. */
export function evaluateLiveZoneMove(vault: EncryptedVaultV2, mnemonic: string, nowMs: number): ZoneMoveState {
  if (!hasPendingZoneMoveField(vault)) return { status: "none" };
  const bad = (reason: ZoneMoveInvalidReason): ZoneMoveState => ({ status: "invalid", reason, message: MESSAGES[reason] });
  const p = readPendingZoneMove(vault);
  if (!p || !hasLiveZone(vault)) return bad("format");
  const { mac, ...body } = p;
  if (!equalHex(macOf(mnemonic, body), mac)) return bad("bad-mac");
  if (p.baseGridDigest !== gridDigest(vault.keySplit.zoneGrid!)) return bad("base-mismatch");
  if (p.effectiveAt < p.requestedAt) return bad("bad-timing");
  if (nowMs < p.requestedAt) return bad("clock-backwards");
  const info = { requestedAt: p.requestedAt, effectiveAt: p.effectiveAt, newGrid: p.newGrid };
  return nowMs >= p.effectiveAt ? { status: "due", ...info } : { status: "pending", ...info };
}

/** Remove any pending move (valid or not). The current zone is untouched. */
export function cancelLiveZoneMove<V extends EncryptedVaultV2>(vault: V): V {
  const { pendingZoneMove: _drop, ...rest } = vault as MoveVault;
  return rest as unknown as V;
}

export type CompleteLiveZoneMoveInput = {
  password: string;
  /** Passkey/recovery share, device share and OLD-zone candidates (zoneSecretCandidates of a fix in the old zone). */
  shares: VaultShares;
  /**
   * Optional gated fix. When given it must lie inside the NEW zone (the original strict flow).
   * When omitted (far moves), the new zone share is computed from the zone stored in the
   * pending record and the vault is re-sealed to it immediately.
   */
  newFix?: GeoFix;
  nowMs: number;
  testOnlyKdf?: { N: number };
};

/**
 * Re-seal under the new zone share once the delay has passed. Needs the old
 * zone (old candidates open the old vault key) and the new location (the fix
 * must pass the gate for the new zone). Returns the new vault without the
 * pending record; the caller persists it only after this returns.
 */
export async function completeLiveZoneMove(
  vault: EncryptedVaultV2, input: CompleteLiveZoneMoveInput,
): Promise<{ vault: EncryptedVaultV2; payload: VaultPayloadV2 }> {
  const fail = () => new VaultError("The Shade Zone move could not be completed.");
  const payload = await decryptVaultV2(vault, input.password, input.shares);
  const state = evaluateLiveZoneMove(vault, payload.mnemonic, input.nowMs);
  if (state.status === "none") throw new VaultError("No Shade Zone move is pending.");
  if (state.status === "invalid") throw new VaultError(state.message);
  if (state.status === "pending") {
    throw new VaultError("The Shade Zone move is still waiting out its 48-hour delay.");
  }
  const p = readPendingZoneMove(vault)!;
  const sealKey = deriveKey(payload.mnemonic, "shade-wallet/zone-move-seal/v1");
  let newZone: ShadeZone;
  try {
    const pt = gcm(sealKey, Buffer.from(p.sealed.nonce, "base64")).decrypt(Buffer.from(p.sealed.ciphertext, "base64"));
    newZone = assertShadeZone(JSON.parse(bytesToUtf8(pt)) as ShadeZone);
    wipeBytes(pt);
  } catch {
    throw fail();
  } finally {
    wipeBytes(sealKey);
  }
  if (gridDigest(zoneGridFor(newZone)) !== gridDigest(p.newGrid)) throw fail();
  if (input.newFix) {
    if (!evaluateShadeZone(newZone, input.newFix).ok) {
      throw new VaultError("You must be inside the new Shade Zone to finish the move.");
    }
    // Belt and braces: the fix's grid cell must also yield the new zone share.
    const target = deriveZoneShareForGrid(newZone, p.newGrid);
    const cands = zoneSecretCandidates(input.newFix, p.newGrid);
    const hit = cands.some(c => equalBytes(c, target));
    cands.forEach(wipeBytes);
    wipeBytes(target);
    if (!hit) throw fail();
  }
  const { zoneCandidates: _z, zone: _zz, ...rest } = input.shares;
  const next = await encryptVaultV2(payload.mnemonic, input.password, {
    accountIndex: payload.accountIndex,
    createdAt: new Date(payload.createdAt),
    ...(input.testOnlyKdf ? { testOnlyKdf: input.testOnlyKdf } : {}),
    shares: rest,
    zone: newZone,
    ...(vault.secondFactor
      ? { secondFactor: { version: 1 as const, kind: vault.secondFactor.kind, credentialId: vault.secondFactor.credentialId, prfSalt: vault.secondFactor.prfSalt } }
      : {}),
  });
  if (vault.pendingZoneChange) next.pendingZoneChange = vault.pendingZoneChange;
  return { vault: next, payload: { ...payload, shadeZone: newZone } };
}

function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i]! ^ b[i]!;
  return d === 0;
}
