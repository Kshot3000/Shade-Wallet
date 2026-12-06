/**
 * Preload bridge — the ONLY surface the renderer gets.
 *
 * Exposes a minimal storage API with the same get/set/remove shape
 * the extension controller uses against chrome.storage.local, so the
 * shared UI code can run against either host. No Node APIs, no fs,
 * no ipcRenderer leak: just three named invokes.
 *
 * Wiring the shared controller to this bridge (in place of its
 * chrome.* calls) is the next desktop step (see README.md); this
 * file defines the contract that step builds against.
 */
import { contextBridge, ipcRenderer } from "electron";

export type ShadeStorageBridge = {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
};

const bridge: ShadeStorageBridge = {
  get: (key) => ipcRenderer.invoke("shade:storage:get", key) as Promise<unknown>,
  set: (key, value) => ipcRenderer.invoke("shade:storage:set", key, value) as Promise<void>,
  remove: (key) => ipcRenderer.invoke("shade:storage:remove", key) as Promise<void>,
};

contextBridge.exposeInMainWorld("shadeStorage", bridge);

/**
 * Device share bridge (H13 slice 1). The renderer never sees DPAPI or
 * the envelope file — the main process owns persistence. `enroll()`
 * returns the fresh 32-byte share ONCE, in memory, for vault v2 key
 * derivation; the caller must not persist it. `read()` decrypts the
 * stored envelope. The share must never be logged.
 */
export type ShadeDeviceShareEnvelope = { version: 1; iv: string; ciphertext: string };

export type ShadeDeviceShareBridge = {
  enroll(): Promise<{ share: Uint8Array; envelope: ShadeDeviceShareEnvelope }>;
  read(): Promise<Uint8Array>;
  clear(): Promise<void>;
};

const deviceShareBridge: ShadeDeviceShareBridge = {
  enroll: () =>
    ipcRenderer.invoke("shade:device-share:enroll") as Promise<{
      share: Uint8Array;
      envelope: ShadeDeviceShareEnvelope;
    }>,
  read: () => ipcRenderer.invoke("shade:device-share:read") as Promise<Uint8Array>,
  clear: () => ipcRenderer.invoke("shade:device-share:clear") as Promise<void>,
};

contextBridge.exposeInMainWorld("shadeDeviceShare", deviceShareBridge);
