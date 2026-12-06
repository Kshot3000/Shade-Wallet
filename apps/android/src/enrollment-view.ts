import { watchAndroidBackground } from "./phone-security.js";
import { Capacitor } from "@capacitor/core";
import { androidPrfProvider } from "./credential-manager.js";
import { androidEnrollment, type EnrollmentStorage } from "./enrollment.js";

import { readAndroidWallet, showUnlock } from "./unlock-view.js";

declare const SHADE_ANDROID_RP_ID: string;

const key = "shade-android-wallet-v1";
const storage: EnrollmentStorage = {
  hasWallet: () => localStorage.getItem(key) !== null,
  create(record) {
    if (this.hasWallet()) throw new Error("A Shade wallet already exists.");
    localStorage.setItem(key, JSON.stringify(record));
  },
};
const form = document.querySelector<HTMLFormElement>("#enroll")!;
const status = document.querySelector<HTMLElement>("#enrollment-status")!;
const mnemonicLabel = document.querySelector<HTMLElement>("#import-phrase-label")!;
const recoveryPanel = document.querySelector<HTMLElement>("#recovery")!;
const recoveryOutput = document.querySelector<HTMLElement>("#recovery-code")!;
const mode = document.querySelector<HTMLSelectElement>("#mode")!;
const submit = form.querySelector<HTMLButtonElement>("button")!;

function configure(): void {
  if (Capacitor.getPlatform() !== "android") {
    status.textContent = "Wallet enrollment is available in the Android app.";
    return;
  }
  let enrollment: ReturnType<typeof androidEnrollment>;
  try {
    const prf = androidPrfProvider(SHADE_ANDROID_RP_ID);
    const saved = localStorage.getItem(key);
    if (saved !== null) {
      showUnlock(readAndroidWallet(saved), prf, record => localStorage.setItem(key, JSON.stringify(record)));
      return;
    }
    enrollment = androidEnrollment(storage, prf);
  } catch {
    status.textContent = "Android passkeys are not configured for this build.";
    return;
  }
  status.textContent = "Create or import a Preview testnet wallet.";
  form.hidden = false;
  mode.addEventListener("change", () => { mnemonicLabel.hidden = mode.value !== "import"; });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const data = new FormData(form);
    submit.disabled = true;
    form.reset();
    mnemonicLabel.hidden = true;
    status.textContent = "Checking your location and enrolling a PRF passkey.";
    try {
      await enrollment.enroll({
        mode: data.get("mode") === "import" ? "import" : "create",
        mnemonic: String(data.get("mnemonic") ?? ""),
        password: String(data.get("password") ?? ""),
        radiusMeters: Number(data.get("radius")),
      });
      form.hidden = true;
      status.textContent = "Your Preview testnet wallet is enrolled and locked.";
      recoveryOutput.textContent = enrollment.takeRecoveryCode() ?? "";
      recoveryPanel.hidden = false;
      if (document.hidden) hideRecovery();
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : "Wallet enrollment failed.";
    } finally {
      submit.disabled = false;
    }
  });
}

document.querySelector("#dismiss-recovery")!.addEventListener("click", () => {
  recoveryOutput.textContent = "";
  recoveryPanel.hidden = true;
  configure();
});
function hideRecovery(): void {
  if (recoveryPanel.hidden) return;
  recoveryOutput.textContent = "";
  recoveryPanel.hidden = true;
  configure();
}
addEventListener("pagehide", () => {
  recoveryOutput.textContent = "";
  recoveryPanel.hidden = true;
});
watchAndroidBackground(hideRecovery);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) hideRecovery();
});
recoveryPanel.addEventListener("copy", event => event.preventDefault());
recoveryPanel.addEventListener("cut", event => event.preventDefault());
configure();
