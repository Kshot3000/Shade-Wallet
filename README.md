# Shade Wallet

**A crypto vault tied to a location you choose.**

## Shade Zone location security

Shade starts with a trusted place. Every wallet checks the owner’s Shade Zone
before it presents an unlock form, including for Spend. Inside the Zone, Shade
Mode proceeds to the password and PRF passkey. A Zone move waits 48 hours with
a banner and cancel option. The Zone cannot be removed.

- **Android Preview implementation.** Require a fresh, accurate fused or GNSS
  fix with the entire accuracy radius inside the Zone. Refuse Android-reported
  mock fixes. A GPS-only pass is weak. Wi-Fi BSSIDs and static NFC identifiers
  can corroborate presence, and both can be copied. The NFC check is an
  optional check in the unlocked wallet. Native behavior still needs phone
  verification.
- **PC and laptop target.** A laptop may lack a GNSS receiver. A trusted phone
  paired to the laptop is the proposed way to supply fresh Zone evidence.
  The desktop verifier must bind each check to the paired devices and current
  unlock attempt. Test proximity and relay resistance before relying on the
  phone for this path. Laptop Wi-Fi may corroborate a check. IP location,
  the network name, and a static beacon ID cannot open the gate by themselves.
  This path is a design target, pending implementation and laptop validation.
- **Privacy and hardening.** Keep precise coordinates and anchor evidence
  local. Test a copied vault, replayed or relayed evidence, cloned anchors,
  revoked pairing, and lost location access. Deploy a delayed recovery path
  before asking anyone to depend on this gate for real funds.

The [white paper’s location-security section](docs/WHITEPAPER.md#2-the-shade-zone-shade-mode-and-platforms)
sets out the design and verification criteria. All current wallet development
uses Midnight Preview testnet. BTC, ADA, and USDC are planned wrapped assets on
Midnight, using Midnight addresses and token IDs.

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
| Wrapped BTC, ADA, and USDC | Planned on Midnight. Preview token identifiers are pending verification. |
| Shade Zone + passkey 2FA | Required baseline for every wallet. Shipped on Preview (testnet). The extension now requires all three (Shade Zone, password, PRF passkey) at create and import; a device without passkey PRF support cannot create a Shade wallet (no TOTP fallback). Older wallets made before this still open; the upgrade step for them is still to come. Design: [`docs/MULTICHAIN_DESIGN.md`](docs/MULTICHAIN_DESIGN.md), [`docs/SECURITY_LAYERS.md`](docs/SECURITY_LAYERS.md), this file. |
| Midnight Passport | In development. Optional extra only. |
| Midnight Mainnet | Gated until Phase 5 and explicit owner opt-in. |

This repo also holds the plan, a design reference, a [gap audit](docs/GAP_AUDIT.md),
[verified stack pins](docs/STACK.md), a [threat model](docs/THREAT_MODEL.md),
and [Phase 0 decisions](docs/adr/0001-phase-0-decisions.md).

## Design

### Location Vault prototype

Open [the interactive design](design/location-vault/index.html) in a browser from
a local checkout. Use the preview tabs to switch between the website, mobile
wallet, Windows wallet, and Brave popup concept. The demo walks through Shade
Zone setup, blocked location checks, Shade Mode, and Vault verification. It uses
simulated location and balances. For implementation constraints, see
[The Shade Zone and Shade Mode](docs/SECURITY_LAYERS.md#the-shade-zone-and-shade-mode-centerpiece).

Gemini's multi-platform design suite (website / desktop / extension /
Android frames, shared design tokens, and the DUST Fee Battery UI) is
kept in [`design/gemini-suite/`](design/gemini-suite/) as the visual
reference for the real build. It is a **mock with invented demo
data — not a wallet**. Read [`design/AUDIT.md`](design/AUDIT.md)
before using anything from it: it records what was adopted, what was
clean, and what must be fixed before any public or live use.

## What's here now

- Docs and Phase 0 decisions, as above.
- [`packages/core`](packages/core) (`@shade-wallet/core`) — create / import a
  24-word mnemonic, encrypt it at rest, derive Midnight HD seeds, encode
  and decode official Bech32m addresses, refuse mainnet sync / sign /
  broadcast, and sync unshielded / shielded / DUST balances on Preview
  (testnet) through WalletFacade 5.0.1 and the public Preview indexer
  (no account). Default `npm test` stays offline; `npm run test:preview`
  runs the live indexer tests.
- [`apps/extension`](apps/extension) — Manifest V3 popup (create / import /
  backup-confirm / lock / unlock / auto-lock, required Shade Zone and
  passkey PRF 2FA at create and import on Preview, Preview balance sync,
  Send (unshielded tNIGHT, confirmation screen, mainnet refused), a DUST status panel (registration, spendable balance, generation progress), a Receive screen with a local QR and copy-address, and a DApp Connector). Sites see `window.midnight` (API
  4.1.0, rdns `dev.kshot.shade`). Connect opens an approval screen.
  Only Preview (testnet) is accepted; `connect('mainnet')` is refused
  without a prompt. Unshielded Preview (testnet) send is a user action in the popup. Load unpacked
  from `apps/extension/dist` after `npm run build:extension`. The public
  site lives in [`apps/site`](apps/site/).
- Unshielded tNIGHT can be sent on Preview (testnet) through WalletFacade 5.0.1, proved on a local proof server at `:6301`. The popup has Send with a confirmation screen and Receive with a QR. Mainnet stays refused. Default unit tests use a clearly labelled simulated prover; they do not start a proof server.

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

## Stack (re-verified 2026-11-30)

Checked against npm and [docs.midnight.network](https://docs.midnight.network)
on 2026-11-30. Full table, package names, endpoints, and API notes:
[`docs/STACK.md`](docs/STACK.md). Re-check at the start of each phase.

| Piece | Version |
|---|---|
| Wallet SDK | 2.0.1 (`@midnightntwrk/wallet-sdk`) |
| Wallet SDK facade | 5.0.1 |
| Midnight.js | 5.0.1 (`@midnight-ntwrk/midnight-js`) |
| DApp Connector API | 4.1.0 |
| Compact toolchain | 0.36.1 (`language_version` 0.28.0) |
| Proof server | 9.0.2 (Shade local default: port **6301**, never 6300) |
| Indexer | 4.4.101 |
| Ledger | 9 (`@midnightntwrk/ledger-v9` 1.0.2) |
| Node.js | 22+ |

Shade holds keys in its own vault, uses the Wallet SDK inside the
extension, and talks to dApps through the DApp Connector API
(`window.midnight`). See [Phase 0 decisions](docs/adr/0001-phase-0-decisions.md).

## Roadmap

See [`docs/PLAN.md`](docs/PLAN.md) for the full plan:

0. Decisions & threat model — recorded in [`docs/adr/0001-phase-0-decisions.md`](docs/adr/0001-phase-0-decisions.md) (license: MIT)
1. Extension shell + local key vault (testnet keys only)
2. Preview balances — unshielded, shielded, DUST (testnet) — sync path in place; faucet funding and DUST registration still open
3. Send / receive on Preview, verified live (testnet) — unshielded tNIGHT send / receive is in the popup; a live indexer-verified send is still the remaining Phase 3 check, and shielded send is still open
4. DApp connect + approve flow — Preview (testnet) read-only connector is in place; sign / send still open
5. Hardening, audits, and only then mainnet consideration
6. Swaps with a disclosed Shade fee (post-mainnet-decision only;
   the Phantom-style revenue phase — see the plan)

## Safety

- Never enter a seed phrase for a wallet holding real funds into a
  build from this repo until a release is explicitly marked audited
  and mainnet-ready — no release is today.
- Testnet (Preview / Preprod) keys and tNIGHT only during development.
- Seed phrases and private keys never leave the device, are never
  logged, and are never committed to this repo.

## Project

- Repo: https://github.com/Kshot3000/Shade-Wallet
- Builder: @kshot9000 — independent builder, not affiliated with the Midnight Foundation or IOG
- Related work: [Midnight Dapps — Sites & Research](https://github.com/Kshot3000/Midnight-Dapps-Sites-Research)
- Cardano: `addr1q8hnl6vl5a6k3rw3n5g3jtte696zcl76kfatzv7gpswa9r0dj7fma6klq55y4ffm7tf0em09udnyhuk4ah92pl5x9jpqjae44v`
- Midnight shielded: `mn_shield-addr1k5vrk8kh4cj9l6cetlumrjy3w0l9p5tt9mux4mnn2pxn6ck70hlrxasc88v202l8w0c4ne5r03du7s4pxawd6r54a2sw0rgnq253lgsdksa2q`

## Tip

If you want to tip the builder, use the addresses above. This is a tip,
not a donation request, and it is never required to use the software.

## License

[MIT](LICENSE). Copyright (c) 2026 Kshot Applications.
Chosen by the owner on 2026-11-30; see [Phase 0](docs/adr/0001-phase-0-decisions.md).

## Public website

The [public site](apps/site/) is a static HTML and CSS page with local assets.
It is published on GitHub Pages from the `main` branch root, at
<https://kshot3000.github.io/Shade-Wallet/apps/site/>.
[The Black Paper](apps/site/black-paper/) is the white paper, shown under that
name, including a plain-language Location Vault section near the top.

Preview the site from the repository root with
`python -m http.server 8000 --bind 127.0.0.1 --directory apps/site`,
then open http://127.0.0.1:8000. The Black Paper is at
http://127.0.0.1:8000/black-paper/. Serve `apps/site` as the document root
when deploying a copy; on GitHub Pages the path stays under `/Shade-Wallet/apps/site/`.

The Black Paper page is generated from [`docs/WHITEPAPER.md`](docs/WHITEPAPER.md)
(the filename is unchanged). After you edit the paper, run
`npm run build:black-paper` and commit both the markdown and
`apps/site/black-paper/index.html`. Smoke textures can be regenerated with
`python3 apps/site/scripts/make-smoke.py`.
