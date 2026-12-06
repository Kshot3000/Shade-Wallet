# Mobile → PC handoff — Shade Wallet

Victor keeps this log so Hermes can mirror phone-wallet decisions and merged
mobile changes in the Windows app. The goal (Kshot, 2026-12-05) is for the
phone and PC wallets to stay similar. Hermes decides how and when to adopt
each item and updates its "PC:" status line. Newest entries are at the top.

---

## 2026-12-05 — Product decision: ALL tokens run on Midnight (Kshot)

Kshot's words (7:29 PM and 7:31 PM CT, 2026-12-05):

> "Everything will run on the midnight block chain only, BTC USDC AND CARDANO
> will all be midnight version of those coins."
>
> "ALL tokens run on Midnight anything beside midnight will be the Wrapped
> midnight version of the Coins"

What this means for both wallets:

- **Shade is a Midnight-only wallet.** Every asset it holds, sends, receives
  or shows lives on the Midnight blockchain.
- **Native assets:** NIGHT and DUST.
- **Everything else is a wrapped Midnight token.** BTC, USDC and ADA (and any
  other outside coin added later) appear only as their wrapped Midnight
  versions, which are Midnight token types (shielded or unshielded). The
  wallet never connects to the Bitcoin, Cardano or Ethereum networks and
  never holds native BTC, ADA or USDC.
- **No other-chain code:** no Koios, Blockfrost, mempool.space, Bitcoin or
  Cardano node, BTC/ADA UTXO handling, or other-chain address formats.
  Addresses shown to users are Midnight addresses only.
- **Network needs are Midnight only:** a Midnight node or indexer (public
  Preview endpoints, or the self-hosted local node from H12 / PR #126) plus
  the local proof server on 127.0.0.1:6301. No API keys anywhere.
- **Token list:** keep a registry keyed by Midnight token type with display
  name, ticker (e.g. "wBTC (Midnight)"), decimals and a short note on what
  backs it. Only list a wrapped token once a real Midnight token type exists
  for it on the network in use. Until then show it as "coming". Never invent
  a token type, balance, price or bridge, and label testnet as testnet.
- **Wording:** in UI and docs, say "wrapped BTC on Midnight" (or similar),
  never imply the wallet holds real bitcoin, ADA or USDC directly. Older
  docs that say "multi-chain", "Cardano preprod" or "Bitcoin testnet" are
  out of date on this point.
- **Bridging/wrapping itself** (turning real BTC/ADA/USDC into the wrapped
  Midnight version and back) is out of scope for Shade for now. Shade only
  holds and moves the wrapped tokens once they exist on Midnight.

Phone side: Victor's core work uses the same rule (token registry, Midnight
balances and sends only). Core APIs stay shared and backward-compatible.

PC: not yet adopted
