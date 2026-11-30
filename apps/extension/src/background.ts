/**
 * MV3 service worker. The unlocked session lives in the popup only;
 * this worker does not hold secrets. It records the extension's
 * identity for a later DApp connector.
 */
chrome.runtime.onInstalled.addListener(() => {
  // Preview (testnet) shell — no network access is requested in this build.
});

export {};
