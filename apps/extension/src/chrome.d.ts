/** Minimal typings for the MV3 APIs this shell uses. */
interface ChromeStorageArea {
  get(keys: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string | readonly string[]): Promise<void>;
}

declare const chrome: {
  storage: { local: ChromeStorageArea };
  runtime: { onInstalled: { addListener: (callback: () => void) => void } };
};
