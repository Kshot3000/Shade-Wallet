import {
  type ConnectorAddresses,
  type EncryptedVaultV1,
  type EncryptedVaultAny,
  type VaultShares,
  type PreviewChainHead,
  type PreviewFeeEstimate,
  type PreviewDustRegistrationResult,
  type PreviewSendResult,
  type PreviewSendStatus,
  type ConnectorTxMethod,
  type UnlockedSession,
  assertConnectorTxAllowed,
  isConnectorTxMethod,
  type WalletAddresses,
  type WalletBalances,
  type ShadeZone,
  type GeoFix,
  type ShadeZoneGateResult,
  type ShadeZoneGateReason,
  DEFAULT_NETWORK_ID,
  formatNetworkLabel,
  generateWalletMnemonic,
  unlockWallet,
  encryptBaselineVault,
  type BaselineLayer,
  applyDueZoneChange,
  cancelZoneChange,
  deriveZoneChangeKey,
  requestZoneChange,
  type ZoneChangeState,
  hasShadeZone,
  hasSecondFactor,
  readEncryptedShadeZone,
  decryptShadeZone,
  evaluateShadeZone,
  evaluateShadeZoneError,
  enableWebAuthnPrf,
  enableWebAuthnPrfV2,
  evaluatePrfShare,
  decodeRecoveryCode,
  type PrfProvider,
  needsVaultMigration,
  migrateVaultV1ToV2,
  requiredVaultShares,
  hasLiveZone,
  zoneSecretCandidates,
  deriveZoneSecret,
  encryptBaselineVaultV2,
  isEncryptedVaultV2,
  wipeBytes,
} from "@shade-wallet/core";
import { type WalletStore } from "./storage.js";

export const DEFAULT_AUTO_LOCK_MS = 15 * 60 * 1000;

export const SHADE_ZONE_UNREMOVABLE_MESSAGE =
  "The Shade Zone is part of the required baseline and cannot be removed. You can move it to a new spot (takes 48 hours, and you can cancel).";

/** What create/import need: every Shade wallet has a Shade Zone and a PRF passkey. */
export type NewWalletBaseline = {
  shadeZone: ShadeZone;
  prf: PrfProvider;
};

/**
 * Host-provided device-share source (H13 slice 2). The desktop shell adapts
 * `window.shadeDeviceShare` (Electron safeStorage/DPAPI) to this shape; the
 * plain extension host leaves it undefined and keeps creating v1 vaults. The
 * raw share is only ever held in memory — never logged, never persisted.
 */
export type DeviceShareSource = {
  /** Enroll a fresh random share; the host persists the opaque envelope. */
  enroll(): Promise<Uint8Array>;
  /** Read the enrolled share back from the host-protected envelope. */
  read(): Promise<Uint8Array>;
};

export type ShellScreen =
  | "welcome"
  | "create-password"
  | "show-recovery"
  | "show-backup"
  | "confirm-backup"
  | "import"
  | "unlock"
  | "home";

export type PreviewSyncFn = (
  mnemonic: string,
  options?: { timeoutMs?: number; signal?: AbortSignal },
) => Promise<WalletBalances>;

export type ChainHeadFn = () => Promise<PreviewChainHead>;

export type PreviewSendFn = (
  mnemonic: string,
  destination: string,
  amount: bigint,
  options?: {
    signal?: AbortSignal;
    syncTimeoutMs?: number;
    onStatus?: (status: PreviewSendStatus) => void;
  },
) => Promise<PreviewSendResult>;

export type PreviewFeeFn = (
  mnemonic: string,
  destination: string,
  amount: bigint,
  options?: {
    signal?: AbortSignal;
    syncTimeoutMs?: number;
    onStatus?: (status: PreviewSendStatus) => void;
  },
) => Promise<PreviewFeeEstimate>;

export type PreviewDustRegisterFn = (
  mnemonic: string,
  options?: {
    signal?: AbortSignal;
    syncTimeoutMs?: number;
    onStatus?: (status: PreviewSendStatus) => void;
  },
) => Promise<PreviewDustRegistrationResult>;

export type ConnectorTxFn = (
  mnemonic: string,
  method: ConnectorTxMethod,
  args?: unknown[],
  options?: {
    signal?: AbortSignal;
    syncTimeoutMs?: number;
    onStatus?: (status: PreviewSendStatus) => void;
  },
) => Promise<unknown>;


export type ShellSnapshot = {
  screen: ShellScreen;
  locked: boolean;
  hasVault: boolean;
  backupConfirmed: boolean;
  networkId: "preview";
  networkLabel: string;
  /** Present only on the show-backup screen, or when revealing after unlock. */
  mnemonicToConfirm: string | null;
  addresses: WalletAddresses | null;
  balances: WalletBalances | null;
  chainHead: PreviewChainHead | null;
  syncing: boolean;
  syncError: string | null;
  sending: boolean;
  sendStatus: PreviewSendStatus | null;
  sendError: string | null;
  lastSend: PreviewSendResult | null;
  feeEstimating: boolean;
  feeEstimate: PreviewFeeEstimate | null;
  feeError: string | null;
  registeringDust: boolean;
  dustRegisterStatus: PreviewSendStatus | null;
  dustRegisterError: string | null;
  lastDustRegistration: PreviewDustRegistrationResult | null;
  /** True when the stored vault was opted into a Shade Zone. */
  hasShadeZone: boolean;
  /** True when a v2 vault seals its zone live (H13 slice 2): unlock needs a fresh fix. */
  liveZone: boolean;
  /** True only after a passing location check on a zone-enabled vault. */
  shadeMode: boolean;
  /** Last Shade Zone gate result (locked screen). */
  shadeZoneGate: ShadeZoneGateResult | null;
  /** Pending Shade Zone change state (unlocked only; null while locked or no zone). */
  zoneChange: ZoneChangeState | null;
  /** True when WebAuthn PRF 2FA is enabled on the stored vault. */
  hasSecondFactor: boolean;
  /**
   * Required baseline layers the stored vault is missing. Always empty for
   * wallets created or imported by this build; non-empty only for an older
   * wallet made before the baseline was required (it still opens).
   */
  missingBaseline: BaselineLayer[];
  /**
   * One-time recovery code, present only until the owner confirms they
   * saved it. Never persisted.
   */
  pendingRecoveryCode: string | null;
  /** Honest capability note for the UI. */
  note: string;
};

const SHELL_NOTE =
  "Preview (testnet) only. Sync, send, and receive use the public Preview indexer. Unshielded tNIGHT send is proved on a local proof server at :6301. Mainnet stays gated.";

export class ExtensionWallet {
  #store: WalletStore;
  #deviceShare: DeviceShareSource | null;
  /** H13 slice 2: the stored v2 vault seals its zone inside the ciphertext. */
  #liveZone = false;
  #autoLockMs: number;
  #now: () => number;
  #syncFn: PreviewSyncFn | undefined;
  #chainHeadFn: ChainHeadFn | undefined;
  #sendFn: PreviewSendFn | undefined;
  #feeFn: PreviewFeeFn | undefined;
  #connectorTxFn: ConnectorTxFn | undefined;
  #sendShieldedFn: PreviewSendFn | undefined;
  #shieldedFeeFn: PreviewFeeFn | undefined;
  #registerDustFn: PreviewDustRegisterFn | undefined;
  #session: UnlockedSession | null = null;
  #lastActivity = 0;
  #pendingMnemonic: string | null = null;
  #backupConfirmed = false;
  #hasVault = false;
  #balances: WalletBalances | null = null;
  #chainHead: PreviewChainHead | null = null;
  #syncing = false;
  #syncError: string | null = null;
  #syncAbort: AbortController | null = null;
  #sending = false;
  #sendStatus: PreviewSendStatus | null = null;
  #sendError: string | null = null;
  #lastSend: PreviewSendResult | null = null;
  #sendAbort: AbortController | null = null;
  #feeEstimating = false;
  #feeEstimate: PreviewFeeEstimate | null = null;
  #feeError: string | null = null;
  #feeAbort: AbortController | null = null;
  #registeringDust = false;
  #dustRegisterStatus: PreviewSendStatus | null = null;
  #dustRegisterError: string | null = null;
  #lastDustRegistration: PreviewDustRegistrationResult | null = null;
  #dustAbort: AbortController | null = null;
  #hasShadeZone = false;
  #shadeMode = false;
  #shadeZoneGate: ShadeZoneGateResult | null = null;
  /**
   * H13 slice 4: the last location fix that passed checkShadeZone this
   * session, kept in memory only (never persisted, cleared on lock) so
   * live-zone v2 unlock / passkey opt-in can derive zone candidates
   * without the caller re-supplying a fix the gate already consumed.
   */
  #zoneFix: GeoFix | null = null;
  #zoneChange: ZoneChangeState = { status: "none" };
  #hasSecondFactor = false;
  #pendingRecoveryCode: string | null = null;

  constructor(
    store: WalletStore,
    options: {
      autoLockMs?: number;
      now?: () => number;
      syncBalances?: PreviewSyncFn;
      readChainHead?: ChainHeadFn;
      sendUnshielded?: PreviewSendFn;
      estimateFee?: PreviewFeeFn;
      executeConnectorTx?: ConnectorTxFn;
      sendShielded?: PreviewSendFn;
      estimateShieldedFee?: PreviewFeeFn;
      registerDust?: PreviewDustRegisterFn;
      /** H13 slice 2: host device-share source (desktop safeStorage/DPAPI). */
      deviceShare?: DeviceShareSource;
    } = {},
  ) {
    this.#store = store;
    this.#deviceShare = options.deviceShare ?? null;
    this.#autoLockMs = options.autoLockMs ?? DEFAULT_AUTO_LOCK_MS;
    this.#now = options.now ?? Date.now;
    this.#syncFn = options.syncBalances;
    this.#chainHeadFn = options.readChainHead;
    this.#sendFn = options.sendUnshielded;
    this.#feeFn = options.estimateFee;
    this.#connectorTxFn = options.executeConnectorTx;
    this.#sendShieldedFn = options.sendShielded;
    this.#shieldedFeeFn = options.estimateShieldedFee;
    this.#registerDustFn = options.registerDust;
  }

  async hydrate(): Promise<void> {
    const record = await this.#store.read();
    this.#hasVault = Boolean(record);
    this.#backupConfirmed = record?.backupConfirmed ?? false;
    this.#hasShadeZone = Boolean(record && hasShadeZone(record.vault));
    this.#liveZone = Boolean(record && hasLiveZone(record.vault));
    this.#hasSecondFactor = Boolean(record && hasSecondFactor(record.vault));
    this.#shadeMode = false;
    this.#shadeZoneGate = null;
    this.#zoneFix = null;
    this.#pendingRecoveryCode = null;
    if (record && record.networkId !== "preview") {
      // A record from a future build for another network is refused here.
      this.#hasVault = false;
      this.#backupConfirmed = false;
    }
    this.#balances = await this.#store.readBalances();
    if (this.#balances && this.#balances.networkId !== "preview") {
      this.#balances = null;
    }
  }

  touch(): void {
    this.#lastActivity = this.#now();
  }

  /**
   * Locks if an unlocked session has been idle longer than the auto-lock
   * interval. Returns true when a lock happened.
   */
  checkAutoLock(): boolean {
    if (!this.#session) return false;
    if (this.#now() - this.#lastActivity < this.#autoLockMs) return false;
    this.lock();
    return true;
  }

  lock(): void {
    this.#syncAbort?.abort();
    this.#syncAbort = null;
    this.#syncing = false;
    this.#sendAbort?.abort();
    this.#sendAbort = null;
    this.#sending = false;
    this.#dustAbort?.abort();
    this.#dustAbort = null;
    this.#registeringDust = false;
    this.#dustRegisterStatus = null;
    this.#feeAbort?.abort();
    this.#feeAbort = null;
    this.#feeEstimating = false;
    this.#feeEstimate = null;
    this.#feeError = null;
    this.#session?.lock();
    this.#session = null;
    this.#zoneChange = { status: "none" };
    this.#pendingMnemonic = null;
    this.#shadeMode = false;
    this.#shadeZoneGate = null;
    this.#zoneFix = null;
    this.#pendingRecoveryCode = null;
  }

  /**
   * Create a new wallet with the required baseline: Shade Zone + password +
   * passkey (WebAuthn PRF). All three are mandatory; there is no
   * password-only wallet and no TOTP. If the authenticator has no PRF,
   * nothing is stored. The recovery code is shown once (show-recovery),
   * then the secret phrase backup.
   */
  async create(password: string, baseline: NewWalletBaseline): Promise<void> {
    const mnemonic = generateWalletMnemonic();
    // H13 slice 2: when the host provides a device-share source (desktop
    // safeStorage/DPAPI), new wallets are created as vault v2 with the device
    // layer. The raw share is enrolled, used, and wiped here — only the host's
    // opaque envelope is persisted.
    let deviceShare: Uint8Array | undefined;
    if (this.#deviceShare) deviceShare = await this.#deviceShare.enroll();
    let stored: EncryptedVaultAny;
    let recoveryCode: string;
    try {
      ({ vault: stored, recoveryCode } = deviceShare
        ? await encryptBaselineVaultV2(mnemonic, password, {
            shadeZone: baseline?.shadeZone,
            prf: baseline?.prf,
            deviceShare,
          })
        : await encryptBaselineVault(mnemonic, password, {
            shadeZone: baseline?.shadeZone,
            prf: baseline?.prf,
          }));
    } finally {
      if (deviceShare) wipeBytes(deviceShare);
    }
    this.lock();
    await this.#persist(stored, false);
    this.#pendingRecoveryCode = recoveryCode;
    this.#pendingMnemonic = mnemonic;
    this.#backupConfirmed = false;
    this.#hasVault = true;
    this.#hasShadeZone = hasShadeZone(stored);
    this.#liveZone = hasLiveZone(stored);
    this.#hasSecondFactor = hasSecondFactor(stored);
    this.#shadeMode = false;
    this.#shadeZoneGate = null;
    this.#balances = null;
    await this.#store.writeBalances(null);
    this.touch();
  }

  pendingMnemonic(): string | null {
    return this.#pendingMnemonic;
  }

  async confirmBackup(typedMnemonic: string): Promise<void> {
    const expected = this.#pendingMnemonic ?? this.#session?.revealMnemonic();
    if (!expected) {
      throw new Error("There is no mnemonic to confirm. Unlock the wallet first.");
    }
    const a = expected.trim().toLowerCase().split(/\s+/).join(" ");
    const b = typedMnemonic.trim().toLowerCase().split(/\s+/).join(" ");
    if (a !== b) {
      throw new Error("Backup confirmation does not match.");
    }
    const record = await this.#store.read();
    if (!record) {
      throw new Error("No vault is stored.");
    }
    await this.#store.write({ ...record, backupConfirmed: true });
    this.#backupConfirmed = true;
    this.#pendingMnemonic = null;
    this.touch();
  }

  /** Import a phrase with the same required baseline as create(). */
  async importFromMnemonic(mnemonic: string, password: string, baseline: NewWalletBaseline): Promise<void> {
    // H13 slice 2: same device-share v2 path as create().
    let deviceShare: Uint8Array | undefined;
    if (this.#deviceShare) deviceShare = await this.#deviceShare.enroll();
    let stored: EncryptedVaultAny;
    let recoveryCode: string;
    try {
      ({ vault: stored, recoveryCode } = deviceShare
        ? await encryptBaselineVaultV2(mnemonic, password, {
            shadeZone: baseline?.shadeZone,
            prf: baseline?.prf,
            deviceShare,
          })
        : await encryptBaselineVault(mnemonic, password, {
            shadeZone: baseline?.shadeZone,
            prf: baseline?.prf,
          }));
    } finally {
      if (deviceShare) wipeBytes(deviceShare);
    }
    this.lock();
    await this.#persist(stored, true);
    this.#pendingRecoveryCode = recoveryCode;
    this.#pendingMnemonic = null;
    this.#backupConfirmed = true;
    this.#hasVault = true;
    this.#hasShadeZone = hasShadeZone(stored);
    this.#liveZone = hasLiveZone(stored);
    this.#hasSecondFactor = hasSecondFactor(stored);
    this.#shadeMode = false;
    this.#shadeZoneGate = null;
    this.#balances = null;
    await this.#store.writeBalances(null);
    this.touch();
  }

  /**
   * Check a location fix against the stored Shade Zone *before* the
   * password form is offered. No-ops as a passing "no zone" state are
   * not used: wallets without a zone simply skip this call.
   */
  async checkShadeZone(fix: GeoFix): Promise<ShadeZoneGateResult> {
    const record = await this.#store.read();
    if (record && hasLiveZone(record.vault)) {
      // H13 slice 2: live-zone v2 vaults seal the zone inside the ciphertext;
      // it is enforced at decryption via zone candidates from this fix, so the
      // pre-gate passes and a wrong location surfaces as an unlock failure.
      const result: ShadeZoneGateResult = {
        ok: true,
        shadeMode: true,
        reason: null,
        message: "Zone enforced when the vault is opened.",
        distanceMeters: 0,
        accuracyMeters: fix.accuracyMeters ?? 0,
      };
      this.#shadeZoneGate = result;
      this.#shadeMode = true;
      this.#hasShadeZone = true;
      // H13 slice 4: retain the fix so the following unlock (and a later
      // passkey opt-in in the same session) can derive zone candidates
      // from it; the popup's callers do not carry the fix themselves.
      this.#zoneFix = fix;
      return result;
    }
    if (!record || !hasShadeZone(record.vault)) {
      throw new Error("This wallet has no Shade Zone.");
    }
    const encoded = readEncryptedShadeZone(record.vault);
    if (!encoded) {
      throw new Error("This wallet has no Shade Zone.");
    }
    const zone = await decryptShadeZone(encoded);
    const result = evaluateShadeZone(zone, fix);
    this.#shadeZoneGate = result;
    this.#shadeMode = result.ok;
    this.#hasShadeZone = true;
    this.#zoneFix = result.ok ? fix : null;
    return result;
  }

  failShadeZone(reason: Extract<ShadeZoneGateReason, "permission-denied" | "unavailable">): ShadeZoneGateResult {
    const result = evaluateShadeZoneError(reason);
    this.#shadeZoneGate = result;
    this.#shadeMode = false;
    this.#zoneFix = null;
    return result;
  }

  async unlock(
    password: string,
    options: { secondFactorShare?: Uint8Array; recoveryCode?: string; fix?: GeoFix } = {},
  ): Promise<void> {
    const record = await this.#store.read();
    if (!record) {
      throw new Error("No vault is stored.");
    }
    if (hasShadeZone(record.vault) && !this.#shadeMode) {
      const detail = this.#shadeZoneGate && !this.#shadeZoneGate.ok ? this.#shadeZoneGate.message : "Confirm you are inside your Shade Zone before entering the password.";
      throw new Error(detail);
    }
    let share = options.secondFactorShare;
    if (!share && options.recoveryCode) {
      share = decodeRecoveryCode(options.recoveryCode);
    }
    if (hasSecondFactor(record.vault) && !share) {
      throw new Error("This wallet requires a passkey or recovery code to open.");
    }
    const shadeMode = this.#shadeMode;
    const gate = this.#shadeZoneGate;
    const hasZone = hasShadeZone(record.vault);
    const twoFactor = hasSecondFactor(record.vault);
    // H13 slice 4: an explicit fix wins; otherwise fall back to the fix
    // retained from this session's passing Shade Zone check.
    const effectiveFix = options.fix ?? this.#zoneFix ?? undefined;
    this.lock();
    this.#hasShadeZone = hasZone;
    this.#hasSecondFactor = twoFactor;
    this.#shadeMode = shadeMode;
    this.#shadeZoneGate = gate;
    this.#zoneFix = effectiveFix ?? null;

    // H13 slice 2 (mirrors apps/android/src/unlock.ts): v2 vaults unlock with
    // their full share set — passkey plus zone and device shares. v1 vaults
    // open with password + passkey only. v1 → v2 migration only happens on
    // the desktop device-share lane (mirrors apps/android/src/unlock.ts,
    // which gates migration on options.device); plain extension hosts keep
    // their v1 vaults untouched.
    const vault = record.vault;
    this.#liveZone = hasLiveZone(vault);
    const needs = requiredVaultShares(vault);
    const migrating = needsVaultMigration(vault);
    const shares: VaultShares = { ...(share ? { passkey: share } : {}) };
    let zoneSecret: Uint8Array | undefined;
    let candidates: Uint8Array[] | undefined;
    let deviceShare: Uint8Array | undefined;
    try {
      if (!migrating && needs.includes("zone")) {
        if (hasLiveZone(vault)) {
          if (!effectiveFix) {
            throw new Error("Shade needs a fresh, precise location fix to unlock this wallet.");
          }
          candidates = zoneSecretCandidates(effectiveFix, vault.keySplit.zoneGrid);
          shares.zoneCandidates = candidates;
        } else {
          const encoded = readEncryptedShadeZone(vault);
          if (encoded) {
            const zone = await decryptShadeZone(encoded);
            zoneSecret = deriveZoneSecret(zone);
            shares.zone = zoneSecret;
          }
        }
      }
      if (this.#deviceShare && (needs.includes("device") || migrating)) {
        deviceShare = await this.#deviceShare.read();
        if (!migrating) shares.device = deviceShare;
      }
      this.#session = await unlockWallet(record.vault, password, {
        networkId: "preview",
        ...(share ? { secondFactorShare: share } : {}),
        ...(candidates ? { zoneCandidates: candidates } : {}),
        ...(zoneSecret ? { zone: zoneSecret } : {}),
        ...(deviceShare && !migrating ? { deviceShare } : {}),
      });
      if (migrating && this.#deviceShare) {
        try {
          let zone: ShadeZone | undefined;
          const encoded = readEncryptedShadeZone(vault);
          if (encoded) zone = await decryptShadeZone(encoded);
          const upgraded = await migrateVaultV1ToV2(
            vault,
            password,
            { ...shares, ...(deviceShare ? { device: deviceShare } : {}) },
            zone ? { zone } : {},
          );
          await this.#persist(upgraded, record.backupConfirmed);
          this.#liveZone = hasLiveZone(upgraded);
        } catch {
          // Best effort: the v1 vault stays valid and migration retries on the
          // next unlock (same policy as the Android shell).
        }
      }
      this.#backupConfirmed = record.backupConfirmed;
      this.#hasVault = true;
      this.#syncError = null;
      this.touch();
      await this.refreshZoneChange();
    } finally {
      if (share) wipeBytes(share);
      if (zoneSecret) wipeBytes(zoneSecret);
      for (const candidate of candidates ?? []) wipeBytes(candidate);
      if (deviceShare) wipeBytes(deviceShare);
    }
  }

  /**
   * Verify the pending Shade Zone change (if any) and apply it when its delay
   * has passed. Needs an unlocked session: the integrity key comes from the
   * wallet secret. A record that fails verification, or a device clock earlier
   * than the request time, is never applied.
   */
  async refreshZoneChange(): Promise<ZoneChangeState> {
    if (!this.#session) return { status: "none" };
    const record = await this.#store.read();
    if (!record) return { status: "none" };
    const key = deriveZoneChangeKey(this.#session.revealMnemonic());
    try {
      const result = applyDueZoneChange(record.vault, key, this.#now());
      if (result.applied) {
        await this.#store.write({ ...record, vault: result.vault });
        this.#hasShadeZone = hasShadeZone(result.vault);
        if (!this.#hasShadeZone) this.#shadeMode = false;
      }
      this.#zoneChange = result.state;
      return result.state;
    } finally {
      key.fill(0);
    }
  }

  /**
   * Start a delayed Shade Zone change. Pass a new zone to replace, or null to
   * remove. The current zone keeps gating until the delay passes.
   */
  async requestZoneChange(zone: ShadeZone | null, delayMs?: number): Promise<ZoneChangeState> {
    this.checkAutoLock();
    if (!this.#session) throw new Error("Unlock the wallet first.");
    if (zone === null) {
      // The Shade Zone is part of the required baseline: it can be moved
      // (with the 48-hour delay) but not removed.
      throw new Error(SHADE_ZONE_UNREMOVABLE_MESSAGE);
    }
    const record = await this.#store.read();
    if (!record) throw new Error("No vault is stored.");
    const key = deriveZoneChangeKey(this.#session.revealMnemonic());
    try {
      const vault = await requestZoneChange(record.vault, key, zone, this.#now(), delayMs);
      await this.#store.write({ ...record, vault });
    } finally {
      key.fill(0);
    }
    this.touch();
    return this.refreshZoneChange();
  }

  /** Cancel a pending Shade Zone change. The current zone is unchanged. */
  async cancelZoneChange(): Promise<void> {
    this.checkAutoLock();
    if (!this.#session) throw new Error("Unlock the wallet first.");
    const record = await this.#store.read();
    if (!record) throw new Error("No vault is stored.");
    await this.#store.write({ ...record, vault: cancelZoneChange(record.vault) });
    this.#zoneChange = { status: "none" };
    this.touch();
  }

  async unlockWithPasskey(password: string, prf: PrfProvider, fix?: GeoFix): Promise<void> {
    const record = await this.#store.read();
    if (!record) {
      throw new Error("No vault is stored.");
    }
    const share = await evaluatePrfShare(record.vault, prf);
    try {
      // H13 slice 2: live-zone v2 vaults need the fresh fix for zone candidates.
      await this.unlock(password, { secondFactorShare: share, ...(fix ? { fix } : {}) });
    } finally {
      share.fill(0);
    }
  }

  /**
   * Opt in to WebAuthn PRF 2FA. The wallet must already be unlocked.
   * The password is needed again to re-encrypt. The recovery code is
   * shown once and is not stored.
   */
  async enablePasskey(password: string, prf: PrfProvider, fix?: GeoFix): Promise<string> {
    this.checkAutoLock();
    if (!this.#session) {
      throw new Error("Unlock the wallet first.");
    }
    const record = await this.#store.read();
    if (!record) {
      throw new Error("No vault is stored.");
    }
    if (isEncryptedVaultV2(record.vault)) {
      // H13 slice 3: v2 opt-in re-seals through core's v2 round-trip
      // (enableWebAuthnPrfV2). The shares the vault already requires are
      // gathered exactly as at unlock: live-zone candidates from a fresh
      // fix, the legacy zone secret from its record, the device share
      // from the host source.
      const vault = record.vault;
      const needs = requiredVaultShares(vault);
      const shares: VaultShares = {};
      let zoneSecret: Uint8Array | undefined;
      let candidates: Uint8Array[] | undefined;
      let deviceShare: Uint8Array | undefined;
      // H13 slice 4: an explicit fix wins; otherwise fall back to the fix
      // retained from this session's passing Shade Zone check.
      const effectiveFix = fix ?? this.#zoneFix ?? undefined;
      try {
        if (needs.includes("zone")) {
          if (hasLiveZone(vault)) {
            if (!effectiveFix) {
              throw new Error("Shade needs a fresh, precise location fix to add a passkey to this wallet.");
            }
            candidates = zoneSecretCandidates(effectiveFix, vault.keySplit.zoneGrid);
            shares.zoneCandidates = candidates;
          } else {
            const encoded = readEncryptedShadeZone(vault);
            if (encoded) {
              const zone = await decryptShadeZone(encoded);
              zoneSecret = deriveZoneSecret(zone);
              shares.zone = zoneSecret;
            }
          }
        }
        if (needs.includes("device")) {
          if (!this.#deviceShare) {
            throw new Error("This wallet needs its device share to add a passkey.");
          }
          deviceShare = await this.#deviceShare.read();
          shares.device = deviceShare;
        }
        const enabled = await enableWebAuthnPrfV2(vault, password, shares, prf);
        await this.#store.write({ ...record, vault: enabled.vault });
        this.#hasSecondFactor = true;
        this.#pendingRecoveryCode = enabled.recoveryCode;
        this.touch();
        return enabled.recoveryCode;
      } finally {
        if (zoneSecret) wipeBytes(zoneSecret);
        for (const candidate of candidates ?? []) wipeBytes(candidate);
        if (deviceShare) wipeBytes(deviceShare);
      }
    }
    const enabled = await enableWebAuthnPrf(record.vault, password, prf);
    await this.#store.write({ ...record, vault: enabled.vault });
    this.#hasSecondFactor = true;
    this.#pendingRecoveryCode = enabled.recoveryCode;
    this.touch();
    return enabled.recoveryCode;
  }

  confirmRecoveryCodeSaved(): void {
    this.#pendingRecoveryCode = null;
    this.touch();
  }

  /**
   * Snapshot Preview (testnet) addresses for a DApp Connector approval.
   * The seed stays in this unlocked session; it is never sent to the
   * service worker.
   */
  connectorAddresses(): ConnectorAddresses {
    this.checkAutoLock();
    if (!this.#session) {
      throw new Error("Unlock the wallet first.");
    }
    return this.#session.connectorAddresses();
  }

  /**
   * Read-only Preview (testnet) balance sync via the WalletFacade.
   * Requires an unlocked session. Closing the popup aborts the sync.
   */
  async syncBalances(options: { timeoutMs?: number } = {}): Promise<WalletBalances> {
    this.checkAutoLock();
    if (!this.#session) {
      throw new Error("Unlock the wallet first.");
    }
    if (this.#syncing) {
      throw new Error("A Preview (testnet) sync is already running.");
    }
    const syncFn = this.#syncFn ?? defaultSyncFn;
    const mnemonic = this.#session.revealMnemonic();
    this.#syncAbort = new AbortController();
    this.#syncing = true;
    this.#syncError = null;
    this.touch();
    try {
      const balances = await syncFn(mnemonic, {
        ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
        signal: this.#syncAbort.signal,
      });
      this.#balances = balances;
      await this.#store.writeBalances(balances);
      this.touch();
      return balances;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Preview (testnet) sync failed.";
      this.#syncError = message;
      throw err;
    } finally {
      this.#syncing = false;
      this.#syncAbort = null;
    }
  }

  async refreshChainHead(): Promise<PreviewChainHead> {
    const read = this.#chainHeadFn ?? defaultChainHeadFn;
    const head = await read();
    this.#chainHead = head;
    return head;
  }

  /**
   * Send unshielded tNIGHT on Preview (testnet). Requires an unlocked
   * session. Proving uses :6301. Mainnet destinations are refused.
   * The popup must stay open for the duration of the send.
   */

  /**
   * Estimate the DUST fee for an unshielded Preview (testnet) send
   * before signing. Mainnet destinations are refused. The popup must
   * stay open; a first estimate may need a facade sync.
   */
  async estimateUnshieldedFee(destination: string, amount: bigint): Promise<PreviewFeeEstimate> {
    this.checkAutoLock();
    if (!this.#session) {
      throw new Error("Unlock the wallet first.");
    }
    if (this.#feeEstimating) {
      throw new Error("A Preview (testnet) fee estimate is already running.");
    }
    const feeFn = this.#feeFn ?? defaultFeeFn;
    const mnemonic = this.#session.revealMnemonic();
    this.#feeAbort = new AbortController();
    this.#feeEstimating = true;
    this.#feeError = null;
    this.#feeEstimate = null;
    this.touch();
    try {
      const result = await feeFn(mnemonic, destination, amount, {
        signal: this.#feeAbort.signal,
        syncTimeoutMs: 12 * 60 * 1000,
      });
      this.#feeEstimate = result;
      this.touch();
      return result;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Preview (testnet) fee estimate failed.";
      this.#feeError = message;
      throw err;
    } finally {
      this.#feeEstimating = false;
      this.#feeAbort = null;
    }
  }

  async sendUnshielded(destination: string, amount: bigint): Promise<PreviewSendResult> {
    this.checkAutoLock();
    if (!this.#session) {
      throw new Error("Unlock the wallet first.");
    }
    if (this.#sending) {
      throw new Error("A Preview (testnet) send is already running.");
    }
    const sendFn = this.#sendFn ?? defaultSendFn;
    const mnemonic = this.#session.revealMnemonic();
    this.#sendAbort = new AbortController();
    this.#sending = true;
    this.#sendError = null;
    this.#sendStatus = "starting";
    this.touch();
    try {
      const result = await sendFn(mnemonic, destination, amount, {
        signal: this.#sendAbort.signal,
        syncTimeoutMs: 12 * 60 * 1000,
        onStatus: (status) => {
          this.#sendStatus = status;
        },
      });
      this.#lastSend = result;
      this.#balances = null;
      this.#sendStatus = null;
      this.touch();
      return result;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Preview (testnet) send failed.";
      this.#sendError = message;
      throw err;
    } finally {
      this.#sending = false;
      this.#sendAbort = null;
    }
  }



  /**
   * Estimate the DUST fee for a shielded Preview (testnet) send
   * before signing. Mainnet destinations are refused.
   */
  async estimateShieldedFee(destination: string, amount: bigint): Promise<PreviewFeeEstimate> {
    this.checkAutoLock();
    if (!this.#session) {
      throw new Error("Unlock the wallet first.");
    }
    if (this.#feeEstimating) {
      throw new Error("A Preview (testnet) fee estimate is already running.");
    }
    const feeFn = this.#shieldedFeeFn ?? defaultShieldedFeeFn;
    const mnemonic = this.#session.revealMnemonic();
    this.#feeAbort = new AbortController();
    this.#feeEstimating = true;
    this.#feeError = null;
    this.#feeEstimate = null;
    this.touch();
    try {
      const result = await feeFn(mnemonic, destination, amount, {
        signal: this.#feeAbort.signal,
        syncTimeoutMs: 12 * 60 * 1000,
      });
      this.#feeEstimate = result;
      this.touch();
      return result;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Preview (testnet) fee estimate failed.";
      this.#feeError = message;
      throw err;
    } finally {
      this.#feeEstimating = false;
      this.#feeAbort = null;
    }
  }

  async sendShielded(destination: string, amount: bigint): Promise<PreviewSendResult> {
    this.checkAutoLock();
    if (!this.#session) {
      throw new Error("Unlock the wallet first.");
    }
    if (this.#sending) {
      throw new Error("A Preview (testnet) send is already running.");
    }
    const sendFn = this.#sendShieldedFn ?? defaultShieldedSendFn;
    const mnemonic = this.#session.revealMnemonic();
    this.#sendAbort = new AbortController();
    this.#sending = true;
    this.#sendError = null;
    this.#sendStatus = "starting";
    this.touch();
    try {
      const result = await sendFn(mnemonic, destination, amount, {
        signal: this.#sendAbort.signal,
        syncTimeoutMs: 12 * 60 * 1000,
        onStatus: (status) => {
          this.#sendStatus = status;
        },
      });
      this.#lastSend = result;
      this.#balances = null;
      this.#sendStatus = null;
      this.touch();
      return result;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Preview (testnet) shielded send failed.";
      this.#sendError = message;
      throw err;
    } finally {
      this.#sending = false;
      this.#sendAbort = null;
    }
  }

  /**
   * Standalone DUST registration on Preview (testnet): register
   * unregistered tNIGHT for DUST generation without sending. Requires
   * an unlocked session. Proving uses :6301. The popup must stay open
   * for the duration.
   */
  async registerDust(): Promise<PreviewDustRegistrationResult> {
    this.checkAutoLock();
    if (!this.#session) {
      throw new Error("Unlock the wallet first.");
    }
    if (this.#registeringDust) {
      throw new Error("A Preview (testnet) DUST registration is already running.");
    }
    if (this.#sending) {
      throw new Error("A Preview (testnet) send is already running.");
    }
    const registerFn = this.#registerDustFn ?? defaultRegisterDustFn;
    const mnemonic = this.#session.revealMnemonic();
    this.#dustAbort = new AbortController();
    this.#registeringDust = true;
    this.#dustRegisterError = null;
    this.#dustRegisterStatus = "starting";
    this.touch();
    try {
      const result = await registerFn(mnemonic, {
        signal: this.#dustAbort.signal,
        syncTimeoutMs: 12 * 60 * 1000,
        onStatus: (status) => {
          this.#dustRegisterStatus = status;
        },
      });
      this.#lastDustRegistration = result;
      this.#balances = null;
      this.#dustRegisterStatus = null;
      this.touch();
      return result;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Preview (testnet) DUST registration failed.";
      this.#dustRegisterError = message;
      throw err;
    } finally {
      this.#registeringDust = false;
      this.#dustAbort = null;
    }
  }

  async executeConnectorTransaction(method: string, args: unknown[] = []): Promise<unknown> {
    this.checkAutoLock();
    if (!this.#session) {
      throw new Error("Unlock the wallet first.");
    }
    assertConnectorTxAllowed(method, args);
    if (!isConnectorTxMethod(method)) {
      throw new Error(`Unknown method: ${method}.`);
    }
    const executeFn = this.#connectorTxFn ?? defaultConnectorTxFn;
    const mnemonic = this.#session.revealMnemonic();
    this.touch();
    return executeFn(mnemonic, method, args, { syncTimeoutMs: 12 * 60 * 1000 });
  }

  snapshot(): ShellSnapshot {
    this.checkAutoLock();
    const locked = this.#session === null;
    let screen: ShellScreen;
    if (!this.#hasVault && this.#pendingMnemonic === null) {
      screen = "welcome";
    } else if (this.#pendingRecoveryCode !== null) {
      screen = "show-recovery";
    } else if (this.#pendingMnemonic !== null && !this.#backupConfirmed) {
      screen = "show-backup";
    } else if (locked) {
      screen = this.#hasVault ? "unlock" : "welcome";
    } else if (!this.#backupConfirmed) {
      screen = "confirm-backup";
    } else {
      screen = "home";
    }

    let addresses: WalletAddresses | null = null;
    if (this.#session && !locked) {
      try {
        addresses = this.#session.addresses();
      } catch {
        addresses = null;
      }
    }

    return {
      screen,
      locked,
      hasVault: this.#hasVault,
      backupConfirmed: this.#backupConfirmed,
      networkId: "preview",
      networkLabel: formatNetworkLabel(DEFAULT_NETWORK_ID),
      mnemonicToConfirm: screen === "show-backup" ? this.#pendingMnemonic : null,
      addresses,
      balances: locked ? null : this.#balances,
      chainHead: this.#chainHead,
      syncing: this.#syncing,
      syncError: locked ? null : this.#syncError,
      sending: this.#sending,
      sendStatus: locked ? null : this.#sendStatus,
      sendError: locked ? null : this.#sendError,
      lastSend: locked ? null : this.#lastSend,
      feeEstimating: this.#feeEstimating,
      feeEstimate: locked ? null : this.#feeEstimate,
      feeError: locked ? null : this.#feeError,
      registeringDust: this.#registeringDust,
      dustRegisterStatus: locked ? null : this.#dustRegisterStatus,
      dustRegisterError: locked ? null : this.#dustRegisterError,
      lastDustRegistration: locked ? null : this.#lastDustRegistration,
      hasShadeZone: this.#hasShadeZone,
      liveZone: this.#liveZone,
      shadeMode: this.#shadeMode,
      shadeZoneGate: this.#hasShadeZone ? this.#shadeZoneGate : null,
      zoneChange: locked || !this.#hasShadeZone ? null : this.#zoneChange,
      hasSecondFactor: this.#hasSecondFactor,
      missingBaseline: this.#hasVault
        ? [
            ...(this.#hasShadeZone ? [] : (["shade-zone"] as BaselineLayer[])),
            ...(this.#hasSecondFactor ? [] : (["passkey"] as BaselineLayer[])),
          ]
        : [],
      pendingRecoveryCode: this.#pendingRecoveryCode,
      note: this.#registeringDust
        ? sendNote(this.#dustRegisterStatus)
        : this.#sending
        ? sendNote(this.#sendStatus)
        : this.#syncing
          ? "Syncing unshielded, shielded, and DUST balances from Preview (testnet)…"
          : SHELL_NOTE,
    };
  }

  async #persist(vault: EncryptedVaultAny, backupConfirmed: boolean): Promise<void> {
    await this.#store.write({
      vault,
      backupConfirmed,
      networkId: "preview",
    });
  }
}

async function defaultSyncFn(
  mnemonic: string,
  options?: { timeoutMs?: number; signal?: AbortSignal },
): Promise<WalletBalances> {
  const { syncPreviewBalances } = await import("@shade-wallet/core/sync");
  return syncPreviewBalances(mnemonic, options);
}

async function defaultChainHeadFn(): Promise<PreviewChainHead> {
  const { readPreviewChainHead } = await import("@shade-wallet/core");
  return readPreviewChainHead();
}

async function defaultSendFn(
  mnemonic: string,
  destination: string,
  amount: bigint,
  options?: {
    signal?: AbortSignal;
    syncTimeoutMs?: number;
    onStatus?: (status: PreviewSendStatus) => void;
  },
): Promise<PreviewSendResult> {
  const { sendUnshieldedPreview } = await import("@shade-wallet/core/send");
  return sendUnshieldedPreview(mnemonic, destination, amount, options);
}

async function defaultFeeFn(
  mnemonic: string,
  destination: string,
  amount: bigint,
  options?: {
    signal?: AbortSignal;
    syncTimeoutMs?: number;
    onStatus?: (status: PreviewSendStatus) => void;
  },
): Promise<PreviewFeeEstimate> {
  const { estimateUnshieldedPreviewFee } = await import("@shade-wallet/core/send");
  return estimateUnshieldedPreviewFee(mnemonic, destination, amount, options);
}



async function defaultShieldedSendFn(
  mnemonic: string,
  destination: string,
  amount: bigint,
  options?: {
    signal?: AbortSignal;
    syncTimeoutMs?: number;
    onStatus?: (status: PreviewSendStatus) => void;
  },
): Promise<PreviewSendResult> {
  const { sendShieldedPreview } = await import("@shade-wallet/core/send");
  return sendShieldedPreview(mnemonic, destination, amount, options);
}

async function defaultShieldedFeeFn(
  mnemonic: string,
  destination: string,
  amount: bigint,
  options?: {
    signal?: AbortSignal;
    syncTimeoutMs?: number;
    onStatus?: (status: PreviewSendStatus) => void;
  },
): Promise<PreviewFeeEstimate> {
  const { estimateShieldedPreviewFee } = await import("@shade-wallet/core/send");
  return estimateShieldedPreviewFee(mnemonic, destination, amount, options);
}

async function defaultRegisterDustFn(
  mnemonic: string,
  options?: {
    signal?: AbortSignal;
    syncTimeoutMs?: number;
    onStatus?: (status: PreviewSendStatus) => void;
  },
): Promise<PreviewDustRegistrationResult> {
  const { registerPreviewDust } = await import("@shade-wallet/core/register");
  return registerPreviewDust(mnemonic, options);
}

async function defaultConnectorTxFn(
  mnemonic: string,
  method: ConnectorTxMethod,
  args: unknown[] = [],
  options?: {
    signal?: AbortSignal;
    syncTimeoutMs?: number;
    onStatus?: (status: PreviewSendStatus) => void;
  },
): Promise<unknown> {
  const { executePreviewConnectorTransaction } = await import("@shade-wallet/core");
  const outcome = await executePreviewConnectorTransaction(mnemonic, method, args, options);
  return outcome.result;
}

function sendNote(status: PreviewSendStatus | null): string {
  switch (status) {
    case "syncing":
      return "Syncing the Preview (testnet) wallet before send. Keep this popup open.";
    case "registering-dust":
      return "Registering tNIGHT for DUST generation (Preview testnet fees). Keep this popup open.";
    case "waiting-for-dust":
      return "Waiting for DUST to generate from registered tNIGHT. Keep this popup open.";
    case "building":
      return "Building the Preview (testnet) unshielded transfer.";
    case "proving":
      return "Proving the Preview (testnet) transaction on the local proof server at :6301.";
    case "submitting":
      return "Submitting the Preview (testnet) transaction.";
    case "confirming":
      return "Waiting for the Preview (testnet) indexer to include the transaction.";
    default:
      return "Preparing a Preview (testnet) send. Keep this popup open.";
  }
}
