> ⚠️ **DESIGN MOCK — NOT A WALLET.** This suite is a visual design
> reference only. All balances, prices, addresses, and activity are
> invented demo data; sends, swaps, and proofs do not touch any
> network. Do not load the extension as a real wallet and never use
> it with real funds or seed phrases. See [`../AUDIT.md`](../AUDIT.md)
> for the full audit and adoption notes.

# Shade — Cardano Midnight Privacy Wallet Design Suite

A Phantom-inspired multi-platform website and wallet GUI suite designed for **Cardano's Midnight Network** (supporting NIGHT unshielded tokens, renewable DUST fee batteries, Zswap shielded pools, and Compact selective disclosure proofs).

## Package Structure

- `showcase.html` — All-in-one interactive studio (switch live between Website, Desktop App, Chrome/Brave Extension, and Android Mobile).
- `website/index.html` — Standalone marketing website with interactive DUST Battery simulator.
- `desktop-app/index.html` — Standalone Desktop Wallet GUI (macOS / Windows / Linux Electron-ready layout).
- `chrome-brave-extension/` — **Loadable Chrome & Brave Manifest V3 extension** (`manifest.json`, `popup.html`, `popup.css`, `popup.js`, and PNG icons).
- `android-mobile/` — Standalone Android Material-You dark wallet GUI + `manifest.webmanifest` PWA config and icons.
- `design-system/tokens.css` — Shared color, surface, radius, and typography CSS variables.

## Quick Start

1. **Preview Everything Instantly:** Double-click `showcase.html` in any modern browser.
2. **Load the Chrome or Brave Extension:**
   - Open `chrome://extensions` (Chrome) or `brave://extensions` (Brave).
   - Enable **Developer mode** (top right).
   - Click **Load unpacked** and select the `chrome-brave-extension/` folder.
   - Pin **Shade** to your toolbar and click the icon to open the 360×600px wallet popup.
3. **Preview Desktop or Android Mobile:** Open `desktop-app/index.html` or `android-mobile/index.html` directly in your browser.

## Midnight Network References
- Midnight Network: https://midnight.network/
- NIGHT Tokenomics: https://midnight.network/night
- Tokens & Dual Ledger Docs: https://docs.midnight.network/tokens/overview
- DUST Resource Architecture: https://docs.midnight.network/concepts/dust-architecture
