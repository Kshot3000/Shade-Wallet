# Shade positioning (2026-12-05)

Owner decisions recorded 2026-12-05, 2:44 PM CT.

**This file holds the public wording.** The GitHub `README.md` top
section should be rewritten to match the draft below after Sol's
public-website PR (#100) merges. That PR also touches `README.md`
and `apps/site/*`, so this change does **not** edit those files.

## Tagline

**A crypto vault tied to a location you choose.**

## Names

| Term | Meaning |
|---|---|
| **Shade Zone** | The user-chosen spot plus radius. Use these words in docs and UI. |
| **Shade Mode** | The app state when the device is inside the Shade Zone. |
| **SHADE ZONE** | The same name, for all-caps contexts (headings, logos). Not a different product. |

The Shade Zone is required to **open the whole wallet** (not only a
later Vault side), together with the password and 2FA. More layers
can be added later. Wallets that have not opted in keep today's
password-only unlock.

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

## Proposed README top (apply after PR #100)

```markdown
# Shade Wallet

**A crypto vault tied to a location you choose.**

Shade is a **quantum-hardened** savings vault for UTXO chains
(Midnight, Cardano, and Bitcoin), with a small everyday Spend
wallet planned beside it. You choose a **Shade Zone** — a spot and
a radius. When the device is inside that zone, the app enters
**Shade Mode** and only then offers unlock: password, then 2FA,
then later optional layers. The Shade Zone is required to open the
**whole wallet**, not only a Vault side. Outside the Shade Zone, or
if location is denied or too inaccurate, Shade will not show the
unlock form.

Shade is quantum-hardened, not unbreakable and not fully
quantum-resistant. "AI-resistant" here means layered, conservative
cryptography and post-quantum protection around keys, so no single
broken primitive opens the wallet — not a claim that Shade cannot
be broken. On-chain spends on these chains still use classical
signatures until each protocol upgrades. This repo must not be used
with real funds.

The Android Midnight Prover app is a proving-only companion. It is
not a key holder.

## Status

| Area | Status |
|---|---|
| Midnight | **Working on Preview (testnet)** — local vault, Preview balances, send / receive, DApp Connector (`window.midnight`, API 4.1.0). `connect('mainnet')` is refused. |
| Cardano | Planned (preprod first). Design only — see the docs below. |
| Bitcoin | Planned (signet first). Design only — see the docs below. |
| Shade Zone + Shade Mode, passkey 2FA, later layers | Opt-in on Preview (testnet) as it lands; off by default for existing wallets. Design: [`docs/MULTICHAIN_DESIGN.md`](docs/MULTICHAIN_DESIGN.md), [`docs/SECURITY_LAYERS.md`](docs/SECURITY_LAYERS.md), this file. |
| Mainnet (any chain) | Gated until Phase 5 and an explicit owner opt-in **per chain**. |
```

Keep the existing license, attribution, and Tip wording at the
bottom of `README.md`. Do not claim full quantum resistance.
