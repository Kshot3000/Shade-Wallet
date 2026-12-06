import { isEncryptedVault } from "@shade-wallet/core";
import type { PrfProvider } from "@shade-wallet/core";
import type { AndroidWalletRecord } from "./enrollment.js";
import { androidUnlock } from "./unlock.js";

export function readAndroidWallet(raw: string): AndroidWalletRecord {
  const record = JSON.parse(raw);
  if (record?.version !== 1 || record.network !== "preview" || !isEncryptedVault(record.vault)) {
    throw new Error("This is not a valid Android Preview testnet wallet.");
  }
  return record;
}

export function showUnlock(record: AndroidWalletRecord, prf: PrfProvider): void {
  const unlock = androidUnlock(record, prf);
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
    unlock.lock();
    password.reset();
    factor.reset();
    status.textContent = "Check your location to open your wallet.";
    render();
  }

  document.querySelector("#lock-wallet")!.addEventListener("click", lock);
  window.addEventListener("pagehide", lock);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && unlock.stage === "open") lock();
  });
  lock();
}
