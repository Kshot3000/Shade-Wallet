/**
 * Real-browser e2e: the required baseline at IMPORT, and the guard that
 * keeps an older (pre-baseline) wallet unlockable, in the PACKED extension
 * under headless Chromium (--headless=new).
 *
 * - Passkey: CDP WebAuthn virtual authenticator (hasPrf true/false).
 * - Geolocation: Playwright emulation.
 *
 * Preview (testnet) only. The phrase is the public BIP39 all-zero test
 * vector: not a secret, not a funded wallet, never logged. The network is
 * blocked: nothing here talks to the Preview indexer.
 *
 * Tests run in order and share one browser profile.
 */
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type { Locator, Page } from "playwright-core";
import { importWallet } from "@shade-wallet/core";
import {
  OUTSIDE,
  ZONE_CENTER,
  addPrfAuthenticator,
  launch,
  readExtensionStorage,
  removeAuthenticator,
  replaceExtensionStorage,
  type Harness,
  type VirtualAuthenticator,
} from "./harness.js";

/** Public BIP39 24-word test vector. Test-only — not a funded wallet. */
const TEST_ONLY_MNEMONIC_24 =
  "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon art";
const PASSWORD = "e2e-import-horse-2";
const WAIT = { timeout: 15_000 };

let h: Harness;
let page: Page;
let authenticator: VirtualAuthenticator;
const pageErrors: string[] = [];

async function errorText(p: Page): Promise<string> {
  await p.locator("#error:not([hidden])").waitFor(WAIT);
  return (await p.locator("#error").innerText()).trim();
}

async function has(locator: Locator, text: string): Promise<void> {
  await locator.filter({ hasText: text }).first().waitFor(WAIT);
}

async function gone(locator: Locator): Promise<void> {
  expect(await locator.count()).toBe(0);
}

beforeAll(async () => {
  h = await launch();
  page = await h.openPopup();
  page.on("pageerror", (e) => pageErrors.push(e.message));
  authenticator = await addPrfAuthenticator(h.context, page);
  await page.locator("#go-import").waitFor({ timeout: 60_000 }); // WASM compiles first
});

afterAll(async () => {
  await h?.close();
});

describe("import requires the full baseline (packed extension, real browser)", () => {
  test("the import screen requires a Shade Zone and a PRF passkey, with no opt-out", async () => {
    await page.locator("#go-import").click();
    await page.locator("#do-import").waitFor(WAIT);
    await gone(page.locator("#opt-shade-zone"));
    await has(page.locator("#passkey-requirement"), "cannot create a Shade wallet");
  });

  test("import without the Shade Zone is refused and stores nothing", async () => {
    await page.locator("#import-phrase").fill(TEST_ONLY_MNEMONIC_24);
    await page.locator("#password").fill(PASSWORD);
    await page.locator("#do-import").click();
    expect(await errorText(page)).toMatch(/needs a Shade Zone/);
    expect(await readExtensionStorage(page)).not.toContain("shade-wallet-vault");
  });

  test("import on a device without passkey PRF is refused with the plain message", async () => {
    await removeAuthenticator(authenticator);
    const noPrf = await addPrfAuthenticator(h.context, page, { prf: false });
    await h.setLocation(ZONE_CENTER);
    await page.locator("#use-location").click();
    await has(page.locator("#zone-fix-status"), "Current position captured");
    await page.locator("#do-import").click();
    expect(await errorText(page)).toMatch(/cannot create a Shade wallet/);
    expect(await readExtensionStorage(page)).not.toContain("shade-wallet-vault");
    await removeAuthenticator(noPrf);
    authenticator = await addPrfAuthenticator(h.context, page);
  });

  test("import with Shade Zone + password + passkey: recovery code, then Zone -> password -> passkey", async () => {
    await page.locator("#do-import").click();
    await page.locator("#confirm-recovery").waitFor(WAIT);
    const code = (await page.locator("pre.mnemonic").innerText()).trim();
    expect(code).toMatch(/^shade-rc1:/);
    const stored = await readExtensionStorage(page);
    expect(stored).toContain("webauthn-prf");
    expect(stored).toContain("shade-zone-v1");
    expect(stored).not.toContain(code);
    expect(stored).not.toContain("abandon");
    expect(stored).not.toContain(String(ZONE_CENTER.latitude));
    await page.locator("#confirm-recovery").click();

    await page.locator("#do-unlock-passkey").waitFor(WAIT); // auto Zone check passed (inside)
    await has(page.locator("#screens"), "Shade Mode");
    await gone(page.locator("#do-unlock"));
    await page.locator("#password").fill(PASSWORD);
    await page.locator("#do-unlock-passkey").click();
    await page.locator("#do-lock").waitFor(WAIT);
    await has(page.locator("body"), "Passkey 2FA is on");
    await gone(page.locator("#baseline-missing"));
  });

  test("outside the zone the imported wallet is gated before any password UI", async () => {
    await h.setLocation(OUTSIDE);
    await page.locator("#do-lock").click();
    await has(page.locator("#screens"), "outside your Shade Zone");
    await gone(page.locator("#password"));
  });

  test("an older password-only wallet (pre-baseline) still unlocks, and says what it lacks", async () => {
    // Seed the record exactly as an earlier build stored it: no zone, no passkey.
    const vault = await importWallet(TEST_ONLY_MNEMONIC_24, PASSWORD);
    await replaceExtensionStorage(page, {
      "shade-wallet/v1": { vault, backupConfirmed: true, networkId: "preview" },
    });
    const fresh = await h.openPopup();
    fresh.on("pageerror", (e) => pageErrors.push(e.message));
    await fresh.locator("#do-unlock").waitFor({ timeout: 60_000 });
    await has(fresh.locator("#baseline-missing"), "does not have a Shade Zone or a passkey yet");
    await fresh.locator("#password").fill(PASSWORD);
    await fresh.locator("#do-unlock").click();
    await fresh.locator("#do-lock").waitFor(WAIT);
    await has(fresh.locator("#baseline-missing"), "still opens as before");
    await fresh.close();
  });

  test("no page errors were thrown anywhere in the run", () => {
    expect(pageErrors).toEqual([]);
  });
});
