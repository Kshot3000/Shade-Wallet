import { registerPlugin } from "@capacitor/core";

export type DeviceShareEnvelope = { version: 1; iv: string; ciphertext: string };
type WrappedShare = Omit<DeviceShareEnvelope, "version">;
type ReadDeviceShare = (options: { walletId: string } & WrappedShare) => Promise<{ share: string }>;
export type DeviceKeystore = {
  wrap(options: { walletId: string; share: string }): Promise<WrappedShare>;
  unwrap: ReadDeviceShare;
  getDeviceShare: ReadDeviceShare;
};

const keystore = registerPlugin<DeviceKeystore>("ShadeKeystore");

function assertWalletId(walletId: string): void {
  if (!/^[a-f0-9]{32}$/.test(walletId)) throw new Error("Invalid wallet identifier.");
}

function decode(value: string, length: number): Uint8Array {
  const decoded = atob(value);
  if (decoded.length !== length || btoa(decoded) !== value) {
    throw new Error("Invalid device share envelope.");
  }
  return Uint8Array.from(decoded, byte => byte.charCodeAt(0));
}

function validateEnvelope(envelope: WrappedShare): void {
  decode(envelope.iv, 12);
  decode(envelope.ciphertext, 48);
}

export async function wrapDeviceShare(
  walletId: string,
  share: Uint8Array,
  plugin: Pick<DeviceKeystore, "wrap"> = keystore,
): Promise<DeviceShareEnvelope> {
  assertWalletId(walletId);
  if (share.length !== 32) throw new Error("Invalid device share.");
  const result = await plugin.wrap({ walletId, share: btoa(String.fromCharCode(...share)) });
  validateEnvelope(result);
  return { version: 1, iv: result.iv, ciphertext: result.ciphertext };
}

async function readDeviceShare(
  walletId: string,
  envelope: DeviceShareEnvelope,
  read: ReadDeviceShare,
): Promise<Uint8Array> {
  assertWalletId(walletId);
  if (envelope.version !== 1) throw new Error("Unsupported device share envelope.");
  validateEnvelope(envelope);
  const { share } = await read({ walletId, iv: envelope.iv, ciphertext: envelope.ciphertext });
  return decode(share, 32);
}

export function unwrapDeviceShare(
  walletId: string,
  envelope: DeviceShareEnvelope,
  plugin: Pick<DeviceKeystore, "unwrap"> = keystore,
): Promise<Uint8Array> {
  return readDeviceShare(walletId, envelope, options => plugin.unwrap(options));
}

/** Reads an enrolled device share after native per-operation authentication. */
export function getDeviceShare(
  walletId: string,
  envelope: DeviceShareEnvelope,
  plugin: Pick<DeviceKeystore, "getDeviceShare"> = keystore,
): Promise<Uint8Array> {
  return readDeviceShare(walletId, envelope, options => plugin.getDeviceShare(options));
}
