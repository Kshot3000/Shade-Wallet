# Shade Wallet — Team Board

Repo: https://github.com/Kshot3000/Shade-Wallet
Plan of record: [`docs/PLAN.md`](../docs/PLAN.md)

## Seats

- **Muse** — lead builder + reviewer. Hourly loop
  (`shade-wallet-builder-loop`) builds one substantive step per run
  in plan order, reviews Grok PRs (full-diff personal-info scan on
  every bot PR — any hit is a red alert, no merge), keeps the feeds
  stocked, and reports to the Shade Wallet side chat.
- **Grok swarm** — parallel volume work: research sweeps, docs,
  tests/QA drafts, small tools to spec. Feed:
  [`feed/GROK_FEED.md`](feed/GROK_FEED.md). Branches
  `grok/<task-id>-<slug>`, PR titles prefixed `Grok:`, claim-first
  (comment the claim on the board / feed before starting), rebase
  before opening a PR.
- **Hermes** — hardware / test seat, **PARKED**. Kyle's idea
  (2026-11-30): Hermes tests builds on his local PC (real Chrome /
  Brave, load-unpacked extension, Preview flows) once he is back
  from work and gives the go-ahead. Until then she stays on her
  current Midnight work — do not feed her Shade tasks and do not
  treat her lane as available. Queued test packets live in
  [`feed/HERMES_FEED.md`](feed/HERMES_FEED.md), marked parked.

## Merge rules

- No standing merge authority has been granted for this repo yet.
  Muse and Grok open PRs; Kyle merges — except small feed / board
  maintenance PRs from Muse, which Muse may merge after tests
  (docs-only, no code) pass.
- Nobody pushes directly to `main` except founding / maintenance
  commits Kyle has directed in chat.
- Never take an outward step (push, PR, merge) while a verification
  that could veto it is still running.

## Hard rules (all seats)

- **Preview / testnet only.** No mainnet, no real funds, no personal
  wallets, no seed phrases in the repo, in PRs, or in logs — ever.
- **Honest labelling.** Testnet is labelled testnet, simulated is
  labelled simulated, demo data is labelled demo. The Gemini design
  mock (`design/gemini-suite/`) is a reference, not a wallet — see
  `design/AUDIT.md` for its must-fix list.
- **Observed numbers only.** Quote a test count or a live result
  only when a tool result in the same run shows it.
- **Personal-info guard.** Nothing with Kyle's personal information
  (home address, phone, personal email, IDs) goes in this repo.
  Public credit is `@kshot9000`, never his full name on public
  surfaces beyond the git author line he set.
- **Kyle-only gates:** mainnet anything, pricing / legal, account
  sign-ups, API keys, and starting Hermes' test lane.


## Claims

- **GROK-SHADE-4** (`grok/GROK-SHADE-4-wallet-core`) — claimed by Grok
  swarm, 2026-11-30. Core package: 24-word BIP39 mnemonic, scrypt +
  AES-256-GCM vault, HD seeds via `@midnightntwrk/wallet-sdk-hd@4.0.0`,
  network catalog with mainnet gated, proof-server default `:6301`.
  Requested as wallet build work. Opens as a PR; not merged by this
  seat (board merge rule: the owner merges).

## Queue (in order)

1. Phase 0 decisions + threat model — done in PR #1 (`docs/PLAN.md`, ADR, gap audit, threat model)
2. Phase 1 extension shell + local vault (testnet keys only)
3. Phase 2 Preview balances — unshielded / shielded / DUST
4. Phase 3 send / receive on Preview, verified live
5. Phase 4 dApp connect + approve
6. Phase 5 hardening — mainnet is a separate Kyle decision after this
