/**
 * Shade Wallet — Windows desktop shell (Electron main process).
 *
 * Scaffold (Kyle's decision, 2026-12-01: "We can make the wallet a
 * windows App also"). This shell hosts the SAME UI and core as the
 * browser extension — it is not a port and holds no wallet logic of
 * its own. Security posture mirrors the extension's: the renderer is
 * sandboxed, Node integration is off, context isolation is on, and
 * the only bridge is the storage preload (preload.ts).
 *
 * Status: scaffold. It has been typechecked, not yet built or run on
 * Windows — the installer is produced on a Windows machine (see
 * README.md). The window loads the extension build's popup.html from
 * a ui/ folder placed next to this file at packaging time; wiring
 * the shared controller to the storage bridge is the next step.
 */
import { app, BrowserWindow, ipcMain, safeStorage } from "electron";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DesktopStore } from "./storage.js";
import {
  DpapiDeviceShareProvider,
  clearEnvelope,
  loadEnvelope,
  saveEnvelope,
} from "./device-share.js";

const here = dirname(fileURLToPath(import.meta.url));

let store: DesktopStore | null = null;

function registerStorageIpc(): void {
  store = new DesktopStore(join(app.getPath("userData"), "shade-store.json"));
  ipcMain.handle("shade:storage:get", (_event, key: string) => store?.get(key));
  ipcMain.handle("shade:storage:set", (_event, key: string, value: unknown) => {
    store?.set(key, value);
  });
  ipcMain.handle("shade:storage:remove", (_event, key: string) => {
    store?.remove(key);
  });
}

/**
 * Device share IPC (H13 slice 1, Victor's GROK-SHADE-33 handoff): the
 * renderer asks the MAIN process to enroll/read a DPAPI-wrapped device
 * share. Only the opaque envelope is persisted (userData/device-share.json);
 * the raw 32-byte share crosses IPC once, in memory, for key derivation,
 * and is never logged here or written to disk.
 */
function registerDeviceShareIpc(): void {
  const provider = new DpapiDeviceShareProvider(safeStorage);
  const envelopePath = join(app.getPath("userData"), "device-share.json");
  ipcMain.handle("shade:device-share:enroll", async () => {
    const { share, envelope } = await provider.enroll();
    saveEnvelope(envelopePath, envelope);
    return { share, envelope };
  });
  ipcMain.handle("shade:device-share:read", async () => {
    const envelope = loadEnvelope(envelopePath);
    if (!envelope) {
      throw new Error("No device share is enrolled on this machine.");
    }
    return provider.read(envelope);
  });
  ipcMain.handle("shade:device-share:clear", () => {
    clearEnvelope(envelopePath);
  });
}

function createWindow(): void {
  const window = new BrowserWindow({
    width: 400,
    height: 640,
    resizable: false,
    autoHideMenuBar: true,
    backgroundColor: "#0a0a0a",
    webPreferences: {
      preload: join(here, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  // The desktop app is a single local surface: no web navigation,
  // no new windows, no external links opening inside the wallet.
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  void window.loadFile(join(here, "..", "ui", "popup.html"));
}

const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    const [window] = BrowserWindow.getAllWindows();
    if (window) {
      if (window.isMinimized()) window.restore();
      window.focus();
    }
  });
  void app.whenReady().then(() => {
    registerStorageIpc();
    registerDeviceShareIpc();
    createWindow();
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}
