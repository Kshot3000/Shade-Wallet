import { existsSync } from "node:fs";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type BrowserContext, type CDPSession, type Page } from "playwright-core";

const here = dirname(fileURLToPath(import.meta.url));
export const EXTENSION_DIR = resolve(here, "../dist");

/** Preview (testnet) only. All coordinates here are made up for the test. */
export const ZONE_CENTER = { latitude: 41.8781, longitude: -87.6298 };
export const OUTSIDE = { latitude: 39.7392, longitude: -104.9903 };
export const ACCURACY_M = 10;

export interface Harness {
  context: BrowserContext;
  extensionId: string;
  userDataDir: string;
  /** Open the popup page. Also emulates a "no network" indexer. */
  openPopup(): Promise<Page>;
  setLocation(point: { latitude: number; longitude: number }): Promise<void>;
  /** Make geolocation permission denied for the extension origin. */
  denyGeolocation(): Promise<void>;
  allowGeolocation(): Promise<void>;
  close(): Promise<void>;
}

export function chromeExecutable(): string {
  const fromEnv = process.env.SHADE_E2E_CHROME;
  const path = fromEnv && fromEnv.length > 0 ? fromEnv : chromium.executablePath();
  if (!existsSync(path)) {
    throw new Error(
      `No Chromium at ${path}. Run "npx playwright-core install chromium" or set SHADE_E2E_CHROME to a Chrome/Chromium binary.`,
    );
  }
  return path;
}

export async function launch(): Promise<Harness> {
  if (!existsSync(resolve(EXTENSION_DIR, "popup.js"))) {
    throw new Error("apps/extension/dist is missing. Run `npm run build:extension` first (npm run test:e2e does).");
  }
  const userDataDir = mkdtempSync(resolve(tmpdir(), "shade-e2e-"));
  const context = await chromium.launchPersistentContext(userDataDir, {
    executablePath: chromeExecutable(),
    // Playwright's own headless mode cannot load extensions; --headless=new can.
    headless: false,
    args: [
      "--headless=new",
      `--disable-extensions-except=${EXTENSION_DIR}`,
      `--load-extension=${EXTENSION_DIR}`,
      "--no-sandbox",
    ],
    permissions: [],
  });
  let [worker] = context.serviceWorkers();
  worker ??= await context.waitForEvent("serviceworker", { timeout: 20_000 });
  const extensionId = new URL(worker.url()).host;
  const origin = `chrome-extension://${extensionId}`;

  // Wallet state must not depend on the public Preview indexer being reachable.
  await context.route(/^https?:\/\//, (route) => route.abort());
  await context.setGeolocation({ ...OUTSIDE, accuracy: ACCURACY_M });

  const browserSession = await context.browser()!.newBrowserCDPSession();
  const setGeo = async (setting: "granted" | "denied") => {
    await browserSession.send("Browser.setPermission", {
      permission: { name: "geolocation" },
      setting,
      origin,
    });
  };
  await setGeo("granted");

  return {
    context,
    extensionId,
    userDataDir,
    async openPopup() {
      const page = await context.newPage();
      await page.goto(`${origin}/popup.html`);
      return page;
    },
    async setLocation(point) {
      await context.setGeolocation({ ...point, accuracy: ACCURACY_M });
    },
    denyGeolocation: () => setGeo("denied"),
    allowGeolocation: () => setGeo("granted"),
    async close() {
      await context.close();
      rmSync(userDataDir, { recursive: true, force: true });
    },
  };
}

export interface VirtualAuthenticator {
  cdp: CDPSession;
  authenticatorId: string;
}

/**
 * CDP WebAuthn virtual authenticator. With the PRF (hmac-secret) extension
 * by default; pass { prf: false } to simulate a device without passkey PRF.
 */
export async function addPrfAuthenticator(
  context: BrowserContext,
  page: Page,
  options: { prf?: boolean } = {},
): Promise<VirtualAuthenticator> {
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable", { enableUI: false });
  const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      ctap2Version: "ctap2_1",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
      hasPrf: options.prf ?? true,
    },
  });
  return { cdp, authenticatorId };
}

export async function removeAuthenticator(a: VirtualAuthenticator): Promise<void> {
  await a.cdp.send("WebAuthn.removeVirtualAuthenticator", { authenticatorId: a.authenticatorId });
}

/** All of chrome.storage.local for the extension, as JSON (for "nothing stored" checks). */
export async function readExtensionStorage(page: Page): Promise<string> {
  return page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        const storage = (globalThis as unknown as {
          chrome: { storage: { local: { get(keys: null, cb: (all: unknown) => void): void } } };
        }).chrome.storage.local;
        storage.get(null, (all) => resolve(JSON.stringify(all)));
      }),
  );
}

/** Replace chrome.storage.local with the given items (used to seed an older-format wallet). */
export async function replaceExtensionStorage(page: Page, items: Record<string, unknown>): Promise<void> {
  await page.evaluate(
    (data) =>
      new Promise<void>((resolve) => {
        const storage = (globalThis as unknown as {
          chrome: { storage: { local: { clear(cb: () => void): void; set(items: unknown, cb: () => void): void } } };
        }).chrome.storage.local;
        storage.clear(() => storage.set(data, () => resolve()));
      }),
    items,
  );
}
