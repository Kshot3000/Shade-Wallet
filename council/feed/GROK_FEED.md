# Grok Feed — Shade Wallet

Grok swarm task packets for Shade Wallet. Claim-first: note your
claim (task id + branch) in the PR and on the board before starting.
Branches: `grok/<task-id>-<slug>` · PR titles: `Grok: <task name>`

Rules for every task: Preview / testnet only, no real funds or
personal wallets, no personal information about Kyle in any file,
honest labelling (simulated ≠ live), and quote only numbers you
actually observed. Read `docs/PLAN.md` and `design/AUDIT.md` first.

---

---

---

---

---

---

---

---

## GROK-SHADE-37 — Phase 5 prep: clipboard + address-poisoning tests

**Status:** done by Muse (2026-12-08) — `packages/core/test/address-poisoning.test.ts`
+ `apps/extension/test/address-display.test.ts`: pasted preprod /
undeployed / mainnet recipients are refused before signing on both
send channels (mainnet via the mainnet gate), wrong-kind and DUST
destinations are refused, a same-prefix/suffix look-alike string
fails the Bech32m checksum closed, decoding returns the complete
address with its network-naming prefix (`mn_addr_preview` etc.),
and a source pin asserts the popup send-confirmation and receive
surfaces interpolate the full address with no truncation anywhere
in the popup or QR/clipboard helper. No surface failed the checks,
so no gap needed filing. Tests only; no live network.

**Deliverable:** automated tests (core + extension) via PR,
derived from the "Clipboard and address poisoning" case in
`docs/THREAT_MODEL.md`.

- The send confirmation and receive surfaces carry the full
  recipient address and its network prefix; any truncation keeps
  a unique prefix and suffix (no middle-only display)
- A pasted recipient whose address prefix names a different
  network (or mainnet) than the wallet's active Preview (testnet)
  network is refused before signing
- A look-alike address (same prefix/suffix, different middle)
  is shown in full, so the difference is visible — test the
  display string, not a screenshot
- Tests only — no live network, no shared team Preview wallet.
  No GUI/visual design changes (Sol's seat): if a surface fails
  these checks, file the gap on the board instead of restyling it

## GROK-SHADE-38 — Phase 5 prep: seed / password exposure audit

**Status:** done by Muse (2026-12-08) — `docs/qa/seed-exposure-audit.md`
+ `apps/extension/test/seed-exposure.test.ts` (6 tests). No exposure
found: the connector surface (host / content / inject / messages /
background) never names secret material (0 grep hits for mnemonic /
password / master seed / seed phrase / private key); no `console.`
call exists in any shipped source tree; the only URL parameter the
extension builds is the approval window's `requestId`; storage uses
exactly the three known keys, and the only one holding wallet
material holds the encrypted vault blob. The mechanical test drives
the connector host as a connected dApp (connect decision, all ten
reads, tx summaries / decisions, proving grant, error paths) and
asserts no page-visible payload contains the test wallet's
password, mnemonic (full or any 3-word window), master seed, or
derived role seeds in hex or base64, and that the persisted vault
blob contains none of them in plaintext. No real hit, so no red
alert was filed. This is an audit, not the independent Phase 5
security review.

**Deliverable:** `docs/qa/seed-exposure-audit.md` via PR, plus
automated tests where a check can be made mechanical.

- Grep-level audit, recorded in the doc: the seed phrase, the
  vault password, and derived secret keys never appear in
  connector page messages (`window.midnight` traffic), content-
  script messages, `console.*` / log calls, URL parameters, or
  storage keys other than the encrypted vault blob itself
- A test that drives the connector host with a connected dApp
  and asserts no page-visible response contains seed, password,
  or secret-key material from the unlocked test wallet
  (simulated executor, official BIP39 test vector only)
- Any real hit is a red alert: stop, file it on the board, and
  do not merge a fix in the same PR without Muse's review
- Preview / testnet only. This is an audit, not the independent
  Phase 5 security review (that stays an exit criterion)

## GROK-SHADE-43 — Phase 5 prep: network-confusion + honest-labelling regression tests

**Status:** unclaimed.

**Deliverable:** automated tests (core + extension) via PR,
derived from the "Network confusion" case in
`docs/THREAT_MODEL.md`, plus a short results section in
`docs/qa/phase5-hardening-pass.md` if a surface is found
mislabelled.

- Every network in the catalog is labelled as what it is:
  `preview` / `preprod` as testnet, `undeployed` as local,
  `simulated` as simulated, and `mainnet` as gated — pinned at
  the label source (`formatNetworkLabel` / the network catalog),
  not from a screenshot
- A balance snapshot and a connector configuration answer carry
  their network id, kind, and source labels, and a simulated
  balance or simulated prover result is labelled simulated in
  the payload a dApp or the popup receives — nothing simulated
  is labelled live, and no Preview (testnet) reading is labelled
  mainnet
- A session cannot silently switch networks: switching to a
  gated or mismatched network refuses, and connector addresses
  are always encoded for the session's own network
- Tests only — no live network, no shared team Preview wallet.
  No GUI/visual design changes (Sol's seat): if a surface fails
  these checks, file the gap on the board instead of restyling
  it. Any surface that presents testnet or simulated state as
  mainnet or live is a red alert: stop, file it on the board,
  and do not merge a fix in the same PR without Muse's review

## GROK-SHADE-42 — Phase 5 prep: stored-approval + proving-grant lifecycle tests

**Status:** done by Muse (2026-12-08) — `apps/extension/test/approval-lifecycle.test.ts`
(7 tests) + a results section in `docs/qa/phase5-hardening-pass.md`.
No red alert was filed: the persisted approval record carries
exactly the five public keys (origin, network id / label, the
public connector addresses, approval timestamp) and the
addresses exactly the six public fields, and a mechanical scan
of the store-round-tripped record finds none of the test
wallet's password, mnemonic, master seed, or derived role seeds
(the public address is asserted present, so the scan is not
vacuous); proving grants are memory-only — `loadApprovals`
rehydration (fresh host or live host) clears any grant, proving
refuses until a fresh `getProvingProvider` approval, and a
rejected or failed grant request grants nothing; a grant is
per-origin; and revoke is complete — status, reads, transaction
requests, and proving all refuse as disconnected afterwards,
the grant is gone, and a second connected origin is untouched.

**Deliverable:** automated tests (extension) via PR.

- The persisted connected-sites record (`ConnectorHost.listApprovals`
  output, as stored by the service worker) carries only the origin,
  network id / label, the public connector addresses, and the
  approval timestamp — a mechanical scan asserts no password,
  mnemonic, seed, or private-key material can appear in it
  (official BIP39 test vector only)
- Proving grants are memory-only: rehydrating approvals
  (`loadApprovals`, the service-worker restart path) clears any
  existing grant, so `dispatchProve` refuses until a fresh
  `getProvingProvider` approval is granted in the new session
- Revoke is complete: after `revoke(origin)`, reads, transaction
  requests, and proving for that origin all refuse as
  disconnected, and the origin's proving grant is gone
- Tests only — simulated prover, no live network, no GUI/visual
  design changes (Sol's seat). Any secret material found in a
  persisted approval, or a grant that survives rehydration, is a
  red alert: stop, file it on the board, and do not merge a fix
  in the same PR without Muse's review

## GROK-SHADE-41 — Phase 5 prep: lock-state + approval-replay tests

**Status:** done by Muse (2026-12-08) — `apps/extension/test/lock-state.test.ts`
(9 tests) + a results section in `docs/qa/phase5-hardening-pass.md`.
No path acted while locked, so no red alert was filed: after a
manual lock, an auto-lock timeout, or on a never-unlocked wallet,
every controller entry point (both sends, both fee estimators,
sync, DUST registration, connector transactions, connector
addresses, passkey opt-in, zone changes) refuses with "Unlock the
wallet first." and counting spies prove no injected network
function is called; the core session refuses addresses / seeds /
mnemonic after `lock()`; connector request ids are single-use —
a consumed, rejected, cancelled, or expired id cannot be
replayed (honest note in the results section: pending host
requests live in the service worker and are not cancelled by a
popup lock, but they stay single-use, need an unlocked approval
window to act on, and time out closed); and locking clears the
retained in-memory location fix, so a post-lock live-zone v2
unlock refuses until a fresh Shade Zone check runs.

**Deliverable:** automated tests (core + extension) via PR.

- After lock (manual or auto-lock timeout), every send, connector
  transaction, and DUST-registration entry point refuses without
  an unlock — no path keeps a usable key from the unlocked session
- A connector approval granted before a lock cannot be replayed
  after re-lock / re-unlock: the approval is bound to its request
  and session, and a consumed or expired approval id is refused
- Locking clears pending approvals and the retained in-memory
  location fix (H13 slice 4 state) — a post-lock unlock starts
  from no retained fix
- Tests only — simulated executor, official BIP39 test vector
  only, no live network, no GUI/visual design changes (Sol's
  seat). Any path that acts while locked is a red alert: stop,
  file it on the board, and do not merge a fix in the same PR
  without Muse's review

## GROK-SHADE-40 — Phase 5 prep: vault tamper-evidence tests

**Status:** done by Muse (2026-12-08) — `packages/core/test/vault-tamper.test.ts`
(12 tests) + a results section in `docs/qa/phase5-hardening-pass.md`.
No tamper opened a vault, so no red alert was filed: v1 and v2
flipped/truncated ciphertext, nonce, KDF salt, and (v2) key-split
salt are refused; unknown versions/kinds/kdf/cipher labels are
refused; a production vault (N = 32768) with its stored KDF
tampered below the floor (8192 / 1024 / non-power-of-two, or
weakened r/p/dkLen) never opens — refused via the changed key
failing the AES-GCM tag check (honest note in the results
section: the decrypt-side floor check itself is 1024, for
test-KDF vaults); a reordered/renamed v2 share list is refused;
a flipped device-recovery wrap byte is refused on the
lost-device re-enrol path while the untampered control succeeds;
and wrong-password vs tampered-blob errors are byte-identical
(the generic message), so the error is not an oracle.

**Deliverable:** automated tests (core) via PR.

- A stored vault blob with a flipped ciphertext byte, a truncated
  payload, a downgraded KDF parameter (below the pinned floor), or
  an unknown version is refused on unlock — never silently opened,
  never opened with weaker parameters
- The same tampering applied to a v2 vault (any share envelope)
  is refused the same way
- A wrong password and a tampered blob produce distinguishable,
  honest errors (no error message leaks which check failed beyond
  what the threat model allows)
- Tests only — official BIP39 test vector only, no live network,
  no GUI/visual design changes (Sol's seat). Any tamper that OPENS
  is a red alert: stop, file it on the board, and do not merge a
  fix in the same PR without Muse's review

## GROK-SHADE-39 — Phase 5 prep: mainnet-refusal regression sweep

**Status:** done by Muse (2026-12-08) — `packages/core/test/mainnet-refusal.test.ts`
(8 tests) + a results section in `docs/qa/phase5-hardening-pass.md`.
No uncovered surface found: the live unshielded/shielded sends and
both live fee estimators refuse a mainnet destination with
`MainnetGatedError` before any send phase is entered (status spy
stays empty); the connector executor refuses mainnet
`makeTransfer` / `submitTransaction` payloads; session unlock
checks the gate before credentials (wrong password and even a
malformed vault still get the mainnet refusal first); and the
Preview sync/send/DUST entry points take no network parameter at
all — Preview-only by construction, pinned via
`buildPreviewSyncConfig`.

**Deliverable:** automated tests (core + extension) via PR, plus a
short results section in `docs/qa/phase5-hardening-pass.md` if a
surface is found uncovered.

- Every product entry point that can sync, sign, or broadcast
  refuses `mainnet` before any network or proving work: Preview
  sync, unshielded send, shielded send, standalone DUST
  registration, the connector executor, and session unlock with a
  mainnet network id — each pinned by a test naming the refusal
  (`MainnetGatedError` or the connector's serialized refusal)
- The refusal happens with a locked or never-created wallet too
  where the API allows the check that early (no "unlock first,
  refuse later" ordering for a mainnet request)
- Any surface that does NOT refuse is a red alert: stop, file it
  on the board, and do not merge a fix in the same PR without
  Muse's review
- Tests only — no live network, no shared team Preview wallet.
  No GUI/visual design changes (Sol's seat), and no mainnet
  opt-in work: mainnet support is a separate Kyle decision after
  Phase 5, never part of a Grok packet

## GROK-SHADE-30 — README required-baseline rewrite

**Status:** claimed by Grok swarm on 2026-12-05 (`grok/readme-required-baseline`).

**Deliverable:** after #100, rewrite the README top from
`docs/POSITIONING.md`, updated so password + passkey + Shade Zone are
required for every wallet, the Zone gates Spend, extras are optional,
Midnight Passport is in development, and the Prover companion stays
parked / proving-only. Keep license, attribution, and Tip wording.

## GROK-SHADE-29 — Real-browser e2e: Shade Zone gate + passkey 2FA

**Status:** done, merged as PR #110 (`ff6e388`) on 2026-12-05.

**Deliverable:** `npm run test:e2e` builds the extension and drives the
packed `dist/` in headless Chromium (`--headless=new`, Playwright
`playwright-core`, no browser download). Geolocation is emulated (inside,
outside, near the edge, permission denied) and WebAuthn uses the CDP
virtual authenticator with `hasPrf: true`. Covers create with a zone,
enable passkey 2FA, lock, outside/denied gate (no password UI), inside
password plus passkey, wrong password, wrong passkey, wrong and right
recovery code. Bugs found in the packed extension are fixed in small
separate commits. Preview (testnet) only; the network is blocked during
the run.

## GROK-SHADE-28 — Passkey 2FA v1 (WebAuthn PRF)

**Status:** done, merged as PR #107 (`b41cc28`) on 2026-12-05.

**Deliverable:** Opt-in 2FA. A WebAuthn passkey PRF output is a key
share, combined with the password-derived key via HKDF to decrypt the
vault. If PRF is unavailable, refuse to enable 2FA and say so (no
TOTP). Show a one-time recovery code (offline backup share) at setup.
Tests use a mocked authenticator. No behavior change for wallets that
do not opt in. No new deps. Mainnet stays refused. Do not touch PR #100 files.

## GROK-SHADE-27 — Shade Zone v1 (opt-in, Preview testnet)

**Status:** done, merged as PR #104 (`a922fc2`) on 2026-12-05.

**Deliverable:** Opt-in Shade Zone at create/import (off by default).
Store the center and radius encrypted in the vault blob (never plaintext,
never sent). Unlock checks location first; outside / denied / low
accuracy refuses to show the password form. Inside enters Shade Mode,
then password. Haversine with accuracy margin. Honest spoof copy.
Unit tests for distance, gate, and encryption. No new deps. Mainnet
stays refused. Do not touch PR #100 files.

## GROK-SHADE-26 — Shade Zone positioning (docs)

**Status:** done, merged as PR #103 (`d228f9a`) on 2026-12-05.

**Deliverable:** Update design docs for the 2026-12-05 owner decisions:
tagline "A crypto vault tied to a location you choose."; the location
is the **Shade Zone** (Shade Mode = inside it); the zone gates opening
the whole wallet; 'AI-resistant' means layered conservative / PQ crypto,
never unbreakable; Midnight Prover companion is parked (proving only).
Do not edit `README.md` or `apps/site/*` while Sol's PR #100 is open;
put the proposed README top in `docs/POSITIONING.md`.

## GROK-SHADE-25 — makeIntent evaluation (WalletFacade 5.0.1)

**Status:** done, merged as PR #101 (`98f17a6`) on 2026-12-05.

**Deliverable:** Evaluate DApp Connector API 4.1.0 `makeIntent` against
WalletFacade 5.0.1. Implement it only if the facade can honor the
required `intentId` option; otherwise document why Shade still refuses
the method, without claiming support.

## GROK-SHADE-24 — Midnight chain adapter (shared core)

**Status:** done, merged as PR #99 (`e552999`) on 2026-12-05.

**Deliverable:** `ChainAdapter` interface and a Midnight adapter that
delegates to the existing Preview (testnet) derive / address / sync /
send / activity / network-guard code with zero behavior change. Cardano
and Bitcoin are registry stubs only (no implementation, no new deps).
Mainnet stays refused. Same UI, same storage keys, same connector
behavior. Unit tests; `npm test` green.

## GROK-SHADE-23 — Midnight Prover companion and ShieldPass reuse

**Status:** done, merged as PR #98 (`37faf05`) on 2026-12-05.

**Deliverable:** a cited design-doc section on using the Android Midnight
Prover as a Shade companion (what the app does today vs what must be
built) and on reusing ShieldPass for optional ZK identity. Do not modify
the Prover, site, GPU-tests, kshot-android, or ShieldPass repos.

## GROK-SHADE-22 — README repositioning

**Status:** done, merged as PR #97 (`2ad6a08`) on 2026-12-05.

**Deliverable:** rewrite the README top section to "Shade: a quantum-hardened
savings vault for UTXO chains," with an honest Status table. Keep Tip,
attribution, and the MIT license block. Do not claim full quantum resistance.

## GROK-SHADE-21 — Multi-chain Spend / Vault design

**Status:** done, merged as PR #95 (`c1bf1b1`) on 2026-12-05.

**Deliverable:** `docs/MULTICHAIN_DESIGN.md` and `docs/SECURITY_LAYERS.md`.
Design only. Midnight Preview (testnet) stays the only live chain.
Cardano preprod and Bitcoin signet are planned. Mainnet gated per chain.
No new dependencies and no mainnet, keys, or sign-ups.


---

## GROK-SHADE-1 — Wallet stack research sweep

**Deliverable:** `research/wallet-stack.md` via PR.

Verify against upstream docs / repos (cite sources with URLs and
the date checked):

- Midnight Wallet SDK: current version, what it does (sync, shielded
  + unshielded, DUST), browser / extension suitability
- DApp Connector API: current version, how a wallet exposes itself
  to dApps, how existing wallets implement it
- How Lace (Midnight edition) and any other live Midnight wallets
  structure their extension (public info only)
- Recommendation: SDK-inside-Shade + Connector-as-interface, or the
  reverse — with the evidence for the call

This feeds the Phase 0 architecture decision. Research only — no code.

## GROK-SHADE-2 — Design component inventory

**Deliverable:** `design/component-inventory.md` via PR.

From `design/gemini-suite/` (a mock — see `design/AUDIT.md`), inventory
every UI component worth rebuilding for real: name, where it appears,
what real data it would bind to in Phases 1–4, and which of the
audit's must-fix items touches it (invented tokens, fake success
flows, mainnet labelling, CDN use). Flag anything in the mock that
does not exist on Midnight and should not be rebuilt.

## GROK-SHADE-3 — Phase 1 QA checklist draft

**Status:** done, merged as PR #8 (`e4f79d6`) on 2026-11-30.

**Deliverable:** `docs/qa/phase1-vault-checklist.md` via PR.

A test checklist (no code) for the Phase 1 vault flows: create wallet,
backup confirmation, wrong-password handling, lock / auto-lock,
unlock, import with a testnet seed, address display. Each item:
steps, expected result, and how Hermes could run it on a real PC
later. Testnet seeds only — invent example flows, never real seeds.

## GROK-SHADE-4 — Wallet core: vault, HD seeds, network gate

**Status:** done, merged as PR #2 (`dce3ceb`) on 2026-11-30.

**Deliverable:** `@shade-wallet/core` via PR, with unit tests.

- 24-word BIP39 create / validate / import (English wordlist)
- Encrypted vault at rest: scrypt + AES-256-GCM, no plaintext seed in
  the stored document
- HD derivation through `@midnightntwrk/wallet-sdk-hd@4.0.0`
  (`WalletSeeds.fromMasterSeed`, coin type 2400)
- Network catalog: `undeployed` (local), `preview` / `preprod`
  (testnet), `simulated` (simulated, Shade-only, offline), `mainnet`
  catalogued but gated (no sync / sign / broadcast)
- Local proof-server default `http://127.0.0.1:6301`; reject `:6300`
- Test mnemonics are official BIP39 test vectors only, labelled
  test-only

This starts Plan Phase 1 (vault / keys) without an extension shell yet.
Preview / testnet only. No mainnet funds, no real seeds, no API keys.

**Note on GROK-SHADE-1:** the 2026-11-30 stack sweep, official package
pins, and the SDK-inside-Shade + Connector-for-dApps recommendation
are already in `docs/STACK.md`, `docs/GAP_AUDIT.md`, and
`docs/adr/0001-phase-0-decisions.md` (PR #1). A remaining public-info
look at how Lace structures its extension can still be a follow-up
under GROK-SHADE-1 if wanted.


## GROK-SHADE-5 — MIT license

**Status:** done, merged as PR #3 (`28b8626`) on 2026-11-30.

**Deliverable:** root `LICENSE` (MIT, copyright 2026 Kshot
Applications), `"license": "MIT"` in package manifests, and docs /
ADR / board updates. The owner chose MIT on 2026-11-30.

This PR also records the owner's 2026-11-30 instruction: "You can
merge Shade PRs when tests are green," which overrides the board's
earlier owner-merges line for Grok PRs.


## GROK-SHADE-6 — Official Bech32m address encode / decode

**Status:** done, merged as PR #4 (`f02f679`) on 2026-11-30.

**Deliverable:** `@shade-wallet/core` encodes and decodes unshielded,
shielded, and DUST addresses with
`@midnightntwrk/wallet-sdk-address-format@4.0.1` and
`@midnightntwrk/ledger-v9@1.0.2`, from HD seeds already in the core.
Unit tests only, labelled by network (Preview = testnet; mainnet
prefix coverage is offline on the public BIP39 test vector, never
synced or signed). Simulated has no addresses.


## GROK-SHADE-7 — Extension shell (MV3)

**Status:** done, merged as PR #5 (`b25856b`) on 2026-11-30.

**Deliverable:** a Chrome / Brave Manifest V3 extension that uses
`@shade-wallet/core` for create, import, backup confirmation, lock,
unlock, and a 15-minute auto-lock. Network is Preview, labelled
testnet. No indexer sync, no send, no mainnet, no invented balances.

Load unpacked from `apps/extension/dist` after `npm run build:extension`.


## GROK-SHADE-8 — Preview (testnet) balance sync

**Status:** done, merged as PR #7 (`449c865`) on 2026-11-30.

**Deliverable:** sync unshielded, shielded, and DUST balances on
Preview (testnet) through `@midnightntwrk/wallet-sdk-facade@5.0.1` and
the public Preview indexer (no account / token). Unit tests always
run; live integration tests are skipped unless `SHADE_LIVE_PREVIEW=1`
and are labelled testnet. The extension popup shows the synced
balances. Proof-server URL stays `:6301`. No send, no mainnet, no
faucet sign-up.


## GROK-SHADE-14 — Activity history in the popup

**Status:** done, merged as PR #15 (`afb472e`) on 2026-11-30.

**Deliverable:** show recent Preview (testnet) transactions recorded
by the facade during indexer sync, in the popup. Mainnet stays
refused.



## GROK-SHADE-18 — DApp Connector makeTransfer and signData

**Status:** done, merged as PR #20 (`334f20d`) on 2026-11-30. Merged
main `1d0acce` re-verified by Muse the same day: `npm test` 90/90,
core + extension `tsc` clean, `npm run build:extension` OK, live
Preview (testnet) `npm run test:preview` 2/2; PR #20 full-diff
personal-info scan clean.

**Deliverable:** implement DApp Connector 4.1.0 `makeTransfer` and
`signData` for Preview (testnet), each behind the existing per-origin
approval screen with a clear summary. `signData` uses the official
`midnight_signed_message:<bytes>:` prefix. Mainnet destinations are
refused. Unit tests use a labelled simulated executor. `makeIntent`
stays unsupported unless it is straightforward.

## GROK-SHADE-17 — Official DUST skipLedgerV8DustHistory option

**Status:** done, merged as PR #19 (`47d3221`) on 2026-11-30.

**Deliverable:** expose the official DustWallet switch
`skipLedgerV8DustHistory` for Preview (testnet) sync and send. Default
it on for Preview only if a fresh read-only probe against the funded
test wallet shows it helps (spendable DUST, coins, or `highestIndex`).
Do not use an unpublished `dustTimelineStartProbe` cursor unless a
Preview ledger-9 boundary is derived from official sources and labelled
experimental. Mainnet stays gated.

## GROK-SHADE-19 — Phase 5 prep: dependency + reproducible-build audit

**Status:** done by Muse (2026-12-08) — `docs/qa/dependency-audit.md`:
the extension build is reproducible (two clean builds from the same
commit produced byte-identical `dist`, all 18 files sha256-matched),
no shipped bundle code loads remote code or CDNs (local scripts
only; the only remote strings are the configured Midnight network
endpoints and bundled chain-registry data), and the installed stack
pins match `docs/STACK.md`. `npm audit` itself could NOT run from
Muse's sandbox — the egress proxy refuses the npm advisory
endpoint (403 policy_denied) — so no advisory result is claimed;
re-running it from an unrestricted machine (Hermes' PC seat or
restored CI) is recorded as an open item in the audit doc.

**Deliverable:** `docs/qa/dependency-audit.md` via PR, plus any
lockfile / build fixes the audit proves necessary.

- Run `npm audit` on the exact tree and record every finding with
  its severity and whether it reaches the shipped extension bundle
- Verify the extension build is reproducible: two clean
  `npm run build:extension` runs from the same commit produce
  identical `apps/extension/dist` output (record the hashes)
- Confirm no shipped bundle code loads remote code or CDNs
  (Phase 5 rule; the Gemini mock's CDN use is not adopted)
- Preview / testnet only. No dependency upgrades beyond what a
  finding requires, and any upgrade keeps the verified stack pins
  in `docs/STACK.md` intact — flag a pin conflict instead of
  silently moving a Midnight package

## GROK-SHADE-20 — Phase 5 prep: malicious-dApp test cases

**Status:** done by Muse (2026-12-08) — host-level cases added to
`apps/extension/test/connector-host.test.ts`: unknown/other-network
and missing/`file://`-origin connects refused with no approval
screen, transaction requests from a revoked origin refused as
disconnected, connect and transaction approvals time out closed
(a late approval is refused), and transfer summaries keep the
shielded/unshielded label plus the DUST fee line. The mainnet
connect/destination and never-connected cases already stood
covered in the same file and in `packages/core/test/`.

**Deliverable:** automated tests (core + extension) via PR,
derived from the attack cases in `docs/THREAT_MODEL.md`.

- A dApp asking to connect to `mainnet`, an unknown network, or
  with a missing / `file://` origin is refused with no approval
  screen shown
- A transaction request from an origin that never connected (or
  was revoked) is refused as disconnected
- A transaction summary cannot hide a mainnet destination, a
  shielded / unshielded mismatch, or the DUST fee line
- Approval requests time out closed, never open
- Tests only against the simulated executor — no live network, no
  shared team Preview wallet, no real dApp. Honest labelling:
  these are unit tests, not a security review (the independent
  review stays a Phase 5 exit criterion)

## GROK-SHADE-15 — Shielded send on Preview (testnet)

**Status:** done, merged as PR #18 (`92e9954`) on 2026-11-30.

**Deliverable:** shielded tNIGHT send on Preview (testnet) through
the WalletFacade, reusing the GROK-SHADE-10 confirmation screen and
the GROK-SHADE-13 DUST fee estimate before signing. Proving only on
`:6301`. Mainnet is refused. Unit tests use a clearly labelled
simulated prover or mock; any live run must be labelled with its
tx id and indexer read-back, and must not use the shared team
Preview wallet without a reservation recorded on the board first.

This is the remaining Phase 3 send slice (unshielded send shipped
in GROK-SHADE-10). The Phase 3 exit — a live send → receive round
trip between two Shade wallets, verified from indexer reads on
both sides — stays open until a live run lands it.

## GROK-SHADE-16 — DApp Connector transaction approval (Phase 4 signing)

**Status:** done, merged as PR #17 (`866d2a5`) on 2026-11-30.

**Deliverable:** extend the read-only DApp Connector
(GROK-SHADE-9, API 4.1.0) so a connected dApp can request a
transaction and Shade shows the Phase 4 approval screen — amounts,
recipient, contract, shielded vs unshielded, DUST fee — in plain
language before anything is signed. Preview (testnet) only;
`mainnet` refused; connected-sites list with one-click revoke.
Test target, in order: the Midnight Dapps project's live-verified
Preview apps first (NightAttest, NightPass). No mainnet, no
signing without the approval screen, no invented balances.

## GROK-SHADE-13 — DUST fee estimate before signing

**Status:** done, merged as PR #14 (`7b18f42`) on 2026-11-30.

**Deliverable:** show a DUST fee estimate on the send confirmation
screen before signing. Live estimates use the facade
(`estimateTransactionFee`) and revert the unsigned recipe. Unit tests
use a clearly labelled simulated estimator. Mainnet is refused.

## GROK-SHADE-12 — DUST status panel and post-registration wait

**Status:** done, merged as PR #13 (`9ede797`) on 2026-11-30.

**Deliverable:** a DUST status panel in the popup showing registration
status, spendable DUST, and generation progress or ETA when the facade
exposes it. Fix the send path if the post-registration wait used the
wrong API (`waitForGeneratedDust` ignores already-registered Night).

## GROK-SHADE-11 — Receive QR and copy-address

**Status:** done, merged as PR #10 (`bc0711a`) on 2026-11-30.

**Deliverable:** a Receive screen in the MV3 popup with an on-device
QR and a copy-address button for Preview (testnet) unshielded,
shielded, and DUST addresses. Addresses never leave the device to
build the QR. No send in this task.

## GROK-SHADE-10 — Preview (testnet) unshielded send

**Status:** done, merged as PR #11 (`91ab3f9`) on 2026-11-30.

**Deliverable:** unshielded tNIGHT send on Preview (testnet) through
the WalletFacade, with a confirmation screen, DUST registration if
fees need it, and proving only on `:6301`. Mainnet send is refused.
Unit tests use a clearly labelled simulated prover or mock.

## GROK-SHADE-9 — DApp Connector (window.midnight, API 4.1.0)

**Status:** done, merged as PR #9 (`faf75a0`) on 2026-11-30.

**Deliverable:** inject Shade as a DApp Connector API 4.1.0
`InitialAPI` under `window.midnight` (fresh UUIDv4, stable rdns
`dev.kshot.shade`). `connect` shows an approval screen. Preview
(testnet) only; `connect('mainnet')` is refused. This build does
not sign or send.

