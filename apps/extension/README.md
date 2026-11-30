# Shade Wallet extension (Phase 1 shell)

A Chrome / Brave Manifest V3 popup wallet built on `@shade-wallet/core`.

**Preview (testnet) only. Not mainnet-ready. Do not use a seed that holds real funds.**

This build can create, import, confirm a backup, lock, unlock, and auto-lock after 15 minutes of idle time in the popup. It shows official Preview addresses after unlock. It does **not** sync balances, send, or talk to an indexer.

## Load unpacked

From the repository root:

```
npm install
npm run build:extension
```

Then in Chrome or Brave: `chrome://extensions` → Developer mode → Load unpacked → select `apps/extension/dist`.

The unlocked session lives only in the popup. Closing the popup locks the wallet.
