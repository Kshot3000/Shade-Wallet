import { androidInactivityLock, watchAndroidBackground } from "./phone-security.js";
import { decryptShadeZone, hasLiveZone, isEncryptedVaultAny, readEncryptedShadeZone } from "@shade-wallet/core";
import { androidNfcAnchor } from "./nfc-anchor.js";
import type { PrfProvider } from "@shade-wallet/core";
import type { AndroidWalletRecord } from "./enrollment.js";
import { androidUnlock } from "./unlock.js";
import { createAndroidDeviceShareProvider } from "./device-keystore.js";
import { androidZoneSettings } from "./zone-settings.js";
import { ZONE_MOVE_DONE_MESSAGE, zoneMoveBannerText } from "./zone-banner.js";

export function readAndroidWallet(raw: string): AndroidWalletRecord {
  const record = JSON.parse(raw);
  if (record?.version !== 1 || record.network !== "preview" || !isEncryptedVaultAny(record.vault)) {
    throw new Error("This is not a valid Android Preview testnet wallet.");
  }
  return record;
}

export function showUnlock(
  record: AndroidWalletRecord,
  prf: PrfProvider,
  persist: (record: AndroidWalletRecord) => void,
): void {
  const settings = androidZoneSettings(() => record.vault, vault => {
    const candidate = { ...record, vault };
    if (vault.shadeZone !== record.vault.shadeZone) delete candidate.nfcAnchor;
    persist(candidate);
    Object.assign(record, { vault, nfcAnchor: candidate.nfcAnchor });
  });
  const nfc = androidNfcAnchor();
  const unlock = androidUnlock(record, prf, undefined, mnemonic => settings.open(mnemonic), {
    device: createAndroidDeviceShareProvider(record.walletId),
    onZoneMoved: vault => {
      persist({ ...record, vault });
      Object.assign(record, { vault });
    },
    onVaultUpgraded: vault => {
      persist({ ...record, vault });
      Object.assign(record, { vault });
    },
  });
  const zoneForm = document.querySelector<HTMLFormElement>("#zone-move")!;
  const banner = document.querySelector<HTMLElement>("#zone-banner")!;
  const zoneMessage = document.querySelector<HTMLElement>("#zone-message")!;
  const cancelZone = document.querySelector<HTMLButtonElement>("#cancel-zone")!;
  const apply = document.querySelector<HTMLButtonElement>("#apply-zone")!;
  const tagCheck = document.querySelector<HTMLButtonElement>("#check-nfc")!;
  const check = document.querySelector<HTMLButtonElement>("#check-zone")!;
  const password = document.querySelector<HTMLFormElement>("#unlock-password")!;
  const factor = document.querySelector<HTMLFormElement>("#unlock-factor")!;
  const wallet = document.querySelector<HTMLElement>("#wallet-open")!;
  const status = document.querySelector<HTMLElement>("#enrollment-status")!;
  const heading = document.querySelector<HTMLElement>("#wallet-heading")!;
  const passkey = factor.querySelector<HTMLButtonElement>("#use-passkey")!;
  const recoveryButton = factor.querySelector<HTMLButtonElement>("#use-recovery")!;
  let working = false;
  const idle = androidInactivityLock(lock);

  function render(): void {
    heading.textContent = unlock.stage === "closed" ? "Wallet closed" : unlock.stage === "open" ? "Wallet unlocked" : "Shade Mode";
    check.hidden = unlock.stage !== "closed";
    password.hidden = unlock.stage !== "password";
    factor.hidden = unlock.stage !== "second-factor";
    wallet.hidden = unlock.stage !== "open";
    check.disabled = working;
    passkey.disabled = working;
    recoveryButton.disabled = working;
    if (unlock.stage === "open") {
      tagCheck.hidden = record.nfcAnchor === undefined;
      const state = settings.status();
      zoneForm.hidden = state.status !== "none";
      const liveMove = hasLiveZone(record.vault);
      apply.hidden = state.status !== "due" || liveMove;
      zoneMessage.textContent = liveMove && state.status === "none" && unlock.zoneMoved
        ? ZONE_MOVE_DONE_MESSAGE
        : liveMove
          ? zoneMoveBannerText(state, Date.now())
          : state.status === "pending"
            ? "Shade Zone move pending until " + new Date(state.effectiveAt).toLocaleString() + "."
            : state.status === "due"
              ? "The 48-hour delay has passed. Apply the move or cancel it."
              : state.status === "invalid" ? "This Zone change could not be verified. Cancel it to continue." : "";
      banner.hidden = state.status === "none" && !(liveMove && unlock.zoneMoved);
      cancelZone.hidden = state.status === "none";
    }
  }

  async function run(action: () => Promise<void>, success: string) {
    if (working) return;
    working = true;
    render();
    try {
      await action();
      if (unlock.stage === "open") {
        if (document.hidden) lock();
        else idle.touch();
      }
      if (unlock.stage !== "closed") status.textContent = success;
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : "The wallet stayed locked.";
    } finally {
      working = false;
      render();
    }
  }

  check.addEventListener("click", () => void run(() => unlock.checkLocation(), "Enter your wallet password."));
  password.addEventListener("submit", event => {
    event.preventDefault();
    const value = String(new FormData(password).get("password") ?? "");
    password.reset();
    unlock.enterPassword(value);
    status.textContent = "Verify with your passkey or enter your recovery code.";
    render();
  });
  passkey.addEventListener("click", () => {
    factor.reset();
    void run(() => unlock.finish(), "Preview testnet wallet unlocked.");
  });
  factor.addEventListener("submit", event => {
    event.preventDefault();
    const code = String(new FormData(factor).get("recovery") ?? "").trim();
    factor.reset();
    if (!code) {
      status.textContent = "Enter your recovery code.";
      return;
    }
    void run(() => unlock.finish(code), "Preview testnet wallet unlocked.");
  });

  function lock(): void {
    idle.stop();
    settings.close();
    unlock.lock();
    password.reset();
    factor.reset();
    status.textContent = "Check your location to open your wallet.";
    render();
  }

  zoneForm.addEventListener("submit", event => {
    event.preventDefault();
    const radius = Number(new FormData(zoneForm).get("radius"));
    void run(() => settings.move(radius), "Zone move scheduled. Your current Shade Zone still applies.");
  });
  cancelZone.addEventListener("click", () => {
    void run(async () => settings.cancel(), "Zone move cancelled.");
  });
  apply.addEventListener("click", () => {
    void run(async () => { if (settings.applyDue()) lock(); }, "Shade Zone moved.");
  });
  async function currentZone() {
    if (unlock.stage !== "open") throw new Error("Unlock your wallet first.");
    if (unlock.zone) return unlock.zone;
    const zone = readEncryptedShadeZone(record.vault);
    if (!zone) throw new Error("This wallet is missing a Shade Zone.");
    return decryptShadeZone(zone);
  }
  function promptTap(): void {
    status.textContent = "Hold your Android device near the NFC tag.";
  }
  document.querySelector("#enroll-nfc")!.addEventListener("click", () => {
    void run(async () => {
      const nfcAnchor = await nfc.enroll(await currentZone(), promptTap);
      if (unlock.stage !== "open") throw new Error("Unlock again to register the tag.");
      persist({ ...record, nfcAnchor });
      record.nfcAnchor = nfcAnchor;
    }, "NFC anchor saved for this Shade Zone.");
  });
  tagCheck.addEventListener("click", () => {
    void run(async () => {
      const zone = await currentZone();
      if (!record.nfcAnchor || !await nfc.matches(zone, record.nfcAnchor, promptTap)) {
        throw new Error("The NFC tag did not match your enrolled anchor.");
      }
    }, "NFC tag matched and corroborates your current location.");
  });
  document.querySelector("#lock-wallet")!.addEventListener("click", lock);
  window.setInterval(() => { if (!working && unlock.stage === "open") render(); }, 30_000);
  function background(): void {
    if (unlock.stage === "open" || (!working && unlock.stage !== "closed")) lock();
  }
  window.addEventListener("pagehide", lock);
  watchAndroidBackground(background);
  document.addEventListener("visibilitychange", () => { if (document.hidden) background(); });
  for (const event of ["pointerdown", "keydown"]) {
    document.addEventListener(event, () => { if (unlock.stage === "open") idle.touch(); });
  }
  lock();
}
