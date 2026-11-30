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
