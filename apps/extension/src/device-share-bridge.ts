import type { DeviceShareSource } from "./controller.js";

/**
 * Desktop shell device-share bridge (H13 slice 2).
 *
 * The Electron preload (apps/desktop/src/preload.ts) exposes
 * `window.shadeDeviceShare` backed by safeStorage/DPAPI in the main process.
 * This adapter maps that surface onto the controller's DeviceShareSource so
 * the shared UI code can create and unlock vault v2 with a device key share.
 *
 * On the plain browser extension host the bridge does not exist and this
 * returns null — wallets stay v1 there, exactly as before. The raw 32-byte
 * share only ever lives in memory; the host persists the opaque envelope.
 */

type DesktopDeviceShareBridge = {
  enroll(): Promise<{ share: Uint8Array; envelope: { version: 1; iv: string; ciphertext: string } }>;
  read(): Promise<Uint8Array>;
  clear(): Promise<void>;
};

function bridgeOf(): DesktopDeviceShareBridge | null {
  const w = globalThis as { shadeDeviceShare?: Partial<DesktopDeviceShareBridge> };
  const bridge = w.shadeDeviceShare;
  if (!bridge || typeof bridge.enroll !== "function" || typeof bridge.read !== "function") {
    return null;
  }
  return bridge as DesktopDeviceShareBridge;
}

/** True when running inside the desktop shell with the device-share bridge. */
export function hasDesktopDeviceShare(): boolean {
  return bridgeOf() !== null;
}

/**
 * DeviceShareSource for the ExtensionWallet constructor, or null on hosts
 * without the bridge. enroll() unwraps the preload's {share, envelope} pair;
 * the envelope is already persisted host-side and never crosses back here.
 */
export function desktopDeviceShare(): DeviceShareSource | null {
  const bridge = bridgeOf();
  if (!bridge) return null;
  return {
    enroll: async () => (await bridge.enroll()).share,
    read: () => bridge.read(),
  };
}