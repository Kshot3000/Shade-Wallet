/**
 * Real-browser e2e: required baseline (Shade Zone + password + passkey PRF)
 * at create, the Shade Zone gate, and passkey PRF 2FA in the PACKED extension
 * (apps/extension/dist) under headless Chromium (--headless=new).
 *
 * - Geolocation: Playwright emulation (inside / outside / near the edge) and
 *   CDP Browser.setPermission for "denied".
 * - Passkey: CDP WebAuthn virtual authenticator with hasPrf: true (real
 *   browser WebAuthn + PRF evaluation, no mocks).
 *
 * Preview (testnet) only. The wallet is created fresh and its secret phrase
 * is read in memory to complete the backup step and is never logged.
 * The network is blocked: nothing here talks to the Preview indexer.
 *
 * Tests run in order and share one browser profile (one wallet).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type { Locator, Page } from "playwright-core";
import {
  EXTENSION_DIR,
  OUTSIDE,
  ZONE_CENTER,
  addPrfAuthenticator,
  launch,
  readExtensionStorage,
  removeAuthenticator,
  type Harness,
  type VirtualAuthenticator,
} from "./harness.js";

const PASSWORD = "e2e-correct-horse-1";
const WAIT = { timeout: 15_000 };

let h: Harness;
let page: Page;
let authenticator: VirtualAuthenticator;
let recoveryCode = "";
const pageErrors: string[] = [];

const NEAR_EDGE = { latitude: ZONE_CENTER.latitude + 0.00093, longitude: ZONE_CENTER.longitude }; // ~103 m away
const JUST_INSIDE = { latitude: ZONE_CENTER.latitude + 0.00045, longitude: ZONE_CENTER.longitude }; // ~50 m away

async function waitHome(p: Page): Promise<void> {
  await p.locator("#do-lock").waitFor(WAIT);
}

async function errorText(p: Page): Promise<string> {
  await p.locator("#error:not([hidden])").waitFor(WAIT);
  return (await p.locator("#error").innerText()).trim();
}

async function has(locator: Locator, text: string): Promise<void> {
  await locator.filter({ hasText: text }).first().waitFor(WAIT);
}

/** Assert an element is absent (callers wait for a sibling state first). */
async function gone(locator: Locator): Promise<void> {
  expect(await locator.count()).toBe(0);
}

async function lock(p: Page): Promise<void> {
  await p.locator("#do-lock").click();
}

beforeAll(async () => {
  h = await launch();
  page = await h.openPopup();
  page.on("pageerror", (e) => pageErrors.push(e.message));
  authenticator = await addPrfAuthenticator(h.context, page);
  await page.locator("#go-create").waitFor({ timeout: 60_000 }); // two ~10 MB WASM modules compile first
});

afterAll(async () => {
  await h?.close();
});

describe("packed extension in a real browser", () => {
  test("service worker registers and the popup renders with no page errors", async () => {
    expect(h.extensionId).toMatch(/^[a-p]{32}$/);
    expect(await page.locator("#network-label").innerText()).toContain("testnet");
    expect(pageErrors).toEqual([]);
  });

  test("the approve page loads with no page errors", async () => {
    const approve = await h.context.newPage();
    const errors: string[] = [];
    approve.on("pageerror", (e) => errors.push(e.message));
    await approve.goto(`chrome-extension://${h.extensionId}/approve.html`);
    await approve.locator("#screens, main").first().waitFor(WAIT);
    await approve.waitForTimeout(1_500);
    expect(errors).toEqual([]);
    await approve.close();
  });

  test("the service worker bundle carries no ledger WASM (it cannot load it)", () => {
    const worker = readFileSync(resolve(EXTENSION_DIR, "background.js"), "utf8");
    expect(worker).not.toMatch(/\.wasm|WebAssembly/);
  });

  test("the create screen requires a Shade Zone and a PRF passkey, with no opt-out", async () => {
    await page.locator("#go-create").click();
    await page.locator("#do-create").waitFor(WAIT);
    await gone(page.locator("#opt-shade-zone")); // no opt-in checkbox: the zone is required
    expect(await page.locator("#shade-zone-setup").isVisible()).toBe(true);
    const passkeyNote = await page.locator("#passkey-requirement").innerText();
    expect(passkeyNote).toMatch(/cannot create a Shade wallet/);
    expect(passkeyNote).toMatch(/no TOTP or password-only option/);
    // This Chromium supports PRF, so the plain "unsupported" notice stays hidden.
    expect(await page.locator("#prf-unsupported").isVisible()).toBe(false);
    expect(await page.locator("#do-create").isEnabled()).toBe(true);
  });

  test("create without setting the Shade Zone is refused and stores nothing", async () => {
    await page.locator("#password").fill(PASSWORD);
    await page.locator("#password2").fill(PASSWORD);
    await page.locator("#do-create").click();
    expect(await errorText(page)).toMatch(/needs a Shade Zone/);
    expect(await readExtensionStorage(page)).not.toContain("shade-wallet-vault");
  });

  test("a device without passkey PRF cannot create a wallet: plain message, nothing stored", async () => {
    await removeAuthenticator(authenticator);
    const noPrf = await addPrfAuthenticator(h.context, page, { prf: false });
    await h.setLocation(ZONE_CENTER);
    await page.locator("#use-location").click();
    await has(page.locator("#zone-fix-status"), "Current position captured");
    await page.locator("#do-create").click();
    const message = await errorText(page);
    expect(message).toMatch(/does not support the WebAuthn PRF extension, so it cannot create a Shade wallet/);
    expect(message).toMatch(/no TOTP or password-only option/);
    expect(await readExtensionStorage(page)).not.toContain("shade-wallet-vault");
    await gone(page.locator("#go-confirm"));
    await removeAuthenticator(noPrf);
    authenticator = await addPrfAuthenticator(h.context, page);
  });

  test("create a wallet with Shade Zone + password + passkey; recovery code shown once", async () => {
    await page.locator("#password").fill(PASSWORD);
    await page.locator("#password2").fill(PASSWORD);
    await page.locator("#use-location").click();
    await has(page.locator("#zone-fix-status"), "Current position captured");
    await page.locator("#do-create").click();

    // Recovery code for the passkey first (kept in memory for later tests; never logged).
    await page.locator("#confirm-recovery").waitFor(WAIT);
    recoveryCode = (await page.locator("pre.mnemonic").innerText()).trim();
    expect(recoveryCode).toMatch(/^shade-rc1:[A-Za-z0-9+/=_-]+$/);
    await page.locator("#confirm-recovery").click();

    // Backup step (phrase stays in memory only; it is never logged or asserted on).
    await page.locator("#go-confirm").waitFor(WAIT);
    const phrase = (await page.locator("pre.mnemonic").innerText()).trim();
    await page.locator("#go-confirm").click();
    await page.locator("#confirm-phrase").fill(phrase);
    await page.locator("#do-confirm").click();

    // A new wallet is not left unlocked: Zone check (auto, inside) -> Shade
    // Mode -> password -> passkey. No password-only button exists.
    await page.locator("#do-unlock-passkey").waitFor(WAIT);
    await has(page.locator("#screens"), "Shade Mode");
    await gone(page.locator("#do-unlock"));
    await gone(page.locator("#baseline-missing"));
    await page.locator("#password").fill(PASSWORD);
    await page.locator("#do-unlock-passkey").click();
    await waitHome(page);
    await has(page.locator("body"), "Passkey 2FA is on");
    await gone(page.locator("#enable-passkey"));
    await gone(page.locator("#baseline-missing"));
  });

  test("lock while away from the zone; the stored vault holds no plaintext zone or password", async () => {
    // The gate auto-checks as soon as the locked screen renders, so move away first.
    await h.setLocation(OUTSIDE);
    await lock(page);
    await page.locator("#screens").getByRole("heading").first().waitFor(WAIT);
    const stored = await readExtensionStorage(page);
    // Nothing plaintext about the zone or the factor secret is stored.
    expect(stored).not.toContain(String(ZONE_CENTER.latitude));
    expect(stored).not.toContain(PASSWORD);
    expect(stored).toContain("webauthn-prf");
  });

  test("outside the zone: no password form, gate refuses", async () => {
    await has(page.locator("#screens"), "outside your Shade Zone"); // automatic check on the locked screen
    await page.locator("#check-shade-zone").click();
    await has(page.locator("#screens"), "outside your Shade Zone");
    await gone(page.locator("#password"));
    await gone(page.locator("#do-unlock-passkey"));
  });

  test("a fix that is inside the radius only without the accuracy margin is refused", async () => {
    await h.setLocation(NEAR_EDGE);
    await page.locator("#check-shade-zone").click();
    await has(page.locator("#screens"), "outside your Shade Zone");
    await gone(page.locator("#password"));
  });

  test("permission denied: no password form, honest message", async () => {
    await h.setLocation(ZONE_CENTER);
    await h.denyGeolocation();
    await page.locator("#check-shade-zone").click();
    await has(page.locator("#screens"), "location permission was denied");
    await gone(page.locator("#password"));
    await h.allowGeolocation();
  });

  test("a fresh popup while outside the zone is gated before any password UI", async () => {
    await h.setLocation(OUTSIDE);
    const fresh = await h.openPopup();
    await fresh.locator("#check-shade-zone").waitFor({ timeout: 60_000 });
    await has(fresh.locator("#screens"), "outside your Shade Zone");
    await gone(fresh.locator("#password"));
    await fresh.close();
  });

  test("inside the zone: password form appears; wrong password with the right passkey fails", async () => {
    await h.setLocation(JUST_INSIDE);
    await page.locator("#check-shade-zone").click();
    await page.locator("#password").waitFor(WAIT);
    await has(page.locator("#screens"), "Shade Mode");
    await page.locator("#password").fill("not-the-password");
    await page.locator("#do-unlock-passkey").click();
    expect(await errorText(page)).toMatch(/could not be opened/i);
    await gone(page.locator("#do-lock"));
  });

  test("password alone (no passkey step) cannot unlock", async () => {
    await page.locator("#password").fill(PASSWORD);
    await gone(page.locator("#do-unlock")); // no password-only button is offered
    await page.locator("#do-unlock-recovery").click(); // empty recovery code
    expect(await errorText(page)).toMatch(/passkey or recovery code/i);
    await gone(page.locator("#do-lock"));
  });

  test("inside the zone + password + passkey: unlocked", async () => {
    await page.locator("#password").fill(PASSWORD);
    await page.locator("#do-unlock-passkey").click();
    await waitHome(page);
    await has(page.locator("body"), "Passkey 2FA is on");
  });

  test("lock again re-arms the zone gate (outside: password hidden)", async () => {
    await h.setLocation(OUTSIDE);
    await lock(page);
    await has(page.locator("#screens"), "outside your Shade Zone");
    await gone(page.locator("#password"));
  });

  test("wrong passkey fails: a different authenticator without the credential", async () => {
    await removeAuthenticator(authenticator);
    authenticator = await addPrfAuthenticator(h.context, page); // empty: does not hold the wallet's passkey
    await h.setLocation(JUST_INSIDE);
    await page.locator("#check-shade-zone").click();
    await page.locator("#password").waitFor(WAIT);
    await page.locator("#password").fill(PASSWORD);
    await page.locator("#do-unlock-passkey").click();
    const message = await errorText(page);
    expect(message).toMatch(/passkey was not accepted/i);
    await gone(page.locator("#do-lock"));
  });

  test("a wrong recovery code fails", async () => {
    await page.locator("#password").fill(PASSWORD);
    await page.locator("#recovery-code").fill("shade-rc1:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=");
    await page.locator("#do-unlock-recovery").click();
    expect(await errorText(page)).toMatch(/could not be opened/i);
    await gone(page.locator("#do-lock"));
  });

  test("recovery code path: inside the zone, password + recovery code unlocks without the passkey", async () => {
    await page.locator("#password").fill(PASSWORD);
    await page.locator("#recovery-code").fill(recoveryCode);
    await page.locator("#do-unlock-recovery").click();
    await waitHome(page);
  });

  test("the Shade Zone cannot be removed (required baseline); a move is delayed and cancellable", async () => {
    await gone(page.locator("#start-zone-remove"));
    await has(page.locator("#screens"), "you can move it, but not remove it");
    await page.locator("#start-zone-change").click();
    const banner = page.locator("#zone-change-banner");
    await banner.waitFor(WAIT);
    const text = await banner.innerText();
    expect(text).toMatch(/Zone change pending, takes effect at .*; cancel if this wasn't you/);
    await gone(page.locator("#start-zone-change")); // one pending change at a time
    await page.locator("#cancel-zone-change").click();
    await page.locator("#start-zone-change").waitFor(WAIT);
    await gone(page.locator("#zone-change-banner"));
  });

  test("a pending move keeps the old zone gating after lock", async () => {
    // Request a move to the OUTSIDE spot, then lock there: the old zone still refuses.
    await h.setLocation(OUTSIDE);
    await page.locator("#start-zone-change").click();
    await page.locator("#zone-change-banner").waitFor(WAIT);
    await lock(page);
    await has(page.locator("#screens"), "outside your Shade Zone");
    await gone(page.locator("#password"));
    await h.setLocation(JUST_INSIDE);
    await page.locator("#check-shade-zone").click();
    await page.locator("#password").waitFor(WAIT);
    await page.locator("#password").fill(PASSWORD);
    await page.locator("#recovery-code").fill(recoveryCode);
    await page.locator("#do-unlock-recovery").click();
    await waitHome(page);
    await has(page.locator("#zone-change-banner"), "Zone change pending");
    await page.locator("#cancel-zone-change").click();
    await gone(page.locator("#zone-change-banner"));
  });

  test("no page errors were thrown anywhere in the run", () => {
    expect(pageErrors).toEqual([]);
  });
});
