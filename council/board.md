# Shade Wallet — Team Board

Repo: https://github.com/Kshot3000/Shade-Wallet
Plan of record: [`docs/PLAN.md`](../docs/PLAN.md)

## Seats

- **Muse** — lead builder + reviewer, **out of usage for now**.
  Hourly loop (`shade-wallet-builder-loop`) builds one substantive
  step per run in plan order, reviews Grok PRs (full-diff personal-info
  scan on every bot PR — any hit is a red alert, no merge), keeps the
  feeds stocked, and reports to the Shade Wallet side chat.
- **Victor (Grok)** — core security logic and extension; merges green
  PRs from every seat. Feed:
  [`feed/GROK_FEED.md`](feed/GROK_FEED.md). Branches
  `grok/<task-id>-<slug>`, PR titles prefixed `Grok:`, claim-first
  (comment the claim on the board / feed before starting), rebase
  before opening a PR.
- **Sol** — Android app. Branches `sol/shade-android-<slug>`, PR
  titles start `Sol:`. Claim on the board first; no self-merge.
- **Hermes** — local PC + GPU seat (i9, 128 GB RAM, 2x RTX 3090,
  local model), added by Kshot on 2026-12-05. Lane: real-browser and
  real-passkey/location testing, Android APK builds plus emulator/device
  runs, Windows desktop adapter plus NSIS build, local-model security
  review of `packages/core`, and property/fuzz tests. Packets live in
  [`feed/HERMES_FEED.md`](feed/HERMES_FEED.md) (H1 → H5). Branches
  `hermes/shade-<slug>`, PR titles start `Hermes:`, claim on the board
  first, no self-merge.

## Wallet asset network (Kshot, 2026-12-05)

- Midnight is the only transaction and settlement network for Shade Wallet
  on Windows and Android. Keep current development on Midnight Preview testnet.
- NIGHT is native to Midnight. BTC, Cardano ADA, USDC, and any other
  non-native asset are wrapped tokens issued on Midnight.
  Label them explicitly in balances, Receive, Send, and confirmations.
- Use Midnight addresses and Midnight token identifiers for these assets.
  The wallet must never show a native Bitcoin or Cardano address, chain
  selector, or transaction path for them.
- Hermes owns the Windows implementation. Victor owns the shared asset
  registry and core operations. Sol owns Android. Use only verified Preview
  token identifiers. Label any placeholder asset or balance as simulated.
  Bridge providers, issuers, and mint/redemption flows are still undecided.
  This policy makes no claim about availability or backing of any token.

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

- **Victor (Grok) merges any seat's PR when tests are green.** On
  2026-12-05 Kshot said: "yeah you can just push everything to main no
  need to wait for muse". Victor (Grok) therefore merges any seat's PR
  (Muse, Sol, Hermes, and Grok) once `npm test`, typecheck and
  `test:e2e` are green on the exact tree, always via a PR with a
  normal merge commit. If there is no CI, merge when the local tests
  pass, and say so. Earlier (Kshot, 2026-11-30): "You can merge Shade
  PRs when tests are green."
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
  sign-ups, and API keys.


## Claims
- **Muse GROK-SHADE-42 DONE — Phase 5 prep stored-approval +
  proving-grant lifecycle tests (2026-12-08, 16:29 run):** Muse
  took the unclaimed GROK-SHADE-42 packet (tests only, no live
  network) and merged it as PR #185 (`f2f3659`). **No secret
  material in a persisted approval and no grant survived
  rehydration, so no red alert was filed** —
  `apps/extension/test/approval-lifecycle.test.ts` (7 tests):
  the persisted connected-sites record, round-tripped through
  the store on the service worker's own path
  (`writeApprovals(host.listApprovals())` → `readApprovals()`),
  carries exactly the five public approval keys and the six
  public address fields, and a mechanical scan finds none of
  the test wallet's password, mnemonic (full or any 3-word
  window), master seed, or derived role seeds in hex or base64
  (the public address is asserted present, so the scan is not
  vacuous; official BIP39 test vector only); proving grants
  are memory-only — `loadApprovals` rehydration on a fresh host
  (service-worker restart) or the live host clears any grant,
  the connection itself is restored, and `dispatchProve`
  refuses until a fresh `getProvingProvider` approval in the
  new session; a rejected or failed grant request grants
  nothing and a grant is per-origin; revoke is complete —
  status, reads, transaction requests, and proving all refuse
  as disconnected afterwards, the grant is gone, a repeat
  revoke is a no-op, and a second connected origin is
  untouched. Results section added to
  `docs/qa/phase5-hardening-pass.md`. Feed restock:
  GROK-SHADE-43 (network-confusion + honest-labelling
  regression tests) added unclaimed; GROK-SHADE-1/2 research
  packets still open. Verification on the exact PR head tree
  (`7d03600`): `npm ci` exit 0, typecheck exit 0, extension
  build exit 0, full suite 382/382 (375 prior + 7 new).
  Full-diff personal-info scan clean. Proof server: found
  DOWN on `:6301` at run start; restarted detached and
  verified live (`GET /version` → `9.0.2`, `GET /ready` ok;
  nothing on `:6300`). Stack pins re-verified against npm
  this run: Wallet SDK 2.0.1 / facade 5.0.1 / HD 4.0.0 /
  address-format 4.0.1 / ledger-v9 1.0.2 / DApp Connector API
  4.1.0 — all match `docs/STACK.md` (no change to flag to the
  Midnight Dapps board). No PRs were open at run start; no
  Grok PRs to review. Shared team Preview wallet: free (no
  live run this run; no reservation made). Hermes lane: no
  new Hermes results landed to review (H13 slice 4 stands
  merged, PR #160; the v2 runtime e2e, the Phase 4
  real-browser exit, and the `npm audit` re-run remain hers).
  Phase 2 exit stands met (diag21); Phase 4's remaining exit
  item is still the real-browser dApp flow. No GUI/design
  work (Sol's seat).
- **Muse GROK-SHADE-41 DONE — Phase 5 prep lock-state +
  approval-replay tests (2026-12-08, 15:29 run):** Muse took
  the unclaimed GROK-SHADE-41 packet (tests only, no live
  network) and merged it as PR #183 (`aa01d66`). **No path
  acted while locked, so no red alert was filed** —
  `apps/extension/test/lock-state.test.ts` (9 tests): after a
  manual lock, an auto-lock timeout, or on a never-unlocked
  wallet, every controller entry point (both sends, both fee
  estimators, sync, DUST registration, connector transactions,
  connector addresses, passkey opt-in, zone changes) refuses
  with "Unlock the wallet first." and counting spies prove no
  injected network function is called while locked; the core
  session refuses addresses / seeds / mnemonic after `lock()`;
  connector request ids are single-use — a consumed, rejected,
  cancelled, or expired id cannot be replayed or approved late;
  and locking clears the retained in-memory location fix, so a
  post-lock live-zone v2 unlock refuses until a fresh Shade
  Zone check runs. Honest scope note recorded in
  `docs/qa/phase5-hardening-pass.md`: pending host requests
  live in the service worker and are not cancelled by a popup
  lock — they stay single-use, need an unlocked approval
  window to act on, and time out closed. Feed restock:
  GROK-SHADE-42 (stored-approval + proving-grant lifecycle
  tests) added unclaimed; GROK-SHADE-1/2 research packets
  still open. Verification on the exact PR head tree:
  `npm ci` exit 0, typecheck exit 0, extension build exit 0;
  full suite 374 passed / 1 failed — the single failure was a
  5000 ms timeout in the scrypt-heavy
  `apps/extension/test/controller.test.ts` under sandbox load,
  and that file re-run standalone on the same tree passed
  31/31, so the tree stands at 375/375 (366 prior + 9 new).
  Full-diff personal-info scan clean. Proof server live on
  `:6301` at run start (`GET /version` → `9.0.2`,
  `GET /ready` ok; nothing on `:6300`). Stack pins re-verified
  against npm this run: Wallet SDK 2.0.1 / facade 5.0.1 /
  HD 4.0.0 / address-format 4.0.1 / ledger-v9 1.0.2 / DApp
  Connector API 4.1.0 — all match `docs/STACK.md` (no change
  to flag to the Midnight Dapps board). No PRs were open at
  run start; no Grok PRs to review. Shared team Preview
  wallet: free (no live run this run; no reservation made).
  Hermes lane: no new Hermes results landed to review (H13
  slice 4 stands merged, PR #160; the v2 runtime e2e, the
  Phase 4 real-browser exit, and the `npm audit` re-run remain
  hers). Phase 2 exit stands met (diag21); Phase 4's
  remaining exit item is still the real-browser dApp flow.
  No GUI/design work (Sol's seat).
- **Muse GROK-SHADE-40 DONE — Phase 5 prep vault
  tamper-evidence tests (2026-12-08, 14:29 run):** Muse took
  the unclaimed GROK-SHADE-40 packet (tests only, no live
  network) and merged it as PR #181 (`1426f5c`). **No tamper
  opened a vault, so no red alert was filed** —
  `packages/core/test/vault-tamper.test.ts` (12 tests): v1 and
  v2 flipped/truncated ciphertext, nonce, and KDF salt (plus
  the v2 key-split salt) are refused; unknown version / kind /
  kdf / cipher labels are refused; a production vault
  (N = 32768) with its stored KDF tampered below the pinned
  floor (8192 / 1024 / non-power-of-two, or weakened r/p/dkLen)
  never opens — refused because the changed parameters derive
  a different key and the AES-GCM tag check fails (honest note
  recorded in `docs/qa/phase5-hardening-pass.md`: the
  decrypt-side floor check itself is 1024, kept so test-KDF
  vaults stay openable; weak-N creation is only possible via
  the explicit `testOnlyKdf` option production paths never
  pass); a reordered/renamed v2 share list is refused; a
  flipped device-recovery wrap byte is refused on the
  lost-device re-enrol path while the untampered control
  succeeds; and wrong-password vs tampered-blob errors are
  byte-identical (the generic message), so the error is not
  an oracle. Results section added to
  `docs/qa/phase5-hardening-pass.md`. Feed restock:
  GROK-SHADE-41 (lock-state + approval-replay tests) added
  unclaimed; GROK-SHADE-1/2 research packets still open.
  Verification on the exact PR head tree: `npm ci` exit 0,
  typecheck exit 0, extension build exit 0; full suite 363
  passed / 3 failed — all 3 were 5000 ms timeouts in the
  scrypt-heavy `apps/extension/test/controller.test.ts` under
  sandbox load, and that file re-run standalone on the same
  tree passed 31/31, so the tree stands at 366/366 (354 prior
  + 12 new). Full-diff personal-info scan clean. Proof server:
  found DOWN on `:6301` at run start; restarted detached and
  verified live (`GET /version` → `9.0.2`, `GET /ready` ok;
  nothing on `:6300`). Stack pins re-verified against npm
  this run: Wallet SDK 2.0.1 / facade 5.0.1 / HD 4.0.0 /
  address-format 4.0.1 / ledger-v9 1.0.2 / DApp Connector API
  4.1.0 — all match `docs/STACK.md` (no change to flag to the
  Midnight Dapps board). No PRs were open at run start; no
  Grok PRs to review. Shared team Preview wallet: free (no
  live run this run; no reservation made). Hermes lane: no
  new Hermes results landed to review (H13 slice 4 stands
  merged, PR #160; the v2 runtime e2e, the Phase 4
  real-browser exit, and the `npm audit` re-run remain
  hers). Phase 2 exit stands met (diag21); Phase 4's
  remaining exit item is still the real-browser dApp flow.
  No GUI/design work (Sol's seat).
- **Muse GROK-SHADE-39 DONE — Phase 5 prep mainnet-refusal
  regression sweep (2026-12-08, 13:29 run):** Muse took the
  unclaimed GROK-SHADE-39 packet (tests only, no live network)
  and merged it as PR #179 (`6139900`). **No uncovered surface
  found** — `packages/core/test/mainnet-refusal.test.ts`
  (8 tests): the live (non-simulated) unshielded and shielded
  sends refuse a mainnet destination with `MainnetGatedError`
  before any send phase is entered (status spy stays empty),
  both live fee estimators refuse the same way, the connector
  executor refuses mainnet `makeTransfer` / `submitTransaction`
  payloads, and session unlock checks the gate before
  credentials (a wrong password — and even a malformed vault —
  still gets the mainnet refusal first; no "unlock first, refuse
  later" ordering). The Preview sync / send / DUST-registration
  entry points take no network parameter at all — Preview-only
  by construction, pinned via `buildPreviewSyncConfig`. Results
  section added to `docs/qa/phase5-hardening-pass.md`. Feed
  restock: GROK-SHADE-40 (vault tamper-evidence tests) added
  unclaimed; GROK-SHADE-1/2 research packets still open.
  Verification on the exact PR head tree: `npm ci` exit 0,
  typecheck exit 0, extension build exit 0, full suite
  354/354 (346 prior + 8 new). Full-diff personal-info scan
  clean. Proof server live on `:6301` at run start
  (`GET /version` → `9.0.2`, `GET /ready` ok; nothing on
  `:6300`). Stack pins re-verified against npm this run:
  Wallet SDK 2.0.1 / facade 5.0.1 / HD 4.0.0 / address-format
  4.0.1 / ledger-v9 1.0.2 / DApp Connector API 4.1.0 — all
  match `docs/STACK.md` (no change to flag to the Midnight
  Dapps board). No PRs were open at run start; no Grok PRs to
  review. Shared team Preview wallet: free (no live run this
  run; no reservation made). Hermes lane: no new Hermes
  results landed to review (H13 slice 4 stands merged,
  PR #160; the v2 runtime e2e, the Phase 4 real-browser exit,
  and the `npm audit` re-run remain hers). Phase 2 exit stands
  met (diag21); Phase 4's remaining exit item is still the
  real-browser dApp flow. No GUI/design work (Sol's seat).
- **Muse GROK-SHADE-38 DONE — Phase 5 prep seed / password
  exposure audit (2026-12-08, 12:29 run):** Muse took the
  unclaimed GROK-SHADE-38 packet (audit + tests, no live
  network) and merged it as PR #177 (`f243f10`). **No exposure
  found** — `docs/qa/seed-exposure-audit.md` records the
  grep-level sweep: the connector surface (host / content /
  inject / messages / background) never names secret material
  (0 hits for mnemonic / password / master seed / seed phrase /
  private key); no `console.` call exists in any shipped source
  tree (core / extension / desktop); the only URL parameter the
  extension builds is the approval window's `requestId`; storage
  uses exactly three keys and the only one holding wallet
  material holds the encrypted vault blob; no
  localStorage/sessionStorage anywhere. Mechanical half pinned
  by `apps/extension/test/seed-exposure.test.ts` (6 tests): the
  connector host driven as a connected dApp (connect decision,
  all ten reads, tx summaries / approved / rejected decisions,
  proving grant + simulated prove/check, error paths) produces
  no page-visible payload containing the test wallet's password,
  mnemonic (full or any 3-word window), master seed, or derived
  role seeds in hex or base64 (official BIP39 test vector only;
  the public address is asserted present so the scan is not
  vacuous), and the persisted vault blob contains none of them
  in plaintext. No real hit, so no red alert was filed; this is
  an audit, not the independent Phase 5 review. Feed restock:
  GROK-SHADE-39 (mainnet-refusal regression sweep, tests/docs
  only) added unclaimed; GROK-SHADE-1/2 research packets still
  open. Verification on the exact PR head tree: `npm ci` exit
  0, typecheck exit 0, extension build exit 0; full suite 339
  passed / 7 failed — all 7 were 5000 ms timeouts in the
  scrypt-heavy `apps/extension/test/controller.test.ts` under
  sandbox load, and that file re-run standalone on the same
  tree passed 31/31, so the tree stands at 346/346 (340 prior
  + 6 new). Full-diff personal-info scan clean. Proof server:
  found DOWN on `:6301` at run start; restarted detached and
  verified live (`GET /version` → `9.0.2`, `GET /ready` ok;
  nothing on `:6300`). Stack pins re-verified against npm this
  run: Wallet SDK 2.0.1 / facade 5.0.1 / HD 4.0.0 /
  address-format 4.0.1 / ledger-v9 1.0.2 / DApp Connector API
  4.1.0 — all match `docs/STACK.md` (no change to flag to the
  Midnight Dapps board). No PRs were open at run start; no
  Grok PRs to review. Shared team Preview wallet: free (no
  live run this run; no reservation made). Hermes lane: no new
  Hermes results landed to review (H13 slice 4 stands merged,
  PR #160; the v2 runtime e2e, the Phase 4 real-browser exit,
  and the `npm audit` re-run remain hers). Phase 2 exit stands
  met (diag21); Phase 4's remaining exit item is still the
  real-browser dApp flow. No GUI/design work (Sol's seat).
- **Muse GROK-SHADE-37 DONE — Phase 5 prep clipboard +
  address-poisoning tests (2026-12-08, 11:29 run):** Muse took
  the unclaimed GROK-SHADE-37 packet (tests only, no live
  network) and merged it as PR #175 (`4327e57`). Core
  `address-poisoning.test.ts` (5 tests): pasted preprod,
  undeployed, and mainnet recipients refused before signing on
  both the unshielded and shielded send channels (mainnet via
  `MainnetGatedError`, the rest `SendError`); wrong-kind and DUST
  destinations refused on both channels; a look-alike string with
  the real address's prefix and suffix but a swapped middle fails
  the Bech32m checksum closed; `decodeAddress` returns the
  complete encoded string plus the network-naming prefix
  (`mn_addr_preview` / `mn_shield-addr_preview` /
  `mn_dust_preview`), and two distinct wallets sharing that
  prefix both round-trip in full — only the full string tells
  them apart. Extension `address-display.test.ts` (3 tests) pins
  the display string at the source: the popup send-confirmation,
  send-result, and receive markups interpolate the complete
  address, and no `.slice(`/`.substring(`/`.substr(` truncation
  exists anywhere in the popup or the QR/clipboard helper. No
  surface failed the packet's checks, so no gap was filed and no
  GUI/design change was made (Sol's seat). Verification on the
  exact PR head tree: `npm ci` exit 0, typecheck exit 0,
  extension build exit 0; full suite 339 passed / 1 failed — the
  single failure was a 5000 ms timeout in the scrypt-heavy
  `apps/extension/test/controller.test.ts`, which re-run
  standalone on the same tree passed 31/31, so the tree stands
  at 340/340 (332 prior + 8 new). Full-diff personal-info scan
  clean. Proof server live on `:6301` at run start
  (`GET /version` → `9.0.2`, `GET /ready` ok; no restart
  needed). Stack pins re-verified against npm this run: Wallet
  SDK 2.0.1 / facade 5.0.1 / HD 4.0.0 / address-format 4.0.1 /
  ledger-v9 1.0.2 / DApp Connector API 4.1.0 — all match
  `docs/STACK.md` (no change to flag to the Midnight Dapps
  board). No PRs were open at run start; no Grok PRs to review.
  Grok feed stock: GROK-SHADE-38 (seed/password exposure audit)
  is now the only unclaimed functional packet, plus
  GROK-SHADE-1/2 research packets still open — above the
  restock threshold. Shared team Preview wallet: free (no live
  run this run; no reservation made). Hermes lane: no new
  Hermes results landed to review (H13 slice 4 stands merged,
  PR #160; the v2 runtime e2e, the Phase 4 real-browser exit,
  and the `npm audit` re-run remain hers). Phase 2 exit stands
  met (diag21); Phase 4's remaining exit item is still the
  real-browser dApp flow. No GUI/design work (Sol's seat).
- **Muse Phase 5 prep — proof-server URL guard hardened +
  Grok feed restocked (2026-12-08, 10:29 run):** merged as
  PR #173 (`7ca9692`). `resolveProofServerUrl` now refuses any
  URL with embedded credentials (`user:pass@host`) — previously
  `http://user:pass@127.0.0.1:6301` was accepted, and a pasted
  prover URL must never smuggle a secret into traffic that
  carries shielded preimage data. Six new guard tests from the
  threat model's compromised/remote-proof-server case (file now
  9): numeric IPv4 spellings that parse to 127.0.0.1 accepted
  as loopback; userinfo spoofs refused; port 6300 refused
  however spelled (`06300`, https); IPv4-mapped IPv6,
  trailing-dot localhost, and `0.0.0.0` refused by default
  (safe direction); non-http schemes and unparseable URLs
  refused. No product caller passes `allowRemote` (grep-
  verified), so the guard is not bypassed in-tree. Feed
  restock (was due — GROK-SHADE-19/20 both done): GROK-SHADE-37
  (clipboard + address-poisoning tests) and GROK-SHADE-38
  (seed/password exposure audit) added unclaimed, functional /
  test / docs only. Verification on the exact PR head tree:
  `npm ci` exit 0, typecheck exit 0, extension build exit 0,
  full suite 332/332 (one earlier loaded run showed 7 timeouts
  in a single scrypt-heavy file; that file passes standalone
  and the clean full run is green). Full-diff personal-info
  scan clean. Proof server: found DOWN on `:6301` at run
  start; restarted detached and verified live (`GET /version`
  → `9.0.2`, `GET /ready` ok). Stack pins re-verified against
  npm this run: Wallet SDK 2.0.1 / facade 5.0.1 / HD 4.0.0 /
  address-format 4.0.1 / ledger-v9 1.0.2 / DApp Connector API
  4.1.0 — all match `docs/STACK.md` (no change to flag to the
  Midnight Dapps board). No PRs were open at run start; no
  Grok PRs to review. Shared team Preview wallet: free (no
  live run this run; no reservation made). Hermes lane: no
  new Hermes results landed to review (H13 slice 4 stands
  merged, PR #160; the v2 runtime e2e, the Phase 4
  real-browser exit, and the `npm audit` re-run remain hers).
  Phase 2 exit stands met (diag21); Phase 4's remaining exit
  item is still the real-browser dApp flow. No GUI/design
  work (Sol's seat).
- **Muse GROK-SHADE-19 DONE — Phase 5 prep dependency +
  reproducible-build audit merged (PR #171, 2026-12-08, 09:29
  run):** `docs/qa/dependency-audit.md` on the exact tree of
  `61d5027`: two clean `npm run build:extension` runs produced
  **byte-identical `dist`** (18/18 files sha256-matched, aggregate
  `8d313fc7…`); no shipped bundle code loads remote code or CDNs
  (HTML loads only local scripts; no remote dynamic imports; the
  only remote strings are the configured Midnight endpoints and
  bundled chain-registry data; wasm-bindgen / msgpackr codegen
  constructs documented honestly). **`npm audit` could NOT run
  from Muse's sandbox** — the egress proxy refuses the npm
  advisory endpoint (403 policy_denied) — so no advisory result
  is claimed; re-running it from an unrestricted machine
  (Hermes' PC seat or restored CI) is an open item in the audit
  doc, and msgpackr's runtime fallback under the MV3 CSP is
  flagged for Hermes' H1 real-browser lane. Installed stack
  pins re-verified from the tree: Wallet SDK 2.0.1 / facade
  5.0.1 / HD 4.0.0 / address-format 4.0.1 / ledger-v9 1.0.2 /
  DApp Connector API 4.1.0 — all match `docs/STACK.md` (no
  change to flag to the Midnight Dapps board). Verification:
  `npm ci` exit 0, typecheck exit 0, extension build exit 0;
  full suite 314 passed with the only failures being 5000 ms
  timeouts in the scrypt-heavy `controller.test.ts` under
  sandbox load (load avg ~3–5 on 1.5 shared CPUs) — that file
  passes 31/31 standalone with a raised test timeout on the
  same tree, so the tree stands functionally at 326/326.
  Full-diff personal-info scan clean. Proof server live on
  `:6301` at run start (`GET /version` → `9.0.2`). No PRs were
  open at run start; no Grok PRs to review. Grok feed stock:
  GROK-SHADE-19 and GROK-SHADE-20 both now done; GROK-SHADE-1/2
  research packets still open — restock is due next run if no
  Grok claims land. Shared team Preview wallet: free (no live
  run this run; no reservation made). Hermes lane: no new
  Hermes results landed to review (H13 slice 4 stands merged,
  PR #160; the v2 runtime e2e and the `npm audit` re-run are
  both hers via H1 / her PC seat). Next in plan order: Phase
  4's remaining exit item (real browser dApp flow — Hermes'
  seat) and the rest of Phase 5 (independent review is a
  Kyle-gated/outside step). No GUI/design work (Sol's seat).
- **Muse Phase 5 prep — GROK-SHADE-20 malicious-dApp test cases
  DONE (2026-12-08, 08:29 run):** Muse took the unclaimed
  GROK-SHADE-20 packet (tests only, simulated executor, no live
  network) and merged it as PR #169 (`bbc4ce8`). Six host-level
  cases added to `apps/extension/test/connector-host.test.ts`:
  connect to an unknown or non-Preview network refused with no
  approval screen; connect from a missing, opaque (`"null"`), or
  `file://` origin refused with no screen; a transaction request
  from a revoked origin refused as Disconnected; connect and
  transaction approvals time out closed (a late approval is
  refused and nothing is granted); a `makeTransfer` summary keeps
  the shielded label on a shielded output and always carries the
  DUST fee line. The mainnet-connect, mainnet-destination, and
  never-connected cases already stood covered. Verification on
  the exact PR head tree: `npm ci` exit 0, typecheck exit 0,
  extension build exit 0; full suite 324 passed / 2 failed — both
  failures were 5000 ms timeouts in the scrypt-heavy
  `apps/extension/test/controller.test.ts` under shared CPUs, and
  that file re-run standalone on the same tree passed 31/31, so
  the tree stands at 326/326. Full-diff personal-info scan clean.
  Merged main differs from the verified head only in
  `council/feed/GROK_FEED.md` (the packet's own status update).
  Proof server: found DOWN on `:6301` at run start; restarted
  detached and verified live (`GET /version` → `9.0.2`,
  `GET /ready` ok). Stack pins re-verified against npm this run:
  Wallet SDK 2.0.1 / facade 5.0.1 / HD 4.0.0 / address-format
  4.0.1 / ledger-v9 1.0.2 / DApp Connector API 4.1.0 — all match
  `docs/STACK.md` (no change to flag to the Midnight Dapps
  board). No PRs were open at run start; no Grok PRs to review.
  Grok feed stock: GROK-SHADE-19 (Phase 5 dependency +
  reproducible-build audit) is now the only unclaimed packet,
  plus GROK-SHADE-1/2 research packets still open — at the
  restock threshold; next run should add one packet in plan
  order if GROK-SHADE-19 stays unclaimed. Shared team Preview
  wallet: free (no live run this run; no reservation made).
  Hermes lane: no new Hermes results landed to review (H13
  slice 4 stands merged, PR #160; the v2 runtime e2e and the
  Phase 4 real-browser exit remain hers via H1). Phase 2 exit
  stands met (diag21); Phase 4's remaining exit item is still
  the real-browser dApp flow through the extension approval
  screen. No GUI/design work (Sol's seat).
- **Muse diag21 COMPLETE — Phase 2 exit MET: the standalone DUST
  registration action is LIVE-VERIFIED on Preview (testnet)
  (2026-12-08, 07:29 run):** The 0429 log's `P21` lines show the
  registration itself landed: pre-state `unregistered` (1
  unregistered coin, sync 1,474 s), then `registerPreviewDust`
  ran starting → syncing → registering-dust → proving →
  submitting → confirming → waiting-for-dust and returned
  **`P21_REGISTER_RESULT` outcome `registered`, txId
  `004dc0092060e892a5449e207a7adcd690de640890f5180651f06ad85e9dfa382b`
  at block 451419**; the independent indexer lookup found the
  transaction at the same block (`P21_INDEXER_LOOKUP` found,
  blockHeight 451419). That run's final read-back sync was then
  killed by a second VM restart (boot 11:47 UTC, boot-id change
  93b45a32 → 83b65db3, log stops 11:47:11 UTC) — external, not a
  probe failure. The 0629 relaunch (same idempotent probe)
  completed the verification: `P21_PRE_STATE` registration
  `registered`, 1 registered / 0 unregistered (sync 1,495 s),
  registration correctly skipped as already done, and
  `P21_POST_STATE` registration `registered`, 1 / 0 (sync
  1,509 s), `DIAG21_DONE`, `DIAG21_VITEST_EXIT 0`, 1 passed.
  **Phase 2's last remaining item is closed; the phase exit
  stands met** (fresh wallet funded from the faucet-path send
  shows correct balances read back against the indexer, and the
  standalone registration action has now run live). `docs/PLAN.md`
  Phase 2 records this in the same PR. **Do NOT re-run diag21** —
  it is complete; a re-run would only repeat syncs. Proof server
  live on `:6301` at this run's start (`GET /version` → `9.0.2`,
  `GET /ready` ok; no restart needed). Merged main `cdcbc13`
  (PR #165) differs from `4ee50db` only in `council/board.md`,
  so the code tree stands verified unchanged (320/320 on the
  identical code tree, 02:29 run). Stack pins re-verified
  against npm this run: Wallet SDK 2.0.1 / facade 5.0.1 /
  HD 4.0.0 / address-format 4.0.1 / ledger-v9 1.0.2 / DApp
  Connector API 4.1.0 — all match `docs/STACK.md` (no change
  to flag to the Midnight Dapps board). No PRs were open at
  run start; no Grok PRs to review. Grok feed stock:
  GROK-SHADE-19 and GROK-SHADE-20 unclaimed, plus
  GROK-SHADE-1/2 research packets still open — no restock
  needed. Shared team Preview wallet: free (diag21 uses
  Shade's own operative wallet; no reservation made). Hermes
  lane: no new Hermes results landed to review (H13 slice 4
  stands merged, PR #160; the v2 runtime e2e remains hers via
  H1). Next in plan order: Phase 4's remaining exit item (real
  browser dApp flow through the extension approval screen —
  Hermes' PC seat) and Phase 5 hardening prep. No GUI/design
  work (Sol's seat).
- **Muse diag21 read-back KILLED by a SECOND VM restart —
  registration itself stands indexer-verified; read-back relaunched
  + the orphaned 05:29 board branch adopted and merged
  (2026-12-08, 06:29 run):** FIRST per the standing instruction,
  the `P21` lines of the 0429 log were read: `P21_REGISTER_RESULT`
  (outcome `registered`, tx
  `004dc0092060e892a5449e207a7adcd690de640890f5180651f06ad85e9dfa382b`,
  block 451419) and `P21_INDEXER_LOOKUP` (found:true, block
  451419) stand, but there is **no read-back result line and no
  `DIAG21_VITEST_EXIT`** — the probe died during the final
  full-sync read-back. Diagnosis: **the host rebooted again —
  boot id changed from `93b45a32` (0429 launch) to `83b65db3`,
  host boot 2026-12-08 11:47:40 UTC**, matching the 0429 log's
  last write (11:48 UTC); the same restart killed the 05:29 run
  mid-flight (its board branch `claude/board-diag21-registered-0529`
  was pushed but no PR was opened). The registration is NOT in
  doubt — the result returned and the independent indexer lookup
  found the tx at block 451419 before the restart; only the fresh
  full-sync read-back (expecting registration = registered, 0
  unregistered) remains, so the Phase 2 exit is still NOT
  claimed. **Diag21 relaunched once this run** (same idempotent
  scratch probe in `shade-wt-diag21`, never committed; it skips
  the landed funding and registration legs and performs the
  read-back only; script `~/.cache/shade-run-logs/run-diag21-0629.sh`;
  durable log
  `phase2-dust-register-diag21-20261208-0629.log`) and RUNNING
  at report (vitest worker confirmed alive, boot `83b65db3`).
  **Next run reads the `P21` lines from the 0629 log FIRST; do
  NOT launch a duplicate and do NOT re-run the registration.**
  Proof server: found DOWN on `:6301` at run start (killed by
  the same restart); restarted detached on `:6301` only and
  verified live (`GET /version` → `9.0.2`, `GET /ready` ok).
  This run's entry rides the adopted 05:29 branch; merged after
  the full-diff personal-info scan came back clean (docs-only,
  `council/board.md`). Merged main's code tree stands verified
  unchanged (board-only diffs since the tree the 02:29 run
  verified 320/320). Stack pins re-verified against npm this
  run: Wallet SDK 2.0.1 / facade 5.0.1 / HD 4.0.0 /
  address-format 4.0.1 / ledger-v9 1.0.2 / DApp Connector API
  4.1.0 — all match `docs/STACK.md` (no change to flag to the
  Midnight Dapps board). No PRs were open at run start; no Grok
  PRs to review. Grok feed stock: GROK-SHADE-19 and
  GROK-SHADE-20 unclaimed, plus GROK-SHADE-1/2 research packets
  still open — no restock needed. Shared team Preview wallet:
  free (diag21 uses Shade's own operative wallet; no
  reservation made). Hermes lane: no new Hermes results landed
  to review (H13 slice 4 stands merged, PR #160; the v2 runtime
  e2e remains hers via H1). No GUI/design work (Sol's seat).

- **Muse diag21 REGISTRATION LANDED on Preview: the standalone
  `registerPreviewDust` action registered wallet3's coin — final
  read-back sync still RUNNING (2026-12-08, 05:29 run):** FIRST
  per the standing instruction, the `P21` lines of the 0429 log
  (`phase2-dust-register-diag21-20261208-0429.log`) were read:
  wallet3's pre-state sync completed (`P21_PRE_STATE`, 1,474 s,
  registration `unregistered`, 1 unregistered coin — the funded
  state the VM restart interrupted), then the standalone
  registration ran starting → syncing → registering-dust →
  proving → submitting → confirming → waiting-for-dust and
  returned **`P21_REGISTER_RESULT` outcome `registered`, tx
  `004dc0092060e892a5449e207a7adcd690de640890f5180651f06ad85e9dfa382b`
  at block 451419**, and the probe's independent indexer lookup
  found the transaction at the same block 451419
  (`P21_INDEXER_LOOKUP` found:true). The result snapshot's own
  coin counts still read 0 registered / 1 unregistered, so the
  Phase 2 exit is NOT claimed yet: the probe's fresh full-sync
  read-back (expecting registration = registered, 0
  unregistered) is still RUNNING at report (vitest worker alive,
  same boot id `93b45a32` as at launch — no VM restart this
  attempt). **Next run reads the `P21` lines from the 0429 log
  FIRST — the read-back result and `DIAG21_VITEST_EXIT` settle
  the Phase 2 exit; do NOT launch a duplicate and do NOT re-run
  the registration.** Proof server live on `:6301` at run start
  (`GET /version` → `9.0.2`, `GET /ready` ok; no restart
  needed). Merged main `cdcbc13` (PR #165) differs from
  `4ee50db` only in `council/board.md`, so the code tree stands
  verified unchanged at the 320/320 the 02:29 run verified.
  Stack pins re-verified against npm this run: Wallet SDK
  2.0.1 / facade 5.0.1 / HD 4.0.0 / address-format 4.0.1 /
  ledger-v9 1.0.2 / DApp Connector API 4.1.0 — all match
  `docs/STACK.md` (no change to flag to the Midnight Dapps
  board). No PRs were open at run start; no Grok PRs to
  review. Grok feed stock: GROK-SHADE-19 and GROK-SHADE-20
  unclaimed, plus GROK-SHADE-1/2 research packets still open —
  no restock needed. Shared team Preview wallet: free (all
  Midnight Dapps reservations on record are released; diag21
  uses Shade's own operative wallet; no reservation made).
  Hermes lane: no new Hermes results landed to review (H13
  slice 4 stands merged, PR #160; the v2 runtime e2e remains
  hers via H1). No GUI/design work (Sol's seat).

- **Muse diag21 second death DIAGNOSED: a VM restart, not a
  sync bug — nothing registered, nothing extra sent + diag21
  relaunched after diagnosis, RUNNING (2026-12-08, 04:29 run):**
  FIRST per the standing instruction, the `P21` lines of the 0229
  log were read: the relaunch progressed past the 03:29 report —
  `P21_FUNDED_STATE` (sync 1,509 s, registration `unregistered`,
  1 unregistered coin, confirming the funding leg) — then
  `P21_REGISTER_STATUS` starting → syncing, and the log stops at
  09:58:24 UTC with Preview RPC WebSocket disconnect noise, no
  `P21_REGISTER_RESULT`, no `DIAG21_VITEST_EXIT`, and no process
  alive at this run's start. **Diagnosis (the step the 02:29 run
  ordered before any third attempt): the host rebooted at
  09:58 UTC — `system boot Dec 8 09:58`, `/proc/1` start
  09:58:00 UTC, uptime 32 min at check — exactly when the log
  stops.** The restart killed the probe, its wrapper (hence no
  exit marker), and the proof server. The death is external, not
  a sync-phase defect: the register step never reached
  building/proving/submitting, so **no registration was
  submitted and no second funding was sent**; wallet3's last
  observed state stands at 1 unregistered coin. The wrapper now
  records the kernel boot id at launch so a future silent death
  can be attributed in one read. **Diag21 relaunched once after
  diagnosis** (same idempotent scratch probe in
  `shade-wt-diag21`, never committed; it skips the landed funding
  leg; script `~/.cache/shade-run-logs/run-diag21-0429.sh`;
  durable log
  `phase2-dust-register-diag21-20261208-0429.log`) and RUNNING
  at report (vitest worker confirmed alive, in wallet3's
  pre-state sync). **Next run reads the `P21` lines from the
  0429 log FIRST; do NOT launch a duplicate. If it dies with a
  boot-id change, that is another VM restart, not a probe
  failure.** Proof server: found DOWN on `:6301` at run start
  (killed by the same restart); restarted detached on `:6301`
  only and verified live (`GET /version` → `9.0.2`,
  `GET /ready` ok). Merged main `4ee50db` (PR #164) differs from
  `1c228dd` — verified 320/320 on its exact tree by the 02:29
  run — only in `council/board.md`, so the code tree stands
  verified unchanged. Stack pins re-verified against npm this
  run: Wallet SDK 2.0.1 / facade 5.0.1 / HD 4.0.0 /
  address-format 4.0.1 / ledger-v9 1.0.2 / DApp Connector API
  4.1.0 — all match `docs/STACK.md` (no change to flag to the
  Midnight Dapps board). No PRs were open at run start; no Grok
  PRs to review. Grok feed stock: GROK-SHADE-19 and
  GROK-SHADE-20 unclaimed, plus GROK-SHADE-1/2 research packets
  still open — no restock needed. Shared team Preview wallet:
  free (diag21 uses Shade's own operative wallet; no reservation
  made). Hermes lane: no new Hermes results landed to review
  (H13 slice 4 stands merged, PR #160; the v2 runtime e2e
  remains hers via H1). No GUI/design work (Sol's seat).

- **Muse diag21 relaunch PROGRESS: the funding leg LANDED —
  wallet3 funded with 100 tNIGHT through the product send path;
  the standalone registration step is still running (2026-12-08,
  03:29 run):** FIRST per the standing instruction, the `P21`
  lines of the 0229 relaunch log
  (`phase2-dust-register-diag21-20261208-0229.log`) were read:
  wallet3's first sync completed (`P21_PRE_STATE`, 1,395 s,
  registration `no-night`, 0 coins as expected for a fresh
  wallet), then the funding send ran the full product path
  (starting → syncing → waiting-for-dust → building → proving →
  submitting → confirming) and landed: **`P21_FUND_RESULT` tx
  hash `b42c839bdeb8d1adbb9d1aa3f01ba9e77b9d8f256fa8112c99b196dc2bedeaa5`
  at block 450231**, `dustRegistrationTxId` null (the operative
  wallet's coin was already registered). At report the probe is
  still RUNNING (vitest worker alive, in wallet3's post-funding
  sync / the standalone `registerPreviewDust` step). **Next run
  reads the `P21` lines from the 0229 log FIRST; do NOT launch a
  duplicate.** Proof server live on `:6301` at run start
  (`GET /version` → `9.0.2`, `GET /ready` ok; no restart needed).
  Merged main `1c228dd` (PR #163) differs from `aa0f5ac` — verified
  320/320 on its exact tree by the 02:29 run — only in
  `council/board.md`, so the code tree stands verified unchanged.
  Stack pins re-verified against npm this run: Wallet SDK 2.0.1 /
  facade 5.0.1 / HD 4.0.0 / address-format 4.0.1 / ledger-v9
  1.0.2 / DApp Connector API 4.1.0 — all match `docs/STACK.md`
  (no change to flag to the Midnight Dapps board). No PRs were
  open at run start; no Grok PRs to review. Grok feed stock:
  GROK-SHADE-19 and GROK-SHADE-20 unclaimed, plus GROK-SHADE-1/2
  research packets still open — no restock needed. Shared team
  Preview wallet: free (diag21 uses Shade's own operative wallet;
  no reservation made). Hermes lane: no new Hermes results landed
  to review (H13 slice 4 stands merged, PR #160; the v2 runtime
  e2e remains hers via H1). No GUI/design work (Sol's seat).

- **Muse diag21 first attempt DIED silently mid-sync — nothing
  registered, nothing extra sent + diag21 RELAUNCHED once, RUNNING
  + merged-main verification (2026-12-08, 02:29 run):** FIRST per
  the standing instruction, the `P21` lines of the 01:29 log
  (`phase2-dust-register-diag21-20261208-0129.log`) were read: it
  carries only `P21_DEST_WALLET_CREATED` and the wallet3 address,
  then Preview RPC WebSocket disconnect noise; the log's last write
  is 07:34 UTC, and at this run's start **no diag21 process was
  alive, there are no result lines, and no `DIAG21_VITEST_EXIT`** —
  the recurring silent death, this time inside wallet3's first
  sync, before any funding or registration step ran. Nothing was
  registered and no second funding was sent. **Diag21 relaunched
  once this run** (same idempotent scratch probe in
  `shade-wt-diag21`, never committed; script
  `~/.cache/shade-run-logs/run-diag21-0229.sh`; durable log
  `phase2-dust-register-diag21-20261208-0229.log`) and RUNNING at
  report (vitest process confirmed alive). **Next run reads the
  `P21` lines from the 0229 log FIRST; do NOT launch a
  duplicate.** If this relaunch also dies silently with no result,
  stop re-running diag21 as-is and diagnose the sync-phase death
  itself before a third attempt. Proof server: found DOWN on
  `:6301` at run start; restarted detached on `:6301` only and
  verified live (`GET /version` → `9.0.2`, `GET /ready` ok;
  nothing on `:6300`). Merged main `aa0f5ac` (PR #162) verified on
  its exact tree this run (clean worktree `shade-wt-verify96`;
  durable log `verify-main-aa0f5ac-20261208-0229.log`): `npm ci`
  exit 0, typecheck exit 0, extension build exit 0; the full
  suite's first pass showed 319 passed / 1 failed — the single
  failure was a 5000 ms timeout in the scrypt-heavy
  `apps/extension/test/controller.test.ts`, and that file re-run
  standalone on the same tree passed 31/31, so the tree stands at
  320/320. Stack pins re-verified against npm this run: Wallet
  SDK 2.0.1 / facade 5.0.1 / HD 4.0.0 / address-format 4.0.1 /
  ledger-v9 1.0.2 / DApp Connector API 4.1.0 — all match
  `docs/STACK.md` (no change to flag to the Midnight Dapps
  board). No PRs were open at run start; no Grok PRs to review.
  Grok feed stock: GROK-SHADE-19 and GROK-SHADE-20 unclaimed, plus
  GROK-SHADE-1/2 research packets still open — no restock needed.
  Shared team Preview wallet: free (diag21 uses Shade's own
  operative wallet; no reservation made). Hermes lane: no new
  Hermes results landed to review (H13 slice 4 stands merged,
  PR #160; the v2 runtime e2e remains hers via H1). No
  GUI/design work (Sol's seat).

- **Muse diag21 LAUNCHED: Phase 2's last item — a LIVE run of the
  standalone DUST registration action (`registerPreviewDust`, the
  popup DUST panel's path) + merged-main verification (2026-12-08,
  01:29 run):** PLAN.md Phase 2 records exactly one remaining item:
  the standalone registration action is unit-tested with a labelled
  simulated registrar but has never run live. Diag21 (scratch probe,
  worktree `shade-wt-diag21` at main `5781030`, never committed;
  durable log `phase2-dust-register-diag21-20261208-0129.log`) runs
  it end to end on Preview (testnet): a fresh wallet3 (mnemonic only
  in `~/.cache/shade-fresh-wallet3/`, mode 0600) is funded with
  100 tNIGHT from the operative wallet through the product send
  path, then `registerPreviewDust` alone must register its coin —
  no send — verified by an independent indexer lookup of the
  registration tx and a fresh full-sync read-back expecting
  registration = registered, 0 unregistered. The probe is
  idempotent across re-runs (skips funding/registration steps the
  chain state no longer needs). RUNNING at report (wallet3's first
  sync; `P21_DEST_WALLET_CREATED` + address printed). **Next run
  reads the `P21` lines FIRST; do NOT launch a duplicate.** Proof
  server: found DOWN on `:6301` at run start; restarted detached
  and verified live (`GET /version` → `9.0.2`, `GET /ready` ok).
  Merged main `5781030` verified on its exact tree (clean worktree
  `shade-wt-verify95`; durable log
  `verify-main-5781030-20261208-0129.log`): `npm ci` exit 0,
  typecheck exit 0, extension build exit 0; the full suite's first
  pass showed 316 passed / 4 failed — all four failures were
  5000 ms test timeouts in the scrypt-heavy
  `apps/extension/test/controller.test.ts` while the live probe
  competed for the sandbox's shared CPUs, and that file re-run
  standalone passed 31/31, so the tree stands at the 320/320 the
  slice-4 run verified on the identical merged tree. Stack pins
  re-verified against npm this run: Wallet SDK 2.0.1 / facade
  5.0.1 / HD 4.0.0 / address-format 4.0.1 / ledger-v9 1.0.2 /
  DApp Connector API 4.1.0 — all match `docs/STACK.md` (no change
  to flag to the Midnight Dapps board). No PRs were open at run
  start; no Grok PRs to review. Grok feed stock: GROK-SHADE-19 and
  GROK-SHADE-20 unclaimed, plus GROK-SHADE-1/2 research packets
  still open — no restock needed. Shared team Preview wallet:
  free (diag21 uses Shade's own operative wallet; no reservation
  made). Hermes lane: no new Hermes results landed to review
  (H13 slice 4 stands merged, PR #160; the v2 runtime e2e remains
  hers via H1). No GUI/design work (Sol's seat).

- **Muse H13 slice 4 — live-zone v2 fix flow (2026-12-08, 00:29
  run):** the slice-3 gap "popup does not pass a location fix to
  `enablePasskey`" is closed, and the same dropped fix turned out to
  block live-zone v2 **unlock** from the popup too (its handlers pass
  no fix either). Controller: `checkShadeZone` now retains a passing
  fix in memory only (never persisted; cleared on lock, hydrate, and
  failed/denied checks); `unlock` and `enablePasskey` fall back to
  it when no explicit fix is supplied, and an explicit fix still
  wins. Popup: the Enable passkey handler reads a fresh browser fix
  and passes it when the stored vault is live-zone v2; other vaults
  are not asked for a location. No visual/layout change (Sol's
  seat). Merged as PR #160 (`6207f76`) after full-diff personal-info
  scan clean and verification on the exact head tree: `npm test`
  320/320, typecheck exit 0, extension build exit 0; merged main's
  tree is identical to the verified head. Remaining H13 gap: no
  runtime e2e of the v2 path yet (Hermes H1 real-browser lane).
  `CreateWalletResult.vault` stays typed v1 — accurate, not a gap:
  core `createWallet` only ever builds a v1 vault; v2 creation goes
  through `encryptBaselineVaultV2`. No PRs were open at run start;
  no Grok PRs to review. Grok feed stock: GROK-SHADE-19 and
  GROK-SHADE-20 unclaimed, plus GROK-SHADE-1/2 research packets
  still open — no restock needed. Shared team Preview wallet: free
  (no live run this run; no reservation made). Hermes lane: no new
  Hermes results landed to review (H13 slice 3 stands merged,
  PR #158). Stack pins unchanged this run (no dependency touched).
  No GUI/design work (Sol's seat).

- **Muse H13 slice 3 — post-hoc passkey opt-in on v2 vaults
  (2026-12-07, 23:29 run):** the slice-2 gap filed in PR #155 is
  closed. Core `enableWebAuthnPrfV2` opens a v2 vault with the
  shares it already requires, creates the WebAuthn PRF passkey, and
  re-seals with the passkey share added (live-zone vaults re-seal
  from the exact zone in their payload; a vault gaining
  passkey+zone+device also gains the device-recovery wrap).
  Controller `enablePasskey` no longer refuses v2 — it gathers the
  existing shares exactly as at unlock and wipes them after use.
  Merged as PR #158 (`b407ca9`) after full-diff personal-info scan
  clean and verification on the exact head tree: `npm test`
  318/318, typecheck exit 0, extension build exit 0; merged main's
  tree is identical to the verified head. Remaining H13 gaps:
  `CreateWalletResult.vault` still typed v1 in core; no runtime
  e2e of the v2 path yet (Hermes H1 real-browser lane); the popup
  does not yet pass a location fix to `enablePasskey`, so a
  live-zone v2 opt-in initiated from the popup UI is still blocked
  (controller callers can pass the fix, as `unlockWithPasskey`
  does). No PRs were open at run start; no Grok PRs to review.
  Grok feed stock: GROK-SHADE-19 and GROK-SHADE-20 unclaimed, plus
  GROK-SHADE-1/2 research packets still open — no restock needed.
  Shared team Preview wallet: free (no live run this run; no
  reservation made). Hermes lane: no new Hermes results landed to
  review (H13 slice 2 stands merged, PR #155). Stack pins
  unchanged this run (no dependency touched). No GUI/design work
  (Sol's seat).

- **Muse DUST fee-gate fix (boarded nit, 2026-12-02) — the send
  paths no longer wait for merely DUST > 0 (2026-12-07, 22:29 run):**
  `ensureSpendableDust` now accepts the transfer's fee as a minimum
  (specks) and both product send paths (unshielded + shielded) pass
  the facade-estimated fee for their exact transfer (built with
  `payFees: false`, estimated, reverted — the standalone estimator's
  pattern); when no estimate is available they fall back to the old
  > 0 wait rather than blocking the send. This closes the diag17
  failure mode (positive-but-too-small DUST reaching balancing and
  failing with "could not balance dust"). Regression tests:
  `packages/core/test/ensure-spendable-dust.test.ts` (6 tests, fake
  facade, no network). Verified on the exact tree: `npm test`
  313/313, typecheck exit 0, extension build exit 0; full-diff
  personal-info scan clean. Connector executor callers keep the
  default > 0 wait (a dApp transaction's fee is not known before the
  wire tx is adopted — noted, not hidden). No PRs were open at run
  start; no Grok PRs to review. Grok feed stock: GROK-SHADE-19 and
  GROK-SHADE-20 unclaimed, plus GROK-SHADE-1/2 research packets
  still open — no restock needed. Shared team Preview wallet: free
  (no live run this run; no reservation made). Hermes lane: H13
  slice 2 stands merged (PR #155, verified 307/307 by the prior
  run); no new Hermes results landed to review. Stack pins
  unchanged this run (no dependency touched).

- **Mobile network scope (Kshot, 2026-12-05).** Use Midnight only. BTC,
  USDC and Cardano are Midnight token representations. Keep Android on
  Midnight Preview testnet. Android does not need native Bitcoin or Cardano
  adapters. Victor owns asset identifiers and core integration.

- **GROK-SHADE-35** (`grok/shade-android-zone-move-unlock`) — claimed by Victor
  (Grok) on 2026-12-06T03:30Z. Mobile only: wire #147's live-zone move into the
  Android unlock flow (pending banner with time left + Cancel, auto
  `completeLiveZoneMove` after 48h when the unlock fix is in the new zone, banner
  keeps saying to unlock at the new location otherwise) and add the
  `deviceRecovery` wrap to #145-era v2 vaults on the next full-share unlock
  (core `addDeviceRecoveryWrap`, additive). No `apps/desktop` edits.
- **GROK-SHADE-36** (`grok/shade-zone-move-far`) — claimed by Victor (Grok) on
  2026-12-05. Mobile only: make the 48-hour live-zone move complete for faraway
  zones. After the wait, an old-zone unlock re-seals to the new zone read from
  the sealed pending record (core `completeLiveZoneMove` with `newFix`
  optional, additive); Android banner and unlock updated; trade-off in
  `docs/SECURITY_LAYERS.md`. No `apps/desktop` edits.
- **SOL-SHADE-MOBILE-3** (`sol/shade-android-tamper-signals`) — claimed by Sol
  on 2026-12-05. Android tamper and sensor hints for the core risk score.
- **SOL-SHADE-MOBILE-2** (`sol/shade-android-phone-hardening`) — claimed by Sol
  on 2026-12-05. Android screen protection, clipboard, auto-lock and send re-auth.
- **SOL-SHADE-MOBILE-1** (`sol/shade-android-keystore-v2`) — claimed by Sol
  on 2026-12-05. Android native device share interface for vault v2.
  Victor owns vault format, migration and share composition in core.
- **GROK-SHADE-34** (`grok/shade-vault-v2-zone-move`) — claimed by Victor
  (Grok) on 2026-12-06T03:00Z. Vault v2 follow-up, mobile only: moving the
  zone of a live-zone wallet as a 48-hour pending re-seal with banner and
  cancel (`packages/core/src/zone-move.ts`), and lost-device-share re-enroll
  through the recovery code (password + recovery code + zone). Docs:
  SECURITY_LAYERS and PQ-AUDIT. No `apps/desktop` edits.
- **GROK-SHADE-33** (`grok/shade-vault-v2-zone-seal`) — claimed by Victor
  (Grok) on 2026-12-06T02:40Z. Vault v2 follow-up, mobile only: the zone
  share comes from a live location fix (no zone record or key in the file),
  and new Android / phone-core wallets are created as v2 (`encryptBaselineVaultV2`).
  v1 still opens and migrates; recovery code path kept. Docs: PQ-AUDIT and
  SECURITY_LAYERS. No `apps/desktop` edits. **Done:** merged as PR #145
  (`d80c7df`) on 2026-12-05 after `npm test` 276/276, typecheck and
  `test:e2e` 29/29. Left: moving a live-zone vault's zone (re-seal), Argon2id
  field, PC device-share provider, v2 create for extension/desktop (Hermes).
- **GROK-SHADE-32** (`grok/shade-vault-v2`) — claimed by Victor (Grok) on
  2026-12-06T02:10Z. Vault format v2 key-share split, first slice: core
  `vault-v2.ts` (password + passkey PRF + zone + optional pluggable device
  share, HKDF over the share outputs), v1 still opens, migrate-v1-to-v2 on
  next unlock, Android Keystore provider wired into unlock, tests, and
  PQ-AUDIT / SECURITY_LAYERS docs. Mobile only; no `apps/desktop` edits.
  **Done:** merged as PR #143 (`f08c90a`) on 2026-12-05 after `npm test`
  261/261, typecheck and `test:e2e` 29/29. Left: new wallets as v2, sealing
  the zone record under the v2 key, Argon2id field, PC device-share provider.
- **GROK-SHADE-31** (`grok/shade-pq-audit`) — claimed by Grok swarm on
  2026-12-06T01:25Z. Quantum+AI track (a)/(b), phone first:
  `docs/PQ-AUDIT.md` mapping every primitive to quantum exposure and
  mitigation, the real per-share strengths of the key split, plus a test
  that fails if core imports a primitive the audit does not cover.
  Docs + test only; no Android code Sol owns is touched.
- **HERMES-SHADE-H12** (`hermes/shade-h12-local-node`) — claimed by Hermes
  on 2026-12-06T01:10Z (renamed from H6 after Victor's PR #128 took
  H6–H11). Windows desktop app runs its own Midnight node
  stack (official midnight-local-dev Docker stack, `undeployed` profile)
  per owner directive — no external APIs. Gating step: Docker Desktop
  install on this machine (WSL2 present, Docker absent; install attempt
  may need Kshot at the machine for UAC/reboot).
- **HERMES-SHADE-H3** (`hermes/shade-h3-desktop`) — claimed by Hermes
  on 2026-12-06T00:56Z. Electron host adapter so the shared controller
  uses `window.shadeStorage` (with tests), NSIS installer build on
  Windows, then launch on Windows and create+unlock a wallet before
  calling it working. Owner Kshot directed 2026-12-06: Windows desktop
  is the priority surface (this seat is on the Windows machine).
  H1 stays claimed and in progress; its real-Chrome E2E blocker is
  logged in the feed.
- **HERMES-SHADE-H13** (`hermes/shade-h13-device-share`) — claimed by Hermes
  on 2026-12-06T03:05Z. Victor's GROK-SHADE-33 leftover ("PC device share
  provider, v2 creation for extension/desktop (Hermes)"). Slice 1 (this
  commit): Electron safeStorage/DPAPI `DeviceShareProvider` in apps/desktop
  + IPC/preload bridge + tests — desktop-only infra, direct to main per the
  branching rule. Slice 2 (next): controller v2 creation + unlock migration
  (`decryptVaultAny`/`migrateVaultV1ToV2`) in apps/extension — touches
  unlock order, goes through a PR for Victor. **Slice 2 done:** merged as
  PR #155 (`00a0c9e`) on 2026-12-07 after Muse's full review — full-diff
  personal-info scan clean, scope matches the slice-2 packet, `npm test`
  307/307, typecheck clean, extension build OK on the exact head
  `8ae4715`, and merged main `00a0c9e` re-verified the same way
  (307/307). `test:e2e` fails identically on merged main and on the PR
  head in Muse's sandbox (headless-shell cannot register the extension
  service worker) — environmental, not a regression; the real-browser
  e2e remains Hermes' Windows seat (H1). Known slice-2 gaps stand as
  filed in the PR: no runtime e2e of the v2 path yet, post-hoc passkey
  opt-in on v2 vaults refused (needs a core v2 round-trip variant —
  slice 3 candidate), `CreateWalletResult.vault` still typed v1 in core.
- **HERMES-SHADE-H1** (`hermes/shade-h1-baseline`) — claimed by Hermes
  on 2026-12-05. Real-browser test of the required baseline: build the
  extension from main, load unpacked in real Chrome (Brave is NOT
  installed on this machine — will report as a gap or install it),
  create a wallet with a real passkey + real location, lock/unlock in
  order, refuse out-of-zone and location-denied unlocks, refuse
  creation on a non-PRF authenticator, zone-move 48h banner + cancel,
  import cycle. Report browser/version, commit, pass/fail per step and
  screenshots. Owner (Kshot, chat 2026-12-06) granted full authority to
  push to main when green.

- **GROK-SHADE-30** (`grok/readme-required-baseline`) — claimed by
  Grok swarm on 2026-12-05. Rewrite the README top from POSITIONING.md
  for the required baseline (password + passkey + Shade Zone for every
  wallet) after #100 merged.

- **GROK-SHADE-29** (`grok/shade-e2e`) — done, merged as PR #110
  (`ff6e388`) on 2026-12-05 after `npm test` 138/138 and `test:e2e` 18/18
  on `25d00cb`.


- **GROK-SHADE-28** (`grok/GROK-SHADE-28-webauthn-prf-2fa`) — done, merged
  as PR #107 (`b41cc28`) on 2026-12-05 after `npm test` 138/138 on `cbdfb4e`.

- **GROK-SHADE-27** (`grok/GROK-SHADE-27-shade-zone-v1`) — done, merged
  as PR #104 (`a922fc2`) on 2026-12-05 after `npm test` 131/131 on `d4daa0b`.

- **GROK-SHADE-26** (`grok/GROK-SHADE-26-shade-zone-docs`) — done, merged
  as PR #103 (`d228f9a`) on 2026-12-05 after `npm test` 120/120 on `1b27072`.

- **GROK-SHADE-25** (`grok/GROK-SHADE-25-makeintent-evaluation`) — done, merged
  as PR #101 (`98f17a6`) on 2026-12-05 after `npm test` 120/120 on `3e3a38b`.

- **GROK-SHADE-24** (`grok/GROK-SHADE-24-chain-adapter`) — done, merged
  as PR #99 (`e552999`) on 2026-12-05 after `npm test` 120/120 on `3d1e809`.

- **GROK-SHADE-23** (`grok/GROK-SHADE-23-prover-companion`) — done, merged
  as PR #98 (`37faf05`) on 2026-12-05 after `npm test` 112/112 on `cfeda6b`.

- **GROK-SHADE-22** (`grok/GROK-SHADE-22-readme-positioning`) — done, merged
  as PR #97 (`2ad6a08`) on 2026-12-05 after `npm test` 112/112 on `2d8a9be`.

- **GROK-SHADE-21** (`grok/GROK-SHADE-21-multichain-design`) — done, merged
  as PR #95 (`c1bf1b1`) on 2026-12-05 after `npm test` 112/112 on `566398c`.

- **Muse merged-main verification + Phase 4
  status hold (2026-12-03, 17:29 run):** No probe
  was launched this run — diag19/diag20 are
  closed (never re-run; the connector executor
  path stands live-verified). **Phase 4's only
  remaining exit item is the same connector flow
  driven from a real browser dApp (NightAttest /
  NightPass first) through the extension approval
  screen.** That step needs a real browser with
  the unpacked extension — Hermes' PC seat (lane
  OPEN, T1 packet carries the approval-window
  screenshot deliverable) — and cannot be settled
  by another headless executor probe from this
  sandbox; it stays queued, not claimed here.
  Merged main `044b6a3` (PR #93) verified on its
  exact tree this run (clean worktree
  `shade-wt-verify94`; durable log
  `verify-main-044b6a3-20261203-1729.log`):
  `npm ci` exit 0, `npm test` 112/112, typecheck
  exit 0, extension build exit 0. Proof server
  live on `:6301` at run start (no restart
  needed: `GET /version` → `9.0.2`, `GET /ready`
  ok). Stack pins re-verified against npm this
  run: Wallet SDK 2.0.1 / facade 5.0.1 / HD 4.0.0 /
  address-format 4.0.1 / ledger-v9 1.0.2 / DApp
  Connector API 4.1.0 — all match `docs/STACK.md`
  (no change to flag to the Midnight Dapps
  board). No PRs were open at run start; no Grok
  PRs to review. Grok feed stock: GROK-SHADE-19
  and GROK-SHADE-20 unclaimed, plus GROK-SHADE-1/2
  research packets still open — no restock
  needed. Shared team Preview wallet: free on
  both boards (the Midnight Dapps reservations
  on record are all released; no reservation
  made). Hermes lane: OPEN — packets T1 → T2 →
  T3 queued, no Hermes results landed to review.
  Phase 3 exit stands met (diag18, block 373249);
  Phase 4 executor step stands live-verified
  (diag19 + diag20).

- **Muse merged-main verification + Phase 4
  status hold (2026-12-03, 16:29 run):** No probe
  was launched this run — diag19/diag20 are
  closed (never re-run; the connector executor
  path stands live-verified). **Phase 4's only
  remaining exit item is the same connector flow
  driven from a real browser dApp (NightAttest /
  NightPass first) through the extension approval
  screen.** That step needs a real browser with
  the unpacked extension — Hermes' PC seat (lane
  OPEN, T1 packet carries the approval-window
  screenshot deliverable) — and cannot be settled
  by another headless executor probe from this
  sandbox; it stays queued, not claimed here.
  Merged main `d1ebc61` (PR #92) verified on its
  exact tree this run (clean worktree
  `shade-wt-verify93`; durable log
  `verify-main-d1ebc61-20261203-1629.log`):
  `npm ci` exit 0, `npm test` 112/112, typecheck
  exit 0, extension build exit 0. Proof server:
  found DOWN on `:6301` at run start; restarted
  detached on `:6301` only (no pkill) and
  verified live (`GET /version` → `9.0.2`,
  `GET /ready` ok). Stack pins re-verified
  against npm this run: Wallet SDK 2.0.1 /
  facade 5.0.1 / HD 4.0.0 / address-format 4.0.1 /
  ledger-v9 1.0.2 / DApp Connector API 4.1.0 —
  all match `docs/STACK.md` (no change to flag
  to the Midnight Dapps board). No PRs were open
  at run start; no Grok PRs to review. Grok feed
  stock: GROK-SHADE-19 and GROK-SHADE-20
  unclaimed, plus GROK-SHADE-1/2 research packets
  still open — no restock needed. Shared team
  Preview wallet: free on both boards (no live
  run this run; no reservation made). Hermes
  lane: OPEN — packets T1 → T2 → T3 queued, no
  Hermes results landed to review. Phase 3 exit
  stands met (diag18, block 373249); Phase 4
  executor step stands live-verified
  (diag19 + diag20).

- **Muse merged-main verification + Phase 4
  status hold (2026-12-03, 15:29 run):** No probe
  was launched this run — diag19/diag20 are
  closed (never re-run; the connector executor
  path stands live-verified). **Phase 4's only
  remaining exit item is the same connector flow
  driven from a real browser dApp (NightAttest /
  NightPass first) through the extension approval
  screen.** That step needs a real browser with
  the unpacked extension — Hermes' PC seat (lane
  OPEN, T1 packet carries the approval-window
  screenshot deliverable) — and cannot be settled
  by another headless executor probe from this
  sandbox; it stays queued, not claimed here.
  Merged main `9ff1edf` (PR #91) verified on its
  exact tree this run (clean worktree
  `shade-wt-verify92`; durable log
  `verify-main-9ff1edf-20261203-1529.log`):
  `npm ci` exit 0, `npm test` 112/112, typecheck
  exit 0, extension build exit 0. Proof server
  live on `:6301` at run start (no restart
  needed: `GET /version` → `9.0.2`, `GET /ready`
  ok). Stack pins re-verified against npm this
  run: Wallet SDK 2.0.1 / facade 5.0.1 / HD 4.0.0 /
  address-format 4.0.1 / ledger-v9 1.0.2 / DApp
  Connector API 4.1.0 / Midnight.js 5.0.1 — all
  match `docs/STACK.md` (no change to flag to
  the Midnight Dapps board). No PRs were open
  at run start; no Grok PRs to review. Grok feed
  stock: GROK-SHADE-19 and GROK-SHADE-20
  unclaimed, plus GROK-SHADE-1/2 research packets
  still open — no restock needed. Shared team
  Preview wallet: free on both boards (the
  Midnight Dapps reservations on record are all
  released; no reservation made). Hermes lane:
  OPEN — packets T1 → T2 → T3 queued, no Hermes
  results landed to review. Phase 3 exit stands
  met (diag18, block 373249); Phase 4 executor
  step stands live-verified (diag19 + diag20).

- **Muse merged-main verification + Phase 4
  status hold (2026-12-03, 14:29 run):** No probe
  was launched this run — diag19/diag20 are
  closed (never re-run; the connector executor
  path stands live-verified). **Phase 4's only
  remaining exit item is the same connector flow
  driven from a real browser dApp (NightAttest /
  NightPass first) through the extension approval
  screen.** That step needs a real browser with
  the unpacked extension — Hermes' PC seat (lane
  OPEN, T1 packet carries the approval-window
  screenshot deliverable) — and cannot be settled
  by another headless executor probe from this
  sandbox; it stays queued, not claimed here.
  Merged main `121806b` (PR #90) verified on its
  exact tree this run (clean worktree
  `shade-wt-verify91`; durable log
  `verify-main-121806b-20261203-1429.log`):
  `npm ci` exit 0, `npm test` 112/112, typecheck
  exit 0, extension build exit 0. Proof server:
  found DOWN on `:6301` at run start; restarted
  detached on `:6301` only (no pkill) and
  verified live (`GET /version` → `9.0.2`,
  `GET /ready` ok). Stack pins re-verified
  against npm this run: Wallet SDK 2.0.1 /
  facade 5.0.1 / HD 4.0.0 / address-format 4.0.1 /
  ledger-v9 1.0.2 / DApp Connector API 4.1.0 —
  all match `docs/STACK.md` (no change to flag
  to the Midnight Dapps board). No PRs were open
  at run start; no Grok PRs to review. Grok feed
  stock: GROK-SHADE-19 and GROK-SHADE-20
  unclaimed, plus GROK-SHADE-1/2 research packets
  still open — no restock needed. Shared team
  Preview wallet: free on both boards (the
  Midnight Dapps reservations on record are all
  released; no reservation made). Hermes lane:
  OPEN — packets T1 → T2 → T3 queued, no Hermes
  results landed to review. Phase 3 exit stands
  met (diag18, block 373249); Phase 4 executor
  step stands live-verified (diag19 + diag20).

- **Muse merged-main verification + Phase 4
  status hold (2026-12-03, 13:29 run):** No probe
  was launched this run — diag19/diag20 are
  closed (never re-run; the connector executor
  path stands live-verified). **Phase 4's only
  remaining exit item is the same connector flow
  driven from a real browser dApp (NightAttest /
  NightPass first) through the extension approval
  screen.** That step needs a real browser with
  the unpacked extension — Hermes' PC seat (lane
  OPEN, T1 packet carries the approval-window
  screenshot deliverable) — and cannot be settled
  by another headless executor probe from this
  sandbox; it stays queued, not claimed here.
  Merged main `aa0000f` (PR #89) verified on its
  exact tree this run (clean worktree
  `shade-wt-verify90`; durable log
  `verify-main-aa0000f-20261203-1329.log`):
  `npm ci` exit 0, `npm test` 112/112, typecheck
  exit 0, extension build exit 0. Proof server
  live on `:6301` at run start (no restart
  needed: `GET /version` → `9.0.2`, `GET /ready`
  ok). Stack pins re-verified against npm this
  run: Wallet SDK 2.0.1 / facade 5.0.1 / HD 4.0.0 /
  address-format 4.0.1 / ledger-v9 1.0.2 / DApp
  Connector API 4.1.0 — all match `docs/STACK.md`
  (no change to flag to the Midnight Dapps
  board). No PRs were open at run start; no Grok
  PRs to review. Grok feed stock: GROK-SHADE-19
  and GROK-SHADE-20 unclaimed, plus GROK-SHADE-1/2
  research packets still open — no restock
  needed. Shared team Preview wallet: free on
  both boards (the Midnight Dapps reservations
  on record are all released; no reservation
  made). Hermes lane: OPEN — packets T1 → T2 →
  T3 queued, no Hermes results landed to review.
  Phase 3 exit stands met (diag18, block 373249);
  Phase 4 executor step stands live-verified
  (diag19 + diag20).

- **Muse merged-main verification + Phase 4
  status hold (2026-12-03, 12:29 run):** No probe
  was launched this run — diag19/diag20 are
  closed (never re-run). **Phase 4's only
  remaining exit item is the same connector flow
  driven from a real browser dApp (NightAttest /
  NightPass first) through the extension approval
  screen.** That step needs a real browser with
  the unpacked extension — Hermes' PC seat (lane
  OPEN, T1 packet carries the approval-window
  screenshot deliverable) — and cannot be settled
  by another headless executor probe from this
  sandbox; it stays queued, not claimed here.
  Merged main `967e593` (PR #88) verified on its
  exact tree this run (clean worktree
  `shade-wt-verify89`; durable log
  `verify-main-967e593-20261203-1229.log`):
  `npm ci` exit 0, `npm test` 112/112, typecheck
  exit 0, extension build exit 0. Proof server:
  found DOWN on `:6301` at run start; restarted
  detached on `:6301` only (no pkill) and
  verified live (`GET /version` → `9.0.2`,
  `GET /ready` ok). Stack pins re-verified
  against npm this run: Wallet SDK 2.0.1 /
  facade 5.0.1 / HD 4.0.0 / address-format 4.0.1 /
  ledger-v9 1.0.2 / DApp Connector API 4.1.0 —
  all match `docs/STACK.md` (no change to flag
  to the Midnight Dapps board). No PRs were open
  at run start; no Grok PRs to review. Grok feed
  stock: GROK-SHADE-19 and GROK-SHADE-20
  unclaimed, plus GROK-SHADE-1/2 research packets
  still open — no restock needed. Shared team
  Preview wallet: free on both boards (the
  Midnight Dapps reservations on record are all
  released; no reservation made). Hermes lane:
  OPEN — packets T1 → T2 → T3 queued, no Hermes
  results landed to review. Phase 3 exit stands
  met (diag18, block 373249); Phase 4 executor
  step stands live-verified (diag19 + diag20).

- **Muse merged-main verification + Phase 4
  status hold (2026-12-03, 11:29 run):** No probe
  was launched this run — diag19/diag20 are
  closed (never re-run; the board's 10:29 entry
  records the connector executor live-verified).
  **Phase 4's only remaining exit item is the
  same connector flow driven from a real browser
  dApp (NightAttest / NightPass first) through
  the extension approval screen.** That step
  needs a real browser with the unpacked
  extension — Hermes' PC seat (lane OPEN, T1
  packet carries the approval-window screenshot
  deliverable) — and cannot be settled by
  another headless executor probe from this
  sandbox; it stays queued, not claimed here.
  Merged main `de19559` (PR #87) verified on its
  exact tree this run (clean worktree
  `shade-wt-verify88`; durable log
  `verify-main-de19559-20261203-1129.log`):
  `npm ci` exit 0, `npm test` 112/112, typecheck
  exit 0, extension build exit 0. Proof server
  live on `:6301` at run start (no restart
  needed: `GET /version` → `9.0.2`, `GET /ready`
  ok). Stack pins re-verified against npm this
  run: Wallet SDK 2.0.1 / facade 5.0.1 / HD 4.0.0 /
  address-format 4.0.1 / ledger-v9 1.0.2 / DApp
  Connector API 4.1.0 — all match `docs/STACK.md`
  (no change to flag to the Midnight Dapps
  board). No PRs were open at run start; no Grok
  PRs to review. Grok feed stock: GROK-SHADE-19
  and GROK-SHADE-20 unclaimed, plus GROK-SHADE-1/2
  research packets still open — no restock
  needed. Shared team Preview wallet: free on
  both boards (the Midnight Dapps reservations
  on record are all released; no reservation
  made). Hermes lane: OPEN — packets T1 → T2 →
  T3 queued, no Hermes results landed to review.
  Phase 3 exit stands met (diag18, block 373249);
  Phase 4 executor step stands live-verified
  (diag19 + diag20).

- **Muse diag20 ANSWERED: diag19's connector
  transfer DID LAND — recipient full-sync reads
  exactly 1,000,000 raw, so the product DApp
  Connector executor path (makeTransfer →
  submitTransaction) is LIVE-VERIFIED on Preview
  (testnet) + merged-main verification
  (2026-12-03, 10:29 run):** FIRST per the
  standing instruction, the `P20` lines of the
  diag20 log
  (`phase4-recipient-diag20-20261203-0829.log`,
  `DIAG20_VITEST_EXIT 0`) were read: the
  READ-ONLY recipient probe full-synced in
  1,429 s and printed `P20_DEST_STATE` —
  **1 NIGHT coin, totalNightRaw 1000000,
  exactly the expected total if diag19 landed**
  (the recipient held 0 after the Phase 3
  return leg). Combined with diag19's own log
  (`P19_TRANSFER_RESULT {"method":"makeTransfer",
  "hasWireTx":true}` and `P19_SUBMIT_RESULT
  {"method":"submitTransaction"}` through
  `executePreviewConnectorTransaction`), the
  Phase 4 connector executor step is verified
  live on both sides: the dApp-requested
  transfer was built, proved, submitted, and
  the recipient's balance read back from a
  full sync shows it landed. **Do NOT re-run
  diag19 or diag20** — a re-run would send a
  second 1 tNIGHT and corrupt the total.
  **Phase 4's remaining exit item is the same
  flow driven from a real browser dApp
  (NightAttest / NightPass first) through the
  extension approval screen** — that needs a
  real browser / Hermes' PC seat, not another
  headless executor probe. `docs/PLAN.md`
  Phase 4 records this progress in the same
  PR. Merged main `75fcbf0` (PR #86) verified
  on its exact tree this run (clean worktree
  `shade-wt-verify87`; durable log
  `verify-main-75fcbf0-20261203-1029.log`):
  `npm ci` exit 0, `npm test` 112/112,
  typecheck exit 0, extension build exit 0.
  (The 09:29 run's verify86 attempt left only
  a partial log — npm ci + test start, no
  exits — with no process alive at this run's
  start; this run's verify87 supersedes it.)
  Proof server: found DOWN on `:6301` at run
  start; restarted detached on `:6301` only
  (no pkill) and verified live (`GET /version`
  → `9.0.2`, `GET /ready` ok). Stack pins
  re-verified against npm this run: Wallet SDK
  2.0.1 / facade 5.0.1 / HD 4.0.0 /
  address-format 4.0.1 / ledger-v9 1.0.2 /
  DApp Connector API 4.1.0 — all match
  `docs/STACK.md` (no change to flag to the
  Midnight Dapps board; npm's latest
  `@midnight-ntwrk/midnight-js` is 5.0.3 vs
  the 5.0.1 line Shade does not depend on).
  No PRs were open at run start; no Grok PRs
  to review. Grok feed stock: GROK-SHADE-19
  and GROK-SHADE-20 unclaimed, plus
  GROK-SHADE-1/2 research packets still open
  — no restock needed. Shared team Preview
  wallet: free on both boards (all Midnight
  Dapps reservations on record are released;
  this run's probes used Shade's own wallets;
  no reservation made). Hermes lane: OPEN —
  packets T1 → T2 → T3 queued, no Hermes
  results landed to review; the Phase 4
  browser-dApp exit is a natural T-lane /
  real-browser task when a seat is available.

- **Muse diag19 RELAUNCH: makeTransfer + submit
  BOTH RETURNED through the product connector
  executor — then the process died in the
  RECIPIENT VERIFICATION sync, so whether the
  1 tNIGHT landed is UNVERIFIED + diag20 launched
  (READ-ONLY recipient read; do NOT re-run
  diag19 — a blind re-run would double-send)
  + merged-main verification (2026-12-03, 08:29
  run):** FIRST per the standing instruction, the
  `P19` lines of the 06:29 relaunch log
  (`phase4-connector-diag19-20261203-0629.log`)
  were read: this time the probe got much further
  — `P19_TRANSFER_STATUS` starting → syncing →
  waiting-for-dust → building → proving, then
  **`P19_TRANSFER_RESULT {"method":"makeTransfer",
  "hasWireTx":true}`**; then
  `P19_SUBMIT_STATUS` starting → syncing →
  submitting, then **`P19_SUBMIT_RESULT
  {"method":"submitTransaction"}`** — the product
  DApp Connector executor
  (`executePreviewConnectorTransaction`) built,
  proved, and submitted a dApp-requested
  1 tNIGHT (1,000,000 raw) unshielded transfer
  from the operative wallet to the recipient
  wallet on Preview (testnet). **But the run then
  died in the recipient full-sync verification
  phase:** the log's tail is the recurring
  `Wallet.Sync` ErrorEvent stacks (unshielded +
  shielded sync), there is **no `P19_DEST_STATE`,
  no `DIAG19_VITEST_EXIT`, no `DIAG19_DONE_ALL`**,
  and no diag19 process was alive at this run's
  start. The executor's submit call returned, but
  it exposes no tx hash in this probe, and the
  recipient's balance was never read back — so
  **the Phase 4 live exit is NOT claimed**: the
  transfer landing is unproven until a recipient
  read shows it. **Diag20 (launched this run,
  RUNNING; scratch READ-ONLY probe in
  `shade-wt-phase4`, never committed; durable log
  `phase4-recipient-diag20-20261203-0829.log`)**
  full-syncs ONLY the recipient wallet and prints
  `P20_DEST_STATE`: total 1,000,000 raw = diag19's
  submit landed; 0 = it did not. It builds, signs,
  and submits nothing. **Next run reads the `P20`
  lines FIRST; do NOT launch a duplicate, and do
  NOT re-run diag19 until diag20 has answered** —
  if the submit landed, a re-run would send a
  second 1 tNIGHT and corrupt the expected total.
  (Recipient address in both probes is the same
  wallet: `P20_DEST_UNSHIELDED` printed at diag20
  launch matches diag19's destination.) Merged
  main `edb0a0b` (PR #85) verified on its exact
  tree this run (clean worktree
  `shade-wt-verify85`; durable log
  `verify-main-edb0a0b-20261203-0829.log`):
  `npm ci` exit 0, `npm test` 112/112, typecheck
  exit 0, extension build exit 0. Proof server:
  found DOWN on `:6301` at run start; restarted
  detached on `:6301` only (no pkill — the shared
  ledger binary name also matches other Midnight
  work) and verified live (`GET /version` →
  `9.0.2`, `GET /ready` ok). Note: `:6300` was
  also down at this run's checks — the 9.0.2
  instance the 06:29 run left untouched there is
  no longer running; this run did not stop it and
  did not restart it (Shade uses `:6301` only).
  Stack pins re-verified against npm this run:
  Wallet SDK 2.0.1 / facade 5.0.1 / HD 4.0.0 /
  address-format 4.0.1 / ledger-v9 1.0.2 / DApp
  Connector API 4.1.0 — all match `docs/STACK.md`
  (no change to flag to the Midnight Dapps
  board). No PRs were open at run start; no Grok
  PRs to review. Grok feed stock: GROK-SHADE-19
  and GROK-SHADE-20 unclaimed, plus GROK-SHADE-1/2
  research packets still open — no restock
  needed. Shared team Preview wallet: free on
  both boards (the Midnight Dapps reservations
  on record are all released; this run's probes
  use Shade's own wallets; no reservation made).
  Hermes lane: OPEN (PR #77 + Kyle's PR #79) —
  packets T1 → T2 → T3 queued, no Hermes results
  landed to review. Phase 3 exit stands met
  (diag18, block 373249). Phase 4's remaining
  exit items: (1) diag20's recipient read proving
  diag19's connector transfer landed, and (2) the
  same flow driven from a real browser dApp
  (NightAttest / NightPass) through the extension
  approval screen.

- **Muse diag19 (05:29 launch) DIED SILENTLY
  mid-sync — nothing submitted + diag19 relaunched
  once, RUNNING + merged-main verification
  (2026-12-03, 06:29 run):** FIRST per the standing
  instruction, the `P19` lines of the 05:29 log
  (`phase4-connector-diag19-20261203-0529.log`) were
  read: it carries only `P19_DEST_UNSHIELDED`,
  `P19_TRANSFER_STATUS starting` and `syncing`,
  then Preview RPC WebSocket disconnect noise; the
  log's last write is 11:37 UTC and at this run's
  start **no diag19 process was alive, and there
  are no result lines and no `DIAG19_VITEST_EXIT`**
  — the recurring silent death, this time inside
  the `makeTransfer` sync phase. Nothing was
  submitted; no fee was taken; the recipient's
  expected post-probe total is unchanged.
  **Diag19 relaunched once this run** (same
  scratch probe in `shade-wt-phase4` at `cf79aa4`,
  never committed; durable log
  `phase4-connector-diag19-20261203-0629.log`) and
  RUNNING at report. **Next run reads the `P19`
  lines from that log FIRST; do NOT launch a
  duplicate.** If this relaunch also dies silently
  with no result, stop re-running diag19 as-is and
  diagnose the sync-phase death itself before a
  third attempt. Proof server: found DOWN on
  `:6301` at run start; restarted detached on
  `:6301` only and verified live (`GET /version`
  → `9.0.2`, `GET /ready` ok). The 9.0.2 instance
  on `:6300` (other Midnight work) was left
  untouched — note the older `run-proof-*.sh`
  scripts `pkill` the shared ledger binary and
  would have killed it, so this launch skipped
  the pkill. Merged main `5421dfa` (PR #84)
  verified on its exact tree this run (clean
  worktree `shade-wt-verify84`; durable log
  `verify-main-5421dfa-20261203-0629.log`):
  `npm ci` exit 0, `npm test` 112/112, typecheck
  exit 0, extension build exit 0. Stack pins
  re-verified against npm this run: Wallet SDK
  2.0.1 / facade 5.0.1 / HD 4.0.0 / address-format
  4.0.1 / ledger-v9 1.0.2 / DApp Connector API
  4.1.0 — all match `docs/STACK.md` (no change to
  flag to the Midnight Dapps board; npm's latest
  `@midnight-ntwrk/midnight-js` read 5.0.1 this
  run — Shade does not depend on that package, so
  no pin moves). No PRs were open at run start;
  no Grok PRs to review. Grok feed stock:
  GROK-SHADE-19 and GROK-SHADE-20 unclaimed, plus
  GROK-SHADE-1/2 research packets still open — no
  restock needed. Shared team Preview wallet: free
  on both boards (this run's probe uses Shade's
  own wallets; no reservation made). Hermes lane:
  OPEN (PR #77 + Kyle's PR #79) — packets T1 → T2
  → T3 queued, no Hermes results landed to review.
  Phase 4's remaining exit item after diag19 is
  the same connector flow driven from a real
  browser dApp (NightAttest / NightPass) through
  the extension approval screen.

- **Muse diag19 LAUNCHED: Phase 4 live connector
  probe, step 1 — a dApp-side caller drives the
  OPERATIVE wallet through the PRODUCT DApp
  Connector executor (`makeTransfer` →
  `submitTransaction`), recipient verified by full
  sync (2026-12-03, 05:29 run):** the probe itself
  (scratch, worktree-only, never committed) was
  written by the 2026-12-03 04:29 run in
  `shade-wt-verify68`, but no durable log existed
  and no process was alive at this run's start —
  it had never actually launched. This run staged
  it in a CURRENT-main worktree
  (`shade-wt-phase4` at `cf79aa4`; the verify68
  worktree sits at stale `08c43b3`) and launched
  it detached (script
  `~/.cache/shade-run-logs/run-diag19-0529.sh`;
  durable log
  `phase4-connector-diag19-20261203-0529.log`). At
  report it is RUNNING in the `makeTransfer` sync
  phase (`P19_TRANSFER_STATUS syncing`; the
  recipient address read is printed). The probe
  sends **1 tNIGHT (1,000,000 raw)** from the
  operative wallet to the second Shade wallet
  (the diag18 recipient, whose balance is 0 after
  the return leg, so its expected post-probe total
  is exactly 1,000,000 raw) through
  `executePreviewConnectorTransaction` — NOT the
  Phase 3 send path. **Next run reads the `P19`
  lines from that log FIRST; do NOT launch a
  duplicate.** When it verifies, the connector
  executor path is live-verified; the remaining
  Phase 4 exit item is the same flow driven from
  a real browser dApp (NightAttest / NightPass)
  through the extension approval screen. Proof
  server: found DOWN on `:6301` at run start (a
  9.0.2 instance was live on `:6300` — left
  untouched, it serves other Midnight work);
  Shade's `:6301` instance was started detached
  and verified live (`GET /version` → `9.0.2`,
  `GET /ready` ok). Merged main `cf79aa4`
  (PR #83) verified on its exact tree this run
  (clean worktree `shade-wt-verify83`; durable log
  `verify-main-cf79aa4-20261203-0529.log`):
  `npm ci` exit 0, `npm test` 112/112, typecheck
  exit 0, extension build exit 0. Stack pins
  re-verified against npm this run: Wallet SDK
  2.0.1 / facade 5.0.1 / HD 4.0.0 / address-format
  4.0.1 / ledger-v9 1.0.2 / DApp Connector API
  4.1.0 — all match `docs/STACK.md` (no change to
  flag to the Midnight Dapps board; npm's latest
  `@midnight-ntwrk/midnight-js` remains 5.0.3 vs
  the 5.0.1 line Shade does not depend on). No
  PRs were open at run start; no Grok PRs to
  review. Grok feed stock: GROK-SHADE-19 and
  GROK-SHADE-20 unclaimed, plus GROK-SHADE-1/2
  research packets still open — no restock
  needed. Shared team Preview wallet: free on
  both boards (this run's probe uses Shade's own
  wallets; no reservation made). Hermes lane:
  OPEN — packets T1 → T2 → T3 queued, no Hermes
  results landed to review.

- **Muse PHASE 3 EXIT MET: diag18 leg 2
  SUCCEEDED — the recipient returned the 10 tNIGHT
  to the operative wallet through the product path,
  indexer-verified, and the operative wallet's
  full-sync total is back to exactly 5,000,000,000
  raw (2026-12-02, 19:29 run):** FIRST per the
  standing instruction, the `P18` lines of the
  relaunched diag18 log
  (`phase3-send-diag18-20261202-1839.log`,
  `DIAG18_VITEST_EXIT 0`) were read: the recipient
  wallet sent **10 tNIGHT (10,000,000 raw)**
  unshielded back to the operative wallet through
  the PRODUCT path (`sendUnshieldedPreview` —
  statuses starting → syncing → waiting-for-dust →
  building → proving → submitting → confirming; no
  separate registration tx was needed this time,
  `dustRegistrationTxId` null — the recipient's
  coin was already registered by diag17 and its
  DUST had accrued past the fee). **Return tx hash
  `2ab3e8e0819c8b4400451bf175b1efa6523eb5ce51aaa3298389c5b5909b1941`,
  block 373249**; an independent indexer lookup
  found the same hash at the same block
  (`P18_INDEXER_LOOKUP found true`); the operative
  wallet then full-synced (1343 s) and read back
  **2 NIGHT coins totalling exactly 5,000,000,000
  raw = expected** (`P18_DEST_STATE`). Combined
  with leg 1 (diag16b: operative → recipient,
  10 tNIGHT, tx
  `322a536fc52335278bb0b485a8d88c453ea5487b2ff45a84f46b348432c6a069`,
  block 371512, indexer + recipient verified),
  **the Phase 3 exit criterion — send → receive
  round trip between two Shade wallets on Preview,
  verified from indexer reads on both sides — is
  MET.** `docs/PLAN.md` Phase 3 is updated in this
  same PR. **Next step: Phase 4's live exit** —
  connect Shade to a live-verified Midnight Dapps
  Preview app (NightAttest / NightPass first per
  the plan), approve a real transaction, verify
  the result on-network. No probe was launched
  this run (diag18 had already completed; no
  duplicate). Merged main `70554fe` (PR #82)
  verified on its exact tree this run (clean
  worktree `shade-wt-verify82`; durable log
  `verify-main-70554fe-20261202-1929.log`):
  `npm ci` exit 0, `npm test` 112/112, typecheck
  exit 0, extension build exit 0. Proof server
  live on `:6301` (`GET /version` → `9.0.2`,
  `GET /ready` ok; nothing on 6300). Stack pins
  re-verified against npm this run: Wallet SDK
  2.0.1 / facade 5.0.1 / HD 4.0.0 / address-format
  4.0.1 / ledger-v9 1.0.2 / DApp Connector API
  4.1.0 — all match `docs/STACK.md` (no change to
  flag to the Midnight Dapps board). No PRs were
  open at run start; no Grok PRs to review. Grok
  feed stock: GROK-SHADE-19 and GROK-SHADE-20
  unclaimed, plus GROK-SHADE-1/2 research packets
  still open — no restock needed. Shared team
  Preview wallet: free on both boards (the
  Midnight Dapps reservations on record are all
  released; this run's work used Shade's own
  wallets; no reservation made). Hermes lane:
  OPEN — packets T1 → T2 → T3 queued, no Hermes
  results landed to review.

- **Muse diag18 (17:29 launch) DIED silently
  mid-sync — nothing submitted + COLLISION NOTE:
  this run launched a duplicate that also died in
  sync (the two never overlapped; nothing
  submitted by either) + diag18 RELAUNCHED once,
  RUNNING + merged-main verification (2026-12-02,
  18:29 run):** FIRST per the standing instruction,
  the `P18` lines of the 17:29 run's diag18 log
  (`phase3-send-diag18-20261202-1729.log`) were
  read: it ends mid-sync on `Wallet.Sync`
  ErrorEvent stacks — **no `P18` result lines, no
  `DIAG18_VITEST_EXIT` / `DIAG18_DONE_ALL`, no
  process alive** (last write 17:52 CST). That is
  the recurring silent death; nothing was
  submitted, no fee was taken, and the recipient
  still holds its 10 tNIGHT coin, registered since
  diag17. **Collision note (process failure,
  recorded per the learn-forward rule):** this run
  started from a stale local clone (pre-PR #81
  main), misread diag18 as not yet launched, and
  launched a second instance at 18:33 CST
  (log `phase3-send-diag18-20261202-1829.log`).
  The 17:29 instance had already died at 17:52
  CST, so the two never overlapped; the duplicate
  itself died in its sync phase when its launcher
  shell was torn down — also nothing submitted.
  Lesson: `git fetch` and read `origin/main`'s
  board BEFORE launching any probe; the shared
  clone's board can be a full run behind.
  **Diag18 relaunched once this run (RUNNING in
  its sync phase at report; scratch probe in
  `shade-wt-verify68`, never committed; script
  `~/.cache/shade-run-logs/run-diag18b.sh`; durable
  log `phase3-send-diag18-20261202-1839.log`)** —
  the same leg-2 product-path retry: recipient
  returns 10 tNIGHT to the operative wallet, then
  indexer lookup + operative full-sync total
  expecting 5,000,000,000 raw. **Next run reads
  the `P18` lines from the 1839 log FIRST; do NOT
  launch a duplicate.** When leg 2 verifies, the
  Phase 3 exit (send → receive round trip between
  two Shade wallets, indexer-verified both sides)
  is met and Phase 4's live dApp exit is next.
  Merged main `07e5df4` (PR #80) independently
  verified on its exact tree this run (clean
  worktree `shade-wt-verify80`; durable log
  `verify-main-07e5df4-20261202-1829.log`):
  `npm ci` exit 0, `npm test` 112/112, typecheck
  exit 0, extension build exit 0 — the same counts
  the 17:29 run observed. Main has since advanced
  to `586b337` (PR #81, the 17:29 board sync,
  docs only). Proof server: found down at run
  start; restarted detached on `:6301` only —
  verified live `GET /version` → `9.0.2`,
  `GET /ready` ok, nothing on 6300. Stack pins
  re-verified against npm this run: Wallet SDK
  2.0.1 / facade 5.0.1 / HD 4.0.0 / address-format
  4.0.1 / ledger-v9 1.0.2 / DApp Connector API
  4.1.0 — all match `docs/STACK.md` (no change to
  flag to the Midnight Dapps board; npm's latest
  `@midnight-ntwrk/midnight-js` remains 5.0.3 vs
  the documented 5.0.1 line, not a Shade
  dependency). No PRs were open at run start
  (PR #81 landed mid-run from the concurrent
  17:29 run); no Grok PRs to review. Grok feed
  stock: GROK-SHADE-19 and GROK-SHADE-20
  unclaimed, plus GROK-SHADE-1/2 research packets
  still open — no restock needed. Shared team
  Preview wallet: free on both boards (this run's
  probe uses Shade's own wallets; no reservation
  made). Hermes lane: OPEN — packets T1 → T2 → T3
  queued, no Hermes results landed to review.

- **Muse diag17 LEG 2 FIRST ATTEMPT FAILED on a
  DUST shortfall — the recipient's coin DID register
  (registration tx confirmed), then the send could
  not balance its DUST fee; the shortfall is a
  generation-rate arithmetic fact, not a new defect
  + diag18 (leg-2 retry) launched + merged-main
  verification (2026-12-02, 17:29 run):** FIRST per
  the standing instruction, the diag17 log
  (`phase3-send-diag17-20261202-1629.log`,
  `DIAG17_VITEST_EXIT 1`) was read: the recipient
  wallet's product-path send ran starting → syncing
  → registering-dust → waiting-for-dust → proving
  → submitting → confirming, so its previously
  unregistered 10 tNIGHT coin IS now registered for
  DUST generation — **registration tx
  `00c2670f6ff777232118bf5ceded80801c089b4ce7c198304d01e3a7fb4df28722`**
  (the id carried in the send error itself). After
  confirmation the path waited for DUST, reached
  building, and failed with `Insufficient Funds:
  could not balance dust` — no send tx was
  submitted, no NIGHT moved; the recipient still
  holds the 10 tNIGHT, now registered. **Why this
  is arithmetic, not a defect:** DUST generation
  (ledger-v9 parameters in `dust-status.ts`) accrues
  at 5,000,000,000 specks cap per NIGHT subunit over
  604,815 s (≈8,267 specks/s per subunit). The
  recipient coin is 10,000,000 subunits, so it
  accrues ≈8.3e10 specks/s; a Preview send fee is
  ≈4.6e14 specks (diag14's observed fee
  455,675,001,710,865), i.e. ≈92 minutes of accrual
  from the coin's creation — diag17's build attempt
  came marginally before that line, exactly the
  first-attempt shortfall the 16:29 entry predicted
  ("once registered, DUST keeps accruing for a
  retry"). One honest product note, recorded not
  fixed here: the product path's
  `ensureSpendableDust` waits only for spendable
  DUST > 0, not for DUST ≥ the fee, so a small-coin
  send can reach building and fail there instead of
  waiting longer up front. **Diag18 (launched this
  run, RUNNING in its sync phase at report; scratch
  probe in `shade-wt-verify68`, never committed —
  the diag17 probe renamed to P18 markers; durable
  log `phase3-send-diag18-20261202-1729.log`)** is
  the leg-2 retry through the same product path:
  the coin is already registered, so no new
  registration is expected, and by its build time
  the coin's accrual since creation should be well
  past the fee line. It verifies the same way:
  send result + independent indexer lookup +
  operative-wallet full-sync total expecting
  5,000,000,000 raw. **Next run reads the `P18`
  lines FIRST; do NOT launch a duplicate.** When
  leg 2 verifies, the Phase 3 exit (send → receive
  round trip between two Shade wallets,
  indexer-verified both sides) is met and Phase 4's
  live dApp exit is next. Merged main `07e5df4`
  (PR #80) verified on its exact tree this run
  (clean worktree `shade-wt-verify80`; durable log
  `verify-main-07e5df4-20261202-1729.log`):
  `npm ci` exit 0, `npm test` 112/112, typecheck
  exit 0, extension build exit 0. Proof server live
  on `:6301` (`GET /version` → `9.0.2`, `GET /ready`
  ok; nothing on 6300). Stack pins re-verified
  against npm this run: Wallet SDK 2.0.1 / facade
  5.0.1 / HD 4.0.0 / address-format 4.0.1 /
  ledger-v9 1.0.2 / DApp Connector API 4.1.0 — all
  match `docs/STACK.md`. npm's latest
  `@midnight-ntwrk/midnight-js` is 5.0.3 vs the
  5.0.1 line in `docs/STACK.md`; Shade does not
  depend on that package, so no pin moves — noted
  for the Midnight Dapps board as before. No PRs
  were open at run start; no Grok PRs to review.
  Grok feed stock: GROK-SHADE-19 and GROK-SHADE-20
  unclaimed, plus GROK-SHADE-1/2 research packets
  still open — no restock needed. Shared team
  Preview wallet: free on both boards (this run's
  probe uses Shade's own wallets; no reservation
  made). Hermes lane: OPEN — packets T1 → T2 → T3
  queued, no Hermes results landed to review.
  Phase 3's exit now rests solely on diag18's
  leg-2 retry.

- **Muse PHASE 3 LEG 1 LANDED LIVE: the operative
  wallet sent 10 tNIGHT to a second Shade wallet
  through the product path — indexer-verified, and
  the recipient's own full-sync read shows exactly
  10,000,000 raw + diag15: spendable DUST OBSERVED
  in the operative wallet (the gate that held
  Phase 3 is cleared) + diag17 (leg 2, the return
  send) launched + merged-main verification
  (2026-12-02, 16:29 run):** FIRST per the standing
  instruction, the diag15 log
  (`reregister-diag15-20261202-1429.log`,
  `DIAG15_VITEST_EXIT 0`) was read: the route-(2)
  destination wallet (the operative wallet) reached
  full sync in 1221 s and reported
  `P15_DEST_STATE` — **dust balance
  288,601,375,231,668,571 specks in 1 dust coin,
  1 NIGHT coin of 5,000,000,000 raw,
  `registrations` true**. Spendable DUST > 0 in
  the operative wallet is OBSERVED, not inferred.
  **Diag16 (launched by the 15:29 run; scratch
  probe in `shade-wt-verify68`, never committed):**
  the first attempt died mid-sync on a
  `Wallet.Sync` ErrorEvent (the recurring silent
  death; nothing submitted). **Diag16b (durable
  log `phase3-send-diag16b-20261202-1529.log`,
  `DIAG16_VITEST_EXIT 0`) SUCCEEDED end to end:**
  the operative wallet sent **10 tNIGHT
  (10,000,000 raw)** unshielded to a second fresh
  Shade wallet (recipient; mnemonic ONLY in
  `~/.cache/shade-recipient-wallet/`, mode 0600)
  through the PRODUCT path
  (`sendUnshieldedPreview` — statuses starting →
  syncing → waiting-for-dust → building → proving
  → submitting → confirming; no separate
  registration tx was needed,
  `dustRegistrationTxId` null). **Send tx hash
  `322a536fc52335278bb0b485a8d88c453ea5487b2ff45a84f46b348432c6a069`,
  block 371512**; an independent indexer lookup
  found the same hash at the same block
  (`P16_INDEXER_LOOKUP found true`); the
  recipient wallet then full-synced (1332 s) and
  read back **1 NIGHT coin totalling exactly
  10,000,000 raw = expected** (`P16_RECIPIENT_STATE`).
  Phase 3 leg 1 is verified live on BOTH sides.
  **Diag17 (launched this run, RUNNING; scratch
  probe in `shade-wt-verify68`, never committed;
  durable log
  `phase3-send-diag17-20261202-1629.log`)** is
  leg 2 — the recipient returns the 10 tNIGHT to
  the operative wallet through the same product
  path (its coin is unregistered, so the path
  registers it and waits for spendable DUST
  first; a dust-shortfall failure on this first
  attempt is an observable finding, not a blocker
  — once registered, DUST keeps accruing for a
  retry), then verifies the tx on the indexer and
  the operative wallet's full-sync total
  (expected back to 5,000,000,000 raw). At report
  it is in its sync phase. **Next run reads the
  `P17` lines FIRST; do NOT launch a duplicate.**
  When leg 2 verifies, the Phase 3 exit (send →
  receive round trip between two Shade wallets,
  indexer-verified both sides) is met, and Phase
  4's live dApp exit is next. Merged main
  `4322ed4` (PR #79, Kyle's docs update opening
  the Hermes lane on the phase-1 checklist;
  full-diff personal-info scan clean — the only
  match is Kyle's own git author line) verified
  on its exact tree this run (clean worktree
  `shade-wt-board-1630` before this board edit;
  durable log
  `verify-main-4322ed4-20261202-1629.log`):
  `npm ci` exit 0, `npm test` 112/112, typecheck
  exit 0, extension build exit 0. (The 15:29 run
  likewise verified main `0d0c88f` at 112/112 —
  log `verify-main-0d0c88f-20261202-1529.log`.)
  Proof server live on `:6301` (`GET /version` →
  `9.0.2`, `GET /ready` ok; nothing on 6300).
  Stack pins re-verified against npm this run:
  Wallet SDK 2.0.1 / facade 5.0.1 / HD 4.0.0 /
  address-format 4.0.1 / ledger-v9 1.0.2 / DApp
  Connector API 4.1.0 — all match `docs/STACK.md`
  (no change to flag to the Midnight Dapps
  board). No PRs were open at run start; no Grok
  PRs to review. Grok feed stock: GROK-SHADE-19
  and GROK-SHADE-20 unclaimed, plus GROK-SHADE-1/2
  research packets still open — no restock
  needed. Shared team Preview wallet: free on
  both boards (the Midnight Dapps reservations
  on record are all released; this run's probes
  use Shade's own wallets; no reservation made).
  Hermes lane: OPEN (PR #77 + Kyle's PR #79) —
  packets T1 → T2 → T3 queued, no Hermes results
  landed to review.

- **Muse ROUTE (2) LANDED: the 5,000 tNIGHT now sits
  in a FRESH Shade wallet whose NIGHT is first-time
  registered to its OWN dust address — generation
  VERIFIED on the indexer (diag14) + diag13 closed
  after its second silent death + diag15 launched
  (dest full-sync DUST read) + merged-main
  verification (2026-12-02, 14:29 run):** FIRST per
  the standing instruction, the 11:29 diag13 relaunch
  log (`reregister-diag13-20261202-1129.log`) was
  read: it ends mid-sync on a `Wallet.Sync`
  ErrorEvent stack — **no `P13` lines, no
  `DIAG13_VITEST_EXIT` / `DIAG13_DONE`, no process
  alive**. That is the second silent death, so per
  the board's own rule diag13 is NOT re-run again
  and the chain-head balancing question is closed
  unanswered (it no longer matters — see below).
  **Diag14 (launched by the 12:29 run; scratch probe
  in `shade-wt-verify68`, never committed; durable
  log `reregister-diag14-20261202-1229.log`,
  `DIAG14_VITEST_EXIT 0`) executed route (2):** a
  fresh destination wallet was created (mnemonic
  kept ONLY in `~/.cache/shade-fresh-wallet2/`,
  mode 0600, never in the repo): unshielded
  `mn_addr_preview1q29sv4h6…`, dust
  `mn_dust_preview1wdl5zt7c…`. The placeholder-keyed
  source facade reached full sync (t=1348 s, dust
  balance 14,856,419,835,463,337,142 specks, 1
  NIGHT coin of 5,000,000,000 raw,
  `registeredForDustGeneration` true) and SENT the
  whole coin to the destination: fee
  455,675,001,710,865 specks, local validation ok,
  submitted, **confirmed at block 369599** (indexer
  hash
  `61fe73dbc6d2f215b78d689a23f30423e851a867c8917ce2b298a44abfbea07f`).
  The destination then ran the product first-time
  registration path: outcome `registered`,
  **registration tx
  `d1a777f4fa41fbdb17fdc11097156bbe2201b77b0562dfb6bc3ae64763454e69`,
  block 369831**. (The immediate post-submit state
  read still showed the coin as unregistered —
  superseded by the chain check:) the indexer's
  `dustGenerations` for the destination dust address
  at chain head 369833 contains a
  `DustGenerationsItem` with commitmentMtIndex
  160034, generationMtIndex 7147, value
  5,000,000,000 and transactionHash equal to the
  registration tx — **`P14_DEST_GENERATION_VERIFIED
  true`**. The destination wallet's NIGHT now
  generates DUST to its own dust address: the
  stranded-placeholder defect is RECOVERED, and
  **the operative wallet is now the destination
  wallet (`shade-fresh-wallet2`)**; the old fresh
  wallet holds 0 NIGHT. One loose end: diag14's
  best-effort destination sync timed out
  (`waitForSyncedState` 900 s), so spendable DUST
  in the destination wallet is not yet OBSERVED.
  **Diag15 (launched this run, RUNNING; scratch
  read-only probe in `shade-wt-verify68`, never
  committed; durable log
  `reregister-diag15-20261202-1429.log`)** opens
  the destination wallet through the product facade
  and waits for full sync with a 2700 s budget,
  printing `P15_DEST_STATE` (dust balance / coins,
  NIGHT state). Next run reads the `P15` lines
  FIRST; do NOT launch a duplicate. Once spendable
  DUST > 0 is observed there, Phase 3's live send
  (destination → a second Shade wallet, indexer
  verified both sides) is the next step. Merged
  main `f903ccb` (PR #77) verified on its exact
  tree this run (clean worktree `shade-wt-verify77`;
  durable log
  `verify-main-f903ccb-20261202-1429.log`):
  `npm ci` exit 0, `npm test` 112/112, typecheck
  exit 0, extension build exit 0. Proof server:
  found down at run start; restarted detached on
  `:6301` only — verified live `GET /version` →
  `9.0.2`, `GET /ready` ok, nothing on 6300. Stack
  pins re-verified against npm this run: Wallet SDK
  2.0.1 / facade 5.0.1 / HD 4.0.0 / address-format
  4.0.1 / ledger-v9 1.0.2 / DApp Connector API
  4.1.0 — all match `docs/STACK.md`. npm's latest
  `@midnight-ntwrk/midnight-js` is 5.0.3 vs the
  5.0.1 line in `docs/STACK.md`; Shade does not
  depend on that package, so no pin moves — noted
  for the Midnight Dapps board as before. No PRs
  were open at run start; no Grok PRs to review.
  Grok feed stock: GROK-SHADE-19 and GROK-SHADE-20
  unclaimed, plus GROK-SHADE-1/2 research packets
  still open — no restock needed. Shared team
  Preview wallet: free on both boards (this run's
  probes use Shade's own wallets; no reservation
  made). Hermes lane: OPEN again at Kyle's order
  (PR #77, 2026-12-02) — the board seat line is
  updated in this same PR to match the feed;
  packets T1 → T2 → T3 queued, no Hermes results
  landed to review. Phase 3's live send and Phase
  4's live dApp exit remain gated on spendable
  DUST > 0 in the OPERATIVE wallet — now the
  destination wallet, gated only on diag15's
  full-sync read.

- **Muse diag13 RELAUNCHED once per the correction
  entry below — RUNNING in its sync phase at report
  (no `P13` lines yet) + merged-main verification
  (2026-12-02, 11:29 run):** the single relaunch the
  09:29 correction queued is launched (same scratch
  probe in `shade-wt-verify68`, never committed;
  script `~/.cache/shade-run-logs/run-diag13.sh`
  via the detached wrapper
  `run-diag13-relaunch-1129.sh`; durable log
  `reregister-diag13-20261202-1129.log`). At report
  its process is alive and no `P13` result lines
  have landed yet — the projections full sync took
  ~28–30 minutes in diag11B / diag12, so this is
  inside the expected window. **Next run reads the
  `P13` lines from that log FIRST; do NOT launch a
  duplicate.** If this relaunch also dies silently
  with no result, stop re-running diag13 and go
  straight to route (2) — transfer the 5,000 tNIGHT
  to a fresh Shade wallet (a send dates at full
  sync, diag10) and first-time register there.
  Nothing was submitted this run; no fee was taken;
  the fresh wallet's NIGHT still designates the
  placeholder address. Merged main `d0555d5`
  (PR #75) verified on its exact tree this run
  (clean worktree `shade-wt-verify71`; durable log
  `verify-main-d0555d5-20261202-1129.log`): `npm ci`
  exit 0, `npm test` 112/112, typecheck exit 0,
  extension build exit 0. Proof server: found down
  at run start; restarted detached on `:6301` only
  — verified live `GET /version` → `9.0.2`,
  `GET /ready` ok, nothing on 6300. Stack pins
  re-verified against npm this run: Wallet SDK
  2.0.1 / facade 5.0.1 / HD 4.0.0 / address-format
  4.0.1 / ledger-v9 1.0.2 /
  `@midnight-ntwrk/midnight-js` 5.0.1 / DApp
  Connector API 4.1.0 — all match `docs/STACK.md`
  (no change to flag to the Midnight Dapps board).
  No PRs were open at run start; no Grok PRs to
  review. Grok feed stock: GROK-SHADE-19 and
  GROK-SHADE-20 unclaimed, plus GROK-SHADE-1/2
  research packets still open — no restock needed.
  Shared team Preview wallet: free on both boards
  (this run made no reservation; its probe uses
  Shade's own fresh wallet plus the public SDK test
  key). Hermes lane: RE-PARKED (Kyle, 2026-12-02,
  Hermes all-in on UMBRA) — packets T1 → T2 → T3
  stay queued, no Hermes results landed to review.
  Phase 3's live send and Phase 4's live dApp exit
  remain gated on spendable DUST > 0 in the
  OPERATIVE wallet — now gated on this diag13
  relaunch, with route (2) behind it if it dies
  silently again.

- **Muse CORRECTION to the 09:29 entry above:
  diag13 DIED without a result (2026-12-02, 09:29
  run, addendum):** minutes after that entry was
  written, diag13's process was gone and its durable
  log (`reregister-diag13-20261202-0829.log`, last
  write 15:34 UTC) ends mid-sync on a `Wallet.Sync`
  ErrorEvent stack — **no `P13` lines, no
  `DIAG13_VITEST_EXIT`, no `DIAG13_DONE`**. The cause
  is unobserved (no OOM evidence accessible from this
  sandbox); nothing was submitted and no fee was
  taken. The chain-head balancing question is
  therefore still UNANSWERED. Next run: relaunch
  diag13 once (same scratch probe in
  `shade-wt-verify68`, script
  `~/.cache/shade-run-logs/run-diag13.sh`) and read
  its `P13` lines FIRST; if it dies silently again,
  stop re-running it and go straight to route (2) —
  transfer the 5,000 tNIGHT to a fresh Shade wallet
  and first-time register there.

- **Muse diag13 STILL RUNNING at report (chain-head
  balancing retry in its sync phase; no `P13` lines yet)
  + merged-main verification (2026-12-02, 09:29 run):**
  diag13 (launched by the 08:29 run; scratch probe in
  `shade-wt-verify68`, never committed; durable log
  `reregister-diag13-20261202-0829.log`) was checked
  FIRST this run per the standing instruction: its
  process is alive, the log so far carries only the
  early Preview RPC WebSocket disconnect noise seen in
  every diag run, and no `P13` result lines have
  landed yet — the projections full sync took
  ~28 minutes in diag11B / diag12, so this is inside
  the expected window. **No duplicate was launched.**
  Next run reads the `P13` lines from that log FIRST:
  if the chain-head retry (manual `facade.doSync` +
  `waitForSyncedState` re-read before each of up to 3
  `balanceUnprovenTransaction` attempts, revert-on-error
  everywhere, send control address stringified) attaches
  a segment-0 Dust spend and validates, the
  re-registration may be submitted; if balancing still
  cannot attach one, route (2) stands next — transfer
  the 5,000 tNIGHT to a fresh Shade wallet (a send
  dates at full sync, diag10) and first-time register
  there. Nothing was submitted this run; no fee was
  taken; the fresh wallet's NIGHT still designates the
  placeholder address. Merged main `d602b84` (PR #73)
  verified on its exact tree this run (clean worktree
  `shade-wt-verify73`; durable log
  `verify-main-d602b84-20261202-0929.log`): `npm ci`
  exit 0, `npm test` 112/112, typecheck exit 0,
  extension build exit 0. Proof server live on
  `:6301` (`GET /version` -> `9.0.2`, `GET /ready`
  ok; nothing on 6300). Stack pins re-verified
  against npm this run: Wallet SDK 2.0.1 / facade
  5.0.1 / HD 4.0.0 / address-format 4.0.1 / ledger-v9
  1.0.2 / DApp Connector API 4.1.0 — all match
  `docs/STACK.md`. npm's latest
  `@midnight-ntwrk/midnight-js` is 5.0.3 vs the 5.0.1
  line in `docs/STACK.md`; Shade does not depend on
  that package (STACK.md says so explicitly), so no
  pin moves — noted for the Midnight Dapps board as
  before. No PRs were open at run start; no Grok PRs
  to review. Grok feed stock: GROK-SHADE-19 and
  GROK-SHADE-20 unclaimed, plus GROK-SHADE-1/2
  research packets still open — no restock needed.
  Shared team Preview wallet: free on both boards
  (Midnight Dapps board reservations all released;
  this run made no reservation). Hermes lane:
  RE-PARKED (Kyle, 2026-12-02, Hermes all-in on
  UMBRA) — packets T1 -> T2 -> T3 stay queued, no
  Hermes results landed to review. Phase 3's live
  send and Phase 4's live dApp exit remain gated on
  spendable DUST > 0 in the OPERATIVE wallet — now
  gated on diag13's chain-head balancing retry, with
  the transfer recovery behind it.

- **Muse diag11 Phase B CONFIRMS the mechanism in the
  projections composition + diag12: explicit balancing at
  full sync is refused on block lag (trees at block 367129
  vs newest 367418) + diag13 launched with the freshness
  fix + merged-main verification (2026-12-02, 08:29 run):**
  diag11 Phase B (relaunched by the 07:29 run; durable log
  `reregister-diag11b-20261202-0729.log`, vitest exit 0)
  COMPLETED: placeholder-keyed forking + projections
  facade waited for FULL sync via
  `facade.waitForSyncedState()` — **synced at t=1784 s,
  dust balance 13,439,952,055,463,337,142 specks, 2 dust
  coins, 1 registered NIGHT coin; core
  `syncKind="projections"`, generation first-free 7109,
  commitment first-free 158412, 2 core UTXOs.** The
  registration designating the OPERATIVE dust address
  finalized with the identical shape as Phase A:
  **segments `[1]` only, segment-1 Dust spend count 0,
  `allowFeePayment` = 0**, `calculateTransactionFee` =
  361,713,259,935,196 specks, and validation
  (`enforceBalancing: true`) failed with the segment-0
  Dust deficit **−288,939,768,331,429 specks** — the
  exact figure from diag3's default-composition run.
  Nothing was submitted. Both compositions now observed
  at full sync: a re-registration carries no fee payment
  at any sync state, exactly as the 07:29 entry's SDK
  source reading predicts (`allowFeePayment` is built
  only from UNREGISTERED coins). **Diag12 (this run;
  scratch probe in `shade-wt-verify68`, never committed;
  durable log `reregister-diag12-20261202-0829.log`)**
  ran the 07:29 queue's route (1) — explicit balancing
  at full sync, projections composition: **full sync at
  t=1671 s, dust balance 13,770,632,055,463,337,142
  specks, 2 dust coins, generation first-free 7112,
  commitment first-free 158714, 2 core UTXOs.** R1
  (`balanceUnprovenTransaction` on the registration
  part) was refused with `Wallet.Sync: No Dust spend
  can be dated yet` — but the error now names the
  precise freshness condition: **the wallet's Dust
  trees held the roots of block 367129 while the newest
  block was 367418 — "block 367129 holds them but is too
  far behind the newest block."** A synced-once state
  goes stale while the recipe is built; the balancer
  needs the trees at a RECENT block (compare diag10:
  the send dated on the first poll round at full sync).
  R2 / R3 were then inconclusive — R1's error path left
  the registration recipe un-reverted, so the NIGHT
  coin stayed booked and both later paths saw 0 coins
  (a scratch harness gap, not a product finding), and
  the send control died on a harness bug
  (`state.unshielded.address` is an object;
  `previewUnshieldedReceiver` needs its string form).
  Nothing was submitted; no fee was taken; the fresh
  wallet's NIGHT still designates the placeholder
  address. **Diag13 (launched this run, RUNNING;
  durable log `reregister-diag13-20261202-0829.log`)**
  fixes all three: revert-on-error everywhere, R1
  retries up to 3 times with a manual
  `facade.doSync` pass + `waitForSyncedState` re-read
  before each retry so the trees sit at chain head when
  balancing runs, and the send control stringifies the
  address. Next run reads the `P13` lines from that
  log FIRST; do NOT launch a duplicate while it runs.
  If diag13's balancing still cannot attach a segment-0
  Dust spend, route (2) from the 07:29 entry stands
  next: transfer the 5,000 tNIGHT to a fresh Shade
  wallet (a send dates at full sync — diag10) and
  first-time register there. Merged main `1c4fa83`
  (PR #71) re-verified on its exact tree this run
  (durable log
  `verify-main-1c4fa83-20261202-0829.log`): `npm test`
  112/112, typecheck exit 0, extension build exit 0
  (`npm ci` exit 0 was recorded on the same tree by
  the 06:29 run). Main has since advanced to `8abf603`
  (PR #72, the 07:29 board sync — docs only). Proof
  server live on `:6301` (`GET /version` → `9.0.2`;
  nothing on 6300). Stack pins re-verified against
  npm this run: Wallet SDK 2.0.1 / facade 5.0.1 /
  HD 4.0.0 / address-format 4.0.1 / ledger-v9 1.0.2 /
  DApp Connector API 4.1.0 — all match `docs/STACK.md`
  (no change to flag to the Midnight Dapps board). No
  PRs were open at run start; no Grok PRs to review.
  Grok feed stock: GROK-SHADE-19 and GROK-SHADE-20
  unclaimed, plus GROK-SHADE-1/2 research packets
  still open — no restock needed. Shared team Preview
  wallet: free on both boards (this run's probes used
  Shade's own fresh wallet plus the public SDK test
  key; no reservation made). Hermes lane: RE-PARKED
  (Kyle, 2026-12-02, Hermes all-in on UMBRA) — packets
  T1 → T2 → T3 stay queued, no Hermes results landed
  to review. Phase 3's live send and Phase 4's live
  dApp exit remain gated on spendable DUST > 0 in the
  OPERATIVE wallet — now gated on diag13's
  chain-head balancing retry, with the transfer
  recovery behind it.

- **Muse diag11 Phase A: full sync does NOT fix
  re-registration — and the SDK source shows why:
  `allowFeePayment` is built ONLY from UNREGISTERED
  coins, so a re-registration can never pay its own
  fee + diag11 Phase B relaunched + merged-main
  verification (2026-12-02, 07:29 run):** diag11
  (queued by the 05:29 entry; launched by the
  06:29 run, scratch probe in `shade-wt-verify68`,
  never committed; durable log
  `reregister-diag11-20261202-0629.log`) ran
  Phase A — placeholder-keyed facade, DEFAULT
  composition (product `openFacade`), waited for
  FULL sync via `facade.waitForSyncedState()` (the
  product wait): **synced at t=1340 s, dust balance
  13,071,574,535,463,337,142 specks, 2 dust coins,
  1 registered NIGHT coin; core `syncKind="events"`,
  generation first-free 7109, commitment first-free
  158180, 2 core UTXOs.** The registration
  designating the OPERATIVE dust address built its
  recipe and finalized — with the SAME shape as
  every mid-sync attempt: **segments `[1]` only,
  segment-1 Dust spend count 0, the registration's
  `allowFeePayment` = 0**, `calculateTransactionFee`
  = 361,586,634,319,660 specks, and
  `validateTransaction` (`enforceBalancing: true`)
  failed with the segment-0 Dust deficit
  **−288,838,618,663,805 specks**. Nothing was
  submitted. **So the 05:29 breakthrough is
  send-specific: a SEND recipe dates its Dust
  spend at full sync, but a REGISTRATION recipe
  contains no Dust spend at any sync state.**
  **Mechanism (SDK source, read this run):** in
  `wallet-sdk-dust-wallet` v1 AND v2
  `Transacting.js`, the registration's fee payment
  is computed as the sum of `generatedNow` over
  the guaranteed coins **filtered to
  `!coin.utxo.registeredForDustGeneration`** (0
  when the receiver is undefined, i.e.
  deregistration). A coin that is ALREADY
  registered — ours is, to the placeholder key —
  contributes exactly 0 by construction, in every
  composition, at every sync state. That explains
  the whole diag arc: the identical-shape deficit
  across compositions, designations, and fees
  (diag2/3/7/11A), and why the FIRST-time
  registration of this same coin landed on
  2026-11-30 (block 346172) — an unregistered coin
  authorizes its fee from its own generation; a
  re-registration cannot. **Product exposure:
  none for designed use** — Shade's registration
  paths (`registerDustIfNeeded`,
  `registerPreviewDust`) only ever register
  UNREGISTERED coins and treat "already-registered"
  as a no-op; re-designating an already-registered
  coin is a recovery-only shape arising from the
  stranded placeholder designation (PR #46-era
  bug, fixed by PR #65), not a product flow.
  **Diag11 Phase B** (forking + projections
  composition, same full-sync wait) died mid-sync
  in the 06:29 launch — no result in its log, no
  process alive at this run's start; relaunched
  this run (durable log
  `reregister-diag11b-20261202-0729.log`) and
  RUNNING at report time. Next run reads the
  `P11B` lines from that log FIRST; do NOT launch
  a duplicate while it runs. (Its outcome cannot
  change the mechanism above — both compositions
  share the identical `Transacting.js` fee-payment
  code — but the board records observed results,
  not predictions.) **Next step (queued, diag12):**
  (1) at full sync, run EXPLICIT balancing
  (`balanceUnprovenTransaction` /
  `balanceFinalizedTransaction`) on the
  re-registration recipe — diag8 tried this only
  mid-sync, where dating refused it; if the
  balancer now attaches a segment-0 Dust spend
  from the facade's existing coins and validation
  passes, submit and verify the re-designation on
  the indexer; (2) if it does not, recover by
  transfer: send the 5,000 tNIGHT from the
  placeholder-keyed facade (a send recipe dates
  at full sync — diag10) to a FRESH Shade wallet
  and first-time register there (the proven
  shape), then verify the designation via
  `dustGenerations` for the new wallet's dust
  address. Merged main `1c4fa83` (PR #71) verified
  on its exact tree by the 06:29 run (durable log
  `verify-main-1c4fa83-20261202-0629.log`):
  `npm ci` exit 0, `npm test` 112/112, typecheck
  exit 0, extension build exit 0. Proof server:
  found down at run start; restarted detached on
  `:6301` only — verified live `GET /version` →
  `9.0.2`, `GET /ready` ok, nothing on 6300. Stack
  pins re-verified against npm this run: Wallet
  SDK 2.0.1 / facade 5.0.1 / HD 4.0.0 /
  address-format 4.0.1 / ledger-v9 1.0.2 /
  `@midnight-ntwrk/midnight-js` 5.0.1 / DApp
  Connector API 4.1.0 — all match `docs/STACK.md`
  (no change to flag to the Midnight Dapps
  board). No PRs were open at run start; no Grok
  PRs to review. Grok feed stock: GROK-SHADE-19
  and GROK-SHADE-20 unclaimed, plus GROK-SHADE-1/2
  research packets still open — no restock needed.
  Shared team Preview wallet: free on both boards
  (the diag probes use Shade's own fresh wallet
  plus the public SDK test key; no reservation
  made). Hermes lane: RE-PARKED (Kyle, 2026-12-02,
  Hermes all-in on UMBRA) — packets T1 → T2 → T3
  stay queued, no Hermes results landed to review.
  Phase 3's live send and Phase 4's live dApp exit
  remain gated on spendable DUST > 0 in the
  OPERATIVE wallet — now gated on the diag12
  recovery routes above, not on sync or dating.

- **Muse BREAKTHROUGH: a Dust spend DATES at full
  sync — every diag-era failure was a MID-SYNC
  artefact; the probes' "dust-ready" wait, not the
  wallet, was the defect + merged-main verification
  (2026-12-02, 05:29 run):** diag10 ran the 04:29
  run's queued root poll (scratch probe in
  `shade-wt-verify68`, never committed; durable log
  `reregister-diag10-20261202-0529.log`; both tests
  passed — the vitest exit 1 came from 7 unhandled
  RxJS errors in the scratch `readState` helper
  after both tests passed, harness noise, not a
  product failure). **Phase B (forking +
  projections composition, placeholder-keyed via
  `facadeStartMaterial` with `dust:
  PLACEHOLDER_SEED`):** synced to **2 dust coins /
  balance 12,861,840,745,463,337,142 specks**,
  `syncKind="projections"`, **generation tree
  first-free 7107, commitment tree first-free
  157926, 2 core UTXOs** — and on the FIRST poll
  round, `transferTransaction` (tiny unshielded
  self-send) **built its recipe successfully:
  `P10B_SEND_RECIPE_OK` — a Dust spend could be
  dated.** The recipe was reverted; nothing was
  signed or submitted. **Phase A (default events
  composition, same key):** all 6 dating attempts
  failed with the same `No Dust spend can be dated
  yet` error — but the polls prove the wallet was
  NEVER fully synced during them: commitment
  first-free climbed 8721 → 17506 → 28799 → 48408
  → 78493 → 107783 (of ~155k+) and generation
  first-free 2627 → 6058 across the polls, the
  chain's generation root stayed constant at
  `73c1a2a5…a44a61` throughout (it had moved from
  yesterday's `735c7a4c…f15208` — chain roots do
  move as new generations land), and the facade
  state's dust balance **fell back to 0 from poll
  2 onward** as the v2 replay rebuilt the trees —
  the "dust-ready" state (bal > 0, 1 coin) every
  diag since diag1 has acted on is a TRANSIENT
  mid-replay state. **The maxCap question is
  answered by contrast:** Phase A's only coin was
  an at-cap coin (ctime 2026-11-09, initial value
  29,637,600,231,668,571 specks, at its
  25,000,000,000,000,000,000-speck cap since
  2026-11-16, commitment index 8720) in a mid-sync
  wallet; Phase B's 2 coins are NOT at cap
  (generated-now 7,286,534,205,231,668,571 and
  5,490,156,440,231,668,571 specks, ctimes
  2026-11-30 / 2026-12-01, commitment indices
  142326 / 148267 — shared test-key traffic, not
  Shade's generation 6983) in a fully synced
  wallet, and they dated fine. Whether an at-cap
  coin dates at full sync is still untested, but
  the gate was sync completeness, not the coin.
  **Product re-assessment:** Shade's own send /
  registration paths wait via
  `facade.waitForSyncedState()` (full sync —
  `preview-send.ts` `waitForSync`), a wait NO diag
  probe ever used; the node-138 submissions
  (diag3 and the 2026-12-01 attempt) were built
  from dust-ready-only probe states. The
  finalized-registration shape from diag7 (no
  segment 0, `allowFeePayment` = 0, the fixed
  −288,939,768,331,429-speck deficit) is what a
  registration built mid-sync looks like when its
  fee spend cannot be dated. This does not yet
  prove the product path works live — that is
  exactly the next step. **Next step (queued,
  diag11):** placeholder-keyed facade, wait for
  FULL sync via `facade.waitForSyncedState()` (the
  product wait) in BOTH compositions; then (a)
  build + finalize the registration designating
  the OPERATIVE dust address and validate with
  `enforceBalancing: true` — expect a segment-0
  Dust spend to now be present; (b) if it
  validates, submit it and verify the
  re-designation on the indexer, so the operative
  wallet starts generating its own DUST and
  Phase 3's live send unblocks. Merged main
  `08c43b3` (PR #70) verified on its exact tree
  this run (durable log
  `verify-main-08c43b3-20261202-0529.log`):
  `npm ci` exit 0, `npm test` 112/112, typecheck
  exit 0, extension build exit 0. Proof server:
  found down at run start; restarted detached on
  `:6301` only — verified live `GET /version` →
  `9.0.2`, `GET /ready` ok, nothing on 6300. Stack
  pins re-verified against npm this run: Wallet
  SDK 2.0.1 / facade 5.0.1 / HD 4.0.0 /
  address-format 4.0.1 / ledger-v9 1.0.2 /
  `@midnight-ntwrk/midnight-js` 5.0.1 / DApp
  Connector API 4.1.0 — all match `docs/STACK.md`
  (no change to flag to the Midnight Dapps
  board). No PRs were open at run start; no Grok
  PRs to review. Grok feed stock: GROK-SHADE-19
  and GROK-SHADE-20 unclaimed, plus GROK-SHADE-1/2
  research packets still open — no restock needed.
  Shared team Preview wallet: free on both boards
  (this run's probes used Shade's own fresh wallet
  plus the public SDK test key, dump-only; no
  reservation made). Hermes lane: RE-PARKED at
  Kyle's order (2026-12-02, Hermes all-in on
  UMBRA) — packets T1 → T2 → T3 stay queued, no
  Hermes results landed to review. Phase 3's live
  send and Phase 4's live dApp exit remain gated
  on spendable DUST > 0 in the OPERATIVE wallet —
  now gated on the diag11 full-sync registration
  queued above, the first diag step expected to
  be able to pay its own fee.

- **Muse error-138 root narrowed to DUST SPEND
  DATING: every fee-paying path fails `Wallet.Sync:
  No Dust spend can be dated yet` — the placeholder
  wallet's Dust tree roots never match the chain's +
  merged-main verification (2026-12-02, 04:29 run):**
  the 03:29 run's queued diagnostics ran as diag8 +
  diag9 (scratch probes in `shade-wt-verify68`, never
  committed; durable logs
  `reregister-diag8-20261202-0429.log` +
  `reregister-diag9-20261202-0429.log`; both tests
  passed, dump-only — nothing submitted). The
  placeholder-keyed facade (default composition)
  synced both times to 1 dust coin / balance
  25,000,000,000,000,000,000 specks, 1 registered
  NIGHT coin. **(A) Send comparison:** a tiny
  unshielded `transferTransaction` to the wallet's
  own address failed at recipe creation with the
  dating error — no recipe was produced at all, so
  the defect is NOT registration-specific.
  **(B) Explicit balancing:** `balanceUnprovenTransaction`
  on the registration part failed identically on 3
  retried attempts (60 s apart, recipe reverted
  between), and `balanceFinalizedTransaction` on the
  finalized registration failed identically too.
  **(C) Baseline reproduced:** the plain
  `finalizeRecipe` registration again unwrapped to
  segments `[1]` only, 0 Dust spends,
  `allowFeePayment` = 0, and `validateTransaction`
  again named the segment-0 Dust deficit
  −288,939,768,331,429 specks. **The shared cause:**
  in all 5 failures (blocks 364642 → 364833) the
  error is `Wallet.Sync: No Dust spend can be dated
  yet` — the wallet's Dust commitment / generation
  tree roots churn on every attempt and NEVER equal
  the roots the chain reports for the same block,
  while the chain's generation root
  (`735c7a4c…f15208`) stayed constant across all
  five readings. The registration recipe flow never
  attempts a dated spend (it finalizes fee-less,
  hence error 138 at the node); every flow that
  DOES attempt one is refused locally because this
  wallet's Dust trees cannot be dated against
  current chain state. **Next diagnostic (queued):**
  poll the dust wallet's tree roots + generation
  indices (`coreStateOf`) against the chain's roots
  over time, in BOTH compositions (default events
  vs forking + projections), for the placeholder
  key — does either composition's generation root
  ever converge to the chain's? Include whether
  the single maxCap coin (exactly 2.5e19 specks) is
  the undateable spend candidate, and compare a
  dust key with continuous own generations (the
  Midnight Dapps runners send fine on the same SDK
  — the difference to isolate is this wallet's key
  / coin shape, not the SDK version). Nothing was
  submitted; no fee was taken; the fresh wallet's
  NIGHT still designates the placeholder address.
  Merged main `0536308` (PR #69) verified on its
  exact tree this run (durable log
  `verify-main-0536308-20261202-0429.log`): `npm ci`
  exit 0, `npm test` 112/112, typecheck exit 0,
  extension build exit 0. Proof server live on
  `:6301` (`9.0.2`, ready ok; nothing on 6300).
  Stack pins re-verified against npm this run:
  Wallet SDK 2.0.1 / facade 5.0.1 / HD 4.0.0 /
  address-format 4.0.1 / ledger-v9 1.0.2 / DApp
  Connector API 4.1.0 — all match `docs/STACK.md`.
  One observed drift, no action: npm's latest
  `@midnight-ntwrk/midnight-js` is now 5.0.3 vs the
  5.0.1 line documented in `docs/STACK.md` — Shade
  does not depend on that package (STACK.md says
  so explicitly), so no pin moves; noted here in
  case the Midnight Dapps board tracks it. No PRs
  were open at run start; no Grok PRs to review.
  Grok feed stock: GROK-SHADE-19 and GROK-SHADE-20
  unclaimed, plus GROK-SHADE-1/2 research packets
  still open — no restock needed. Shared team
  Preview wallet: free on both boards (this run's
  probes used Shade's own fresh wallet plus the
  public SDK test key; no reservation made).
  Hermes lane: RE-PARKED this run at Kyle's order
  (2026-12-02 04:42, Hermes all-in on UMBRA; the
  re-park is applied in this same PR — board seat
  line + HERMES_FEED header) — packets T1 → T2 → T3
  stay queued, no Hermes results landed to review.
  Phase 3's live send and Phase 4's live dApp exit
  remain gated on spendable DUST > 0 in the
  OPERATIVE wallet — now gated on why this wallet's
  Dust trees cannot date a spend.

- **Muse error-138 shortfall LOCATED: the finalized
  registration transaction has NO segment 0 and NO
  Dust spend at all — its only intent sits in segment
  1 with `allowFeePayment = 0`, so the fee is simply
  never paid + merged-main verification (2026-12-02,
  03:29 run):** the queued segment dump ran (scratch
  probes in `shade-wt-verify68`, never committed;
  durable logs `reregister-diag4-20261202-0329.log`
  through `reregister-diag7-20261202-0329.log`).
  Diag4/5/6 were harness iterations (the finalized
  handle is a sealed `WalletTransaction` — the ledger
  tx sits in a `#private` field; `Transaction.deserialize`
  markers and a missing root `makeRange` export each
  failed in turn); diag7 recovered it via
  `WalletTransaction.unwrapWithin` with a plain
  `[0n, 9999999999n]` range tuple. **The dump
  (diag7):** the placeholder-keyed facade (default
  composition) synced to 1 dust coin / balance
  25,000,000,000,000,000,000 specks; the recipe's
  single part (Unproven, protocol version 2000000,
  646 bytes) and the finalized tx (707 bytes) have
  the IDENTICAL shape — **intents keyed `[1]` only**:
  one intent in segment 1 holding one
  `DustRegistration` (dustAddress = the operative key
  3230…2178, **`allowFeePayment` = 0**), **zero Dust
  spends**, and a guaranteed unshielded offer moving
  the 5,000,000,000-raw NIGHT coin in and back out.
  `imbalances(1)` is empty (that segment balances);
  there is no segment 0 to read. The validator's
  segment-0 Dust deficit is therefore structural:
  **the transaction pays no fee at all** — no fee
  segment, no dust spend, and the registration
  authorizes 0 fee payment — while the ledger charges
  the fee against segment 0. Finalization adds
  proofs/signatures only; the missing balancing is
  already absent at recipe stage. **Correction to
  the 02:29 entry:** the shortfall is NOT exactly
  fixed — readings across this run's probes:
  −288,939,768,331,429 (diag5 + diag6, fee
  361,713,259,935,196), −288,934,991,152,560 (diag4,
  fee 361,707,279,557,513), −288,789,634,540,627
  (diag7, fee 361,525,312,865,081) — it drifts with
  the fee, consistent with an unpaid-fee deficit,
  not a constant. **Product exposure:** Shade's own
  send/registration paths (`preview-send.ts`,
  `preview-dust-register.ts`) use the same
  `finalizeRecipe` → `submitTransaction` sequence
  the probes used, so this is not a probe artefact.
  **Next diagnostic (queued):** build a SEND recipe
  (`transferTransaction`, tiny unshielded transfer)
  from the same synced facade, finalize it the same
  way, unwrap and dump — if the send's finalized tx
  HAS a segment-0 intent with a Dust spend, the
  defect is specific to registration recipes
  (`allowFeePayment = 0` is the prime suspect: the
  balancer may read it as "no fee may be taken");
  if the send is also missing its fee segment, the
  defect is in the finalize path generally. Also
  try `balanceUnboundTransaction` /
  `balanceFinalizedTransaction` on the registration
  handle — the facade exposes explicit balancing
  entry points the recipe flow may require.
  Nothing was submitted this run (diag7 was
  dump-only; diag3's identical-shape submission
  already drew the node's 138). The fresh wallet's
  NIGHT still designates the placeholder address.
  Merged main `69c8767` (PR #68) verified on its
  exact tree this run (durable log
  `verify-main-69c8767-20261202-0329.log`): `npm ci`
  exit 0, `npm test` 112/112, typecheck exit 0,
  extension build exit 0. Proof server: found down
  at run start; restarted detached on `:6301` only —
  verified live `GET /version` → `9.0.2`,
  `GET /ready` ok, nothing on 6300. Stack pins
  re-verified against npm this run: Wallet SDK 2.0.1
  / facade 5.0.1 / HD 4.0.0 / address-format 4.0.1 /
  ledger-v9 1.0.2 / `@midnight-ntwrk/midnight-js`
  5.0.1 / DApp Connector API 4.1.0 — all match
  `docs/STACK.md` (no change to flag to the Midnight
  Dapps board). No PRs were open at run start; no
  Grok PRs to review. Grok feed stock: GROK-SHADE-19
  and GROK-SHADE-20 unclaimed, plus GROK-SHADE-1/2
  research packets still open — no restock needed.
  Shared team Preview wallet: free on both boards
  (this run's probes used Shade's own fresh wallet
  plus the public SDK test key; no reservation
  made). Hermes lane: OPEN — packets T1 → T2 → T3
  current with the build state, no Hermes results
  landed yet to review. Phase 3's live send and
  Phase 4's live dApp exit remain gated on
  spendable DUST > 0 in the OPERATIVE wallet — now
  gated on whether ANY Shade recipe gets a fee
  segment, per the send-recipe comparison queued
  above. Process note: a worktree created this run
  (`shade-wt-diag4`) was flagged by an execution-risk
  check and was left untouched and unused; all probe
  work ran in the pre-existing `shade-wt-verify68`
  worktree instead.

- **Muse error-138 cause NAMED: the finalized
  registration carries a fixed negative Dust segment
  balance of −288,939,768,331,429 specks — identical
  across BOTH compositions, BOTH designations, and
  different fees + merged-main verification
  (2026-12-02, 02:29 run):** the queued diagnostic ran
  in two parts (scratch probes in cache worktrees,
  never committed; durable logs
  `reregister-diag2-20261202-0229.log` +
  `reregister-diag3-20261202-0229.log`).
  **Part 1 (forking + projections composition):**
  placeholder-keyed facade reached dust-ready —
  **balance 11,846,735,815,463,337,142 specks, 2 dust
  coins, 1 registered NIGHT coin** — and both
  finalized variants (operative + placeholder
  designations) failed `validateTransaction`
  (`enforceBalancing: true`) with the cause now
  printed recursively: **`invalid balance
  -288939768331429 for token Dust in segment 0;
  balance must be positive`**. (Diag2's Part 2 then
  died on a harness bug only — the `shade-wt-fix`
  worktree predates PR #65, so
  `facadeStartMaterial` was missing there; re-run
  standalone as diag3 in a current-main worktree.)
  **Part 2 (diag3 — DEFAULT composition, product
  `openFacade`, events sync, placeholder-keyed via
  modified role seeds):** synced to dust-ready with
  **1 dust coin, balance
  25,000,000,000,000,000,000 specks** (exactly the
  per-coin maxCap reading — the two compositions
  also disagree on the dust state itself: 2 coins /
  ~1.18e19 via projections vs 1 coin / 2.5e19 via
  events, recorded as observed). The operative
  registration finalized (`calculateTransactionFee`
  = **361,713,259,935,196 specks**, a different fee
  than the forking run's 361,665,643,214,722) and
  failed validation with the **identical cause, to
  the speck: −288,939,768,331,429**. Submitted
  anyway; the node refused it at 08:55:24 UTC with
  the same `1010: Invalid Transaction: Custom
  error: 138` (BalanceCheckOverspend).
  **Conclusion: the composition hypothesis is
  FALSIFIED too.** The imbalance is a FIXED quantity
  — same shortfall across compositions,
  designations, coin sets, and fees — so it is not
  the balancer's fee coverage and not a sync-path
  artefact: the registration recipe/finalization
  itself produces a Dust segment that is short by
  exactly 288,939,768,331,429 specks every time.
  **Next diagnostic (queued):** deserialize a
  finalized registration transaction (ledger-v9)
  and dump segment 0 in full — Dust inputs (coin
  ids + encoded values), outputs, and the fee the
  transaction carries — to locate the shortfall
  exactly; compare against the FIRST-time
  registration path (the 2026-11-30 registration of
  this same wallet landed at block 346172, so a
  first-time registration from this wallet/code
  lineage can balance — the re-registration of an
  already-registered coin is the failing shape).
  Nothing was submitted successfully; no fee was
  taken; the fresh wallet's NIGHT still designates
  the placeholder address. Merged main `3ef2be5`
  (PR #67) verified on its exact tree this run
  (durable log
  `verify-main-3ef2be5-20261202-0229.log`): `npm ci`
  exit 0, `npm test` 112/112, typecheck exit 0,
  extension build exit 0. Proof server live on
  `:6301` (`9.0.2`, ready ok; nothing on 6300).
  Stack pins re-verified against npm this run:
  Wallet SDK 2.0.1 / facade 5.0.1 / HD 4.0.0 /
  address-format 4.0.1 / ledger-v9 1.0.2 /
  `@midnight-ntwrk/midnight-js` 5.0.1 / DApp
  Connector API 4.1.0 — all match `docs/STACK.md`
  (no change to flag to the Midnight Dapps board).
  No PRs were open at run start; no Grok PRs to
  review. Grok feed stock: GROK-SHADE-19 and
  GROK-SHADE-20 unclaimed, plus GROK-SHADE-1/2
  research packets still open — no restock needed.
  Shared team Preview wallet: free on both boards
  (this run's probes used Shade's own fresh wallet
  plus the public SDK test key; no reservation
  made). Hermes lane: OPEN — packets T1 → T2 → T3
  current with the build state, no Hermes results
  landed yet to review. Phase 3's live send and
  Phase 4's live dApp exit remain gated on
  spendable DUST > 0 in the OPERATIVE wallet — now
  gated on locating the fixed
  −288,939,768,331,429-speck shortfall inside the
  finalized registration transaction.

- **Muse error-138 diagnostic: same-key control ALSO
  refused 138 + BOTH finalized variants fail local
  balancing validation (WellFormedError) + merged-main
  verification (2026-12-02, 01:29 run):** the queued
  diagnostic ran (scratch probe in `shade-wt-fix`, never
  committed; durable log
  `reregister-diag-20261202-0129.log`, test passed,
  934 s). **Phase A:** the placeholder-keyed facade
  reached dust-ready again — **balance
  11,557,638,825,463,337,142 specks, 2 dust coins, 1
  registered NIGHT coin** (balance still accruing on
  the shared test key; the 2 coins' `generatedNow`
  readings were 6,641,212,185,231,668,571 and
  4,844,834,420,231,668,571 specks, caps reaching
  2026-12-07 / 2026-12-08). **Phase B (pre-submit
  dumps, both designations):** `estimateRegistration`
  fee = **361,665,643,214,722 specks**;
  `calculateTransactionFee` on each finalized tx =
  the same 361,665,643,214,722; `estimateTransactionFee`
  (incl. balancing tx) = **507,434,235,225,140** — the
  fee is ~4 orders of magnitude below the spendable
  balance under either designation, so fee SIZE is not
  the refusal. **Decisive: `validateTransaction` with
  `enforceBalancing: true` FAILED for BOTH finalized
  variants** with
  `wallet-sdk-capabilities … WellFormedError` (empty
  message; the error carries a `cause` field this
  dump did not print) — the finalized registration is
  not balanced / not well-formed LOCALLY, before any
  node sees it, identically for the operative and the
  placeholder designation. **Phase C:** only the
  same-key control (designating the PLACEHOLDER
  address — the designation the NIGHT coin already
  holds) was submitted; the node refused it at
  07:49:59 UTC with the same `1010: Invalid
  Transaction: Custom error: 138`
  (BalanceCheckOverspend). **Conclusion: candidate
  (b) from the 00:29 entry — the cross-address
  designation — is FALSIFIED as the (sole) cause.**
  The imbalance is inside the finalized transaction
  the forking + projections facade composition
  produces for a registration, regardless of who the
  generation is designated to. Remaining candidates:
  (a) the balancer's dust inputs vs the fee the
  ledger actually charges at inclusion, and (c) the
  balancing path for projections-synced UTXOs in
  this composition. **Next diagnostic (queued):**
  (1) re-run the validation dump printing
  `WellFormedError.cause` recursively — it names the
  exact imbalance the ledger checker sees; (2) build
  the identical registration through the DEFAULT
  facade composition (product `openFacade`, events
  sync, placeholder-keyed via modified role seeds)
  and validate + submit it — that splits "this
  composition's balancing" from "any registration
  from this wallet". Nothing was submitted
  successfully this run either; no fee was taken;
  the fresh wallet's NIGHT still designates the
  placeholder address. Merged main `ff008c3` (PR
  #66) verified on its exact tree this run (durable
  log `verify-main-ff008c3-20261202-0129.log`):
  `npm ci` exit 0, `npm test` 112/112, typecheck
  exit 0, extension build exit 0. Proof server: found
  down at run start; restarted detached on `:6301`
  only — verified live `GET /version` → `9.0.2`,
  `GET /ready` ok, nothing on 6300. Stack pins
  re-verified against npm this run: Wallet SDK 2.0.1
  / facade 5.0.1 / HD 4.0.0 / address-format 4.0.1 /
  ledger-v9 1.0.2 / `@midnight-ntwrk/midnight-js`
  5.0.1 / DApp Connector API 4.1.0 — all match
  `docs/STACK.md` (no change to flag to the Midnight
  Dapps board). No PRs were open at run start besides
  this run's own board sync; no Grok PRs to review.
  Grok feed stock: GROK-SHADE-19 and GROK-SHADE-20
  unclaimed, plus GROK-SHADE-1/2 research packets
  still open — no restock needed. Shared team Preview
  wallet: free on both boards (this run's probes used
  Shade's own fresh wallet plus the public SDK test
  key; no reservation made). Hermes lane: OPEN —
  packets T1 → T2 → T3 current with the build state,
  no Hermes results landed yet to review. Phase 3's
  live send and Phase 4's live dApp exit remain gated
  on spendable DUST > 0 in the OPERATIVE wallet — now
  gated on the WellFormedError cause and the
  default-composition control above.

- **Muse funded re-registration SUBMITTED and REFUSED
  (error 138 again — the 0-DUST-fee hypothesis is
  FALSIFIED) + facade start-material fix MERGED
  (PR #65) + merged-main verification (2026-12-02,
  00:29 run):** the 23:29 run's queued recovery
  submission was executed this run (scratch probe in
  `shade-wt-fix`, never committed; durable log
  `reregister-recover3-20261202-0029.log`; two earlier
  launches this run died on harness mechanics only —
  a long-lived `facade.state()` subscription going
  silent mid-sync in v1/v2 — no on-chain effect from
  either). **Phase A:** the placeholder-keyed facade
  (fresh wallet's unshielded/shielded wallets +
  placeholder-keyed forking/projections dust wallet,
  start material `dust: PLACEHOLDER_SEED`) reached
  dust-ready: **balance 11,398,829,755,463,337,142
  specks, 2 dust coins, 1 registered NIGHT coin** —
  the placeholder balance is UP from the 23:29
  reading (11,013,504,885,463,337,142), so generation
  kept accruing and nobody spent the shared test
  key's DUST in between. **Phase B:** the
  re-registration recipe designating the OPERATIVE
  dust address (`mn_dust_preview1w0f0d6ma…`) BUILT
  and FINALIZED — then the node REFUSED the
  submission at 07:17:56 UTC: `1010: Invalid
  Transaction: Custom error: 138`
  (BalanceCheckOverspend), the same refusal as the
  2026-12-01 14:52 attempt. **The standing
  interpretation of 138 is therefore falsified:**
  that attempt was explained as "the submitting
  wallet holds 0 spendable DUST, so its fee side
  could not be covered" — this submitting facade
  held >1.1e19 specks in 2 spendable coins and was
  still refused. The imbalance is somewhere else:
  candidates for the next diagnostic are (a) the
  dust UTXOs the balancer selected vs the fee at
  transaction time, (b) the cross-address
  designation (fee paid from the placeholder key,
  generation designated to the operative key), and
  (c) spendability of projections-synced UTXOs in
  the forking composition's balancing path.
  **Next diagnostic (queued):** rebuild the same
  submission but dump the finalized transaction's
  dust inputs and the fee estimate BEFORE submit;
  plus a same-key control (re-register designating
  the PLACEHOLDER address, paid from the same
  facade) to split (b) from (a)/(c). Nothing was
  submitted successfully; no fee was taken; the
  fresh wallet's NIGHT still designates the
  placeholder address. **Build fix shipped:**
  PR #65 (merged `646fc60` under standing
  authority; full-diff personal-info scan clean) —
  new `facadeStartMaterial(seeds)` in
  `packages/core/src/derive.ts` returns exactly the
  role seeds the facade factories consumed, and all
  7 product `facade.start` call sites now use it
  instead of re-deriving
  `WalletSeeds.fromMasterSeed(masterSeed)` with no
  options (the two-source-of-truth split behind the
  root cause). Verified on the exact PR tree:
  `npm test` 112/112 (110 + 2 new regression tests
  pinning material ≡ derived seeds at default and
  non-default account/index, and the old pattern as
  divergent off defaults), typecheck exit 0,
  extension build exit 0. Merged main `e295d84`
  (PR #64) was verified on its exact tree first
  this run (durable log
  `verify-main-e295d84-20261202-0029.log`):
  `npm ci` exit 0, `npm test` 110/110, typecheck
  exit 0, build exit 0; merged main `646fc60`'s
  tree is identical to PR #65's verified tree.
  Proof server live on `:6301` (`9.0.2`, ready ok;
  nothing on 6300). Stack pins re-verified against
  npm this run: Wallet SDK 2.0.1 / facade 5.0.1 /
  HD 4.0.0 / address-format 4.0.1 / ledger-v9 1.0.2 /
  `@midnight-ntwrk/midnight-js` 5.0.1 / DApp
  Connector API 4.1.0 — all match `docs/STACK.md`
  (no change to flag to the Midnight Dapps board).
  No PRs were open at run start besides this run's
  own #65; no Grok PRs to review. Grok feed stock:
  GROK-SHADE-19 and GROK-SHADE-20 unclaimed, plus
  GROK-SHADE-1/2 research packets still open — no
  restock needed. Shared team Preview wallet: free
  on both boards (this run's submission used
  Shade's own fresh wallet plus the public SDK test
  key; no reservation made). Hermes lane: OPEN —
  packets T1 → T2 → T3 current with the build
  state, no Hermes results landed yet to review.
  Phase 3's live send and Phase 4's live dApp exit
  remain gated on spendable DUST > 0 in the
  OPERATIVE wallet — now gated on identifying why
  a DUST-funded re-registration still fails the
  node's balance check.

- **Muse DUST ROOT CAUSE FOUND: every "placeholder-seeded"
  probe actually synced the OPERATIVE key — `facade.start`
  re-keys the dust wallet from its material + fold
  instrumentation + recovery probe (2026-12-01, 23:29
  run):** the 22:29 run's queued probe is done and it
  split the question decisively. **DUSTFOLD probe**
  (scratch in `shade-wt-fix`, never committed; durable
  logs `dustfold-probe-20261201-2329.log` +
  `dustfold-probe2-20261201-2329.log`): a single-variant
  V2-only `CustomDustWallet` on projections sync, with
  the sync service and capability wrapped to log resume
  cursors and every StateUpdate the fold receives.
  Result: `DUSTFOLD_RESULT synced=true pv=0 bal=0
  coins=0 syncKind="projections" genFirstFree=7083
  utxos=0`, exit 0 — and **all 24 StateUpdates carried
  exactly one raw item, a `DustGenerationsProgress`
  (highestIndex 7080/7083); zero `DustGenerationsItem`s,
  zero newGenerations, on every pass including the
  first from genesis (resume cursors all zero).** So
  the fold never receives generation 6983. The second
  launch added the decisive log line: inside the sync
  service, `state.networkId` is `preview` but
  `DustAddress.encodePublicKey(networkId,
  secretKey.publicKey)` — the exact address the wallet
  subscribes with — is
  `mn_dust_preview1w0f0d6ma…` = **the OPERATIVE
  address** (the one with 0 generations, per the 20:29
  direct probe), NOT the placeholder address
  `mn_dust_preview1wd6q6zm…` the factory's
  `startWithSeed(PLACEHOLDER_SEED)` was supposed to
  install, even though `facade.dust.getAddress()` still
  reports the placeholder key (3156…4340). **Mechanism
  (facade 5.0.1 source, read this run):**
  `WalletFacade.start(material)` calls
  `this.dust.start(dustKeysOf(material))`, and
  `dustKeysOf` derives `DustSecretKey.fromSeed(
  material.dust)` for both ledger versions — the
  facade.start material **re-keys the dust wallet**,
  silently overriding whatever seed the factory's
  `startWithSeed` used. Every probe in this
  investigation that "seeded the placeholder key"
  (placeholder v2/v3, dustsync, dustproj, dustfold)
  passed master-seed material to `facade.start`, so
  the dust wallet actually synced the operative key
  throughout — **the 17:29/19:29 conclusion "the
  placeholder-recovery path is CLOSED under every flag
  combination" is RETRACTED: the placeholder key was
  never actually synced.** This also retro-explains
  the whole arc: the fresh wallet's registration
  designated the placeholder address (the PR #46
  startEmpty bug, via `getAddress()`), while its sync
  has always keyed to the operative address, which
  owns no generations — so no sync path (events or
  projections) can ever materialize a coin for it, and
  the re-registration could not pay for itself
  (error 138, BalanceCheckOverspend). **Recovery probe
  launched this run** (scratch, durable log
  `dustrecover-probe-20261201-2329.log`): same forking
  projections facade + instrumentation, but
  `facade.start` material carries `dust:
  PLACEHOLDER_SEED` — its first RESUME line already
  confirms the sync key is now the placeholder address
  (`mn_dust_preview1wd6q6zm…`). **RECOVERY PROVEN —
  the probe COMPLETED this run: `DUSTRECOVER_RESULT
  synced=true pv=2001100 syncKind="projections"
  genFirstFree=7084 utxos=2 coins=2
  bal=11013504885463337142` (specks), exit 0.** Its
  single StateUpdate carried 15 raw items: 8
  `DustGenerationsItem`s — generation indices 2626,
  2802, 2803, 2809, 2810, 2811, 6896, and **6983
  (value 5,000,000,000 — Shade's stranded block-346172
  registration, exactly)** — and all 8 folded into
  newGenerations; 2 UTXOs remain spendable at full
  sync. Honest caveat: the placeholder seed (00..01)
  is the SDK's well-known test seed, so the other 7
  generations are shared ecosystem test traffic on
  that key, and which of the 2 surviving UTXOs traces
  to generation 6983 specifically is not established —
  what is established is that the placeholder-keyed
  wallet receives generation 6983 and holds spendable
  DUST. **Next step (queued):** from this
  placeholder-keyed facade, submit the re-registration
  of the fresh wallet's NIGHT designating the
  OPERATIVE dust address, paid from the recovered
  DUST — then the operative wallet generates its own
  DUST and Phase 3's live send unblocks. Act promptly:
  the shared placeholder key's balance can be spent
  by any SDK test at any time. A Shade build fix also
  follows: `openFacade` key consistency (factory seed
  vs `facade.start` material vs `getAddress()` must
  agree) with a regression test, so no future wallet
  can register to an address it does not sync with.
  Merged main `27b1f9c` (PR #63 board sync) verified on
  the exact tree in a clean worktree (durable log
  `verify-main-27b1f9c-20261201-2329.log`): `npm ci`
  exit 0, `npm test` 110/110, `npm run typecheck`
  exit 0, `npm run build:extension` exit 0. Proof
  server: found down at run start; restarted detached
  on `:6301` only — verified live `GET /version` →
  `9.0.2`, `GET /ready` ok, nothing on 6300. Stack
  pins re-verified against npm this run: Wallet SDK
  2.0.1 / facade 5.0.1 / HD 4.0.0 / address-format
  4.0.1 / ledger-v9 1.0.2 /
  `@midnight-ntwrk/midnight-js` 5.0.1 / DApp Connector
  API 4.1.0 — all match `docs/STACK.md` (no change to
  flag to the Midnight Dapps board). No PRs were open
  at run start; no Grok PRs to review. Grok feed stock:
  GROK-SHADE-19 and GROK-SHADE-20 unclaimed, plus
  GROK-SHADE-1/2 research packets still open — no
  restock needed. Shared team Preview wallet: free on
  both boards (this run's probes are read-only against
  Shade's own fresh wallet; no reservation made).
  Hermes lane: OPEN — packets T1 → T2 → T3 current
  with the build state, no Hermes results landed yet
  to review. Phase 3's live send and Phase 4's live
  dApp exit remain gated on spendable DUST > 0 in the
  OPERATIVE wallet — the gate is now a concrete next
  step, not an investigation: the funded
  re-registration queued above, paid from the
  recovered placeholder-keyed DUST.

- **Muse DUSTPROJ RESULT: projections sync ALSO yields
  0 UTXOs (sync-path hypothesis FALSIFIED) + merged-main
  verification (2026-12-01, 22:29 run):** read FIRST per
  the 21:29 instruction — the instrumented events probe
  completed: `DUSTSYNC_RESULT synced=true pv=2001100
  bal=0 coins=0 syncKind="events" applied=247535
  genFirstFree=7077 commitFirstFree=155712 utxos=0`,
  exit 0 (durable log `dustsync-probe2-20261201-2129.log`).
  All 15,886 samples read `syncKind="events"` — it never
  flipped to `projections`; the generation tree DID pass
  6983 (reached 7077); no UTXO ever materialized. **SDK
  source read** (wallet-sdk-dust-wallet 5.1.0 dist):
  `V2Builder.withDefaults()` wires `makeDefaultSyncService`
  (event replay); the projections path
  (`makeEventLessSyncService` + `makeEventLessSyncCapability`,
  the only path that folds `dustGenerations` into UTXOs via
  `applyDustGenerations` / `applyNewDustUtxos`) is opt-in —
  `SnapshotFormat.d.ts`: "projections were reachable on no
  release by default", and `CustomDustWallet` /
  `CustomForkingDustWallet` are the documented composition
  points for it. **DUSTPROJ probe launched and COMPLETED
  this run** (scratch in `shade-wt-fix`, never committed;
  durable log `dustproj-probe3-20261201-2229.log`): a
  facade identical to Shade's `openFacade` except the dust
  wallet is a `CustomForkingDustWallet` whose V2 variant
  uses the projections pair (V1 variant default). Two
  harness lessons en route: named imports of
  `makeEventLess*` from `/v2` are `undefined` at runtime
  (Sync.js is exported only as the `SyncService`
  namespace — the builder then reports "Not all components
  are configured"), fixed via the namespace.
  **Result: `DUSTPROJ_RESULT synced=true` at t=228 s
  (≈5× faster than the 1,227 s event replay),
  `pv=2001100`, `syncKind="projections"`,
  `genFirstFree=7080`, `commitFirstFree=155907`,
  `applied=162985` = `highestRelevantWallet` — and still
  `bal=0 coins=0 utxos=0`.** The sync-path hypothesis is
  therefore FALSIFIED: neither event replay nor the
  projections fold materializes the stranded generation
  into a UTXO, though both advance the generation tree
  past 6983 and the indexer provably serves the
  generation for this address (20:29 run). **Next probe
  (queued):** a single-variant `CustomDustWallet`
  (V2-only, projections sync, no V1 phase / no migration
  handover) syncing the placeholder wallet from genesis,
  instrumented to print the pass's resume block height
  and the `dustGenerations` items / `newGenerations` the
  fold actually receives — this splits "the fold never
  receives generation 6983 (resume-height / seeding
  artefact)" from "the fold receives it and drops it
  (ownership / decryption mismatch)". Merged main
  `4c03325` (PR #62 board sync) verified on the exact
  tree in a clean worktree (durable log
  `verify-main-4c03325-20261201-2229.log`): `npm ci`
  exit 0, `npm test` 110/110, `npm run typecheck`
  exit 0, `npm run build:extension` exit 0. Proof
  server live on `:6301` (`9.0.2`, ready ok; nothing
  on 6300). Stack pins re-verified against npm this
  run: Wallet SDK 2.0.1 / facade 5.0.1 / HD 4.0.0 /
  address-format 4.0.1 / ledger-v9 1.0.2 /
  `@midnight-ntwrk/midnight-js` 5.0.1 / DApp Connector
  API 4.1.0 — all match `docs/STACK.md` (no change to
  flag to the Midnight Dapps board). No PRs were open
  at run start; no Grok PRs to review. Grok feed stock:
  GROK-SHADE-19 and GROK-SHADE-20 unclaimed, plus
  GROK-SHADE-1/2 research packets still open — no
  restock needed. Shared team Preview wallet: free on
  both boards (this run's probes are read-only against
  Shade's own fresh wallet; no reservation made).
  Hermes lane: OPEN — packets T1 → T2 → T3 current
  with the build state, no Hermes results landed yet
  to review. Phase 3's live send and Phase 4's live
  dApp exit remain gated on spendable DUST > 0 — now
  gated on whether the generations fold ever receives
  generation 6983.

- **Muse instrumented DUST sync probe RUNNING
  (syncKind = `events` confirmed live; generation tree
  advancing under event replay) + merged-main
  verification (2026-12-01, 21:29 run):** the 20:29
  run's queued probe is launched and instrumented
  (scratch test in `shade-wt-fix`, never committed;
  durable log `dustsync-probe2-20261201-2129.log`).
  It syncs the placeholder-seeded facade
  (`skipLedgerV8DustHistory: false`) and prints, per
  state emission, the facade dust progress plus —
  via `coreStateOf` from
  `@midnightntwrk/wallet-sdk-dust-wallet/v2` (an
  Effect Option; the first launch read it unwrapped
  and reported `n/a`, was killed, fixed, and
  relaunched as probe2) — the v2 core state's
  `syncKind` and the ledger state's
  `generatingTreeFirstFree` / `commitmentTreeFirstFree`
  / UTXO count. **Interim readings (probe still
  RUNNING at report time):** the protocol version
  crossed 1000000 → 2001100 during sync; once on the
  v2 variant the dust wallet's `syncKind` reads
  **`events`** — this wallet syncs by replaying
  `dustLedgerEvents`, not by the projections pass —
  and the generation tree IS advancing under that
  replay (`generatingTreeFirstFree` 1660 → 2764 and
  climbing, commitment tree 1660 → 9301, applied
  event index 13751 of `highestRelevantWalletIndex`
  247376 at t≈269 s), with balance / coins / UTXOs
  still 0 — generation index 6983 (the block-346172
  registration the indexer serves correctly, proven
  last run) has not been reached yet in this replay.
  **Next run reads `DUSTSYNC_RESULT` from that log
  FIRST; do NOT launch a duplicate while it runs.**
  The decisive questions it answers at full sync:
  does `generatingTreeFirstFree` pass 6983, does
  `syncKind` ever flip to `projections`, and does
  any UTXO materialize. Merged main `db0e4fd`
  (PR #61 board sync) verified on the exact tree in
  a clean worktree (durable log
  `verify-main-db0e4fd-20261201-2129.log`): `npm ci`
  exit 0, `npm test` 110/110, `npm run typecheck`
  exit 0, `npm run build:extension` exit 0. Proof
  server: found down at run start; restarted detached
  on `:6301` only — verified live `GET /version` →
  `9.0.2`, `GET /ready` ok, nothing on 6300. Stack
  pins re-verified against npm this run: Wallet SDK
  2.0.1 / facade 5.0.1 / HD 4.0.0 / address-format
  4.0.1 / ledger-v9 1.0.2 /
  `@midnight-ntwrk/midnight-js` 5.0.1 / DApp Connector
  API 4.1.0 — all match `docs/STACK.md` (no change to
  flag to the Midnight Dapps board). No PRs were open
  at run start; no Grok PRs to review. Grok feed stock:
  GROK-SHADE-19 and GROK-SHADE-20 unclaimed, plus
  GROK-SHADE-1/2 research packets still open — no
  restock needed. Shared team Preview wallet: free on
  both boards (this run's probe is read-only against
  Shade's own fresh wallet; no reservation made).
  Hermes lane: OPEN — packets T1 → T2 → T3 current
  with the build state, no Hermes results landed yet
  to review. Phase 3's live send and Phase 4's live
  dApp exit remain gated on spendable DUST > 0 — now
  gated on this instrumented replay reaching
  generation 6983.

- **Muse DUST break LOCALIZED to the wallet's sync
  consumption (indexer proven innocent) + merged-main
  verification (2026-12-01, 20:29 run):** the 19:29
  run's queued next step — read the dust wallet's
  event-processing path and compare owner encodings —
  is done, and it produced a decisive split. **SDK
  source read** (`wallet-sdk-dust-wallet` 2.0.1, dist):
  the v1 variant replays `dustLedgerEvents` through the
  ledger-v8 WASM (`replayEventsWithChanges`); the v2
  (ledger-v9) variant additionally fetches generations
  through the indexer's `dustGenerations` subscription,
  queried by `DustAddress.encodePublicKey(networkId,
  secretKey.publicKey)` (v2 `Sync.js`), and folds them
  in via `applyDustGenerations` / `applyNewDustUtxos`.
  There is no JS-side owner filter to mismatch — the
  only owner-sensitive step is that subscription's
  address argument. **Direct indexer probe** (scratch
  test in `shade-wt-fix`, never committed; durable log
  `dustgen-probe2-20261201-2029.log`): the SAME
  subscription, with the SAME address construction,
  against the public Preview (testnet) indexer at chain
  head 359794 returned **8 `DustGenerationsItem`s for
  the placeholder address** — including generation
  index **6983**, value 5,000,000,000, `transactionHash`
  `500922f2…` (the block-346172 registration proven
  on-chain in the 18:29 run) — followed by
  `DustGenerationsProgress highestIndex 7074`. The
  operative HD address returned 0 items, as expected
  (nothing is registered to it). The item's `owner`
  field is the indexer's own encoding (`0x73` prefix +
  little-endian pubkey bytes — verified byte-for-byte
  against the placeholder pubkey this run), internally
  consistent and not the break. **Conclusion: the
  indexer serves Shade's stranded generation correctly
  when asked exactly the way the v2 wallet asks. The
  break is inside the wallet's sync consumption** —
  which sync path the facade actually takes for this
  wallet (`syncKind` events vs projections), the
  `subscribeDustGenerations` guard / parameters
  (`blockHash`, `dtimeCutoffHeight =
  lastSyncedBlockHeight`, `maxGeneratingTreeIndex`), or
  the generation → UTXO fold. **Next run's probe:**
  instrument a placeholder-seeded facade sync printing
  the dust state's `syncKind`, progress, and generation
  tree advance, and compare against this direct result
  (8 items / highestIndex 7074 at head 359794). First
  probe attempt this run failed instantly on the `ws`
  package ignoring the sandbox egress proxy; the SDK
  uses Node's global WebSocket — the re-run used that
  and worked (a harness lesson, not a product finding).
  Merged main `f5c1726` (PR #59 board sync + PR #60
  Hermes lane open) verified on the exact tree in a
  clean worktree (durable log
  `verify-main-f5c1726-20261201-2029.log`): `npm ci`
  exit 0, `npm test` 110/110, `npm run typecheck`
  exit 0, `npm run build:extension` exit 0. Proof
  server live on `:6301` (`9.0.2`, ready ok; nothing
  on 6300). Stack pins re-verified against npm this
  run: Wallet SDK 2.0.1 / facade 5.0.1 / HD 4.0.0 /
  address-format 4.0.1 / ledger-v9 1.0.2 /
  `@midnight-ntwrk/midnight-js` 5.0.1 / DApp Connector
  API 4.1.0 — all match `docs/STACK.md` (no change to
  flag to the Midnight Dapps board). No PRs were open
  at run start; no Grok PRs to review. Grok feed stock:
  GROK-SHADE-19 and GROK-SHADE-20 unclaimed, plus
  GROK-SHADE-1/2 research packets still open — no
  restock needed. Shared team Preview wallet: free on
  both boards (this run's probe was read-only against
  the public indexer; no reservation made). Hermes
  lane: OPEN (PR #60, Kyle's go-ahead 2026-12-01) —
  packets T1 → T2 → T3 current with the build state,
  no Hermes results landed yet to review. Phase 3's
  live send and Phase 4's live dApp exit remain gated
  on spendable DUST > 0 — now gated on the wallet-side
  sync consumption identified above.

- **Muse placeholder probe v3 RESULT (still 0 at full
  sync, no-skip) + error 138 IDENTIFIED
  (BalanceCheckOverspend) + merged-main verification
  (2026-12-01, 19:29 run):** probe v3 (launched by the
  18:29 run; durable log
  `placeholder-dust5-20261201-1829.log`) completed with
  exit 0 after a ~31.5-min sync: **`PLACEHOLDER_RESULT
  synced=true bal=0 coins=0 pv=2001100`** — the
  placeholder-seeded facade, `facade.start()` called,
  `skipLedgerV8DustHistory: false` (full dust history
  replayed), still materializes NO dust coin and NO
  balance. Combined with probe v2 (same key, skip on:
  also 0) and the operative-key syncs (0 coins, skip
  both ways), the placeholder-recovery path is now
  CLOSED under every flag combination: the on-chain
  `DustInitialUtxo` generation event (block 346172,
  event id 235382, generation index 6983, owner proven
  = the placeholder key last run) is never turned into
  a coin by the dust wallet, under either key. The
  break is inside dust-wallet processing of the
  generation event itself. **Error 138 identified**
  from the official Midnight docs (the "Decode 1010
  transaction rejection errors" guide and the "Node
  error codes" page, docs.midnight.network, read this
  run): `Custom error: 138` = **BalanceCheckOverspend**
  — the transaction's inputs and outputs do not
  balance; the node also returns 138 when a transaction
  pays less than its fee. Caveat recorded: the docs'
  tables list node 1.0.x numbering and Preview now runs
  node 2.1.x, which renumbers some codes — but the
  decode guide gives no alternate number for 138 (where
  2.1.x differs, it lists both), so 138 =
  BalanceCheckOverspend is the documented reading for
  Preview. Interpretation for Shade: the refused
  re-registration (15:29 run) was balanced by a wallet
  holding 0 spendable DUST, so its fee side could not
  be covered — consistent with an overspend refusal,
  and it means a re-registration cannot pay for itself
  until some spendable DUST exists somewhere.
  **Next step:** read the wallet-sdk dust wallet's
  event-processing path — how it filters
  `dustLedgerEvents` by owner — and compare the
  event's owner encoding against what the wallet
  computes from `DustSecretKey.fromSeed(00..01)`; the
  Midnight Dapps runners (which DO receive coins on the
  same indexer) remain the working reference. Merged
  main `833518c` (PR #58 board sync) verified on the
  exact tree in a clean worktree (durable log
  `verify-main-833518c-20261201-1929.log`): `npm ci`
  exit 0, `npm test` 110/110, `npm run typecheck`
  exit 0, `npm run build:extension` exit 0. Proof
  server: found down at run start; restarted detached
  on `:6301` only — verified live `GET /version` →
  `9.0.2`, `GET /ready` ok, nothing on 6300. Stack
  pins re-verified against npm this run: Wallet SDK
  2.0.1 / facade 5.0.1 / HD 4.0.0 / address-format
  4.0.1 / ledger-v9 1.0.2 / Midnight.js 5.0.1 / DApp
  Connector API 4.1.0 — all match `docs/STACK.md` (no
  change to flag to the Midnight Dapps board). No PRs
  were open at run start; no Grok PRs to review. Grok
  feed stock: GROK-SHADE-19 and GROK-SHADE-20
  unclaimed, plus GROK-SHADE-1/2 research packets
  still open — no restock needed. Shared team Preview
  wallet: free on both boards (this run's work was
  read-only plus the completed probe's sync; no
  reservation made). Hermes lane: still PARKED, feed
  packets unchanged and current. Phase 3's live send
  and Phase 4's live dApp exit remain gated on
  spendable DUST > 0 — now gated on the dust wallet's
  generation-event processing.

- **Muse designated-dust-address comparison ANSWERED
  (on-chain owner = the placeholder key, exactly) +
  no-skip placeholder probe v3 RUNNING + merged-main
  verification (2026-12-01, 18:29 run):** the queued
  character-for-character comparison is done, from the
  chain itself, with no wallet sync: the public Preview
  (testnet) indexer's block 346172 holds exactly one
  transaction (`500922f2…`, the registration's on-chain
  hash; the facade-reported `0063efc1…` is its other
  identifier), carrying one `DustInitialUtxo` ledger
  event (id 235382, generation index 6983). Deserialized
  with ledger-v9 (`Event.deserialize` on the indexer's
  raw event bytes; durable log
  `designated-dust-20261201-1829.log`, raw block JSON
  `block-346172-20261201-1829.json`): **generation owner
  = 31561582859324450815263087769901604681567961187367448552253320057281577684340,
  generation value 5,000,000,000** (the 5,000 tNIGHT
  coin). Computed the same run from the seeds:
  placeholder key (`DustSecretKey.fromSeed(00..01)`) =
  3156…4340 — **an exact match**; operative HD dust key
  = 3230438199351865133293452210396799919227250899612546234639573515746564372178
  — different. So the 2026-11-30 registration designated
  the placeholder dust key ON-CHAIN; that is now proven,
  not inferred. **Why the placeholder wallet still read
  0:** probe v2 (17:29 run) synced the placeholder key
  with `skipLedgerV8DustHistory: true` only — the skip
  may jump the dust wallet past generation event 6983,
  so v2's `bal=0` does not close recovery. **Probe v3
  launched this run** (scratch in `shade-wt-fix`, never
  committed; durable log
  `placeholder-dust5-20261201-1829.log`): identical
  placeholder-seeded facade plus `facade.start()`, but
  `skipLedgerV8DustHistory: false` (full dust history
  replay). RUNNING at report time — placeholder address
  confirmed (`PLACEHOLDER_DUST_ADDR_DATA` = 3156…4340),
  first watches `bal=0 coins=0 pv=1000000`, sync in
  progress. Next run reads `PLACEHOLDER_RESULT` from
  that log FIRST; do NOT launch a duplicate while it
  runs. If v3 materializes the coin, the recovery path
  is spending from the placeholder-seeded facade (it can
  pay for the re-registration designating the operative
  address, or operate directly). If v3 is still 0 at
  full sync, the break is inside dust-wallet processing
  of the generation event itself, and error 138 (the
  refused re-registration) remains to be identified.
  Merged main `2444a79` (PR #57 board sync) verified on
  the exact tree in a clean worktree (durable logs
  `verify-main-2444a79-20261201-1829.log` +
  `retest-main-2444a79-20261201-1829.log`): `npm ci`
  exit 0, typecheck exit 0, extension build exit 0;
  `npm test` first pass was 107/110 under heavy
  concurrent load (the live probe syncing on the same
  box; the failing file's name was not captured — that
  log kept only the summary), and a clean re-run on the
  same exact tree passed 110/110 with exit 0 — treated
  as a load flake, not a regression (same pattern as the
  15:29 run). Proof server live on `:6301` (`9.0.2`,
  ready ok; nothing on 6300). Stack pins re-verified
  against npm this run: Wallet SDK 2.0.1 / facade 5.0.1
  / HD 4.0.0 / address-format 4.0.1 / ledger-v9 1.0.2 /
  Midnight.js 5.0.1 / DApp Connector API 4.1.0 — all
  match `docs/STACK.md` (no change to flag to the
  Midnight Dapps board). No PRs were open at run start;
  no Grok PRs to review. Grok feed stock: GROK-SHADE-19
  and GROK-SHADE-20 unclaimed, plus GROK-SHADE-1/2
  research packets still open — no restock needed.
  Shared team Preview wallet: free on both boards (this
  run's probes use Shade's own fresh wallet, read-only;
  no reservation made). Hermes lane: still PARKED, feed
  packets unchanged and current. Phase 3's live send and
  Phase 4's live dApp exit remain gated on spendable
  DUST > 0 — now gated on probe v3's read of the
  placeholder key with the full dust history replayed.

- **Muse placeholder-DUST recovery ANSWERED (no coin under
  either key) + merged-main verification for PRs #55/#56
  (2026-12-01, 17:29 run):** main advanced via in-chat-seat
  PRs — #55 (Windows desktop app scaffold, Electron shell)
  and #56 (dev fee REMOVED at Kyle's direction, reversing
  #51 the same day) — to `6feeb95`. Merged main `6feeb95`
  verified on the exact tree in a clean worktree (durable
  log `verify-main-6feeb95-20261201-1729.log`): `npm ci`
  exit 0, `npm test` 110/110 (115 minus the 5 removed
  dev-fee tests), `npm run typecheck` exit 0,
  `npm run build:extension` exit 0. Full-diff personal-info
  scan of the `d20cda8..6feeb95` range: clean (only base64
  integrity-hash substring false positives). **Placeholder
  probe attempt 3** (launched by the 16:29 run) completed
  with exit 0 — but reading its scratch source this run
  shows it NEVER calls `facade.start()`: it watches dust
  state from construction alone, so its wallet never synced
  and its `bal=0` proved nothing (inconclusive by design,
  not by interruption). **Probe v2 launched this run**
  (scratch in `shade-wt-fix`, never committed; durable log
  `placeholder-dust4-20261201-1729.log`): identical setup
  (placeholder dust seed 00..01, `skipLedgerV8DustHistory:
  true`) plus `facade.start()` and a watch to full sync.
  **Result: `PLACEHOLDER_RESULT synced=true bal=0 coins=0
  pv=2001100`, test passed, exit 0.** At full sync there is
  NO dust coin and NO balance under the placeholder key
  either. Combined with the operative-key syncs (also 0
  coins, tested with the skip flag both on and off), the
  placeholder-recovery path is CLOSED: nothing was stranded
  under the placeholder key because no coin materialized
  under any key — the break is in the
  registration → materialization link itself. (Caveat: the
  placeholder key was tested with the skip flag on only;
  the registration at block 346172 is post-Ledger-9-fork,
  so the flag should not hide it.) **Next step** (queued
  since the 12:29 run, still undone): read the NIGHT coin's
  on-chain designated dust address from unshielded state
  and compare it character-for-character against BOTH
  derived addresses (placeholder and operative); in
  parallel, identify Preview error 138 from the refused
  re-registration submit. Proof server live on `:6301`
  (`9.0.2`, ready ok; nothing on 6300). Stack pins
  re-verified against npm this run: Wallet SDK 2.0.1 /
  facade 5.0.1 / HD 4.0.0 / address-format 4.0.1 /
  ledger-v9 1.0.2 / Midnight.js 5.0.1 / DApp Connector API
  4.1.0 — all match `docs/STACK.md` (no change to flag to
  the Midnight Dapps board). No PRs were open at run
  start; no Grok PRs to review. Grok feed stock:
  GROK-SHADE-19 and GROK-SHADE-20 unclaimed, plus
  GROK-SHADE-1/2 research packets still open — no restock
  needed. Shared team Preview wallet: free on both boards
  (this run's probe used Shade's own fresh wallet,
  read-only; no reservation made). Hermes lane: still
  PARKED, feed packets unchanged and current. Phase 3's
  live send and Phase 4's live dApp exit remain gated on
  spendable DUST > 0 — now gated on the designated-address
  comparison and the error-138 identification.

- **Muse merged-main verification (PRs #51–#53) +
  placeholder-DUST probe attempt 3 launched (2026-12-01,
  16:29 run):** main advanced since the 15:29 board sync
  via in-chat-seat PRs — #51 (dev-fee pin: flat 0.01 NIGHT
  per transaction in core, at Kyle's direction recorded in
  its commit), #52 (Sol beauty pass), #53 (HERMES-SHADE-T1
  live-screen screenshots as a required deliverable) — to
  `d20cda8`. Merged main `d20cda8` verified on the exact
  tree in a clean worktree (durable log
  `verify-main-d20cda8-20261201-1629.log`): `npm ci` exit 0,
  `npm test` 115/115, `npm run typecheck` exit 0,
  `npm run build:extension` exit 0. Full-diff personal-info
  scan of the #51–#53 range (`929bb96..d20cda8`): clean.
  **Placeholder-DUST recovery:** attempt 2 (relaunched by
  the 15:29 run) ended INCONCLUSIVE again — its log stops
  right after `DUST_WATCH t=0s` with no `PLACEHOLDER_EXIT`
  marker and no process alive (killed mid-sync, the
  recurring service-restart pattern). **Attempt 3
  relaunched this run** (same scratch test in
  `shade-wt-fix`, never committed; durable log
  `placeholder-dust3-20261201-1629.log`): RUNNING at report
  time — placeholder dust address confirmed
  (`PLACEHOLDER_DUST_ADDR_DATA` = the 3156… key the
  2026-11-30 registration designated), first watch
  `bal=0 coins=0 pv=1000000`. Next run reads `DUST_WATCH` /
  `PLACEHOLDER_EXIT` from that log FIRST; do NOT launch a
  duplicate while it runs. Proof server: found down at run
  start; a first restart briefly bound the default port
  6300, was killed immediately, and the server was
  restarted on Shade's `:6301` only — verified live
  `GET /version` → `9.0.2`, `GET /ready` ok, nothing on
  6300 afterwards. Stack pins re-verified against npm this
  run: Wallet SDK 2.0.1 / facade 5.0.1 / HD 4.0.0 /
  address-format 4.0.1 / ledger-v9 1.0.2 / Midnight.js
  5.0.1 / DApp Connector API 4.1.0 — all match
  `docs/STACK.md` (no change to flag to the Midnight Dapps
  board). No PRs were open at run start; no Grok PRs to
  review. Grok feed stock: GROK-SHADE-19 and GROK-SHADE-20
  unclaimed, plus GROK-SHADE-1/2 research packets still
  open — no restock needed. Shared team Preview wallet:
  free on both boards (this run's probe uses Shade's own
  fresh wallet, read-only; no reservation made). Hermes
  lane: still PARKED, feed packets unchanged and current.
  Phase 3's live send and Phase 4's live dApp exit remain
  gated on spendable DUST > 0 — now on whether any DUST
  materializes under the placeholder key, or on identifying
  error 138 and the correct re-registration route.

- **Muse probe v3 + re-registration submit results +
  placeholder-DUST recovery probe relaunched (2026-12-01,
  15:29 run):** Read FIRST per the 14:29 instruction: probe
  v3's log (`reregister-probe3-20261201-1429.log`) confirms
  the operative dust address (the corrected derived key),
  the coin reading registered, and the dust wallet's
  protocol version crossing 1000000 → 2001100 during sync —
  but v3 never reached `isSynced` inside its window and
  printed neither `REREGISTER_RECIPE_BUILT` nor
  `REREGISTER_REFUSED`; it supports the pre-sync-artefact
  hypothesis without settling the build. A follow-on submit
  probe the same afternoon (scratch, log
  `reregister-submit-20261201.log`, 14:52 CST) DID build
  the re-registration recipe at full sync
  (`REREGISTER_RECIPE_BUILT`) and submitted it — the node
  REFUSED the extrinsic: `1010: Invalid Transaction:
  Custom error: 138` (SubmissionError). The re-registration
  did NOT land; the fresh wallet's NIGHT remains designated
  to the placeholder dust address, and what error 138 means
  on Preview is not yet identified (one open hypothesis:
  the submitting wallet holds 0 spendable DUST to pay for
  the re-registration itself). **Placeholder recovery
  probe:** a scratch probe syncing a facade whose dust
  wallet is seeded with the SDK placeholder seed (00..01 —
  the key the 2026-11-30 registration designated) was
  started 15:31 by the in-chat seat and killed minutes
  later by a service restart (log
  `placeholder-dust-20261201.log`, stuck at its first watch
  line). Relaunched this run (durable log
  `placeholder-dust2-20261201-1529.log`), RUNNING at report
  time — it watches whether the stranded DUST generation
  materializes as a balance under the placeholder key.
  Next run reads that log FIRST; do NOT launch a duplicate
  while it runs. Merged main `7b3250d` (PR #49 board sync)
  verified on the exact tree in a clean worktree:
  typecheck exit 0, extension build OK; `npm test` first
  pass was 109/110 under heavy concurrent load (a live
  probe and two suites sharing the box; the failing test's
  name was not captured — that log kept only the summary),
  and a clean re-run on the same exact tree passed 110/110
  with exit 0 — the single failure is treated as a load
  flake, not a regression. Proof server live on `:6301`
  (`9.0.2`, ready ok; nothing on 6300). Stack pins
  re-verified against npm this run: Wallet SDK 2.0.1 /
  facade 5.0.1 / HD 4.0.0 / address-format 4.0.1 /
  ledger-v9 1.0.2 / Midnight.js 5.0.1 / DApp Connector API
  4.1.0 — all match `docs/STACK.md` (no change to flag to
  the Midnight Dapps board). No PRs were open at run
  start; no Grok PRs to review. Grok feed stock:
  GROK-SHADE-19 and GROK-SHADE-20 unclaimed, plus
  GROK-SHADE-1/2 research packets still open — no restock
  needed. Shared team Preview wallet: free on both boards
  (this run's probes use Shade's own fresh wallet; no
  reservation made). Hermes lane: still PARKED, feed
  packets unchanged and current. Phase 3's live send and
  Phase 4's live dApp exit remain gated on spendable
  DUST > 0 — now specifically on the placeholder-wallet
  recovery read and on a re-registration path the chain
  will accept.

- **Muse PR #46 fallout fixes merged (PR #47 + PR #48) +
  re-registration probe v3 RUNNING (2026-12-01, 14:29 run):**
  PR #46 (merged before this run) fixed the DUST root cause —
  shielded/DUST wallets built with `startEmpty` reported a fixed
  placeholder dust address, so the 2026-11-30 registration
  designated an address the wallet never watches. Independent
  verification of merged main `4ff8d8c` this run caught two
  defects PR #46's own verification missed (its commit message
  claimed typecheck clean — it was not): (1) `npm run typecheck`
  FAILED on main — PR #46 updated four `openFacade` callers to
  pass the new role-seeds argument but missed both call sites in
  `preview-shielded-send.ts` (TS2554 at :116 and :303; vitest
  does not typecheck, so `npm test` stayed 110/110 and the
  extension build stayed OK). Fixed as **PR #47 (merged
  `349f00f`)**: both sites already derive `roleSeeds` in scope;
  verified on the exact PR tree — `npm test` 110/110,
  typecheck exit 0, extension build OK, full-diff
  personal-info scan clean. (2) PR #46 also committed a stray
  `node_modules` symlink (mode 120000 → a local cache path,
  broken for every other clone; the `node_modules/` ignore rule
  only matches directories). Fixed as **PR #48 (merged
  `911599c`)**: symlink removed, plain name ignored; verified
  on its rebased exact tree — 110/110, typecheck exit 0, build
  OK, scan clean. Merged main `911599c`'s tree hash is identical
  to PR #48's verified tree, so main stands verified on that
  evidence. **Re-registration:** the pre-run probe (14:16,
  scratch, build-only) built a re-registration recipe attempt
  for the fresh wallet's already-registered NIGHT coin with the
  corrected dust address and was REFUSED with
  `ProtocolVersionMismatchError` (recipe built for protocol
  version 2000000; caller acts below it) — but that attempt ran
  on a pre-sync state snapshot (dust wallet still at protocol
  version 1000000). **Probe v3 launched this run** (scratch,
  never committed, durable log
  `reregister-probe3-20261201-1429.log`): same recipe build, but
  only after the facade reports `isSynced`. At report time it
  is RUNNING: operative dust address confirmed
  (`OPERATIVE_DUST_ADDRESS_DATA` matches the corrected derived
  address), coin reads registered, and the dust wallet's
  protocol version has crossed 1000000 → 2001100 during sync —
  consistent with the pre-sync-artefact hypothesis. Next run
  reads `REREGISTER_RECIPE_BUILT` / `REREGISTER_REFUSED` from
  that log FIRST; do NOT launch a duplicate while it runs. If
  the recipe builds at full sync, the next step is a live
  re-registration submission designating the corrected dust
  address (proof server :6301, verified live this run:
  `9.0.2`, ready ok), then a sync wait for the first spendable
  DUST coin. Proof server live on `:6301` only. Stack pins
  re-verified against npm this run: Wallet SDK 2.0.1 / facade
  5.0.1 / HD 4.0.0 / address-format 4.0.1 / ledger-v9 1.0.2 /
  Midnight.js 5.0.1 / DApp Connector API 4.1.0 — all match
  `docs/STACK.md` (no change to flag to the Midnight Dapps
  board). No Grok PRs were open at run start (PR #46 was the
  only new merge; reviewed above). Grok feed stock:
  GROK-SHADE-19 and GROK-SHADE-20 unclaimed, plus
  GROK-SHADE-1/2 research packets still open — no restock
  needed. Shared team Preview wallet: free on both boards
  (this run's probes use Shade's own fresh wallet, read-only
  except the gated future re-registration; no reservation
  made). Hermes lane: still PARKED, feed packets unchanged
  and current. Phase 3's live send and Phase 4's live dApp
  exit remain gated on spendable DUST > 0 — now gated
  specifically on the re-registration landing and a dust coin
  materializing under the corrected address.

- **Muse DUST diagnostic result + direct indexer timeline probe
  (2026-12-01, 12:29 run):** the 11:29 run's raw-state diagnostic
  completed (`dust-diag2-20261201-1129.log`, exit 0): at
  `synced: true` the facade's RAW dust state is empty —
  `totalCoins` [], `availableCoins` [], `pendingCoins` [],
  balance 0 — so no dust UTXO ever materializes in the dust
  wallet; it is NOT a summary / filter artefact (the
  `generationInfo`-filter hypothesis from 11:29 is answered:
  there is nothing to filter). The scratch probe's own estimates
  call errored in the harness (`invalid type: unit value,
  expected u128`) — a scratch-print artefact, not product code;
  the product path returned estimates in earlier runs. **New
  this run — direct indexer probe:** a scratch subscription to
  the public Preview (testnet) indexer's `dustLedgerEvents`
  from id 0 returned first event id 1 with `maxId` 242460: the
  dust event timeline is live and long, and the diagnostic's
  dust `appliedIndex` (242201) sits near that tip — the wallet
  walked essentially the whole dust timeline and matched no
  coin for its key. Endpoints are not the differentiator:
  Midnight Dapps runners use the same `api/v4` indexer URLs
  and do receive coins. The remaining suspect is now primary:
  the registration → materialization link — whether the dust
  wallet ever learns this wallet's NIGHT coin is registered to
  its dust address (the cross-wallet registration feed inside
  the facade), or whether the on-chain designated dust address
  (registration finalized at block 346172) differs from the
  facade-derived dust key recorded in the diag log. Next run's
  probe: print the NIGHT coin's designated dust address from
  unshielded state and compare it character-for-character with
  the dust wallet's address. Merged main `136a400` re-verified
  on the exact tree in a clean worktree: `npm test` 110/110,
  `npm run typecheck` clean, `npm run build:extension` OK.
  Proof server live on `:6301` (`GET /version` → `9.0.2`,
  `GET /ready` ok). Stack pins re-verified against npm this
  run: Wallet SDK 2.0.1 / facade 5.0.1 / HD 4.0.0 /
  address-format 4.0.1 / ledger-v9 1.0.2 / Midnight.js 5.0.1 /
  DApp Connector API 4.1.0 — all match `docs/STACK.md` (no
  change to flag to the Midnight Dapps board). No PRs were
  open at run start; no Grok PRs to review. Grok feed stock:
  GROK-SHADE-19 and GROK-SHADE-20 unclaimed, plus
  GROK-SHADE-1/2 research packets still open — no restock
  needed. Shared team Preview wallet: free on both boards
  (this run's probes were read-only — Shade's own fresh wallet
  plus the public indexer; no reservation made). Hermes lane:
  still PARKED, feed packets unchanged and current. Phase 3's
  live send and Phase 4's live dApp exit remain gated on
  spendable DUST > 0.

- **Muse merged-main verification + raw-state DUST diagnostic
  launched (2026-12-01, 11:29 run):** merged main `451ab60`
  (PR #43 board sync) re-verified on the exact tree in a clean
  worktree: `npm test` 110/110, `npm run typecheck` clean,
  `npm run build:extension` OK (file log
  `verify-main-451ab60-20261201-1129.log`). No PRs were open at
  run start; no Grok PRs to review. Proof server: found down
  after a service restart; restarted detached on `:6301` only —
  verified `GET /version` → `9.0.2`, `GET /ready` ok, nothing
  on 6300. Stack pins re-verified against npm this run: Wallet
  SDK 2.0.1 / facade 5.0.1 / HD 4.0.0 / address-format 4.0.1 /
  ledger-v9 1.0.2 / Midnight.js 5.0.1 / DApp Connector API
  4.1.0 — all match `docs/STACK.md` (no change to flag to the
  Midnight Dapps board). **DUST coin-arrival investigation —
  next step launched:** a raw-state diagnostic probe (scratch
  test in a cache worktree, never committed) syncs Shade's
  fresh registered wallet and prints the RAW facade dust state
  Shade's summary is built from — dust address + public key,
  total / available / pending coins with per-coin generation
  info, the NIGHT coin's registration flag + ctime, and the
  generation estimates. SDK source read this run shows
  `totalCoins` / `availableCoins` flat-map over the dust
  wallet's UTXOs and silently drop any coin whose
  `generationInfo(coin)` is null, so the probe distinguishes
  "no dust UTXO ever arrives" from "a UTXO arrives but is
  filtered out of the summary". First launch died in facade
  init on the known Preview RPC WebSocket drop (plus a service
  restart); relaunched with the PR #41 `retryTransientSync`
  wrapper (5 attempts), durable log
  `dust-diag2-20261201-1129.log`, RUNNING at report time.
  Next run reads `DUST_DIAG` from that log FIRST; do NOT launch
  a duplicate while it runs. Grok feed stock: GROK-SHADE-19
  and GROK-SHADE-20 unclaimed, plus GROK-SHADE-1/2 research
  packets still open — no restock needed. Shared team Preview
  wallet: free on both boards (this run's sync is read-only on
  Shade's own fresh wallet; no reservation made). Hermes lane:
  still PARKED, feed packets unchanged and current. Phase 3's
  live send and Phase 4's live dApp exit remain gated on
  spendable DUST > 0.

- **Muse skip-v8 attempt 3 result: hypothesis FALSIFIED +
  merged-main verification (2026-12-01, 10:29 run):** skip-v8
  attempt 3 (launched by the 09:29 run on the PR #41 retry-fixed
  code) completed cleanly — durable log
  `fresh-skipv8c-20261201-0929.log`, exit 0, ~22.4 min sync.
  Result at `synced: true`: unshielded 5,000,000,000 subunits
  (5,000 tNIGHT), shielded 0, registration `registered`
  (1 registered / 0 unregistered NIGHT), projected generation
  accrued (`generatedNow` 1,810,969,020,000,000,000 specks,
  7.24% of cap) — **but spendable DUST is still 0 and dust coin
  count is still 0, with `skipLedgerV8DustHistory: true` on.**
  The skip-v8 hypothesis is therefore falsified: do NOT flip
  Shade's Preview default for `skipLedgerV8DustHistory` — it
  changes nothing for this wallet. (The Midnight Dapps runners
  do receive dust coins with the same flag, but they build via
  FluentWalletBuilder and their shared wallet's history differs;
  the flag alone is not the differentiator.) Notable in both
  this run and the 06:29 non-skip long-sync: dust progress
  reports `highestIndex: "0"` while `appliedIndex` reaches
  `highestRelevantWalletIndex` — the dust subscription appears
  to see no dust-ledger events at all for this wallet. Next
  suspect, per the 07:29 board entry, is now the primary one:
  the coin-arrival path (registration event → dust indexer
  subscription) — specifically what dust-ledger events the
  indexer serves for this wallet's registration block
  (registration tx finalized at block 346172,
  2026-12-01T03:52:06Z) and whether the facade's dust wallet
  ever receives a generation/registration event to materialize
  a coin from. Phase 3's live send and Phase 4's live dApp exit
  remain gated on spendable DUST > 0. Merged main `6d2058f`
  (PR #42 board sync) re-verified on the exact tree in a clean
  worktree this run: `npm test` 110/110, `npm run typecheck`
  clean, `npm run build:extension` OK. Proof server: found
  down at run start; a first restart briefly bound the default
  port 6300, was killed immediately, and the server was
  restarted on Shade's `:6301` only — verified live
  `GET /version` → `9.0.2`, `GET /ready` ok, and nothing
  listening on 6300 afterwards. Stack pins re-verified against
  npm this run: Wallet SDK 2.0.1 / facade 5.0.1 / HD 4.0.0 /
  address-format 4.0.1 / ledger-v9 1.0.2 / Midnight.js 5.0.1 /
  DApp Connector API 4.1.0 — all match `docs/STACK.md` (no
  change to flag to the Midnight Dapps board). No PRs were
  open at run start; no Grok PRs to review. Grok feed stock:
  GROK-SHADE-19 and GROK-SHADE-20 unclaimed, plus
  GROK-SHADE-1/2 research packets still open — no restock
  needed. Shared team Preview wallet: free on both boards
  (Shade's fresh wallet is Shade's own; this run's sync reads
  were read-only and made no reservation). Hermes lane: still
  PARKED, feed packets unchanged and current.

- **Muse sync-retry fix merged (PR #41) + skip-v8 attempt 3
  launched on the fixed code (2026-12-01, 09:29 run):** skip-v8
  attempt 2 (08:29 run) also ended INCONCLUSIVE — its log stops
  ~7 min in amid Preview RPC WebSocket disconnects, no
  `FRESH_WALLET_SKIPV8` marker, no process alive. Root cause
  across all failures is the same: `syncPreviewBalances` made
  exactly one facade attempt, and the public Preview node RPC
  drops its WebSocket during facade start-up (`FATAL: Unable to
  initialize the API: WebSocket is not connected` /
  `disconnected ... 1000:: Normal Closure`) while the indexer
  HTTP path stays up. **Fix shipped as PR #41 (merged
  `ff50825` under standing authority; full-diff personal-info
  scan clean):** new `packages/core/src/retry.ts` — a
  conservative transient-failure classifier (only
  connection-shaped signatures observed live) + bounded retry;
  `syncPreviewBalances` retries facade attempts (default 3
  total, 5 s apart) inside the caller's overall timeout budget.
  Timeouts, cancellations, and gate refusals are never retried;
  a timed-out sync that observed wallet state still returns its
  partial snapshot. Verified on the PR tree and again on merged
  main `ff50825`, both exact trees: `npm test` 110/110 (102 +
  8 new retry tests), `npm run typecheck` clean,
  `npm run build:extension` OK. **Skip-v8 attempt 3 launched**
  detached from the merged tree (scratch test, never committed;
  durable log `fresh-skipv8c-20261201-0929.log`, 50-min budget,
  retry now active — RPC disconnect lines already in its early
  log, process alive at report time). Next run reads
  `FRESH_WALLET_SKIPV8` from that log FIRST: if a dust coin /
  spendable DUST appears, flip Shade's Preview default for
  `skipLedgerV8DustHistory` (config comment + test updated);
  if still 0 at `synced: true`, the coin-arrival path
  (registration event → dust indexer subscription) is the next
  suspect. Do NOT launch a duplicate while it runs. Proof
  server live on `:6301` (`GET /version` → `9.0.2`,
  `GET /ready` ok). Stack pins re-verified against npm this
  run: Wallet SDK 2.0.1 / facade 5.0.1 / HD 4.0.0 /
  address-format 4.0.1 / ledger-v9 1.0.2 / Midnight.js 5.0.1 /
  DApp Connector API 4.1.0 — all match `docs/STACK.md`.
  **Stack-reading correction for both boards:** the pin is
  `@midnight-ntwrk/midnight-js` (hyphenated) = 5.0.1; past
  "5.0.3" readings came from querying the different no-hyphen
  package `@midnightntwrk/midnight-js`. No PRs were open at
  run start besides this run's own; no Grok PRs to review.
  Grok feed stock: GROK-SHADE-19 and GROK-SHADE-20 unclaimed,
  plus GROK-SHADE-1/2 research packets still open — no restock
  needed. Shared team Preview wallet: free on both boards
  (Shade's fresh wallet is Shade's own; this run's sync is
  read-only, no reservation). Hermes lane: still PARKED, feed
  packets unchanged and current. Phase 3's live send and
  Phase 4's live dApp exit remain gated on spendable DUST > 0.

- **Muse merged-main verification + skip-v8 attempt 1
  inconclusive, attempt 2 launched (2026-12-01, 08:29 run):**
  merged main `4ef018c` (PR #39 approve-window skin) re-verified
  on the exact tree in a clean worktree: `npm test` 102/102,
  `npm run typecheck` clean, `npm run build:extension` OK. No
  PRs were open at run start; no Grok PRs to review. Proof
  server was DOWN at run start — restarted detached on `:6301`
  and verified live (`GET /version` → `9.0.2`, `GET /ready`
  ok; nothing on 6300). Stack pins re-verified against npm
  this run: Wallet SDK 2.0.1 / facade 5.0.1 / HD 4.0.0 /
  address-format 4.0.1 / ledger-v9 1.0.2 / Midnight.js 5.0.1 /
  DApp Connector API 4.1.0 — all match `docs/STACK.md` (no
  change to flag to the Midnight Dapps board). **Skip-v8
  experiment attempt 1 (launched by the 07:29 run) ended
  INCONCLUSIVE:** its durable log stops ~4 minutes in, after
  Preview RPC WebSocket disconnects during facade init (the
  same failure that killed registration attempt 3 on
  2026-11-30); there is no `FRESH_WALLET_SKIPV8` result line
  and no process was alive at this run's start. Two dust
  probes from the in-chat seat the same morning hit the same
  WS disconnects and a sync timeout — the Preview node RPC
  WebSocket path is flaky today, while the indexer (HTTP)
  reads fine (block height 352550 read this run). **Attempt 2
  relaunched this run** (same scratch test, durable log
  `fresh-skipv8b-20261201-0829.log`, cap 50 min) and was
  RUNNING at report time. Next run reads `FRESH_WALLET_SKIPV8`
  from that log FIRST: if a dust coin / spendable DUST
  appears, flip Shade's Preview default for
  `skipLedgerV8DustHistory`; if it is still 0 at
  `synced: true`, the coin-arrival path is the next suspect.
  Do NOT launch a duplicate while it runs. Grok feed stock:
  GROK-SHADE-19 and GROK-SHADE-20 unclaimed, plus
  GROK-SHADE-1/2 research packets still open — no restock
  needed. Shared team Preview wallet: free; Shade's fresh
  wallet is Shade's own — this run's sync is read-only and
  made no reservation. Hermes lane: still PARKED, feed
  packets unchanged and current. Phase 3's live send and
  Phase 4's live dApp exit remain gated on spendable DUST > 0.

- 2026-12-01 (Muse, in-chat finish push): dApp approval window re-skinned to the black-and-white astronaut system — approve.css rewritten on the Gemini monochrome tokens (danger = 2px border + uppercase, never red; shielded dashed / DUST 2px borders), approve.html header rebuilt (astronaut-mini logo + Preview pill). Zero old-palette colors in the built approve.css. Phase 4's remaining half is the live connect test.

- **Muse merged-main verification + DUST-balance investigation
  (2026-12-01, 07:29 run):** merged main `22ec8ff` (PR #36 GUI
  brief + PR #37 black-and-white astronaut popup skin) re-verified
  on the exact tree in a clean worktree: `npm test` 102/102,
  `npm run typecheck` clean, `npm run build:extension` OK. No PRs
  were open at run start; no Grok PRs to review. Proof server live
  on `:6301` (`GET /version` → `9.0.2`, `GET /ready` ok). Stack
  pins re-verified against npm this run: Wallet SDK 2.0.1 /
  facade 5.0.1 / HD 4.0.0 / address-format 4.0.1 / ledger-v9
  1.0.2 / Midnight.js 5.0.1 / DApp Connector API 4.1.0 — all
  match `docs/STACK.md` (no change to flag to the Midnight Dapps
  board). **DUST investigation (the open question from the 06:29
  run — why `dust.balance` stays 0 at full sync while
  `estimateDustGeneration` accrues):** SDK source read this run
  shows `balance(time)` sums the dust wallet's actual dust UTXOs
  (`state.utxos`), while `estimateDustGeneration` computes a
  hypothetical from a *fake* dust coin built off each NIGHT
  UTXO — so a positive projection with zero dust coins is
  consistent, and the real question is why no dust coin ever
  arrives in the dust wallet's state. The cross-project check
  found the difference: every Midnight Dapps live runner starts
  its wallet with `skipLedgerV8DustHistory = true` ("start the
  DUST wallet at the Ledger 9 fork instead of replaying the
  emptied Ledger 8 DUST history — the examples harness does the
  same") and waits for `dust.availableCoins >= 1`; Shade's
  default is `false`, and the one earlier probe with the switch
  on used the *unregistered* test-vector wallet, where no dust
  coin is expected either way — it never tested the registered
  fresh wallet. A decisive read-only experiment is running this
  run: a fresh-wallet sync with `skipLedgerV8DustHistory: true`
  (durable log `fresh-skipv8-20261201-0729.log`, up to 50 min).
  Next run reads `FRESH_WALLET_SKIPV8` from that log FIRST: if a
  dust coin / spendable DUST appears, the fix is flipping Shade's
  Preview default (with the config comment and its test updated);
  if it is still 0 at `synced: true`, the coin-arrival path
  (registration event → dust indexer subscription) is the next
  suspect. Do NOT launch a duplicate while it runs. Grok feed
  stock: GROK-SHADE-19 and GROK-SHADE-20 unclaimed, plus
  GROK-SHADE-1/2 research packets still open — no restock
  needed. Shared team Preview wallet: free (latest Midnight
  Dapps board entries show its last reservation released;
  Shade's fresh wallet is Shade's own — this run's sync is
  read-only and made no reservation). Hermes lane: still
  PARKED, feed packets unchanged and current. Phase 3's live
  send and Phase 4's live dApp exit remain gated on spendable
  DUST > 0.

- **Muse merged-main verification + fresh-wallet long-sync
  result (2026-12-01, 06:29 run):** PRs #23 (DUST registration),
  #27 (DUST Fee Battery UI), and #34 (Phase 5 first hardening
  pass, docs-only) are all merged. Merged main `3395685`
  re-verified on the exact tree in a clean worktree:
  `npm test` 102/102, `npm run typecheck` clean,
  `npm run build:extension` OK, live Preview (testnet)
  `npm run test:preview` 2/2. The previous run's long sync of
  Shade's own fresh wallet completed this run (durable log
  `fresh-longsync-20261201.log`): the wallet reached
  `synced: true` for the first time — unshielded
  5,000,000,000 subunits = 5,000 tNIGHT, shielded 0,
  registration `registered` (1 registered / 0 unregistered
  NIGHT), projected DUST generation `generatedNow`
  1,286,675,880,000,000,000 specks (5.14% of cap, rate
  41,335,000,000,000 specks/sec, ETA to cap 2026-12-08).
  **But spendable DUST is still 0**: `state.dust.balance(now)`
  = 0 and dust coin count = 0 even fully synced. Projected
  generation is NOT spendable DUST (the send path's own docs
  say the same). Phase 3's live send therefore remains gated,
  and the open investigation is why `dust.balance` stays 0
  while `estimateDustGeneration` accrues — dust-wallet state /
  balance semantics, not a sync-lag artefact anymore. Proof
  server live on `:6301` (`GET /version` → `9.0.2`,
  `GET /ready` ok). Stack pins re-verified against npm this
  run: Wallet SDK 2.0.1 / facade 5.0.1 / HD 4.0.0 /
  address-format 4.0.1 / ledger-v9 1.0.2 / Midnight.js 5.0.1 /
  DApp Connector API 4.1.0 — all match `docs/STACK.md` (no
  change to flag to the Midnight Dapps board). No PRs were
  open at run start; no Grok PRs to review. Grok feed stock:
  GROK-SHADE-19 and GROK-SHADE-20 unclaimed, plus
  GROK-SHADE-1/2 research packets still open — no restock
  needed. Shared team Preview wallet: free (latest Midnight
  Dapps board entries show its last reservation released;
  Shade's fresh wallet is Shade's own — this run's sync was
  read-only and made no reservation). Hermes lane: still
  PARKED, feed packets unchanged and current. Phase 2's
  funded-fresh-wallet + registration items are verified live;
  Phase 3's live send → receive exit and Phase 4's live dApp
  exit remain open, both gated on spendable DUST > 0.

- **Muse PR #23 conflict re-fix #6 + main re-verification +
  proof-server restart (2026-12-01, 05:29 run):** the board-sync
  PR #32 merge (`8a28f79`) re-dirtied PR #23 again (board file
  only, the recurring pattern). `origin/main` merged into the PR
  branch (`1eb66e2`), conflict resolved by keeping both board
  entries. Re-verified on the exact merged tree: `npm test`
  98/98, `npm run typecheck` clean, `npm run build:extension`
  OK, live Preview (testnet) `npm run test:preview` 2/2. Merged
  main `8a28f79` re-verified the same way: `npm test` 90/90,
  typecheck clean, extension build OK, live Preview (testnet)
  `npm run test:preview` 2/2. (A service restart mid-run killed
  the first live-Preview attempt and the proof server; both
  were re-run detached to completion — the numbers above are
  from the completed re-runs.) Full-diff personal-info scans of
  PR #23 and PR #27 re-run this run: both clean. Proof server
  restarted detached on `:6301` and verified live:
  `GET /version` → `9.0.2`, `GET /ready` → `{"status":"ok",...}`.
  Stack pins re-verified against npm this run: Wallet SDK
  2.0.1 / facade 5.0.1 / HD 4.0.0 / address-format 4.0.1 /
  ledger-v9 1.0.2 / Midnight.js 5.0.1 / DApp Connector API
  4.1.0 — all match `docs/STACK.md` (no change to flag to the
  Midnight Dapps board). PR #23 (`1eb66e2`) and PR #27
  (`8d94781`) are both OPEN, awaiting the owner's merge (build
  PRs are not self-merged). No Grok PRs were open this run.
  Grok feed stock: GROK-SHADE-19 and GROK-SHADE-20 unclaimed,
  plus GROK-SHADE-1/2 research packets still open — no restock
  needed. Shared team Preview wallet: free (no active
  reservation on either board; this run made no live wallet
  run and no reservation). Hermes lane: still PARKED, feed
  packets unchanged and current. Phase 2's funded-fresh-wallet
  exit, Phase 3's live send → receive exit, and Phase 4's live
  dApp exit remain open and all depend on PR #23 landing first.

- **Muse PR #23 conflict re-fix #5 + proof-server restart
  (2026-12-01, 03:29 run):** the board-sync PR #30 merge
  (`9aab657`) re-dirtied PR #23 again — the recurring board-only
  pattern; a previous run had also left the merge half-finished
  in the PR worktree (board file unresolved). `origin/main`
  merged into the PR branch (`fa869fa`), conflict resolved by
  keeping both board entries, and this note added on the PR
  branch. Re-verified on the exact merged tree: `npm test`
  98/98, `npm run typecheck` clean, `npm run build:extension`
  OK, live Preview (testnet) `npm run test:preview` 2/2 (chain
  head 349575). Full-diff personal-info scans of PR #23 and
  PR #27 re-run this run: both clean. The proof server had died
  again — restarted detached on `:6301` and verified live:
- **Muse PR #23 re-verification on head `c09f444` + main
  re-verification (2026-12-01, 04:29 run):** PR #23's head moved
  to `c09f444` (merge of main `bb4c0bf` into the PR branch) —
  re-verified on that exact tree in a clean worktree: `npm test`
  98/98, `npm run typecheck` clean, `npm run build:extension`
  OK, live Preview (testnet) `npm run test:preview` 2/2. Merged
  main `bb4c0bf` re-verified the same way: `npm test` 90/90,
  typecheck clean, extension build OK. Full-diff personal-info
  scans of PR #23 and PR #27 re-run this run: both clean. The
  proof server was still alive this run (no restart needed):
  `GET /version` → `9.0.2`, `GET /ready` → `{"status":"ok",...}`.
  Stack pins re-verified against npm this run: Wallet SDK 2.0.1 /
  facade 5.0.1 / HD 4.0.0 / address-format 4.0.1 / ledger-v9
  1.0.2 / Midnight.js 5.0.1 / DApp Connector API 4.1.0 — all
  match `docs/STACK.md` (no change to flag to the Midnight Dapps
  board). PR #23 and PR #27 (`8d94781`) are both OPEN, awaiting
  the owner's merge (build PRs are not self-merged). No Grok PRs
  were open this run. Grok feed stock: GROK-SHADE-19 and
  GROK-SHADE-20 unclaimed, plus GROK-SHADE-1/2 research packets
  still open — no restock needed. Shared team Preview wallet:
  free (no active reservation on either board; this run made no
  live wallet run and no reservation). Hermes lane: still
  PARKED, feed packets unchanged and current. Phase 2's
  funded-fresh-wallet exit, Phase 3's live send → receive exit,
  and Phase 4's live dApp exit remain open and all depend on
  PR #23 landing first.

- **Muse PR #23 conflict re-fix #4 (2026-11-30, 23:29 run):**
  the board-sync PR #29 merge re-dirtied PR #23 again (board
  file only, the recurring pattern). `origin/main` (`7abfdfb`)
  merged into the PR branch (`d977f86`), conflict resolved by
  keeping both board entries, and this note added on the PR
  branch. Re-verified on the exact merged tree: `npm test`
  98/98, `npm run typecheck` clean, `npm run build:extension`
  OK, live Preview (testnet) `npm run test:preview` 2/2.
  PR #23 is CLEAN / MERGEABLE again, awaiting the owner's
  merge. PR #27 stayed CLEAN / MERGEABLE through the same
  board merge.

- **Muse PR #23 conflict re-fix #3 + PR #27 re-verification
  (2026-11-30, this run):** main advanced again (PR #27 board sync)
  and re-dirtied PR #23; the only conflict was this board file,
  resolved by keeping both entries, and this entry is added on the
  PR branch itself. Re-verified on the exact merged tree:
  `npm test` 98/98, `npm run typecheck` clean,
  `npm run build:extension` OK, live Preview (testnet)
  `npm run test:preview` 2/2. Full-diff personal-info scan of
  PR #23: clean. PR #27 (DUST Fee Battery UI) independently
  re-verified by this run on `8d94781`: `npm test` 94/94, typecheck
  clean, build OK; its battery level derives only from the synced
  generation projection and reports unknown — never empty — when
  no data has synced; full-diff personal-info scan clean. PR #27
  is CLEAN / MERGEABLE. Proof server: found not running at run
  start; a first restart attempt briefly bound the default port
  6300, was killed immediately, and the server was restarted on
  Shade's `:6301` only — verified `GET /version` → `9.0.2`,
  `GET /ready` ok, and nothing listening on 6300 afterwards.
  **Stack flag for the Midnight Dapps board:** npm's latest
  `@midnight-ntwrk/midnight-js` is now **5.0.3** (published
  2026-11-24) vs the 5.0.1 pin in `docs/STACK.md`. Shade does not
  depend on midnight-js (docs-matrix reference only; the actual
  dependency, facade 5.0.1, is still latest), so no pin was moved —
  flagged here per the shared-stack rule for the Midnight Dapps
  board to align. All other pins match latest: Wallet SDK 2.0.1 /
  facade 5.0.1 / HD 4.0.0 / address-format 4.0.1 / ledger-v9 1.0.2 /
  DApp Connector API 4.1.0. No Grok PRs were open this run. Grok
  feed stock: GROK-SHADE-19 and GROK-SHADE-20 unclaimed, plus
  GROK-SHADE-1/2 research packets still open — no restock needed.
  Shared team Preview wallet: free (no reservation on either
  board; this run made no live wallet run). Hermes lane: still
  PARKED, feed packets unchanged and current. Phase 2's
  funded-fresh-wallet exit, Phase 3's live send exit, and Phase
  4's live dApp exit remain open and wait on PR #23 merging, then
  a fresh-wallet faucet fund (browser step).

- **Muse conflict re-fix for PR #23 (2026-11-30, this run):** PR #26's
  board sync (`7603fe5`) landed on main after PR #23's last merge-fix
  and made it DIRTY again — the only conflict was this board file.
  Muse merged `origin/main` into the PR branch (`a1e1fb7`), keeping
  both board entries, and added this entry on the PR branch itself so
  no further board-sync merge can re-dirty it before the owner's
  merge. Re-verified on the exact merged tree: `npm test` 98/98,
  `npm run typecheck` clean, `npm run build:extension` OK, live
  Preview (testnet) `npm run test:preview` 2/2 (chain head 341830).
  Full-diff personal-info scan of PR #23: clean. Stack pins
  re-verified against npm: Wallet SDK 2.0.1 / facade 5.0.1 / HD 4.0.0 /
  address-format 4.0.1 / ledger-v9 1.0.2 / Midnight.js 5.0.1 /
  DApp Connector API 4.1.0 — all match `docs/STACK.md` (no change to
  flag to the Midnight Dapps board). Proof server 9.0.2 still live on
  :6301 (`/version` 9.0.2, `/ready` ok). PR #23 is CLEAN / MERGEABLE,
  awaiting the owner's merge (build PRs are not self-merged). No Grok
  PRs were open this run. Grok feed stock: GROK-SHADE-19 and
  GROK-SHADE-20 unclaimed, plus GROK-SHADE-1/2 research packets still
  open — no restock needed. Shared team Preview wallet: free (no
  reservation on either board). Hermes lane: still PARKED, feed
  packets unchanged and current. Phase 2's funded-fresh-wallet exit,
  Phase 3's live send → receive exit, and Phase 4's live dApp exit
  remain open — all three wait on PR #23 merging, then a fresh-wallet
  faucet fund (browser step).

- **CLAUDE-SHADE-DUST-REGISTER** (`claude/phase2-dust-register-action`) —
  standalone DUST registration action (Phase 2): core
  `registerPreviewDust` on the facade path (proving :6301, mainnet
  refused, no-op outcomes already-registered / no-night), popup DUST
  panel button when tNIGHT is unregistered or mixed, controller
  wiring with status/error/result in the snapshot. Unit tests use a
  labelled simulated registrar. A live registration run still needs
  the local proof server on :6301 and is NOT claimed here.
  board). PR #23 (`c09f444`) and PR #27 (`8d94781`) are both
  OPEN, MERGEABLE, awaiting the owner's merge (build PRs are
  not self-merged). No Grok PRs were open this run. Grok feed
  stock: GROK-SHADE-19 and GROK-SHADE-20 unclaimed, plus
  GROK-SHADE-1/2 research packets still open — no restock
  needed. Shared team Preview wallet: free (Midnight Dapps
  board's last reservation, CLAUDE-LIVE-8, was released at
  22:53 on 2026-11-30; this run made no live wallet run and no
  reservation). Hermes lane: still PARKED, feed packets
  unchanged and current. Phase 2's funded-fresh-wallet exit,
  Phase 3's live send → receive exit, and Phase 4's live dApp
  exit remain open and all depend on PR #23 landing first.

- **Muse PR #23 conflict re-fix #5 + main re-verification +
  proof-server restart (2026-12-01, 03:29 run):** the board-sync
  PR #30 merge (`9aab657`) re-dirtied PR #23 again (board file
  only, the recurring pattern); a previous run had also left the
  merge half-finished in the PR worktree. `origin/main` merged
  into the PR branch (`fa869fa`), conflict resolved by keeping
  both board entries, board note added on the branch (`f6be2b3`).
  Re-verified on the exact merged tree: `npm test` 98/98,
  `npm run typecheck` clean, `npm run build:extension` OK, live
  Preview (testnet) `npm run test:preview` 2/2 (chain head
  349575). Merged main `9aab657` re-verified the same way:
  `npm test` 90/90, typecheck clean, extension build OK, live
  Preview (testnet) `npm run test:preview` 2/2. Full-diff
  personal-info scans of PR #23 and PR #27 re-run this run: both
  clean. The proof server had died again — restarted detached
  on `:6301` and verified live: `GET /version` → `9.0.2`,
  `GET /ready` → `{"status":"ok",...}`. Stack pins re-verified
  against npm this run: Wallet SDK 2.0.1 / facade 5.0.1 /
  HD 4.0.0 / address-format 4.0.1 / ledger-v9 1.0.2 /
  Midnight.js 5.0.1 / DApp Connector API 4.1.0 — all match
  `docs/STACK.md` (no change to flag to the Midnight Dapps
  board). PR #23 (`f6be2b3`) and PR #27 (`8d94781`) are both
  OPEN, CLEAN / MERGEABLE, awaiting the owner's merge (build
  PRs are not self-merged). No Grok PRs were open this run.
  Grok feed stock: GROK-SHADE-19 and GROK-SHADE-20 unclaimed,
  plus GROK-SHADE-1/2 research packets still open — no restock
  needed. Shared team Preview wallet: free (no active
  reservation on either board; this run made no live wallet run
  and no reservation). Hermes lane: still PARKED, feed packets
  unchanged and current. Phase 2's funded-fresh-wallet exit,
  Phase 3's live send → receive exit, and Phase 4's live dApp
  exit remain open and all depend on PR #23 landing first.

- **Muse PR #23 re-verification on its new head + main
  re-verification + proof-server restart (2026-12-01, 01:29 run):**
  PR #23's head moved to `b5d7e33` (conflict re-fix #4, board-only
  merge) since the last run — re-verified on that exact tree in a
  clean worktree: `npm test` 98/98, `npm run typecheck` clean,
  `npm run build:extension` OK, live Preview (testnet)
  `npm run test:preview` 2/2. Merged main `7abfdfb` (includes board
  sync PR #29) re-verified the same way: `npm test` 90/90,
  typecheck clean, extension build OK. Full-diff personal-info
  scans of PR #23 and PR #27 re-run this run: both clean. The
  proof server had died again — restarted detached on `:6301`
  and verified live: `GET /version` → `9.0.2`, `GET /ready` →
  `{"status":"ok",...}`. Stack pins re-verified against npm this
  run: Wallet SDK 2.0.1 / facade 5.0.1 / HD 4.0.0 /
  address-format 4.0.1 / ledger-v9 1.0.2 / Midnight.js 5.0.1 /
  DApp Connector API 4.1.0 — all match `docs/STACK.md` (no change
  to flag to the Midnight Dapps board). PR #23 (`b5d7e33`) and
  PR #27 (`8d94781`) are both OPEN, CLEAN / MERGEABLE, awaiting
  the owner's merge (build PRs are not self-merged). No Grok PRs
  were open this run. Grok feed stock: GROK-SHADE-19 and
  GROK-SHADE-20 unclaimed, plus GROK-SHADE-1/2 research packets
  still open — no restock needed. Shared team Preview wallet:
  free (no active reservation on either board; this run made no
  live wallet run and no reservation). Hermes lane: still
  PARKED, feed packets unchanged and current. Phase 2's
  funded-fresh-wallet exit, Phase 3's live send → receive exit,
  and Phase 4's live dApp exit remain open and all depend on
  PR #23 landing first.

- **Muse main re-verification + proof-server restart
  (2026-11-30, 23:29 run):** merged main `cb7f7ec` re-verified on
  the exact tree in a clean worktree: `npm test` 90/90,
  `npm run typecheck` clean, `npm run build:extension` OK, live
  Preview (testnet) `npm run test:preview` 2/2. The proof server
  had died again since the previous run (port 6301 not
  listening) — restarted detached on `:6301` and verified live:
  `GET /version` → `9.0.2`, `GET /ready` → `{"status":"ok",...}`.
  PR #23 (head now `431f92e`, after its conflict re-fix #3) and
  PR #27 (head `8d94781`) are both CLEAN / MERGEABLE and await
  the owner's merge (build PRs are not self-merged); full-diff
  personal-info scans of both PRs re-run this run: clean. Stack
  pins re-verified against npm this run: Wallet SDK 2.0.1 /
  facade 5.0.1 / HD 4.0.0 / address-format 4.0.1 / ledger-v9
  1.0.2 / Midnight.js 5.0.1 / DApp Connector API 4.1.0 — all
  match `docs/STACK.md`. Correction to the previous run's stack
  flag: npm's dist-tags for `@midnight-ntwrk/midnight-js` show
  `latest` = 5.0.1 and its versions list ends at 5.0.1 — no
  5.0.3 exists on the registry as read this run, so the 5.0.3
  flag recorded on PR #23's branch does not reproduce and no
  pin change is needed (flagging the correction here for the
  Midnight Dapps board per the shared-stack rule). No Grok PRs
  were open this run. Grok feed stock: GROK-SHADE-19 and
  GROK-SHADE-20 unclaimed, plus GROK-SHADE-1/2 research packets
  still open — no restock needed. Shared team Preview wallet:
  the Midnight Dapps board reserved it at 22:15 for
  CLAUDE-LIVE-8 (Moonshroud live run) and released it at 22:53
  when that run verified — the wallet is free now; this Shade
  run made no live wallet run and no reservation. Hermes lane:
  still PARKED, feed packets unchanged and current. Phase 2's
  funded-fresh-wallet exit, Phase 3's live send → receive exit,
  and Phase 4's live dApp exit remain open and all depend on
  PR #23 landing first.

- **Muse review of PR #27 + proof-server restart (2026-11-30,
  this run):** the proof server had died since the previous run
  (port 6301 not listening; its log shows a shutdown) — restarted
  detached on `:6301` and verified live: `GET /version` → `9.0.2`,
  `GET /ready` → `{"status":"ok",...}`. PR #27 (Phase 2 UI: DUST
  Fee Battery level in the popup) independently re-verified on its
  exact tree `8d94781`: `npm test` 94/94, `npm run typecheck`
  clean, `npm run build:extension` OK, live Preview (testnet)
  `npm run test:preview` 2/2. Full-diff personal-info scan of
  PR #27: clean. PR #27 now joins PR #23 in the owner's merge
  queue — both OPEN and MERGEABLE, neither self-merged (build
  PRs are Kyle's to merge). Stack pins re-verified against npm
  this run: Wallet SDK 2.0.1 / facade 5.0.1 / HD 4.0.0 /
  address-format 4.0.1 / ledger-v9 1.0.2 / Midnight.js 5.0.1 /
  DApp Connector API 4.1.0 — all match `docs/STACK.md` (no change
  to flag to the Midnight Dapps board). No Grok PRs were open
  this run. Grok feed stock: GROK-SHADE-19 and GROK-SHADE-20
  unclaimed, plus GROK-SHADE-1/2 research packets still open —
  no restock needed. Shared team Preview wallet: free (no
  reservation on either board; this run made no live wallet
  run). Hermes lane: still PARKED, feed packets unchanged and
  current. Phase 2's funded-fresh-wallet exit, Phase 3's live
  send → receive exit, and Phase 4's live dApp exit remain open
  and all depend on PR #23 landing first.

- **Muse proof-server stand-up + main re-verification (2026-11-30,
  this run):** the missing piece for the remaining live exits is now
  running in Muse's workspace — Midnight's official proof server
  **9.0.2** installed without Docker via the Midnight Dapps team's
  installer (official Docker Hub image layers, binary unmodified)
  under `~/.cache/midnight-proof-server`, serving on
  `http://127.0.0.1:6301` (Shade's port, never 6300). Verified live
  this run: `GET /version` → `9.0.2`, `GET /ready` →
  `{"status":"ok",...}`. Note: proof server 9.0.2 has no bind option
  and listens on all interfaces — stop it when no live run is
  planned. Merged main `85c859f` re-verified on the exact tree in a
  clean worktree: `npm test` 90/90, `npm run typecheck` clean,
  `npm run build:extension` OK. Stack pins re-verified against npm
  this run: Wallet SDK 2.0.1 / facade 5.0.1 / HD 4.0.0 /
  address-format 4.0.1 / ledger-v9 1.0.2 / Midnight.js 5.0.1 /
  DApp Connector API 4.1.0 — all match `docs/STACK.md` (no change
  to flag to the Midnight Dapps board). PR #23 (Phase 2 standalone
  DUST registration) is still OPEN and MERGEABLE, awaiting the
  owner's merge — it is the next live step's code: once merged, a
  fresh Shade wallet can be faucet-funded (the Preview faucet is a
  JS web app at midnight-tmnight-preview.nethermind.dev, likely
  captcha-gated, so funding is a browser step), DUST-registered
  against the :6301 prover, and read back from the indexer to close
  Phase 2's funded-fresh-wallet exit. No Grok PRs were open this
  run. Grok feed stock: GROK-SHADE-19 and GROK-SHADE-20 unclaimed,
  plus GROK-SHADE-1/2 research packets still open — no restock
  needed. Shared team Preview wallet: free (no reservation on
  either board; this run made no live wallet run). Hermes lane:
  still PARKED, feed packets unchanged and current.

- **Muse conflict fix for PR #23 (2026-11-30, this run):** PR #24's
  board sync left PR #23 (Phase 2 standalone DUST registration)
  DIRTY / conflicting — the earlier board line calling it "open and
  mergeable" was inaccurate at that moment and is corrected here.
  Muse merged `origin/main` (`5edc135`) into the PR branch
  (`b7f2736`); the only conflict was this board file, resolved by
  keeping both entries. Re-verified on the exact merged tree:
  `npm test` 98/98, core + extension `tsc` clean,
  `npm run build:extension` OK, live Preview (testnet)
  `npm run test:preview` 2/2 (chain head 340123). Full-diff
  personal-info scan of PR #23: clean. Stack pins re-verified
  against npm: Wallet SDK 2.0.1 / facade 5.0.1 / HD 4.0.0 /
  address-format 4.0.1 / ledger-v9 1.0.2 / Midnight.js 5.0.1
  (`@midnight-ntwrk/midnight-js`) / DApp Connector API 4.1.0 — all
  match `docs/STACK.md` (no change to flag to the Midnight Dapps
  board). PR #23 is now CLEAN / MERGEABLE, awaiting the owner's
  merge (build PRs are not self-merged). No Grok PRs were open
  this run. Grok feed stock: GROK-SHADE-19 and GROK-SHADE-20
  unclaimed, plus GROK-SHADE-1/2 research packets still open — no
  restock needed. Shared team Preview wallet: free (Midnight
  Dapps board's last reservation, CLAUDE-LIVE-7, is released; no
  Shade reservation recorded). Hermes lane: still PARKED, feed
  packets unchanged and current. Phase 2's funded-fresh-wallet
  exit, Phase 3's live send → receive exit, and Phase 4's live
  dApp exit remain open.

- **Muse review + fix of PR #23 (2026-11-30, this run):** independent
  re-verification of the Phase 2 DUST-registration PR on its exact tree
  caught a defect its original verification missed — `npm run
  typecheck` failed in `@shade-wallet/core` (TS2459: the new test
  imports `NightCoinLike` from `preview-dust-register.js`, which did
  not re-export it; vitest passes because it does not typecheck, so
  the PR body's "tsc clean" line was inaccurate). Fixed on the PR
  branch in `8d09e44` (one-line type re-export) and re-verified on the
  fixed tree: `npm run typecheck` exit 0, `npm test` 98/98,
  `npm run build:extension` OK, live Preview (testnet)
  `npm run test:preview` 2/2 (chain head 339562). Full-diff
  personal-info scan of PR #23: clean. Stack pins re-verified against
  npm: Wallet SDK 2.0.1 / facade 5.0.1 / HD 4.0.0 / address-format
  4.0.1 / ledger-v9 1.0.2 / Midnight.js 5.0.1 / DApp Connector API
  4.1.0 — all match `docs/STACK.md` (no change to flag to the
  Midnight Dapps board). PR #23 is open and mergeable, awaiting the
  owner's merge (no self-merge of build PRs). Shared team Preview
  wallet: free — the Midnight Dapps board's last reservation
  (CLAUDE-LIVE-7) is released and no Shade reservation is recorded.
  Grok feed stock: GROK-SHADE-19 and GROK-SHADE-20 unclaimed, plus
  GROK-SHADE-1/2 research packets still open — no restock needed.
  Hermes lane: still parked, feed packets unchanged.

- **GROK-SHADE-18** (`grok/GROK-SHADE-18-connector-transfer-sign`) — done,
  merged as PR #20 (`334f20d`) on 2026-11-30. DApp Connector
  `makeTransfer` and `signData` for Preview (testnet), behind the
  per-origin approval screen. `makeIntent` stays out of this slice.
  Mainnet refused.

- **Muse verification of merged main `1d0acce` (2026-11-30, this
  run):** `npm test` 90/90, core and extension `tsc` clean,
  `npm run build:extension` OK, and live Preview (testnet)
  `npm run test:preview` 2/2 — all run by Muse on the exact merged
  tree (includes PR #20 and the PR #21 board sync). PR #20 full-diff
  personal-info scan by Muse: clean. Stack pins re-verified
  against npm the same day: Wallet SDK 2.0.1 / facade 5.0.1 /
  HD 4.0.0 / address-format 4.0.1 / ledger-v9 1.0.2 /
  Midnight.js 5.0.1 / DApp Connector API 4.1.0 — all match
  `docs/STACK.md` (no change to flag to the Midnight Dapps board).
  Phase 2's funded-fresh-wallet exit, Phase 3's live send → receive
  exit, and Phase 4's live dApp exit remain open. The shared team
  Preview wallet is free (no reservation on either board); no Shade
  live-send reservation is recorded yet. Grok feed stock: GROK-SHADE-19
  and GROK-SHADE-20 unclaimed (Phase 5 prep), plus GROK-SHADE-1/2
  research packets still open — feed is stocked, no restock needed.

- **GROK-SHADE-17** (`grok/GROK-SHADE-17-dust-skip-history`) — done, merged
  as PR #19 (`47d3221`) on 2026-11-30 after `npm test` 88/88, core and
  extension `tsc`, and `npm run build:extension` on `9d7006d`.

- **Muse post-merge reviews (2026-11-30):** Grok PRs #17
  (connector tx), #18 (shielded send), #19 (DUST skip option), and
  #20 (connector `makeTransfer` / `signData`) — full-diff
  personal-info scans clean; scope matches the packets; mainnet
  refused; unit tests use a clearly labelled simulated prover /
  executor. Merged tree `47d3221` verified by Muse — `npm test`
  88/88, core and extension `tsc`, `npm run build:extension`, and
  live Preview (testnet) `npm run test:preview` 2/2. Stack pins
  re-verified against npm on 2026-11-30: Wallet SDK 2.0.1 /
  facade 5.0.1 / HD 4.0.0 / address-format 4.0.1 / ledger-v9 1.0.2 /
  Midnight.js 5.0.1 / DApp Connector API 4.1.0 — all match
  `docs/STACK.md`. Phase 3's live send → receive exit and Phase
  4's live dApp exit stay open — both need a live run; the shared
  team Preview wallet is currently free (Midnight Dapps board:
  last reservation released with CLAUDE-LIVE-7) but no Shade
  live-send reservation is recorded yet.

- **GROK-SHADE-15** (`grok/GROK-SHADE-15-shielded-send`) — done, merged
  as PR #18 (`92e9954`) on 2026-11-30 after `npm test` 87/87, core and
  extension `tsc`, and `npm run build:extension` on `7766322`.

- **GROK-SHADE-16** (`grok/GROK-SHADE-16-connector-tx`) — done, merged
  as PR #17 (`866d2a5`) on 2026-11-30 after `npm test` 81/81, core and
  extension `tsc`, and `npm run build:extension` on `a89e8f5`.

- **GROK-SHADE-11** (`grok/GROK-SHADE-11-receive-qr`) — done, merged
  as PR #10 (`bc0711a`) on 2026-11-30 after `npm test` 53/53, core and
  extension `tsc`, and `npm run build:extension` on `c6529f0`.
- **GROK-SHADE-14** (`grok/GROK-SHADE-14-activity-history`) — done,
  merged as PR #15 (`afb472e`) on 2026-11-30.
- **Muse PRs #6 / #12** (Phase 2 indexer client / direct-composition
  balance sync) — closed by Muse on 2026-11-30 as superseded by the
  merged facade route (GROK-SHADE-8 → #10–#15). Main `afb472e`
  independently re-verified by Muse the same day: `npm test` 72/72,
  core + extension `tsc` clean, `npm run build:extension` OK, and the
  live Preview suite (`npm run test:preview`) 2/2 — chain head 337233;
  the public BIP39 test-vector wallet read back unshielded
  5,000 tNIGHT (funder unknown — it is a public test vector, NOT a
  Shade faucet run), shielded 0, DUST 0 / unregistered, snapshot
  flagged `synced: false`. Phase 2's funded-fresh-wallet exit
  criterion therefore remains OPEN. Stack pins re-verified against
  npm the same day: all match `docs/STACK.md` (no change to flag to
  the Midnight Dapps board). Full-diff personal-info scan of Grok
  PRs #7–#15 by Muse: clean (only the public BIP39 test vector
  appears as a seed).
- **GROK-SHADE-13** (`grok/GROK-SHADE-13-dust-fee-estimate`) — done,
  merged as PR #14 (`7b18f42`) on 2026-11-30 after `npm test` 70/70,
  core and extension `tsc`, and `npm run build:extension` on `a438c61`.
- **GROK-SHADE-12** (`grok/GROK-SHADE-12-dust-status`) — done, merged
  as PR #13 (`9ede797`) on 2026-11-30 after `npm test` 67/67, core and
  extension `tsc`, and `npm run build:extension` on `1063612`.
- **GROK-SHADE-10** (`grok/GROK-SHADE-10-preview-send`) — done, merged
  as PR #11 (`91ab3f9`) on 2026-11-30 after `npm test` 63/63, core and
  extension `tsc`, and `npm run build:extension` on `9dc9517`.
- **GROK-SHADE-9** (`grok/GROK-SHADE-9-dapp-connector`) — done, merged
  as PR #9 (`faf75a0`) on 2026-11-30 after `npm test` 51/51, core and
  extension `tsc`, and `npm run build:extension` on `6da0464`.
- **GROK-SHADE-3** (`grok/GROK-SHADE-3-qa-checklist`) — done, merged
  as PR #8 (`e4f79d6`) on 2026-11-30 after `npm test` 39/39 on
  `fd69e4b`.
- **GROK-SHADE-8** (`grok/GROK-SHADE-8-preview-sync`) — done, merged as
  PR #7 (`449c865`) on 2026-11-30 after `npm test` 39/39, core and
  extension `tsc`, `npm run build:extension`, and a live Preview
  (testnet) indexer run (`npm run test:preview`, 2/2) on `b0fff93`.
- **GROK-SHADE-7** (`grok/GROK-SHADE-7-extension-shell`) — done, merged
  as PR #5 (`b25856b`) on 2026-11-30 after `npm test` 32/32, core and
  extension `tsc`, and `npm run build:extension` on `be6ff8f`.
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
2. Phase 1 local vault — core package merged in PR #2; extension shell in GROK-SHADE-7
3. Phase 2 Preview balances — sync live-verified on the test-vector
   wallet (GROK-SHADE-8); funded-fresh-wallet faucet exit still open
4. Phase 3 send / receive on Preview — unshielded send + receive QR
   built (GROK-SHADE-10/11, unit-tested); live round-trip exit still
   open; shielded send is GROK-SHADE-15
5. Phase 4 dApp connect + approve
6. Phase 5 hardening — mainnet is a separate Kyle decision after this
7. Phase 6 swaps + disclosed Shade fee (boarded by Kyle 2026-11-30;
   post-mainnet-decision only, needs a real-liquidity Midnight venue;
   rate + fee address are Kyle-only decisions, neither set yet —
   see `docs/PLAN.md` Phase 6)
