import { registerPlugin, type PluginListenerHandle } from "@capacitor/core";

type PhoneSecurity = {
  copyWithExpiry(input: { text: string }): Promise<void>;
  verifyBeforeSend(): Promise<void>;
  addListener(event: "walletBackgrounded", handler: () => void): Promise<PluginListenerHandle>;
};

const native = registerPlugin<PhoneSecurity>("ShadePhoneSecurity");
export const ANDROID_IDLE_LOCK_MS = 5 * 60_000;

export function androidInactivityLock(lock: () => void, timeout = ANDROID_IDLE_LOCK_MS) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  function stop() {
    clearTimeout(timer);
    timer = undefined;
  }
  return {
    touch() {
      stop();
      timer = setTimeout(() => {
        timer = undefined;
        lock();
      }, timeout);
    },
    stop,
  };
}

export function watchAndroidBackground(onBackground: () => void): void {
  void native.addListener("walletBackgrounded", onBackground).catch(() => {
    // The WebView visibility handler remains active in a browser preview.
  });
}

export function copyAndroidWalletText(text: string, bridge: Pick<PhoneSecurity, "copyWithExpiry"> = native): Promise<void> {
  return bridge.copyWithExpiry({ text });
}

/** The future Send controller calls this after showing its confirmation. */
export async function withAndroidSendBiometric<T>(
  send: () => Promise<T>,
  bridge: Pick<PhoneSecurity, "verifyBeforeSend"> = native,
): Promise<T> {
  await bridge.verifyBeforeSend();
  return send();
}
