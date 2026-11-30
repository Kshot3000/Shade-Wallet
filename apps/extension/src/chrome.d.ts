/** Minimal typings for the MV3 APIs this shell uses. */
interface ChromeStorageArea {
  get(keys: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string | readonly string[]): Promise<void>;
}

interface ChromeWindow {
  id?: number;
}

declare const chrome: {
  storage: { local: ChromeStorageArea };
  runtime: {
    onInstalled: { addListener: (callback: () => void) => void };
    onStartup?: { addListener: (callback: () => void) => void };
    onMessage: {
      addListener: (
        callback: (
          message: unknown,
          sender: { tab?: { id?: number }; url?: string },
          sendResponse: (response: unknown) => void,
        ) => boolean | void,
      ) => void;
    };
    sendMessage: (message: unknown) => Promise<unknown>;
    getURL: (path: string) => string;
    lastError?: { message: string };
  };
  windows: {
    create: (options: {
      url: string;
      type?: "popup" | "normal";
      width?: number;
      height?: number;
      focused?: boolean;
    }) => Promise<ChromeWindow>;
    onRemoved: { addListener: (callback: (windowId: number) => void) => void };
  };
};
