export {
  ShadeError,
  MnemonicError,
  VaultError,
  DerivationError,
  NetworkError,
  MainnetGatedError,
  ProofServerError,
  SessionError,
  SyncError,
  ConnectorError,
  SendError,
  AdapterNotImplementedError,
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
  hasSecondFactor,
  wrapVaultKey,
  type VaultSecondFactor,
  type DecryptVaultOptions,
} from "./vault.js";

export {
  VAULT_VERSION_V2,
  combineVaultShares,
  decryptVaultAny,
  decryptVaultV2,
  deriveZoneSecret,
  encryptVaultV2,
  isEncryptedVaultAny,
  isEncryptedVaultV2,
  migrateVaultV1ToV2,
  needsVaultMigration,
  requiredVaultShares,
  type DeviceShareEnvelope,
  type DeviceShareProvider,
  type EncryptVaultV2Options,
  type EncryptedVaultAny,
  type EncryptedVaultV2,
  type VaultKeySplit,
  type VaultShareName,
  type VaultShares,
} from "./vault-v2.js";

export {
  PRF_UNAVAILABLE_MESSAGE,
  RECOVERY_CODE_PREFIX,
  encodeRecoveryCode,
  decodeRecoveryCode,
  readSecondFactor,
  enableWebAuthnPrf,
  evaluatePrfShare,
  type PrfProvider,
} from "./vault-2fa.js";

export {
  PRF_REQUIRED_FOR_NEW_WALLET_MESSAGE,
  SHADE_ZONE_REQUIRED_MESSAGE,
  type BaselineLayer,
  type BaselineStatus,
  type BaselineVaultInput,
  baselineStatus,
  encryptBaselineVault,
} from "./baseline.js";

export {
  SHADE_ZONE_MIN_RADIUS_M,
  SHADE_ZONE_DEFAULT_RADIUS_M,
  SHADE_ZONE_MAX_RADIUS_M,
  SHADE_ZONE_KIND,
  SHADE_ZONE_SPOOF_NOTICE,
  haversineMeters,
  assertShadeZone,
  evaluateShadeZone,
  evaluateShadeZoneError,
  shadeZoneGateMessage,
  encryptShadeZone,
  decryptShadeZone,
  isEncryptedShadeZone,
  readEncryptedShadeZone,
  hasShadeZone,
  attachEncryptedShadeZone,
  attachShadeZone,
  type ShadeZone,
  type GeoFix,
  type ShadeZoneGateReason,
  type ShadeZoneGateResult,
  type EncryptedShadeZone,
} from "./shade-zone.js";

export {
  Roles,
  WalletSeeds,
  type DerivedSeeds,
  type DeriveOptions,
  deriveWalletSeeds,
  facadeStartMaterial,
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
  type WalletAddresses,
  type DecodedAddress,
  codecNetworkId,
  midnightNetworkFromCodec,
  encodeWalletAddresses,
  decodeAddress,
  type ConnectorAddresses,
  encodeConnectorAddresses,
} from "./address-codec.js";

export {
  type SyncProgressSnapshot,
  type TokenBalance,
  type DustBalance,
  type WalletBalances,
  type ProgressLike,
  type WalletBalanceView,
  type DustBalanceView,
  type BalanceSnapshotInput,
  PREVIEW_BALANCES_LABEL,
  isNightTokenType,
  summarizeBalances,
  nightAmount,
  formatSubunits,
  NIGHT_DECIMALS,
  NIGHT_SUBUNITS_PER_UNIT,
  parseNightAmount,
  formatNightAmount,
} from "./balances.js";

export {
  DUST_DECIMALS,
  DUST_SUBUNITS_PER_UNIT,
  DUST_TIME_TO_CAP_SECONDS,
  DUST_NIGHT_RATIO_PER_SUBUNIT,
  type DustRegistrationKind,
  type DustGenerationProgress,
  type DustStatus,
  type NightCoinLike,
  type DustNightUtxo,
  type DustGenerationRow,
  asDustNightUtxo,
  isNightCoin,
  nightCoinRegistration,
  formatDustAmount,
  dustBatteryLevel,
  type DustBatteryLevel,
  type DustBatteryState,
  summarizeDustStatus,
  mergeGeneration,
  registrationLabel,
} from "./dust-status.js";

export {
  type PreviewActivityEntry,
  type WalletHistoryEntryLike,
  summarizePreviewActivity,
} from "./preview-activity.js";

export {
  DEFAULT_PREVIEW_SYNC_TIMEOUT_MS,
  DEFAULT_PREVIEW_SKIP_LEDGER_V8_DUST_HISTORY,
  PREVIEW_HOST_PERMISSIONS,
  type PreviewSyncConfig,
  type PreviewConfigOptions,
  type PreviewChainHead,
  buildPreviewSyncConfig,
  previewFacadeConfiguration,
  readPreviewChainHead,
} from "./preview-config.js";

export {
  SHADE_CONNECTOR_RDNS,
  SHADE_CONNECTOR_NAME,
  SHADE_CONNECTOR_API_VERSION,
  SHADE_CONNECTOR_NETWORKS,
  type ShadeConnectorNetworkId,
  type ShadeInitialAPI,
  type ShadeConnectedAPI,
  type SerializedAPIError,
  type ShadeInitialAPIOptions,
  assertConnectorNetwork,
  isShadeNetworkId,
  createAPIError,
  isAPIError,
  serializeAPIError,
  restoreAPIError,
  connectorErrorFromUnknown,
  previewConnectorConfiguration,
  installShadeInitialApi,
  ErrorCodes,
  type APIError,
  type Configuration,
  type ConnectedAPI,
  type ErrorCode,
  type InitialAPI,
} from "./connector.js";

export {
  CONNECTOR_TX_METHODS,
  CONNECTOR_PROVE_METHODS,
  type ConnectorTxMethod,
  type ConnectorProveMethod,
  type ConnectorTxSummary,
  type ConnectorTxOutputSummary,
  type ParsedConnectorTxArg,
  type SimulatedConnectorTxExecutor,
  type SimulatedConnectorTxResult,
  type SimulatedConnectorProver,
  isConnectorTxMethod,
  isConnectorProveMethod,
  isUnsupportedConnectorSignMethod,
  unsupportedConnectorSignRefusal,
  parseConnectorTxArg,
  parseDesiredOutputs,
  parseSignDataArgs,
  decodeConnectorSignData,
  prefixMidnightSignedMessage,
  type DesiredConnectorOutput,
  type ParsedSignDataRequest,
  assertConnectorTxAllowed,
  summarizeConnectorTransaction,
  executeConnectorTransactionSimulated,
  defaultSimulatedConnectorProver,
  bytesToHex,
  hexToBytes,
  connectorTxErrorFromUnknown,
} from "./connector-tx.js";

export {
  type PreviewConnectorTxResult,
  executePreviewConnectorTransaction,
} from "./connector-tx-execute.js";

export {
  type PreviewTransaction,
  type PreviewTxOutput,
  lookupPreviewTransaction,
  waitForPreviewTransaction,
} from "./preview-tx.js";

export {
  type PreviewSendOptions,
  type PreviewSendStatus,
  type PreviewSendResult,
  type SimulatedPreviewProver,
  type SimulatedPreviewSendResult,
  type SimulatedPreviewTransfer,
  type PreviewFeeEstimate,
  type SimulatedPreviewFeeEstimator,
  sendUnshieldedPreview,
  sendUnshieldedPreviewSimulated,
  estimateUnshieldedPreviewFee,
  estimateUnshieldedPreviewFeeSimulated,
  assertPreviewSendAllowed,
  assertPreviewUnshieldedAddress,
  previewUnshieldedReceiver,
  type ShieldedPreviewSendResult,
  type SimulatedShieldedPreviewSendResult,
  assertPreviewShieldedAddress,
  previewShieldedReceiver,
  sendShieldedPreview,
  sendShieldedPreviewSimulated,
  estimateShieldedPreviewFee,
  estimateShieldedPreviewFeeSimulated,
} from "./preview-send.js";

export {
  type DustRegistrationOutcome,
  type PreviewDustRegistrationResult,
  type NightRegistrationCounts,
  type SimulatedDustRegistrar,
  countNightRegistration,
  noRegistrationOutcomeFor,
  registerPreviewDust,
  registerPreviewDustSimulated,
} from "./preview-dust-register.js";

export {
  CHAIN_IDS,
  midnightAdapter,
  PLANNED_CHAIN_NOTES,
  getChainAdapter,
  isImplementedChain,
  listChainIds,
  plannedChainNote,
  type ChainAdapter,
  type ChainId,
  type PlannedChainNote,
} from "./chains/index.js";


export {
  SHADE_ZONE_CHANGE_DELAY_MS,
  SHADE_ZONE_CHANGE_KIND,
  deriveZoneChangeKey,
  readPendingZoneChange,
  hasPendingZoneChangeField,
  evaluateZoneChange,
  requestZoneChange,
  cancelZoneChange,
  applyDueZoneChange,
  type PendingZoneChange,
  type ZoneChangeAction,
  type ZoneChangeInvalidReason,
  type ZoneChangeState,
} from "./zone-change.js";
