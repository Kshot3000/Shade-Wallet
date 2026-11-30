import {
  type EncryptedVaultV1,
  type UnlockedSession,
  type WalletAddresses,
  DEFAULT_NETWORK_ID,
  createWallet,
  formatNetworkLabel,
  importWallet,
  unlockWallet,
} from "@shade-wallet/core";
import { type WalletStore } from "./storage.js";

export const DEFAULT_AUTO_LOCK_MS = 15 * 60 * 1000;

export type ShellScreen =
  | "welcome"
  | "create-password"
  | "show-backup"
  | "confirm-backup"
  | "import"
  | "unlock"
  | "home";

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
  /** Honest capability note for the UI. */
  note: string;
};

const SHELL_NOTE =
  "Preview (testnet) only. This shell does not sync balances or send, and mainnet is gated.";

export class ExtensionWallet {
  #store: WalletStore;
  #autoLockMs: number;
  #now: () => number;
  #session: UnlockedSession | null = null;
  #lastActivity = 0;
  #pendingMnemonic: string | null = null;
  #backupConfirmed = false;
  #hasVault = false;

  constructor(
    store: WalletStore,
    options: { autoLockMs?: number; now?: () => number } = {},
  ) {
    this.#store = store;
    this.#autoLockMs = options.autoLockMs ?? DEFAULT_AUTO_LOCK_MS;
    this.#now = options.now ?? Date.now;
  }

  async hydrate(): Promise<void> {
    const record = await this.#store.read();
    this.#hasVault = Boolean(record);
    this.#backupConfirmed = record?.backupConfirmed ?? false;
    if (record && record.networkId !== "preview") {
      // A record from a future build for another network is refused here.
      this.#hasVault = false;
      this.#backupConfirmed = false;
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
    this.#session?.lock();
    this.#session = null;
    this.#pendingMnemonic = null;
  }

  async create(password: string): Promise<void> {
    const { vault, mnemonic } = await createWallet(password);
    await this.#persist(vault, false);
    this.#pendingMnemonic = mnemonic;
    this.#backupConfirmed = false;
    this.#hasVault = true;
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

  async importFromMnemonic(mnemonic: string, password: string): Promise<void> {
    const vault = await importWallet(mnemonic, password);
    await this.#persist(vault, true);
    this.#pendingMnemonic = null;
    this.#backupConfirmed = true;
    this.#hasVault = true;
    this.touch();
  }

  async unlock(password: string): Promise<void> {
    const record = await this.#store.read();
    if (!record) {
      throw new Error("No vault is stored.");
    }
    this.lock();
    this.#session = await unlockWallet(record.vault, password, {
      networkId: "preview",
    });
    this.#backupConfirmed = record.backupConfirmed;
    this.#hasVault = true;
    this.touch();
  }

  snapshot(): ShellSnapshot {
    this.checkAutoLock();
    const locked = this.#session === null;
    let screen: ShellScreen;
    if (!this.#hasVault && this.#pendingMnemonic === null) {
      screen = "welcome";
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
      note: SHELL_NOTE,
    };
  }

  async #persist(vault: EncryptedVaultV1, backupConfirmed: boolean): Promise<void> {
    await this.#store.write({
      vault,
      backupConfirmed,
      networkId: "preview",
    });
  }
}
