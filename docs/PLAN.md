# Shade Wallet — Plan

Created 2026-11-30. Scaffold only — this document is the plan, not a
claim that any of it is built.

## Goal

A Phantom-like wallet for Midnight: the ease of use is the product.
Midnight is more powerful and more confusing than a transparent chain —
shielded + unshielded balances, DUST generation, local ZK proving —
so Shade's job is to hide none of it, but present all of it plainly.

**Done means verified live.** Following the rule from Kyle's Midnight
Dapps work: a feature is done when it has been run live on Preview
and the result read back from the network (indexer / explorer),
not when the UI renders or a simulator passes.

## Non-goals (v1)

- No mainnet, no real funds
- No mobile app (later phase)
- No token swaps (they arrive only in Phase 6), staking, or in-wallet dApp store
- No custodial anything — keys stay on the user's device

## Design reference

Adopted 2026-11-30: Gemini's design suite in
[`design/gemini-suite/`](../design/gemini-suite/) is Shade's visual
reference — design tokens, DUST Fee Battery, shielded / unshielded
filtering, ZK IDs surface, popup layout. Audit and adoption terms:
[`design/AUDIT.md`](../design/AUDIT.md). Design reference only; the
real wallet is built fresh against Preview.

## Documents

- [Gap audit](GAP_AUDIT.md) — what a production Midnight wallet needs vs. this repo
- [Verified stack pins](STACK.md) — npm + docs.midnight.network, 2026-11-30
- [Threat model](THREAT_MODEL.md) — Phase 0 draft
- [ADR 0001 — Phase 0 decisions](adr/0001-phase-0-decisions.md)
- [Multi-chain Spend / Vault design](MULTICHAIN_DESIGN.md) — design only, 2026-12-05
- [Security layers](SECURITY_LAYERS.md) — Shade Zone / Shade Mode, AI-resistant definition, parked Prover companion
- [Positioning](POSITIONING.md) — tagline and proposed README top (README itself is not edited while PR #100 is open)
- [Why makeIntent is refused](MAKEINTENT.md) — WalletFacade 5.0.1 has no intentId support, 2026-12-05

## Phase 0 — Decisions & threat model

Recorded 2026-11-30 in
[`docs/adr/0001-phase-0-decisions.md`](adr/0001-phase-0-decisions.md),
with the [gap audit](GAP_AUDIT.md), [stack pins](STACK.md), and
[threat model](THREAT_MODEL.md). Summary:

1. **Form factor** — browser extension first (Chrome / Brave, MV3),
   with companion onboarding / recovery inside the extension.
2. **Wallet core** — Shade vault + official Wallet SDK 2.0.1 / facade
   5.0.1 inside the extension; dApps use DApp Connector API 4.1.0
   (`window.midnight`).
3. **Key storage** — scrypt + AES-256-GCM vault, 24-word BIP39, optional
   passphrase not stored, lock / 15-minute auto-lock policy.
4. **Networks** — Preview (testnet) first; `undeployed` (local) and
   Shade `simulated` (simulated) for offline work; Preprod (testnet)
   only with a user-supplied Blockfrost token; mainnet catalogued but
   gated (no sync / sign / broadcast) until Phase 5 and an explicit
   owner decision. Local proof server: port 6301, never 6300.
5. **License** — MIT, confirmed by the owner on 2026-11-30.
   Copyright (c) 2026 Kshot Applications. See the root `LICENSE` file.
6. **Threat model** — drafted in [`THREAT_MODEL.md`](THREAT_MODEL.md).
   Independent review remains a Phase 5 exit criterion.

Exit criteria: decisions 1–3 written into an ADR, threat model
drafted — met. The owner confirmed MIT on 2026-11-30.

## Phase 1 — Extension shell + local vault

- Extension scaffold (popup, background, content / provider injection)
- Create wallet (new seed, shown once, confirm-backup flow) and
  import wallet (seed phrase), testnet-labelled throughout
- Password lock / unlock, auto-lock timer
- No network calls except the configured indexer / node endpoints

Exit criteria: create → lock → unlock → import cycle works locally;
seed handling reviewed; no keys in logs, storage plaintext, or git.
Manual / assisted steps: [`docs/qa/phase1-vault-checklist.md`](qa/phase1-vault-checklist.md).

## Phase 2 — Balances on Preview

Progress 2026-11-30: Shade can start WalletFacade 5.0.1 against the
public Preview (testnet) indexer (no account), summarize unshielded,
shielded, and DUST balances as ledger subunits, and show them in the
popup. Live facade tests are skipped unless `SHADE_LIVE_PREVIEW=1`
(`npm run test:preview`). Receive addresses (unshielded, shielded, and
DUST) have a popup screen with an on-device QR and a copy-address
button. DUST registration status, spendable DUST, and generation progress
are shown in the popup. A standalone DUST registration action is in
the popup's DUST panel (shown when tNIGHT is unregistered or mixed):
it registers without sending, through the same facade path the send
flows use. The sync path now retries transient Preview RPC
WebSocket drops during facade start-up (bounded attempts inside
the caller's overall timeout budget; timeouts, cancellations, and
gate refusals are never retried) — the public Preview node RPC
dropped three separate sync attempts on 2026-12-01 before this.
**Exit met 2026-12-08:** the standalone registration action has
now run live (diag21): a fresh wallet funded with 100 tNIGHT
through the product send path held 1 unregistered coin, then
`registerPreviewDust` alone — no send — registered it on Preview
(testnet), tx
`004dc0092060e892a5449e207a7adcd690de640890f5180651f06ad85e9dfa382b`
at block 451419, found by independent indexer lookup at the same
block; a fresh full-sync read-back then showed registration =
registered, 1 registered / 0 unregistered coins. Evidence is
recorded on `council/board.md` (2026-12-08 07:29 entry). The live
fee-paying send this phase was waiting on landed with the Phase 3
round trip (2026-12-02, see below), and DUST registration through
the send path was exercised live in diag17 (registration tx
confirmed before the send's DUST shortfall, which a later retry
cleared once generation had accrued).

- Sync against Preview; show unshielded, shielded, and DUST balances
  as three clearly labelled numbers
- DUST registration status for the wallet's NIGHT, with a plain-English
  explanation and the registration action when unregistered
- Receive addresses (unshielded, shielded, and DUST) with on-device QR codes and copy-address — in the popup
- Faucet link / guidance for tNIGHT (5,000 tNIGHT per request, reference)

Exit criteria: a fresh wallet funded from the faucet shows correct
balances read back against the indexer — verified, not simulated.

## Phase 3 — Send / receive on Preview

Progress 2026-11-30: unshielded and shielded tNIGHT send are built
through WalletFacade 5.0.1, with a popup confirmation screen, a DUST
fee estimate before signing, DUST registration when fees need it,
and proving only on `:6301`. Receive QR and recent activity are in
the popup. Unit tests use a clearly labelled simulated prover.
**Exit met 2026-12-02:** the live round trip between two Shade
wallets completed on Preview (testnet) through the product send
path — leg 1 operative → recipient, 10 tNIGHT, tx
`322a536fc52335278bb0b485a8d88c453ea5487b2ff45a84f46b348432c6a069`
at block 371512 (diag16b); leg 2 recipient → operative, 10 tNIGHT,
tx `2ab3e8e0819c8b4400451bf175b1efa6523eb5ce51aaa3298389c5b5909b1941`
at block 373249 (diag18). Both legs were verified by independent
indexer lookup and by the receiving wallet's full-sync read-back
(the operative wallet returned to exactly 5,000,000,000 raw).
Evidence is recorded on `council/board.md` (2026-12-02 19:29
entry). Shielded send remains built + unit-tested with a labelled
simulated prover; the live round trip above was unshielded.

- Send unshielded tNIGHT first, then shielded transfers
- Fee display in DUST before signing, every time — unshielded Preview send confirmation shows a facade or simulated estimate
- Activity history from the indexer, with explorer links — popup lists recent facade-recorded Preview txs from the last sync
- Local proof generation via proof server (9.0.2 reference) where a
  shielded action requires it, with honest progress / failure states

Exit criteria: send → receive round trip between two Shade wallets
on Preview, verified from indexer reads on both sides.

## Phase 4 — DApp connect + approve

- Started 2026-11-30: a Preview (testnet) connector is in the
  extension (`window.midnight`, API 4.1.0, rdns `dev.kshot.shade`).
  Connect shows an approval screen. `connect('mainnet')` is refused.
  Balancing, proving, and submitting a dapp-provided transaction
  each go through a second per-origin approval screen with a
  plain-language summary. Mainnet destinations are refused.
  `makeTransfer` and `signData` shipped in PR #20 (2026-11-30,
  behind the same per-origin approval screen; `signData` uses the
  official signed-message prefix); `makeIntent` is still refused — WalletFacade 5.0.1 has no `makeIntent` and `initSwap` cannot honor the required `intentId` option (`docs/MAKEINTENT.md`). Unit tests use a labelled simulated
  executor; live proving uses the local proof server on :6301.
- Progress 2026-12-03: the product connector executor path is
  live-verified on Preview (testnet) — a dApp-side caller drove
  the operative wallet through `executePreviewConnectorTransaction`
  (`makeTransfer` → `submitTransaction`, diag19), sending
  1 tNIGHT (1,000,000 raw) unshielded to a second Shade wallet;
  a read-only full-sync of the recipient (diag20) read back
  exactly 1,000,000 raw, proving the transfer landed. This
  verifies the executor, not the browser flow: the exit below
  still requires the same flow driven from a real browser dApp
  through the extension approval screen.
- DApp Connector-compatible connect flow: site sees only what the
  user approves (which address, which network)
- Transaction approval screen that decodes what is being signed into
  plain language — amounts, recipients, contract, shielded vs
  unshielded, DUST fee
- Connected-sites list with one-click revoke
- Test against Kyle's own Midnight dApps first (Midnight Dapps —
  Sites & Research apps, already live-verified on Preview)

Exit criteria: connect Shade to a live Preview dApp, approve a real
transaction, result verified on-network.

## Phase 5 — Hardening before any mainnet talk

- Independent security review of vault, seed handling, and approval flow
- Dependency / supply-chain audit, reproducible extension build
- Phishing and malicious-dApp test cases from the Phase 0 threat model
- Clear in-app mainnet warnings and a separate, explicit mainnet opt-in

Exit criteria: review findings closed or publicly documented.
Mainnet support is a separate decision by Kyle after this phase —
it does not follow automatically.

## Windows desktop app (Kyle's decision, 2026-12-01)

Shade also ships as a **Windows desktop app** — the same wallet,
not a port: `packages/core` (vault, derivation, sync, send) and the
extension's UI (Sol's beauty-pass design included) are reused as-is
inside an Electron shell (`apps/desktop/`).

- **Scope:** vault create/import/lock/unlock, Preview balances,
  DUST Fee Battery, send/receive — the standalone wallet experience.
- **What does not carry over:** browser dApp injection. The
  extension's content/inject connector is browser-only; desktop
  dApp connect needs its own pairing design and is a later step.
  Until then, dApp connect stays an extension feature, and the
  desktop app does not claim it.
- **Security posture:** `contextIsolation` on, `nodeIntegration`
  off, sandboxed renderer; the vault's encryption is unchanged
  (it never depended on the browser). Desktop storage replaces
  `chrome.storage` with a main-process store that encrypts the
  vault record with Electron `safeStorage` (DPAPI on Windows) when
  available.
- **Same rules:** Preview-only until Kyle's mainnet decision,
  mainnet gating applies identically.
- **Build reality:** the Windows installer (NSIS .exe) is built on
  a Windows machine — Kyle's PC (Hermes' seat) or CI once the
  GitHub Actions billing block is fixed. The Linux dev sandbox can
  write and typecheck the shell but cannot produce or run the
  installer; nothing about the desktop build is "verified" until
  it has been built and launched on Windows.

## Phase 6 — Swaps + disclosed Shade fee (revenue phase)

Boarded by Kyle, 2026-11-30 ("Is there a way we can earn fees
through swaps like Phantom does" → "Board it"). This phase is
**post-mainnet-decision only**: it cannot start until Phase 5 is
complete, Kyle has separately approved mainnet support, AND a
swap venue with real liquidity exists on Midnight itself.
Swaps remain an explicit v1 non-goal; this phase is where they
stop being one.

**The model (Phantom's, adapted):** Phantom does not run a DEX —
it routes in-app swaps to outside pools/aggregators and adds a
0.85% interface fee on most swaps, on top of the network fee;
swap/bridge fees are the large majority of wallet revenue across
the industry. Shade copies the routing model, not a DEX build.

Design rules, fixed now so no later build can drift from them:

1. **Disclosed, always.** Every swap quote shows three separate
   lines before signing: the pool/venue fee, the DUST network
   cost, and the Shade fee (rate + token amount). No hidden
   spread, no fee folded silently into the rate. The Phase 4
   approval screen carries the same three lines.
2. **Rate is Kyle's decision.** Benchmark from the market:
   Phantom 0.85%, MetaMask 0.875%. The Shade rate is set by Kyle
   before this phase starts and recorded here; it is never
   changed in code without his direction (pricing = Kyle-only
   gate, per the board).
3. **One dedicated fee address.** The fee is taken in the swapped
   token and routed to a single Shade fee address that Kyle
   designates — distinct from his donation addresses and from
   every other project's fee address (the Poseidon / OysterRig
   pattern). The address is pinned character-for-character in
   code and tests, like those projects. No fee address exists yet.
4. **Routing, in preference order:** (a) an integrator/referral
   fee-share offered by a Midnight DEX — Shade registers its fee
   address and routes; (b) a Shade interface fee on top of a
   DEX/aggregator route Shade calls directly; (c) building Shade's
   own DEX — last resort, a separate project decision, not part
   of this phase by default.
5. **DUST is not revenue.** Network costs are paid in DUST, a
   non-transferable resource generated by NIGHT. Shade earns
   nothing from DUST and must never design as if it does; revenue
   is the token-side fee only.
6. **Shielded swaps are the differentiator.** Where Zswap (or a
   successor shielded-swap protocol) is usable, Shade offers the
   swap shielded and takes its fee leg unshielded, so the user's
   swap stays private while the fee stays publicly auditable.
   Invented shielded tokens in the Gemini mock (zUSD, zBTC, …)
   are not a roadmap — only assets that actually exist on
   Midnight are listed.
7. **Venue due diligence first.** As of boarding (2026-11-30),
   NIGHT trading lives mainly on Cardano DEXes (Minswap,
   WingRiders, CSWAP) and centralised exchanges; no native
   Midnight-chain DEX with real liquidity was found. First task
   of this phase is a fresh venue sweep — a venue is usable only
   with verified liquidity, a public interface Shade may route
   to, and terms that permit an interface fee.

Exit criteria: a live mainnet swap through Shade, routed to a
verified venue, with the three-line quote shown before signing
and the Shade fee observed landing at the designated fee
address — verified on-network, at the recorded rate.

## Later phases (ideas, not commitments)

- Mobile app (Android first, reusing the wallet core)
- Hardware-wallet support
- Address book, multiple accounts, multiple wallets
- Token / NFT views as Midnight assets mature
- Multi-chain Spend + Vault (Cardano preprod, Bitcoin signet) and optional
  Vault layers — design only in [`MULTICHAIN_DESIGN.md`](MULTICHAIN_DESIGN.md)
  and [`SECURITY_LAYERS.md`](SECURITY_LAYERS.md); not a committed build phase

## Open questions

- Extension only, or also a standalone web wallet at a Shade domain?
- Name / branding: "Shade" leans into Midnight's privacy — logo and
  visual identity not yet designed.
- Support / feedback channel, and whether Shade ships under
  Kshot Applications.

## Working rules

- Preview / testnet only until Phase 5 is complete
- No personal information, seed phrases, or real keys in this repo, ever
- Every shipped claim is verified in the surface it describes
  (live network > local run > code reading)
- Versions re-verified against upstream at the start of each phase
