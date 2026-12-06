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

## Windows GUI reference

Open [the Windows wallet preview](../../design/windows-wallet/index.html) from
a local checkout. It simulates the Shade Zone gate, password and passkey steps,
Spend and Vault overview, and the pending 48-hour Zone move with cancellation.

For renderer work, bind screen visibility to wallet controller state. Map
storage calls to the existing preload bridge. Keep the password and passkey
screens hidden until their preceding steps pass, and keep Spend and Vault
hidden until the session is open. Treat this HTML as a layout and state
reference. Its controls never request real location, funds, or credentials.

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
  Kyle's mainnet decision, and mainnet gating applies identically.

## Self-hosted Midnight Preview

The desktop target is a local stack with no hosted wallet APIs or API keys.
Run a Midnight Preview archive node, a standalone indexer, and a proof server
on the same PC. The node needs a locally synced Cardano Preview node and
Cardano-db-sync with TLS-enabled PostgreSQL. Run these Linux services on
Windows through WSL 2 or a supported Linux container runtime. The nodes
still need peer connectivity to sync and broadcast on Preview.

Pass `{ connection: "local-node" }` through the shared Preview operations.
The desktop host must use this option for balance sync, fees, DUST, and sends.
Keep the host's network access limited to the following loopback services and
leave wallet operations unavailable while the node or indexer is behind.

| Component | Windows loopback |
| --- | --- |
| Midnight Preview archive node RPC | `127.0.0.1:9944` |
| Midnight Preview indexer HTTP and WebSocket | `127.0.0.1:8088` |
| Midnight proof server | `127.0.0.1:6301` |

The transport is available in core. Starting and checking the WSL services,
binding the Electron controller to this transport, and verifying a live sync
from the local indexer are still pending.

[Midnight archive node](https://docs.midnight.network/nodes/full-node) ·
[Standalone indexer](https://docs.midnight.network/nodes/run-an-indexer) ·
[Proof server](https://docs.midnight.network/getting-started/installation)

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
