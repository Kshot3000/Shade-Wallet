import { ConnectorError, SessionError } from "./errors.js";
import {
  type DerivedSeeds,
  deriveWalletSeeds,
  wipeDerivedSeeds,
} from "./derive.js";
import { type ConnectorAddresses, type WalletAddresses, encodeConnectorAddresses, encodeWalletAddresses } from "./address-codec.js";
import { generateWalletMnemonic } from "./mnemonic.js";
import {
  type ShadeNetworkId,
  DEFAULT_NETWORK_ID,
  assertActionAllowed,
  formatNetworkLabel,
  getNetwork,
} from "./networks.js";
import {
  SHADE_LOCAL_PROOF_SERVER_URL,
  resolveProofServerUrl,
} from "./proof-server.js";
import {
  type EncryptedVaultV1,
  type EncryptVaultOptions,
  decryptVault,
  encryptVault,
} from "./vault.js";
import {
  type EncryptedVaultAny,
  decryptVaultV2,
  isEncryptedVaultV2,
} from "./vault-v2.js";

export type CreateWalletResult = {
  vault: EncryptedVaultV1;
  /**
   * Shown once to the caller for backup confirmation. Persist only
   * `vault`. Never log this field.
   */
  mnemonic: string;
};

export type UnlockOptions = {
  passphrase?: string;
  networkId?: ShadeNetworkId;
  addressIndex?: number;
  proofServerUrl?: string;
  /** Required when the vault has opt-in WebAuthn PRF 2FA enabled. */
  secondFactorShare?: Uint8Array;
  /** v2 live-zone vaults: zone secret candidates from a fresh fix, tried in turn. */
  zoneCandidates?: Uint8Array[];
  /** v2 legacy-zone vaults: deriveZoneSecret(zone) share. */
  zone?: Uint8Array;
  /** v2 vaults with a device-share layer (e.g. DPAPI-protected on desktop). */
  deviceShare?: Uint8Array;
};

/**
 * In-memory unlocked wallet. Holds the mnemonic and derived seeds
 * until `lock()` is called. This is not a secure enclave.
 */
export class UnlockedSession {
  #mnemonic: string | null;
  #seeds: DerivedSeeds | null;
  #networkId: ShadeNetworkId;
  #proofServerUrl: string;

  constructor(args: {
    mnemonic: string;
    seeds: DerivedSeeds;
    networkId: ShadeNetworkId;
    proofServerUrl: string;
  }) {
    this.#mnemonic = args.mnemonic;
    this.#seeds = args.seeds;
    this.#networkId = args.networkId;
    this.#proofServerUrl = args.proofServerUrl;
  }

  get locked(): boolean {
    return this.#mnemonic === null;
  }

  get networkId(): ShadeNetworkId {
    this.#requireOpen();
    return this.#networkId;
  }

  get networkLabel(): string {
    return formatNetworkLabel(this.networkId);
  }

  get accountIndex(): number {
    return this.#requireSeeds().account;
  }

  get addressIndex(): number {
    return this.#requireSeeds().addressIndex;
  }

  get proofServerUrl(): string {
    this.#requireOpen();
    return this.#proofServerUrl;
  }

  /**
   * Official Bech32m payment addresses for the current network.
   * Refused when locked, on Simulated (not a chain), and on mainnet
   * (gated).
   */
  addresses(): WalletAddresses {
    const seeds = this.#requireSeeds();
    if (this.#networkId === "mainnet") {
      assertActionAllowed(this.#networkId, "sync");
    }
    return encodeWalletAddresses(seeds, this.#networkId);
  }

  /**
   * Official payment addresses plus shielded public keys for the
   * DApp Connector. Only Preview (testnet) is allowed in this build.
   */
  connectorAddresses(): ConnectorAddresses {
    const seeds = this.#requireSeeds();
    if (this.#networkId !== "preview") {
      throw new ConnectorError("The DApp Connector only connects to Preview (testnet).");
    }
    return encodeConnectorAddresses(seeds, "preview");
  }

  /**
   * Copies of the three role seeds. The caller must wipe the copies
   * when finished. Refused when locked.
   */
  exportSeeds(): DerivedSeeds {
    const seeds = this.#requireSeeds();
    return {
      shielded: seeds.shielded.slice(),
      unshielded: seeds.unshielded.slice(),
      dust: seeds.dust.slice(),
      account: seeds.account,
      addressIndex: seeds.addressIndex,
    };
  }

  /**
   * Backup-only access to the mnemonic. Refused when locked.
   * Callers must not persist the result except as an encrypted vault.
   */
  revealMnemonic(): string {
    this.#requireOpen();
    return this.#mnemonic as string;
  }

  /**
   * Switch to another catalogued network. Mainnet is refused.
   * Simulated is allowed (offline, labelled simulated).
   */
  switchNetwork(networkId: ShadeNetworkId): void {
    this.#requireOpen();
    if (networkId === "mainnet") {
      assertActionAllowed(networkId, "sync");
    }
    getNetwork(networkId);
    this.#networkId = networkId;
  }

  lock(): void {
    if (this.#mnemonic === null) return;
    this.#mnemonic = null;
    wipeDerivedSeeds(this.#seeds);
    this.#seeds = null;
  }

  #requireOpen(): void {
    if (this.#mnemonic === null) {
      throw new SessionError("Wallet is locked.");
    }
  }

  #requireSeeds(): DerivedSeeds {
    this.#requireOpen();
    if (!this.#seeds) {
      throw new SessionError("Wallet is locked.");
    }
    return this.#seeds;
  }
}

/** Create a new wallet: 24-word mnemonic + encrypted vault. */
export async function createWallet(
  password: string,
  options: EncryptVaultOptions = {},
): Promise<CreateWalletResult> {
  const mnemonic = generateWalletMnemonic();
  const vault = await encryptVault(mnemonic, password, options);
  return { vault, mnemonic };
}

/** Import an existing mnemonic into a new encrypted vault. */
export async function importWallet(
  mnemonic: string,
  password: string,
  options: EncryptVaultOptions = {},
): Promise<EncryptedVaultV1> {
  return encryptVault(mnemonic, password, options);
}

/** Decrypt the vault (v1 or v2), derive seeds, and return an unlocked session. */
export async function unlockWallet(
  vault: EncryptedVaultAny,
  password: string,
  options: UnlockOptions = {},
): Promise<UnlockedSession> {
  const networkId = options.networkId ?? DEFAULT_NETWORK_ID;
  if (networkId === "mainnet") {
    assertActionAllowed(networkId, "sync");
  }
  getNetwork(networkId);

  const proof = resolveProofServerUrl(options.proofServerUrl ?? SHADE_LOCAL_PROOF_SERVER_URL);
  const payload = isEncryptedVaultV2(vault)
    ? await decryptVaultV2(vault, password, {
        ...(options.secondFactorShare ? { passkey: options.secondFactorShare } : {}),
        ...(options.deviceShare ? { device: options.deviceShare } : {}),
        ...(options.zone ? { zone: options.zone } : {}),
        ...(options.zoneCandidates ? { zoneCandidates: options.zoneCandidates } : {}),
      })
    : await decryptVault(vault, password, {
        ...(options.secondFactorShare ? { secondFactorShare: options.secondFactorShare } : {}),
      });
  const passphrase = options.passphrase ?? "";
  const seeds = await deriveWalletSeeds(payload.mnemonic, {
    account: payload.accountIndex,
    addressIndex: options.addressIndex ?? 0,
    passphrase,
  });

  return new UnlockedSession({
    mnemonic: payload.mnemonic,
    seeds,
    networkId,
    proofServerUrl: proof.url.toString().replace(/\/$/, ""),
  });
}
