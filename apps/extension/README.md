# Shade Wallet extension

A Chrome / Brave Manifest V3 popup wallet built on `@shade-wallet/core`.

**Preview (testnet) only. Not mainnet-ready. Do not use a seed that holds real funds.**

This build can create, import, confirm a backup, lock, unlock, and auto-lock after 15 minutes of idle time in the popup. After unlock it shows official Preview addresses and can sync unshielded, shielded, and DUST balances from the public Preview indexer (no account). Amounts are shown as ledger subunits. It does **not** send.

Closing the popup locks the wallet and aborts an in-flight sync. Host permissions are limited to the Preview indexer and RPC.

## Load unpacked

From the repository root:

```
npm install
npm run build:extension
```

Then in Chrome or Brave: `chrome://extensions` → Developer mode → Load unpacked → select `apps/extension/dist`.

The unlocked session lives only in the popup.

## Real-browser end-to-end test

`npm run test:e2e` (from the repo root) builds the extension and loads the
packed `dist/` into headless Chromium (`--headless=new`) with
`playwright-core`. It emulates geolocation (inside, outside, near the zone
edge, permission denied) and uses the CDP WebAuthn virtual authenticator with
the PRF extension, so the Shade Zone gate and passkey 2FA run against real
browser APIs. A second virtual authenticator without PRF (`hasPrf: false`)
checks that create and import refuse plainly on a device without passkey PRF
support, and a seeded older-format wallet checks that pre-baseline wallets
still open. It is slower than `npm test` and is not part of it.

One-time setup: `npx playwright-core install chromium` (or point
`SHADE_E2E_CHROME` at a Chrome/Chromium binary). Testnet only; outbound HTTP(S)
is blocked during the run.
