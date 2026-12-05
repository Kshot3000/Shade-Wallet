# Shade positioning (2026-12-05)

Owner decisions recorded 2026-12-05, 2:44 PM CT, and updated later
the same day for the required baseline.

**This file holds the public wording.** Sol's public-website PR (#100)
has merged. The GitHub `README.md` top section is rewritten to match
the draft below, updated for the required baseline.

## Tagline

**A crypto vault tied to a location you choose.**

## Names

| Term | Meaning |
|---|---|
| **Shade Zone** | The user-chosen spot plus radius. Use these words in docs and UI. |
| **Shade Mode** | The app state when the device is inside the Shade Zone. |
| **SHADE ZONE** | The same name, for all-caps contexts (headings, logos). Not a different product. |

The Shade Zone, the password, and a passkey (2FA) are the **required
baseline for every wallet**. The Zone is required to **open the whole
wallet** (Spend as well as Vault). There is no Basic or Standard
(password-only) tier. Optional extras — including Midnight Passport
(in development), withdrawal delays, and allowlists — sit only on
top of that baseline.

## 'AI-resistant' (owner definition)

Here, **AI-resistant** means protecting against AI (or a quantum
computer) **breaking cryptography**: conservative, well-studied
primitives; post-quantum algorithms around keys (backups, pairing,
and key-share transport — not today's on-chain signatures); and
**layered factors**, so that no single broken primitive opens the
wallet.

This is **not** a claim that Shade is unbreakable, quantum-proof, or
safe against every future attack. Preferred public wording remains
**quantum-hardened**. On-chain spends on Midnight, Cardano, and
Bitcoin still use classical signatures until those protocols
upgrade. See [`SECURITY_LAYERS.md`](SECURITY_LAYERS.md).

An earlier draft treated "AI-resistant" as anti-phishing / malware
UX. Those defenses still matter, but they are **not** what this term
means in Shade's public wording.

## Midnight Prover companion

**Parked.** The Android Midnight Prover app is a viable **proving
only** companion (it talks to a local proof server and holds no
keys). It must **not** hold a vault key share: that would break the
app's published no-keys promise. Details stay in
[`SECURITY_LAYERS.md`](SECURITY_LAYERS.md); do not implement pairing
for a key share against that app.

## Midnight Passport

**In development.** An optional zero-knowledge identity layer that
may sit on top of the required baseline. It is not required to open
the wallet and must not replace the Shade Zone, password, or passkey.

## Proposed README top (applied after PR #100)

```markdown
# Shade Wallet

**A crypto vault tied to a location you choose.**

Shade is a **quantum-hardened** savings vault for UTXO chains
(Midnight, Cardano, and Bitcoin), with a small everyday Spend
wallet planned beside it. You choose a **Shade Zone** — a spot and
a radius. When the device is inside that zone, the app enters
**Shade Mode** and only then offers unlock: password, then a
passkey. The Shade Zone, the password, and the passkey are the
**required baseline for every wallet**. There is no Basic or
Standard (password-only) tier. The Zone is required to open the
**whole wallet**, including Spend, not only a Vault side. Outside
the Shade Zone, or if location is denied or too inaccurate, Shade
will not show the unlock form. Optional extras (Midnight Passport,
withdrawal delays, allowlists) sit only on top of that baseline.

Shade is quantum-hardened, not unbreakable and not fully
quantum-resistant. "AI-resistant" here means layered, conservative
cryptography and post-quantum protection around keys, so no single
broken primitive opens the wallet — not a claim that Shade cannot
be broken. On-chain spends on these chains still use classical
signatures until each protocol upgrades. This repo must not be used
with real funds.

The Android Midnight Prover app is a proving-only companion. It is
parked, and it is not a key holder. Midnight Passport is in
development as an optional identity layer, not a required factor.

## Status

| Area | Status |
|---|---|
| Midnight | **Working on Preview (testnet)** — local vault, Preview balances, send / receive, DApp Connector (`window.midnight`, API 4.1.0), Shade Zone, and passkey 2FA. `connect('mainnet')` is refused. |
| Cardano | Planned (preprod first). Design only — see the docs below. |
| Bitcoin | Planned (signet first). Design only — see the docs below. |
| Shade Zone + passkey 2FA | Required baseline for every wallet. Shipped on Preview (testnet); the running extension is still catching up from an opt-in prototype. Design: [`docs/MULTICHAIN_DESIGN.md`](docs/MULTICHAIN_DESIGN.md), [`docs/SECURITY_LAYERS.md`](docs/SECURITY_LAYERS.md), this file. |
| Midnight Passport | In development. Optional extra only. |
| Mainnet (any chain) | Gated until Phase 5 and an explicit owner opt-in **per chain**. |
```

Keep the existing license, attribution, and Tip wording at the
bottom of `README.md`. Do not claim full quantum resistance.
