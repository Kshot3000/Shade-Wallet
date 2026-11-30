# Shade Wallet

**A Phantom-like ease-of-use wallet for Midnight.**

Shade Wallet aims to make Midnight feel as simple as Phantom makes Solana:
open it, see your balances at a glance, connect to a dApp in one click,
and approve a transaction with full clarity about what you're signing —
including the shielded parts.

> **Status: Plan / scaffold only (2026-11-30)**
> This repo was created on 2026-11-30 and currently contains only this
> README, the plan in [`docs/PLAN.md`](docs/PLAN.md), and a design
> reference under [`design/`](design/).
> No wallet code, no binaries, and no working wallet yet. Nothing here
> should be used with real funds.

## Design

Gemini's multi-platform design suite (website / desktop / extension /
Android frames, shared design tokens, and the DUST Fee Battery UI) is
kept in [`design/gemini-suite/`](design/gemini-suite/) as the visual
reference for the real build. It is a **mock with invented demo
data — not a wallet**. Read [`design/AUDIT.md`](design/AUDIT.md)
before using anything from it: it records what was adopted, what was
clean, and what must be fixed before any public or live use.

## What it will be

- **One wallet, both sides of Midnight** — unshielded and shielded
  balances shown clearly, not hidden in separate tools.
- **Phantom-simple UX** — create / import, lock / unlock, send / receive,
  activity history, and a clean connect-and-approve flow for dApps.
- **DUST made obvious** — NIGHT generates DUST for fees, and unregistered
  NIGHT generates nothing. Shade will show DUST balance and registration
  status up front, instead of letting a first transaction fail silently.
- **Preview first** — built and verified against the Midnight Preview
  testnet (tNIGHT from the faucet) before any mainnet talk.
- **Honest by default** — testnet, simulated, and live states are always
  labelled as what they are. No balance, fee, or feature is claimed
  until it has been verified in a real run.

## Planned form

First target (to be confirmed in the plan): a **browser extension**
with a companion web UI for onboarding / recovery — the form factor
Phantom users already understand. A mobile app is a later phase, not v1.

## Stack (reference, re-verify at build time)

These are the versions verified in Kyle's other Midnight work as of
late November 2026. They must be re-checked against upstream before
any code is written — version mismatch is the top failure point on
Midnight.

| Piece | Reference version |
|---|---|
| Compact toolchain | 0.36.1 |
| Midnight.js | 5.0.1 |
| Proof server | 9.0.2 |
| DApp Connector API | 4.1.0 |
| Node.js | 22+ |

Wallet integration will use the Midnight Wallet SDK and/or the
DApp Connector API — the exact split is a Phase 0 decision in the plan.

## Roadmap

See [`docs/PLAN.md`](docs/PLAN.md) for the full plan:

0. Decisions & threat model
1. Extension shell + local key vault (testnet keys only)
2. Preview balances — unshielded, shielded, DUST
3. Send / receive on Preview, verified live
4. DApp connect + approve flow
5. Hardening, audits, and only then mainnet consideration

## Safety

- Never enter a seed phrase for a wallet holding real funds into a
  build from this repo until a release is explicitly marked audited
  and mainnet-ready — no release is today.
- Testnet (Preview / Preprod) keys and tNIGHT only during development.
- Seed phrases and private keys never leave the device, are never
  logged, and are never committed to this repo.

## Project

- Repo: https://github.com/Kshot3000/Shade-Wallet
- Builder: @kshot9000 — independent builder in the Midnight ecosystem
- Related work: [Midnight Dapps — Sites & Research](https://github.com/Kshot3000/Midnight-Dapps-Sites-Research)

## License

To be decided in Phase 0 — no license is granted yet.
