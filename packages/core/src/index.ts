export {
  ShadeError,
  MnemonicError,
  VaultError,
  DerivationError,
  NetworkError,
  MainnetGatedError,
  ProofServerError,
  SessionError,
  IndexerError,
} from "./errors.js";

export {
  type MidnightNetworkId,
  type ShadeNetworkId,
  type NetworkKind,
  type WalletAction,
  type AddressKind,
  type NetworkEndpoints,
  type NetworkDefinition,
  type PreparedEndpoints,
  NETWORKS,
  DEFAULT_NETWORK_ID,
  getNetwork,
  formatNetworkLabel,
  isMainnet,
  assertActionAllowed,
  prepareEndpoints,
} from "./networks.js";

export {
  OFFICIAL_DOCS_PROOF_SERVER_PORT,
  SHADE_LOCAL_PROOF_SERVER_PORT,
  SHADE_LOCAL_PROOF_SERVER_URL,
  type ProofServerCheck,
  resolveProofServerUrl,
} from "./proof-server.js";

export {
  MNEMONIC_STRENGTH_BITS,
  MNEMONIC_WORD_COUNT,
  type NormalizedMnemonic,
  generateWalletMnemonic,
  normalizeMnemonic,
  isValidMnemonic,
  mnemonicToMasterSeed,
  wipeBytes,
} from "./mnemonic.js";

export {
  VAULT_KIND,
  VAULT_VERSION,
  DEFAULT_SCRYPT_PARAMS,
  MIN_SCRYPT_N,
  MIN_PASSWORD_LENGTH,
  type ScryptParams,
  type EncryptedVaultV1,
  type VaultPayloadV1,
  type EncryptVaultOptions,
  encryptVault,
  decryptVault,
  isEncryptedVault,
} from "./vault.js";

export {
  Roles,
  WalletSeeds,
  type DerivedSeeds,
  type DeriveOptions,
  deriveWalletSeeds,
  wipeDerivedSeeds,
} from "./derive.js";

export {
  type ParsedAddressPrefix,
  addressPrefix,
  parseAddressPrefix,
  assertAddressMatchesNetwork,
  assertCanEncodeAddress,
  typeNameForKind,
} from "./addresses.js";

export {
  type CreateWalletResult,
  type UnlockOptions,
  UnlockedSession,
  createWallet,
  importWallet,
  unlockWallet,
} from "./session.js";

export {
  type IndexerBlock,
  type IndexerFetch,
  type IndexerClient,
  createIndexerClient,
} from "./indexer.js";

export {
  type WalletAddresses,
  type DecodedAddress,
  codecNetworkId,
  midnightNetworkFromCodec,
  encodeWalletAddresses,
  decodeAddress,
} from "./address-codec.js";
