/** Typed errors for @shade-wallet/core. Messages never include secrets. */

export class ShadeError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "ShadeError";
    this.code = code;
  }
}

export class MnemonicError extends ShadeError {
  constructor(message: string) {
    super("mnemonic", message);
    this.name = "MnemonicError";
  }
}

export class VaultError extends ShadeError {
  constructor(message: string) {
    super("vault", message);
    this.name = "VaultError";
  }
}

export class DerivationError extends ShadeError {
  constructor(message: string) {
    super("derivation", message);
    this.name = "DerivationError";
  }
}

export class NetworkError extends ShadeError {
  constructor(message: string, code = "network") {
    super(code, message);
    this.name = "NetworkError";
  }
}

export class MainnetGatedError extends NetworkError {
  constructor(action: string) {
    super(
      `Mainnet ${action} is disabled. Mainnet stays gated until Plan Phase 5 is complete and the owner opts in.`,
      "mainnet-gated",
    );
    this.name = "MainnetGatedError";
  }
}

export class ProofServerError extends ShadeError {
  constructor(message: string) {
    super("proof-server", message);
    this.name = "ProofServerError";
  }
}

export class SessionError extends ShadeError {
  constructor(message: string) {
    super("session", message);
    this.name = "SessionError";
  }
}

export class SyncError extends NetworkError {
  constructor(message: string) {
    super(message, "sync");
    this.name = "SyncError";
  }
}

export class ConnectorError extends NetworkError {
  constructor(message: string) {
    super(message, "connector");
    this.name = "ConnectorError";
  }
}

export class SendError extends NetworkError {
  constructor(message: string) {
    super(message, "send");
    this.name = "SendError";
  }
}

export class AdapterNotImplementedError extends NetworkError {
  readonly chainId: string;

  constructor(chainId: string) {
    const name = chainId === "cardano" ? "Cardano" : chainId === "bitcoin" ? "Bitcoin" : chainId;
    super(
      `${name} is planned (design only). Shade has no ${name} adapter in this build. Mainnet stays gated.`,
      "adapter-not-implemented",
    );
    this.name = "AdapterNotImplementedError";
    this.chainId = chainId;
  }
}

