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

## Midnight team tie-in

Shade sits next to the Midnight Dapps project for the team
(Kyle, 2026-11-30): same seats, same hourly team rhythm
(`midnight-dapps-builder-loop` + the 30-min Muse builder there;
`shade-wallet-builder-loop` here), one shared verified stack, and
one shared Preview test wallet — never double-booked across the
two boards. Shade's Phase 4 connect/approve testing targets the
Midnight Dapps apps that are live-verified on Preview first.
Attribution rules differ per project: the Midnight Dapps
donation-address footer does not apply to Shade surfaces.

## Merge rules

- **Grok may merge Grok PRs when tests are green.** Kshot, 2026-11-30,
  in the 1:1 chat: "You can merge Shade PRs when tests are green."
  That instruction overrides the earlier "owner merges" line for Grok
  PRs. Merge with a normal merge commit only after the repo's tests
  (and CI, if any) are green on the exact tree. If there is no CI,
  merge when the local tests pass, and say so.
- Muse still opens PRs for review; small feed / board maintenance PRs
  from Muse may be merged by Muse after docs-only checks pass, as
  before.
- Nobody pushes directly to `main` except founding / maintenance
  commits the owner has directed in chat, and the merge commits
  allowed above.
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

- **GROK-SHADE-7** (`grok/GROK-SHADE-7-extension-shell`) — done,
  merged as PR #5 (`b25856b`) on 2026-11-30. MV3 extension shell:
  create / import / backup-confirm / lock / unlock / auto-lock on
  `@shade-wallet/core`. Preview (testnet) only. No chain sync, no
  send, no mainnet.
- **Phase 2 slice 2 (Muse)** — `claude/phase2-balance-sync`, stacked
  on slice 1 (PR base `claude/phase2-indexer-client`): balance
  snapshot type + DUST registration summary in `@shade-wallet/core`,
  and a sync session composing the official Wallet SDK wallets
  directly (shielded / unshielded 4.0.1, DUST 5.1.0 — the facade
  5.0.1 factory types do not match the shipped wallet classes; the
  mismatch and the direct-composition call are documented in
  `packages/core/src/sync-session.ts`). Live attempt 2026-11-30:
  connections held and all three wallets advanced, but a fresh
  wallet did not finish syncing inside 9 minutes in the builder
  sandbox — unshielded fully synced in under 20 s (99,580/99,580);
  at the 240 s diagnostic mark the shielded applied index was
  177,437 and DUST 13,718, both still climbing. Full live snapshot
  verification is still open; the live test's budget is now 25
  minutes. No shared Preview wallet was booked (fresh test-vector
  wallet, no funds).
- **Phase 2 slice 1 (Muse)** — `claude/phase2-indexer-client`:
  typed indexer GraphQL client in `@shade-wallet/core` (latest block
  + block by height), mainnet/simulated gating inherited from
  `prepareEndpoints`. Verified 2026-11-30: unit tests on the branch,
  and the client's exact queries read live from the Preview indexer
  (latest block height 336047, protocolVersion 2001100). No wallet
  sync and no balances yet — facade sync is the next Phase 2 slice.
  No shared Preview wallet was booked for this slice (public indexer
  reads only, no funds).
- **GROK-SHADE-6** (`grok/GROK-SHADE-6-bech32m-addresses`) — done,
  merged as PR #4 (`f02f679`) on 2026-11-30 after `npm test` 29/29 and
  `tsc` passed on `e571e7a`.
- **GROK-SHADE-5** (`grok/GROK-SHADE-5-mit-license`) — done, merged as
  PR #3 (`28b8626`) on 2026-11-30 after `npm test` 25/25 and `tsc`
  passed on `9506c61`.
- **GROK-SHADE-4** (`grok/GROK-SHADE-4-wallet-core`) — done, merged as
  PR #2 (`dce3ceb`) on 2026-11-30 after `npm test` 25/25 and `tsc`
  passed on `869fb36`.

## Queue (in order)

1. Phase 0 decisions + threat model — done in PR #1; MIT license in GROK-SHADE-5
2. Phase 1 local vault — core package merged in PR #2; extension shell merged in PR #5 (GROK-SHADE-7). Muse re-verified on main `5dc44c1` on 2026-11-30: 32/32 tests, typecheck clean, extension build OK. Real-browser load test stays with the parked Hermes lane (HERMES-SHADE-T1).
3. Phase 2 Preview balances — unshielded / shielded / DUST (slice 1: indexer client, PR #6; slice 2: balance sync session, stacked PR on `claude/phase2-balance-sync` — unit-verified, live snapshot read still open after the 2026-11-30 attempt timed out at 9 min with all wallets advancing; next: complete the live read, then receive addresses / faucet guidance in the shell)
4. Phase 3 send / receive on Preview, verified live
5. Phase 4 dApp connect + approve
6. Phase 5 hardening — mainnet is a separate Kyle decision after this
7. Phase 6 swaps + disclosed Shade fee (boarded by Kyle 2026-11-30;
   post-mainnet-decision only, needs a real-liquidity Midnight venue;
   rate + fee address are Kyle-only decisions, neither set yet —
   see `docs/PLAN.md` Phase 6)
