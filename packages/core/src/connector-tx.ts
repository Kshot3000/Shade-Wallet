/**
 * DApp Connector 4.1.0 methods for balancing, proving, and submitting
 * a dapp-provided Preview (testnet) transaction. Every method goes
 * through a per-origin approval screen with a plain-language summary.
 * Mainnet is refused. Unit tests use a labelled simulated executor.
 */
import { ConnectorError, MainnetGatedError, SendError } from "./errors.js";
import { SHADE_LOCAL_PROOF_SERVER_URL } from "./proof-server.js";
import { ErrorCodes, createAPIError, type APIError } from "./connector.js";

export const CONNECTOR_TX_METHODS = [
  "balanceUnsealedTransaction",
  "balanceSealedTransaction",
  "submitTransaction",
  "getProvingProvider",
  "makeTransfer",
  "signData",
] as const;

export type ConnectorTxMethod = (typeof CONNECTOR_TX_METHODS)[number];

/** Circuit-level prove calls after a granted getProvingProvider approval. */
export const CONNECTOR_PROVE_METHODS = ["proveCircuit", "checkCircuit"] as const;
export type ConnectorProveMethod = (typeof CONNECTOR_PROVE_METHODS)[number];

const UNSUPPORTED_SIGN_METHODS = new Set(["makeIntent"]);

export type ConnectorTxOutputSummary = {
  type: "shielded" | "unshielded" | "dust" | "unknown";
  amount: string | null;
  token: string | null;
  recipient: string | null;
};

export type ConnectorTxSummary = {
  networkId: "preview";
  networkLabel: "Preview (testnet)";
  kind: "testnet";
  origin: string;
  method: ConnectorTxMethod;
  methodLabel: string;
  action: string;
  payFees: boolean | null;
  stage: "Unproven" | "Unbound" | "Finalized" | null;
  protocolVersion: string | null;
  txPreview: string | null;
  txLength: number | null;
  outputs: ConnectorTxOutputSummary[];
  recipient: string | null;
  contract: string | null;
  fee: string | null;
  notes: string[];
};

const METHOD_LABELS: Record<ConnectorTxMethod, { label: string; action: string }> = {
  balanceUnsealedTransaction: {
    label: "Balance unsealed transaction",
    action:
      "Shade will add inputs, outputs, and a DUST fee if requested, then prove the result on the local proof server at :6301 so this Preview (testnet) transaction is ready to submit.",
  },
  balanceSealedTransaction: {
    label: "Balance sealed transaction",
    action:
      "Shade will add a balancing transaction and a DUST fee if requested, then prove it on the local proof server at :6301 so this Preview (testnet) transaction is ready to submit.",
  },
  submitTransaction: {
    label: "Submit transaction",
    action:
      "Shade will broadcast this already-balanced Preview (testnet) transaction to the Preview network. It will not be sent to mainnet.",
  },
  getProvingProvider: {
    label: "Use Shade as the proving provider",
    action:
      "Shade will prove circuit preimages for this site on the local proof server at :6301. Preview (testnet) only. This does not by itself submit a transaction.",
  },
  makeTransfer: {
    label: "Create a transfer",
    action:
      "Shade will build, prove on the local proof server at :6301, and return a Preview (testnet) transfer for the outputs below. It is not submitted until a later submitTransaction approval.",
  },
  signData: {
    label: "Sign data",
    action:
      "Shade will sign this message with your Preview (testnet) unshielded key, after prefixing it with the official midnight_signed_message header so it cannot be mistaken for a transaction. This does not submit a transaction.",
  },
};

const MAINNET_ADDRESS = /\b(?:mn_addr|mn_shield-addr|mn_dust)1[0-9a-z]+/i;
const PREVIEW_UNSHIELDED = /\b(mn_addr_preview1[0-9a-z]+)/i;
const PREVIEW_SHIELDED = /\b(mn_shield-addr_preview1[0-9a-z]+)/i;
const PREVIEW_DUST = /\b(mn_dust_preview1[0-9a-z]+)/i;
const CONTRACT = /\b(mn_con(?:tract)?(?:_preview)?1[0-9a-z]+)/i;

export function isConnectorTxMethod(method: string): method is ConnectorTxMethod {
  return (CONNECTOR_TX_METHODS as readonly string[]).includes(method);
}

export function isConnectorProveMethod(method: string): method is ConnectorProveMethod {
  return (CONNECTOR_PROVE_METHODS as readonly string[]).includes(method);
}

export function isUnsupportedConnectorSignMethod(method: string): boolean {
  return UNSUPPORTED_SIGN_METHODS.has(method);
}

export function unsupportedConnectorSignRefusal(method: string): APIError {
  const intentNote =
    method === "makeIntent"
      ? " WalletFacade 5.0.1 has no makeIntent method, and initSwap does not accept the required intentId option from DApp Connector API 4.1.0 (see docs/MAKEINTENT.md)."
      : "";
  return createAPIError(
    ErrorCodes.InvalidRequest,
    `Shade Wallet does not support ${method} in this build.${intentNote} Connected Preview (testnet) dApps can request balanceUnsealedTransaction, balanceSealedTransaction, submitTransaction, getProvingProvider, makeTransfer, or signData, each behind a per-origin approval screen.`,
  );
}

export type ParsedConnectorTxArg = {
  form: "wire" | "hex" | "empty" | "unknown";
  stage: ConnectorTxSummary["stage"];
  protocolVersion: string | null;
  txHex: string | null;
  txLength: number | null;
};

export function parseConnectorTxArg(value: unknown): ParsedConnectorTxArg {
  if (value == null) {
    return { form: "empty", stage: null, protocolVersion: null, txHex: null, txLength: null };
  }
  const wire = asWireEnvelope(value);
  if (wire) {
    const txHex = normalizeHex(wire.transaction);
    return {
      form: "wire",
      stage: isTxStage(wire.stage) ? wire.stage : null,
      protocolVersion: wire.protocolVersion,
      txHex,
      txLength: txHex ? Math.ceil(txHex.length / 2) : null,
    };
  }
  if (typeof value === "string") {
    const hex = normalizeHex(value);
    if (hex) {
      return {
        form: "hex",
        stage: null,
        protocolVersion: null,
        txHex: hex,
        txLength: Math.ceil(hex.length / 2),
      };
    }
  }
  return { form: "unknown", stage: null, protocolVersion: null, txHex: null, txLength: null };
}

type WireLike = {
  wireFormat: unknown;
  protocolVersion: string;
  stage: unknown;
  transaction: unknown;
};

function asWireEnvelope(value: unknown): WireLike | null {
  let candidate: unknown = value;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed.startsWith("{")) return null;
    try {
      candidate = JSON.parse(trimmed) as unknown;
    } catch {
      return null;
    }
  }
  if (typeof candidate !== "object" || candidate === null) return null;
  const record = candidate as Record<string, unknown>;
  if (record.wireFormat !== 1) return null;
  if (typeof record.protocolVersion !== "string" && typeof record.protocolVersion !== "number") {
    return null;
  }
  return {
    wireFormat: record.wireFormat,
    protocolVersion: String(record.protocolVersion),
    stage: record.stage,
    transaction: record.transaction,
  };
}

function isTxStage(value: unknown): value is NonNullable<ConnectorTxSummary["stage"]> {
  return value === "Unproven" || value === "Unbound" || value === "Finalized";
}

function normalizeHex(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().toLowerCase().replace(/^0x/, "");
  if (!trimmed || trimmed.length % 2 !== 0) return null;
  if (!/^[0-9a-f]+$/.test(trimmed)) return null;
  return trimmed;
}

function scanText(args: unknown[]): string {
  try {
    return JSON.stringify(args, (_key, value) => (typeof value === "bigint" ? value.toString() : value)) ?? "";
  } catch {
    return String(args);
  }
}

export type DesiredConnectorOutput = {
  kind: "shielded" | "unshielded";
  type: string;
  value: bigint;
  recipient: string;
};

export type ParsedSignDataRequest = {
  data: string;
  encoding: "hex" | "base64" | "text";
  keyType: "unshielded";
  payload: Uint8Array;
};

/**
 * Official DApp Connector signData prefix from the 4.1.0 specification:
 * `midnight_signed_message:<byteLength>:` followed by the decoded payload.
 */
export function prefixMidnightSignedMessage(payload: Uint8Array): Uint8Array {
  const header = new TextEncoder().encode(`midnight_signed_message:${payload.byteLength}:`);
  const message = new Uint8Array(header.byteLength + payload.byteLength);
  message.set(header);
  message.set(payload, header.byteLength);
  return message;
}

export function decodeConnectorSignData(data: string, encoding: "hex" | "base64" | "text"): Uint8Array {
  if (encoding === "text") return new TextEncoder().encode(data);
  if (encoding === "hex") {
    const bytes = hexToBytes(data);
    return bytes;
  }
  try {
    const binary = atob(data);
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
  } catch {
    throw createAPIError(ErrorCodes.InvalidRequest, "The data is not valid base64.");
  }
}

export function parseSignDataArgs(args: unknown[]): ParsedSignDataRequest {
  const data = args[0];
  const options = args[1];
  if (typeof data !== "string") {
    throw createAPIError(ErrorCodes.InvalidRequest, "signData requires a string payload.");
  }
  if (typeof options !== "object" || options === null) {
    throw createAPIError(ErrorCodes.InvalidRequest, "signData requires encoding and keyType options.");
  }
  const encoding = (options as { encoding?: unknown }).encoding;
  const keyType = (options as { keyType?: unknown }).keyType;
  if (encoding !== "hex" && encoding !== "base64" && encoding !== "text") {
    throw createAPIError(ErrorCodes.InvalidRequest, "signData encoding must be hex, base64, or text.");
  }
  if (keyType !== "unshielded") {
    throw createAPIError(ErrorCodes.InvalidRequest, "signData only supports the unshielded Preview (testnet) key.");
  }
  const payload = decodeConnectorSignData(data, encoding);
  return { data, encoding, keyType, payload };
}

function asBigIntAmount(value: unknown): bigint | null {
  if (typeof value === "bigint") return value;
  if (typeof value === "number" && Number.isInteger(value)) return BigInt(value);
  if (typeof value === "string" && /^-?\d+$/.test(value)) return BigInt(value);
  return null;
}

export function parseDesiredOutputs(value: unknown): DesiredConnectorOutput[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw createAPIError(ErrorCodes.InvalidRequest, "makeTransfer requires at least one desired output.");
  }
  const outputs: DesiredConnectorOutput[] = [];
  for (const item of value) {
    if (typeof item !== "object" || item === null) {
      throw createAPIError(ErrorCodes.InvalidRequest, "Each makeTransfer output must be an object.");
    }
    const record = item as Record<string, unknown>;
    const kind = record.kind;
    if (kind !== "shielded" && kind !== "unshielded") {
      throw createAPIError(ErrorCodes.InvalidRequest, "makeTransfer outputs must be shielded or unshielded.");
    }
    if (typeof record.type !== "string" || !record.type) {
      throw createAPIError(ErrorCodes.InvalidRequest, "makeTransfer outputs need a token type.");
    }
    if (typeof record.recipient !== "string" || !record.recipient) {
      throw createAPIError(ErrorCodes.InvalidRequest, "makeTransfer outputs need a recipient address.");
    }
    const amount = asBigIntAmount(record.value);
    if (amount == null || amount <= 0n) {
      throw createAPIError(ErrorCodes.InvalidRequest, "makeTransfer outputs need a positive amount.");
    }
    outputs.push({ kind, type: record.type, value: amount, recipient: record.recipient });
  }
  return outputs;
}

function findMainnetAddress(text: string): string | null {
  const match = text.match(MAINNET_ADDRESS);
  return match?.[0] ?? null;
}

function capture(match: RegExpMatchArray | null): string | null {
  return match?.[1] ?? match?.[0] ?? null;
}

function findRecipient(text: string): { type: ConnectorTxOutputSummary["type"]; recipient: string } | null {
  const unshielded = capture(text.match(PREVIEW_UNSHIELDED));
  if (unshielded) return { type: "unshielded", recipient: unshielded };
  const shielded = capture(text.match(PREVIEW_SHIELDED));
  if (shielded) return { type: "shielded", recipient: shielded };
  const dust = capture(text.match(PREVIEW_DUST));
  if (dust) return { type: "dust", recipient: dust };
  return null;
}

function findContract(text: string): string | null {
  return capture(text.match(CONTRACT));
}

function payFeesFrom(args: unknown[]): boolean | null {
  const options = args[1];
  if (typeof options !== "object" || options === null) return null;
  if (!("payFees" in options)) return null;
  return Boolean((options as { payFees?: unknown }).payFees);
}

function truncateHex(hex: string, max = 96): string {
  if (hex.length <= max) return hex;
  return `${hex.slice(0, 40)}…${hex.slice(-24)} (${Math.ceil(hex.length / 2)} bytes)`;
}

/**
 * Refuse a connector transaction that Shade cannot serve, before an
 * approval screen opens. Mainnet destinations and networks are gated.
 */
export function assertConnectorTxAllowed(method: string, args: unknown[] = []): asserts method is ConnectorTxMethod {
  if (isUnsupportedConnectorSignMethod(method)) {
    throw unsupportedConnectorSignRefusal(method);
  }
  if (!isConnectorTxMethod(method)) {
    throw createAPIError(ErrorCodes.InvalidRequest, `Unknown method: ${method}.`);
  }
  if (method === "signData") {
    parseSignDataArgs(args);
  }
  if (method === "makeTransfer") {
    parseDesiredOutputs(args[0]);
  }
  const mainnet = findMainnetAddress(scanText(args));
  if (mainnet) {
    throw new MainnetGatedError("submit");
  }
}

export function summarizeConnectorTransaction(
  origin: string,
  method: ConnectorTxMethod,
  args: unknown[] = [],
): ConnectorTxSummary {
  const labels = METHOD_LABELS[method];
  const parsed =
    method === "getProvingProvider" || method === "signData" || method === "makeTransfer"
      ? parseConnectorTxArg(null)
      : parseConnectorTxArg(args[0]);
  const text = scanText(args);
  const mainnet = findMainnetAddress(text);
  const found = findRecipient(text);
  const contract = findContract(text);
  const payFees = method === "getProvingProvider" || method === "signData" ? null : payFeesFrom(args);
  const notes: string[] = [
    "Preview (testnet) only. Mainnet is refused.",
    "Nothing is signed or submitted until you approve this request.",
  ];
  let outputs: ConnectorTxOutputSummary[] = found
    ? [{ type: found.type, amount: null, token: "tNIGHT", recipient: found.recipient }]
    : [];
  let txPreview = parsed.txHex ? truncateHex(parsed.txHex) : null;
  let txLength = parsed.txLength;

  if (method === "getProvingProvider") {
    notes.push(`Proofs are built on the local proof server at ${SHADE_LOCAL_PROOF_SERVER_URL}.`);
  } else if (method === "signData") {
    const request = parseSignDataArgs(args);
    notes.push(
      `The payload is decoded as ${request.encoding} (${request.payload.byteLength} bytes) and prefixed with midnight_signed_message:${request.payload.byteLength}: before signing.`,
    );
    notes.push("The Preview (testnet) unshielded key is used. This does not submit a transaction.");
    txPreview = request.data.length > 96 ? `${request.data.slice(0, 72)}…` : request.data;
    txLength = request.payload.byteLength;
  } else if (method === "makeTransfer") {
    const desired = parseDesiredOutputs(args[0]);
    outputs = desired.map((item) => ({
      type: item.kind,
      amount: item.value.toString(),
      token: item.type.replace(/^0+$/, "tNIGHT") === "tNIGHT" || /^0+$/.test(item.type) ? "tNIGHT" : item.type,
      recipient: item.recipient,
    }));
    notes.push(`Balancing may pay a DUST fee. Proving uses the local proof server at ${SHADE_LOCAL_PROOF_SERVER_URL}.`);
    notes.push("The resulting transaction is not submitted until you approve a later submitTransaction request.");
  } else if (method !== "submitTransaction") {
    notes.push(`Balancing may pay a DUST fee. Proving uses the local proof server at ${SHADE_LOCAL_PROOF_SERVER_URL}.`);
  }
  if (payFees === false) notes.push("The dApp asked Shade not to pay fees for this request.");
  if (payFees === true) notes.push("The dApp asked Shade to pay fees from your spendable DUST.");
  if (parsed.stage) notes.push(`The provided transaction is at stage ${parsed.stage}.`);
  if (parsed.form === "unknown" && method !== "getProvingProvider" && method !== "signData" && method !== "makeTransfer") {
    notes.push("Shade could not fully decode the transaction bytes; review the method and hex preview carefully.");
  }
  if (mainnet) {
    notes.push("A mainnet address was found in this request. Shade will refuse it.");
  }

  return {
    networkId: "preview",
    networkLabel: "Preview (testnet)",
    kind: "testnet",
    origin,
    method,
    methodLabel: labels.label,
    action: labels.action,
    payFees,
    stage: parsed.stage,
    protocolVersion: parsed.protocolVersion,
    txPreview,
    txLength,
    outputs,
    recipient: outputs[0]?.recipient ?? found?.recipient ?? null,
    contract,
    fee: payFees === true ? "DUST (paid by Shade if spendable DUST is available)" : payFees === false ? "Not paid by Shade" : null,
    notes,
  };
}

export type SimulatedConnectorTxExecutor = {
  kind: "simulated";
  run: (input: {
    method: ConnectorTxMethod;
    args: unknown[];
    summary: ConnectorTxSummary;
  }) => Promise<unknown>;
};

export type SimulatedConnectorTxResult = {
  kind: "simulated";
  networkId: "preview";
  networkLabel: "Preview (testnet)";
  method: ConnectorTxMethod;
  result: unknown;
};

export type SimulatedConnectorProver = {
  kind: "simulated";
  prove: (preimageHex: string, keyLocation: string, overwriteBindingInput?: string) => Promise<string>;
  check: (preimageHex: string, keyLocation: string) => Promise<(string | null)[]>;
};

/**
 * Clearly labelled stand-in for balancing, proving, or submitting a
 * dapp-provided Preview transaction. `kind: "simulated"` must never
 * contact a proof server or the Preview network.
 */
export async function executeConnectorTransactionSimulated(
  origin: string,
  method: ConnectorTxMethod,
  args: unknown[] = [],
  executor?: SimulatedConnectorTxExecutor,
): Promise<SimulatedConnectorTxResult> {
  assertConnectorTxAllowed(method, args);
  const summary = summarizeConnectorTransaction(origin, method, args);
  const run =
    executor?.run ??
    (async ({ method: next, args: nextArgs }) => defaultSimulatedResult(next, nextArgs));
  const result = await run({ method, args, summary });
  return {
    kind: "simulated",
    networkId: "preview",
    networkLabel: "Preview (testnet)",
    method,
    result,
  };
}

function defaultSimulatedResult(method: ConnectorTxMethod, args: unknown[]): unknown {
  if (method === "submitTransaction") return undefined;
  if (method === "getProvingProvider") {
    return {
      kind: "simulated",
      granted: true,
      networkId: "preview",
      proverServerUri: SHADE_LOCAL_PROOF_SERVER_URL,
    };
  }
  if (method === "signData") {
    const request = parseSignDataArgs(args);
    const prefixed = prefixMidnightSignedMessage(request.payload);
    return {
      kind: "simulated",
      scheme: "schnorr_bip340",
      data: request.data,
      signature: "00".repeat(64),
      verifyingKey: "00".repeat(32),
      prefixedLength: prefixed.byteLength,
    };
  }
  if (method === "makeTransfer") {
    const desired = parseDesiredOutputs(args[0]);
    return {
      tx: JSON.stringify({
        kind: "simulated",
        wireFormat: 1,
        protocolVersion: "2001100",
        stage: "Finalized",
        transaction: "00",
        networkId: "preview",
        outputs: desired.map((item) => ({
          kind: item.kind,
          type: item.type,
          value: item.value.toString(),
          recipient: item.recipient,
        })),
      }),
    };
  }
  const parsed = parseConnectorTxArg(args[0]);
  const envelope = {
    wireFormat: 1,
    protocolVersion: parsed.protocolVersion ?? "2001100",
    stage: "Finalized",
    transaction: parsed.txHex ?? "00",
    kind: "simulated",
    balancedBy: "shade-wallet",
    networkId: "preview",
  };
  return JSON.stringify(envelope);
}

export function defaultSimulatedConnectorProver(): SimulatedConnectorProver {
  return {
    kind: "simulated",
    prove: async (preimageHex, keyLocation) => {
      const seed = `simulated-proof:${keyLocation}:${preimageHex.slice(0, 16)}`;
      let hex = "";
      for (let i = 0; i < 32; i += 1) {
        hex += (seed.charCodeAt(i % seed.length) % 256).toString(16).padStart(2, "0");
      }
      return hex;
    },
    check: async () => [null],
  };
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function hexToBytes(hex: string): Uint8Array {
  const normalized = normalizeHex(hex);
  if (!normalized) throw new SendError("The hex payload is invalid.");
  const bytes = new Uint8Array(normalized.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Number.parseInt(normalized.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

export function connectorTxErrorFromUnknown(error: unknown): APIError {
  if (error && typeof error === "object" && (error as { type?: unknown }).type === "DAppConnectorAPIError") {
    return error as APIError;
  }
  if (error instanceof MainnetGatedError) {
    return createAPIError(ErrorCodes.InvalidRequest, error.message);
  }
  if (error instanceof ConnectorError || error instanceof SendError) {
    return createAPIError(ErrorCodes.InvalidRequest, error.message);
  }
  const message = error instanceof Error ? error.message : "The request could not be completed.";
  return createAPIError(ErrorCodes.InternalError, message);
}
