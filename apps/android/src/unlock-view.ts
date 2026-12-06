import { isEncryptedVault } from "@shade-wallet/core";
import type { PrfProvider } from "@shade-wallet/core";
import type { AndroidWalletRecord } from "./enrollment.js";
import { androidUnlock } from "./unlock.js";
import { androidZoneSettings } from "./zone-settings.js";

export function readAndroidWallet(raw: string): AndroidWalletRecord {
  const record = JSON.parse(raw);
  if (record?.version !== 1 || record.network !== "preview" || !isEncryptedVault(record.vault)) {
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
    persist({ ...record, vault });
    record.vault = vault;
  });
  const unlock = androidUnlock(record, prf, undefined, mnemonic => settings.open(mnemonic));
  const zoneForm = document.querySelector<HTMLFormElement>("#zone-move")!;
  const banner = document.querySelector<HTMLElement>("#zone-banner")!;
  const zoneMessage = document.querySelector<HTMLElement>("#zone-message")!;
  const apply = document.querySelector<HTMLButtonElement>("#apply-zone")!;
  const check = document.querySelector<HTMLButtonElement>("#check-zone")!;
  const password = document.querySelector<HTMLFormElement>("#unlock-password")!;
  const factor = document.querySelector<HTMLFormElement>("#unlock-factor")!;
  const wallet = document.querySelector<HTMLElement>("#wallet-open")!;
  const status = document.querySelector<HTMLElement>("#enrollment-status")!;
  const heading = document.querySelector<HTMLElement>("#wallet-heading")!;
  const passkey = factor.querySelector<HTMLButtonElement>("#use-passkey")!;
  const recoveryButton = factor.querySelector<HTMLButtonElement>("#use-recovery")!;
  let working = false;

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
      const state = settings.status();
      zoneForm.hidden = state.status !== "none";
      banner.hidden = state.status === "none";
      apply.hidden = state.status !== "due";
      zoneMessage.textContent = state.status === "pending"
        ? "Shade Zone move pending until " + new Date(state.effectiveAt).toLocaleString() + "."
        : state.status === "due"
          ? "The 48-hour delay has passed. Apply the move or cancel it."
          : state.status === "invalid" ? "This Zone change could not be verified. Cancel it to continue." : "";
    }
  }

  async function run(action: () => Promise<void>, success: string) {
    if (working) return;
    working = true;
    render();
    try {
      await action();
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
  document.querySelector("#cancel-zone")!.addEventListener("click", () => {
    void run(async () => settings.cancel(), "Zone move cancelled.");
  });
  apply.addEventListener("click", () => {
    void run(async () => { if (settings.applyDue()) lock(); }, "Shade Zone moved.");
  });
  document.querySelector("#lock-wallet")!.addEventListener("click", lock);
  window.setInterval(() => { if (!working && unlock.stage === "open") render(); }, 30_000);
  window.addEventListener("pagehide", lock);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && unlock.stage === "open") lock();
  });
  lock();
}
