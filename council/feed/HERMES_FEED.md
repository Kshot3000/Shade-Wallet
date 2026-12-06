# Hermes Feed — Shade Wallet

## 2026-12-05: required-baseline packets (current)

Hermes is Shade's local PC + GPU seat (i9, 128 GB RAM, 2x RTX 3090,
local model), added by Kshot on 2026-12-05. Work the packets in order,
H1 → H5. Claim on [`../board.md`](../board.md) before starting.
Branches `hermes/shade-<slug>`, PR titles start `Hermes:`. Do not
self-merge; Victor (Grok) merges once `npm test`, typecheck and
`test:e2e` are green.

### HERMES-SHADE-H1 — Real Chrome/Brave test of the required baseline

**Hermes status 2026-12-06 (update):** Brave 1.100.62 now installed via
winget (gap closed). Real Chrome 158.0.8127.108 headed run attempted via
CDP runner: the MV3 service worker never registers under
`--load-extension` — same 20–30s timeout headed as headless, and
`Target.getTargets` shows no extension targets at all, so the extension
itself is not loading into Playwright-driven Chrome 158 (minimal-probe
isolation run in progress). Playwright-bundled Chromium may behave
differently; `npm run test:e2e` default-chromium status to be re-logged.
Real-passkey step still needs Windows Hello completed by Kyle at the
machine. Report lands in `docs/qa/` and here when the run finishes.

- Build the extension from `main` and load it unpacked in real Chrome
  and Brave.
- Create a wallet with a real passkey and a real location, enforcing
  the required baseline: Shade Zone + password + WebAuthn PRF passkey.
- Lock, then unlock in order: Zone check → Shade Mode → password →
  passkey (or one-time recovery code).
- Unlock out of zone, or with location denied, must be refused.
- If the device or authenticator has no PRF support, wallet creation
  must be refused with a clear message.
- Start a zone move, confirm the 48-hour banner, then cancel.
- Import cycle.
- Report browser and version, commit, and pass/fail per step.
  Screenshots of every screen and any failure are required. Blur any
  seed phrase or recovery code; never print, commit, or send secrets.

### HERMES-SHADE-H2 — Android debug APK build and emulator/phone run

- Install JDK 21 + Android SDK and build the debug APK from `main`
  (plus Sol's open PRs if they are still unmerged; say which).
- Run it on an emulator, and on a phone if one is available.
- Test mock-location rejection.
- Record the exact build steps that worked so they can be scripted.

### HERMES-SHADE-H3 — Electron host adapter, NSIS build, launch on Windows

- Write the Electron host adapter so the shared controller uses
  `window.shadeStorage` (see `apps/desktop/README.md`), with tests.
- Build the NSIS installer on Windows and launch it.
- Do not call it working until it has created and unlocked a wallet
  on Windows.

### HERMES-SHADE-H4 — Local-model security review of packages/core

- Review `packages/core` with the local model plus your own reading:
  key derivation, HKDF combining, the zone gate, the pending-change
  record (clock rollback, tampering), recovery code, and the
  approve-window flow.
- Write `docs/reviews/2026-12-hermes-core-review.md` with each finding
  ranked, a file/line reference, and a suggested fix.
- Add failing tests for real bugs where you can. No exploits aimed at
  anything outside this repo.

### HERMES-SHADE-H5 — Property/fuzz tests for vault, zone, and timing

- Add fast-check property/fuzz tests under vitest for vault blob
  parsing, zone math edge cases (antimeridian, poles, huge accuracy),
  and pending-change timing.

## Superseded by H1–H5 (pre-required-baseline)

The T1–T3 packets below are superseded by H1–H5 (pre-required-baseline). Kept for the record.

## ✅ OPEN — Hermes Shade test lane (Kyle, 2026-12-02)

Kyle un-paused all of Hermes' work except Athena on
2026-12-02 (~12:30 CST): this lane is OPEN. Sequence for the
record: opened 2026-12-01, re-parked the morning of
2026-12-02 by the all-in-UMBRA order, reopened the same day
by Kyle's un-pause.

Origin of the lane, Kyle, 2026-11-30: *"Maybe we can have Hermes
test things on the local PC when I get back from work."*

Hermes is Shade's local-PC test seat. Work the packets in
order, T1 → T2 → T3, claim-first on the board before starting.

## Test packets (in order)

### HERMES-SHADE-T1 — Extension load + vault cycle (real browser)

- Load the Phase 1 extension build unpacked in real Chrome / Brave
  on Kyle's PC
- Create wallet (fresh testnet seed) → lock → unlock → import cycle
- Report: browser + version, build commit, pass / fail per step of
  `docs/qa/phase1-vault-checklist.md`, screenshots of any failure
- **Screenshots of the live screens are a required deliverable**
  (Kyle, 2026-12-01): welcome, home with balances + DUST battery,
  send, receive, and the dApp approval window — the real extension
  running Sol's beauty pass (PR #52), so Kyle can see the live app,
  not mockups
- Testnet only; the test seed is created on the PC, never committed
  or sent anywhere

### HERMES-SHADE-T2 — Preview balance check

- Fund the T1 wallet from the Preview faucet, compare Shade's shown
  unshielded / shielded / DUST balances against the indexer
- Report both readings side by side; any mismatch is a bug report,
  not a rounding note

### HERMES-SHADE-T3 — Send / receive round trip

- Two Shade wallets on the PC, send tNIGHT both ways on Preview
- Verify each transaction from the indexer, report tx ids + blocks
