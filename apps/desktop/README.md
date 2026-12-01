# Shade Wallet — Windows desktop app

The same Shade Wallet as the browser extension, as a Windows
desktop app. Kyle's decision, 2026-12-01. Plan of record:
`docs/PLAN.md` → "Windows desktop app".

## Status: scaffold

What exists: the Electron shell (`src/main.ts`), the storage bridge
contract (`src/preload.ts`), the main-process store with
`safeStorage`/DPAPI wrapping for the vault record (`src/storage.ts`),
and Windows packaging config (`electron-builder.yml`, NSIS).

What does **not** exist yet:

1. **Controller wiring.** The shared UI/controller currently talks
   to `chrome.storage` / `chrome.runtime`. The next step is a host
   adapter so the controller uses `window.shadeStorage` (this
   package's preload bridge) when it runs in the desktop shell.
   Until that lands, the shell loads the UI but the wallet cannot
   create or open a vault in it.
2. **A Windows build.** The installer is built on a Windows machine
   (Kyle's PC via the Hermes seat, or CI once the GitHub Actions
   billing block is fixed). Nothing here has been built or run on
   Windows yet — typechecked only. Do not describe the desktop app
   as working until it has launched on Windows.
3. **dApp connect.** Browser injection is extension-only. Desktop
   dApp pairing is a separate later design; the desktop app does
   not offer dApp connect.

## Architecture

- One wallet, two hosts: `packages/core` and the extension UI are
  reused unchanged; this package is only a host shell.
- Renderer: sandboxed, `contextIsolation: true`,
  `nodeIntegration: false`, navigation and new windows denied.
- Storage: JSON file in `userData`; the vault record is additionally
  wrapped with Electron `safeStorage` (DPAPI on Windows) when the OS
  keystore is available. The vault's own AES-256-GCM encryption is
  unchanged and remains the primary protection.
- Same rules as everywhere in Shade: Preview (testnet) only until
  Kyle's mainnet decision; the 0.01 NIGHT dev fee (mainnet) applies
  identically.

## Build (on Windows)

```powershell
cd apps/desktop
npm install
npm run dist:win   # produces release/ NSIS installer (.exe)
```

This package is intentionally **not** part of the root npm
workspaces yet, so the extension's verified install/test flow is
untouched; it gets folded in once the controller wiring lands and
the combined tree can be verified together.
