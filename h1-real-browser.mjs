/**
 * HERMES-SHADE-H1 — real (headed) browser runner for the required baseline.
 *
 * Loads the packed extension (apps/extension/dist) unpacked into a REAL,
 * HEADED Chrome or Brave, then drives the full baseline flow with CDP:
 *   - geolocation via CDP emulation (labelled "emulated" in the report;
 *     real OS location is not usable for out-of-zone legs)
 *   - passkey via CDP WebAuthn virtual authenticator (labelled "virtual";
 *     the real Windows Hello leg is run separately by hand)
 *
 * Secrets (recovery code, backup phrase) are kept in memory only, redacted
 * in every screenshot via CSS blur, and never printed.
 *
 * Usage: node h1-real-browser.mjs <chrome|brave> <shots-dir> [results-json]
 */
import { chromium } from "playwright-core";
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const EXTENSION_DIR = resolve(here, "apps/extension/dist");

const BROWSER_PATHS = {
  chrome: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  brave: "C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe",
};

// Made-up test coordinates (same as the e2e harness; not real places).
const ZONE_CENTER = { latitude: 41.8781, longitude: -87.6298 };
const OUTSIDE = { latitude: 39.7392, longitude: -104.9903 };
const JUST_INSIDE = { latitude: ZONE_CENTER.latitude + 0.00045, longitude: ZONE_CENTER.longitude };
const NEAR_EDGE = { latitude: ZONE_CENTER.latitude + 0.00093, longitude: ZONE_CENTER.longitude };
const ACCURACY_M = 10;
const PASSWORD = "h1-test-horse-7";
// Public BIP39 all-zero 24-word test vector from e2e/baseline-import: not a
// secret, not funded. Used only for the import-cycle leg in a fresh profile.
const TEST_ONLY_MNEMONIC_24 =
  "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon art";

const WAIT = { timeout: 20_000 };
const SHOT_WAIT = { timeout: 90_000 }; // WASM modules compile first

const results = [];
function record(step, pass, note) {
  results.push({ step, pass, note: note ?? "" });
  console.log(`${pass ? "PASS" : "FAIL"}  ${step}${note ? "  — " + note : ""}`);
}

async function main() {
  const browserName = process.argv[2] ?? "chrome";
  const shotsDir = resolve(process.argv[3] ?? "h1-shots");
  const resultsPath = process.argv[4] ?? resolve(shotsDir, "..", "h1-results.json");
  mkdirSync(shotsDir, { recursive: true });
  const executablePath = BROWSER_PATHS[browserName];

  let shotN = 0;
  async function shot(page, name) {
    shotN += 1;
    const file = resolve(shotsDir, `${String(shotN).padStart(2, "0")}-${name}.png`);
    await page.screenshot({ path: file, fullPage: true });
    console.log(`shot  ${file}`);
    return file;
  }
  /** Blur every secret-bearing element, screenshot, unblur. */
  async function shotRedacted(page, name) {
    await page.addStyleTag({
      content:
        "pre.mnemonic, #confirm-phrase, #recovery-code, #import-phrase { filter: blur(9px) !important; color: transparent !important; }",
    });
    try {
      return await shot(page, name + "-redacted");
    } finally {
      await page.evaluate(() => {
        for (const s of document.querySelectorAll("style")) {
          if (s.textContent && s.textContent.includes("blur(9px)")) s.remove();
        }
      });
    }
  }

  const pageErrors = [];
  const userDataDir = mkdtempSync(resolve(tmpdir(), "shade-h1-"));
  const context = await chromium.launchPersistentContext(userDataDir, {
    executablePath,
    headless: false, // REAL headed browser
    args: [
      `--disable-extensions-except=${EXTENSION_DIR}`,
      `--load-extension=${EXTENSION_DIR}`,
      "--no-sandbox",
    ],
  });

  let browserVersion = "unknown";
  try {
    const bsession = await context.newCDPSession(await context.newPage().then((p) => p));
    const v = await bsession.send("Browser.getVersion");
    browserVersion = `${v.product} ${v.revision} (protocol ${v.protocolVersion})`;
    await bsession.detach();
  } catch { /* version is informational */ }

  let [worker] = context.serviceWorkers();
  worker ??= await context.waitForEvent("serviceworker", { timeout: 30_000 });
  const extensionId = new URL(worker.url()).host;
  const origin = `chrome-extension://${extensionId}`;
  record("extension loads unpacked", /^[a-p]{32}$/.test(extensionId), `id ${extensionId}`);

  const browserSession = await context.browser().newBrowserCDPSession();
  const setGeoPermission = async (setting) => {
    await browserSession.send("Browser.setPermission", {
      permission: { name: "geolocation" },
      setting,
      origin,
    });
  };
  await setGeoPermission("granted");
  await context.setGeolocation({ ...OUTSIDE, accuracy: ACCURACY_M });

  const page = await context.newPage();
  page.on("pageerror", (e) => pageErrors.push(e.message));
  await page.goto(`${origin}/popup.html`);

  // CDP virtual authenticator with PRF.
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable", { enableUI: false });
  let authenticatorId = (
    await cdp.send("WebAuthn.addVirtualAuthenticator", {
      options: {
        protocol: "ctap2",
        ctap2Version: "ctap2_1",
        transport: "internal",
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
        hasPrf: true,
      },
    })
  ).authenticatorId;
  const swapAuthenticator = async (prf) => {
    await cdp.send("WebAuthn.removeVirtualAuthenticator", { authenticatorId });
    authenticatorId = (
      await cdp.send("WebAuthn.addVirtualAuthenticator", {
        options: {
          protocol: "ctap2",
          ctap2Version: "ctap2_1",
          transport: "internal",
          hasResidentKey: true,
          hasUserVerification: true,
          isUserVerified: true,
          automaticPresenceSimulation: true,
          hasPrf: prf,
        },
      })
    ).authenticatorId;
  };

  const has = async (locator, text) => {
    await locator.filter({ hasText: text }).first().waitFor(WAIT);
  };
  const gone = async (locator) => {
    if ((await locator.count()) !== 0) throw new Error("element still present: " + locator);
  };
  const errorText = async () => {
    await page.locator("#error:not([hidden])").waitFor(WAIT);
    return (await page.locator("#error").innerText()).trim();
  };
  const storage = () =>
    page.evaluate(
      () =>
        new Promise((res) => {
          chrome.storage.local.get(null, (all) => res(JSON.stringify(all)));
        }),
    );

  try {
    // 01 — welcome screen
    await page.locator("#go-create").waitFor(SHOT_WAIT);
    const ua = await page.evaluate(() => navigator.userAgent);
    record("popup renders", true, `UA: ${ua}`);
    await has(page.locator("#network-label"), "testnet");
    await shot(page, "welcome");

    // 02 — create screen: zone + passkey required, no opt-out
    await page.locator("#go-create").click();
    await page.locator("#do-create").waitFor(WAIT);
    await gone(page.locator("#opt-shade-zone"));
    const passkeyNote = await page.locator("#passkey-requirement").innerText();
    record(
      "create screen requires zone + passkey, no fallback",
      /cannot create a Shade wallet/.test(passkeyNote) && /no TOTP or password-only option/.test(passkeyNote),
    );
    record("PRF-unsupported notice hidden on PRF-capable browser", !(await page.locator("#prf-unsupported").isVisible()));
    await shot(page, "create");

    // 03 — create without a zone is refused, nothing stored
    await page.locator("#password").fill(PASSWORD);
    await page.locator("#password2").fill(PASSWORD);
    await page.locator("#do-create").click();
    const noZoneErr = await errorText();
    record("create without Shade Zone refused", /needs a Shade Zone/.test(noZoneErr), noZoneErr);
    record("nothing stored after refused create", !(await storage()).includes("shade-wallet-vault"));
    await shot(page, "create-no-zone-refused");

    // 04 — authenticator without PRF cannot create
    await swapAuthenticator(false);
    await context.setGeolocation({ ...ZONE_CENTER, accuracy: ACCURACY_M });
    await page.locator("#use-location").click();
    await has(page.locator("#zone-fix-status"), "Current position captured");
    await page.locator("#do-create").click();
    const noPrfErr = await errorText();
    record(
      "non-PRF authenticator refused at create",
      /does not support the WebAuthn PRF extension/.test(noPrfErr) && /no TOTP or password-only option/.test(noPrfErr),
      noPrfErr,
    );
    record("nothing stored after non-PRF refusal", !(await storage()).includes("shade-wallet-vault"));
    await shot(page, "create-no-prf-refused");
    await swapAuthenticator(true);

    // 05/06 — create the wallet; recovery code + backup phrase redacted
    await page.locator("#password").fill(PASSWORD);
    await page.locator("#password2").fill(PASSWORD);
    await page.locator("#use-location").click();
    await has(page.locator("#zone-fix-status"), "Current position captured");
    await page.locator("#do-create").click();
    await page.locator("#confirm-recovery").waitFor(WAIT);
    const recoveryCode = (await page.locator("pre.mnemonic").innerText()).trim();
    record("recovery code format shade-rc1", /^shade-rc1:[A-Za-z0-9+/=_-]+$/.test(recoveryCode));
    await shotRedacted(page, "recovery-code");
    await page.locator("#confirm-recovery").click();
    await page.locator("#go-confirm").waitFor(WAIT);
    const phrase = (await page.locator("pre.mnemonic").innerText()).trim();
    record("backup phrase is 24 words", phrase.split(/\s+/).length === 24);
    await shotRedacted(page, "backup-phrase");
    await page.locator("#go-confirm").click();
    await page.locator("#confirm-phrase").fill(phrase);
    await page.locator("#do-confirm").click();

    // 07 — unlock in order: zone gate -> Shade Mode -> password -> passkey
    await page.locator("#do-unlock-passkey").waitFor(WAIT);
    await has(page.locator("#screens"), "Shade Mode");
    await gone(page.locator("#do-unlock")); // no password-only path
    await page.locator("#password").fill(PASSWORD);
    await page.locator("#do-unlock-passkey").click();
    await page.locator("#do-lock").waitFor(WAIT);
    await has(page.locator("body"), "Passkey 2FA is on");
    await shot(page, "unlocked");
    record("create + unlock flow completes", true);

    // 08 — lock inside the zone: gate passes, password form appears
    await page.locator("#do-lock").click();
    await page.locator("#password").waitFor(WAIT);
    await has(page.locator("#screens"), "Shade Mode");
    await shot(page, "locked-inside-zone");
    record("lock inside zone shows Shade Mode + password", true);

    // 09 — outside the zone: refused, no password form
    await context.setGeolocation({ ...OUTSIDE, accuracy: ACCURACY_M });
    await page.locator("#check-shade-zone").click();
    await has(page.locator("#screens"), "outside your Shade Zone");
    await gone(page.locator("#password"));
    await shot(page, "outside-zone-refused");
    record("unlock outside zone refused", true);

    // 10 — near edge: inside radius only without accuracy margin -> refused
    await context.setGeolocation({ ...NEAR_EDGE, accuracy: ACCURACY_M });
    await page.locator("#check-shade-zone").click();
    await has(page.locator("#screens"), "outside your Shade Zone");
    await gone(page.locator("#password"));
    await shot(page, "near-edge-refused");
    record("fix inside radius but outside accuracy margin refused", true);

    // 11 — location denied: honest refusal
    await context.setGeolocation({ ...ZONE_CENTER, accuracy: ACCURACY_M });
    await setGeoPermission("denied");
    await page.locator("#check-shade-zone").click();
    await has(page.locator("#screens"), "location permission was denied");
    await gone(page.locator("#password"));
    await shot(page, "location-denied-refused");
    record("unlock with location denied refused", true);
    await setGeoPermission("granted");

    // 12 — wrong password fails
    await context.setGeolocation({ ...JUST_INSIDE, accuracy: ACCURACY_M });
    await page.locator("#check-shade-zone").click();
    await page.locator("#password").waitFor(WAIT);
    await page.locator("#password").fill("not-the-password");
    await page.locator("#do-unlock-passkey").click();
    const wrongPwErr = await errorText();
    record("wrong password refused", /could not be opened/i.test(wrongPwErr), wrongPwErr);
    await shot(page, "wrong-password-refused");

    // 13 — correct password + passkey unlocks
    await page.locator("#password").fill(PASSWORD);
    await page.locator("#do-unlock-passkey").click();
    await page.locator("#do-lock").waitFor(WAIT);
    await shot(page, "unlocked-again");
    record("password + passkey unlocks inside zone", true);

    // 14 — recovery code unlocks (password + code, no passkey step)
    await page.locator("#do-lock").click();
    await page.locator("#password").waitFor(WAIT);
    await page.locator("#password").fill(PASSWORD);
    await page.locator("#recovery-code").fill(recoveryCode);
    await shotRedacted(page, "recovery-unlock-form");
    await page.locator("#do-unlock-recovery").click();
    await page.locator("#do-lock").waitFor(WAIT);
    record("recovery code unlocks without passkey", true);

    // 15 — zone cannot be removed; move shows 48h banner and cancels
    await gone(page.locator("#start-zone-remove"));
    await has(page.locator("#screens"), "you can move it, but not remove it");
    await page.locator("#start-zone-change").click();
    await page.locator("#zone-change-banner").waitFor(WAIT);
    const banner = (await page.locator("#zone-change-banner").innerText()).trim();
    record("zone move banner states delayed effect + cancel", /takes effect at/.test(banner) && /cancel/i.test(banner), banner);
    await shot(page, "zone-move-banner");
    await page.locator("#cancel-zone-change").click();
    await page.locator("#start-zone-change").waitFor(WAIT);
    await gone(page.locator("#zone-change-banner"));
    record("zone move cancelled", true);

    // 16 — no page errors anywhere
    record("no page errors during the run", pageErrors.length === 0, pageErrors.join(" | "));
  } catch (err) {
    record("RUN ABORTED", false, String(err && err.message ? err.message : err));
    try { await shot(page, "failure-state"); } catch { /* best effort */ }
  }

  // Import cycle in a FRESH profile with the public all-zero test vector.
  // (Not a secret; not funded; same vector as e2e/baseline-import.)
  try {
    const importDir = mkdtempSync(resolve(tmpdir(), "shade-h1-import-"));
    const ictx = await chromium.launchPersistentContext(importDir, {
      executablePath,
      headless: false,
      args: [
        `--disable-extensions-except=${EXTENSION_DIR}`,
        `--load-extension=${EXTENSION_DIR}`,
        "--no-sandbox",
      ],
    });
    let [iw] = ictx.serviceWorkers();
    iw ??= await ictx.waitForEvent("serviceworker", { timeout: 30_000 });
    const iorigin = `chrome-extension://${new URL(iw.url()).host}`;
    const ibrowser = await ictx.browser().newBrowserCDPSession();
    await ibrowser.send("Browser.setPermission", {
      permission: { name: "geolocation" },
      setting: "granted",
      origin: iorigin,
    });
    await ictx.setGeolocation({ ...ZONE_CENTER, accuracy: ACCURACY_M });
    const ipage = await ictx.newPage();
    const ierrors = [];
    ipage.on("pageerror", (e) => ierrors.push(e.message));
    await ipage.goto(`${iorigin}/popup.html`);
    const icdp = await ictx.newCDPSession(ipage);
    await icdp.send("WebAuthn.enable", { enableUI: false });
    await icdp.send("WebAuthn.addVirtualAuthenticator", {
      options: {
        protocol: "ctap2",
        ctap2Version: "ctap2_1",
        transport: "internal",
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
        hasPrf: true,
      },
    });
    await ipage.locator("#go-import").waitFor(SHOT_WAIT);
    await ipage.locator("#go-import").click();
    await ipage.locator("#import-phrase").waitFor(WAIT);
    await ipage.locator("#import-phrase").fill(TEST_ONLY_MNEMONIC_24);
    await ipage.locator("#password").fill(PASSWORD);
    await ipage.locator("#use-location").click();
    await ipage.locator("#zone-fix-status").filter({ hasText: "Current position captured" }).first().waitFor(WAIT);
    await ipage.locator("#do-import").click();
    await ipage.locator("#do-unlock-passkey").or(ipage.locator("#do-lock")).first().waitFor(WAIT);
    // After import the wallet locks; unlock in order.
    if (await ipage.locator("#do-unlock-passkey").count()) {
      await ipage.locator("#password").fill(PASSWORD);
      await ipage.locator("#do-unlock-passkey").click();
    }
    await ipage.locator("#do-lock").waitFor(WAIT);
    record("import cycle (public test vector) + unlock", ierrors.length === 0, ierrors.join(" | "));
    shotN += 1;
    await ipage.screenshot({ path: resolve(shotsDir, `${String(shotN).padStart(2, "0")}-imported-unlocked.png`), fullPage: true });
    await ictx.close();
    rmSync(importDir, { recursive: true, force: true });
  } catch (err) {
    record("import cycle leg", false, String(err && err.message ? err.message : err));
  }

  await context.close();
  rmSync(userDataDir, { recursive: true, force: true });

  const summary = {
    browser: browserName,
    browserVersion,
    extensionId,
    commit: process.env.H1_COMMIT ?? "unknown",
    ranAt: new Date().toISOString(),
    pass: results.filter((r) => r.pass).length,
    fail: results.filter((r) => !r.pass).length,
    results,
  };
  writeFileSync(resultsPath, JSON.stringify(summary, null, 2));
  console.log(`\n${summary.pass} passed, ${summary.fail} failed -> ${resultsPath}`);
  if (summary.fail > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error("fatal:", err);
  process.exit(2);
});