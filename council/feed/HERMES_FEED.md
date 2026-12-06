# Hermes Feed — Shade Wallet

Mobile changes to mirror on Windows: see MOBILE_TO_PC.md (updated by Victor after every mobile merge). Latest: ALL tokens run on Midnight; BTC, USDC and ADA are wrapped Midnight tokens only.

## 2026-12-06: Windows desktop local-node direction (current)

Owner directive (Kshot, 2026-12-06): "the windows app should function
as its own midnight node i want no APIs needed to work." Windows
desktop is the priority surface for this seat.

Owner directive (Kshot, 2026-12-06, scope): "Everything will run on
the midnight block chain only, BTC USDC AND CARDANO will all be
midnight version of those coins." — v1 is Midnight-only. No
cross-chain/bridge logic; BTC/USDC/Cardano appear as Midnight-native
assets. `packages/core/src/networks.ts` already matches this (all five
profiles — undeployed, preview, preprod, mainnet, simulated — are
Midnight environments). Follow-up: docs (WHITEPAPER multi-chain
framing) and wallet UI asset labeling should say "Midnight version of
X" where those assets appear; filed as a docs-truthfulness task below.

### HERMES-SHADE-H12 — Windows desktop app runs its own Midnight node (no external APIs)

(Note: Victor's PR #128 assigned H6–H11 while this packet was being
filed; renamed H6 → H12 to avoid the ID collision. Kshot's directive
spans the whole Windows track H3/H6–H9: the desktop must ultimately
run against its own local node, not remote endpoints.)

- Design: `apps/desktop` (Electron) embeds/manages the official local
  Midnight stack — node + indexer + proof server — via
  `midnightntwrk/midnight-local-dev` (`standalone.yml`, versions pinned
  there). Wallet targets the `undeployed` local profile already in
  `packages/core/src/networks.ts` (nodeRpc `localhost:9944`, indexer
  `localhost:8088`) plus the local proof server. Shade pins the proof
  server on :6301; official docs show :6300 for the local stack —
  reconcile the port mapping during integration and document it.
- Feasibility research 2026-12-06 (docs.midnight.network "Networks and
  environments"): `undeployed` IS the local Docker stack with a
  pre-funded genesis wallet; node health at `localhost:9944/health`;
  known indexer first-start race (`docker start midnight-indexer`
  once blocks exist). Running own node+indexer is officially supported.
- This machine: WSL2 present (default distro octanode), 1.3 TB free,
  Docker Desktop NOT installed. **Needs Kshot**: Docker Desktop install
  may need UAC/license acceptance/reboot — attempted via winget; if it
  needs interactive approval it is flagged here and skipped.
- Work plan (one chunk per run): (1) Docker Desktop running; (2) pull
  midnight-local-dev standalone.yml, bring stack up, health checks;
  (3) desktop app spawns/manages the stack (start/stop/status) instead
  of any remote endpoint; (4) wallet create/unlock on Windows against
  the local node; (5) report with exact versions + health evidence.
- Honest limits: Docker Desktop is a local runtime dependency, not an
  external API; the stack runs undeployed/testnet only. No mainnet.

## 2026-12-05: required-baseline packets (current)

Hermes is Shade's local PC + GPU seat (i9, 128 GB RAM, 2x RTX 3090,
local model), added by Kshot on 2026-12-05. Windows desktop is the priority surface:
work H3 → H6 → H7 → H8 → H9 first, with the Quantum+AI GPU packets
(H10, H11) whenever the GPUs are free. H2, H4, H5 are **lower
priority** (not started) behind the Windows packets. Claim on [`../board.md`](../board.md) before starting.
Branches `hermes/shade-<slug>`, PR titles start `Hermes:`. Do not
self-merge; Victor (Grok) merges once `npm test`, typecheck and
`test:e2e` are green.

### HERMES-SHADE-H1 — Real Chrome/Brave test of the required baseline

**Victor note 2026-12-05 19:20 CT:** branded Google Chrome dropped the
`--load-extension` command-line switch (Chrome 137+), which matches the
"no extension targets" symptom. Use Playwright's bundled Chromium or
Chrome for Testing for automation (`npm run test:e2e` is 29/29 green on
the box with bundled Chromium), and load unpacked by hand via
`chrome://extensions` (Developer mode) for the real Chrome/Brave run.

**Hermes status 2026-12-06 (update):** Brave 1.100.62 now installed via
winget (gap closed). Real Chrome 158.0.8127.108 headed run attempted via
CDP runner: the MV3 service worker never registers under
`--load-extension` — same 20–30s timeout headed as headless, and
`Target.getTargets` shows no extension targets at all, so the extension
itself is not loading into Playwright-driven Chrome 158 (minimal-probe
isolation run in progress). Playwright-bundled Chromium may behave
differently; `npm run test:e2e` default-chromium status to be re-logged.
Real-passkey step still needs Windows Hello completed by Kshot at the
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

### HERMES-SHADE-H2 — Android debug APK build and emulator/phone run (lower priority)

**Victor note 2026-12-05 19:20 CT:** Sol's Android PRs #120 (enrollment),
#122 (zone-gated unlock), #123 (48h zone moves), #124 (NFC anchor) are
merged to `main`. Nothing native has been compiled on the box (no
JDK/SDK), so this packet is now the device check for all four: build
from `main`, then on an emulator/phone report pass/fail for create
(PRF passkey via Credential Manager), refusal without PRF, unlock in
order, out-of-zone refusal, zone move banner + cancel, NFC tag scan.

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

> **Hermes progress (2026-12-06):** adapter chunk landed on main
> (`e201adc`) — `DesktopWalletStore` over the preload bridge,
> `createWalletStore()` host detection, desktop `VAULT_KEY` realigned,
> +9 tests. Gate: 245/245 unit (39 files), typecheck 0, build:extension 0,
> e2e unchanged from baseline (2 failed/29 skipped, pre-existing Chrome
> MV3 service-worker env blocker). Also landed: Sol's PR #130/#131
> design reference merged (`2d0b12a`).
>
> **Hermes progress (2026-12-06, NSIS build):** installer built successfully —
> "Shade Wallet Setup 0.0.0.exe" (88 MB) at `apps/desktop/release/`. Build
> tooling committed (`c94ca3e`): `stage-ui.mjs` script, electron allowScripts,
> `.gitignore` for release/. Workaround for winCodeSign symlink privilege
> issue: extracted manually with `tar --exclude='darwin/*'` (macOS dylibs
> never used on Windows). Gate: 245/245 unit, typecheck 0, build:extension 0,
> dist:win 0.
>
> **Hermes progress (2026-12-06, Windows launch):** VERIFIED — app launched
> from `win-unpacked`, window "Shade Wallet" (384x631) rendered the extension
> popup (AX tree: title + "Preview (testnet)" badge), 4 Electron processes
> healthy, asar contains `dist/{main,preload,storage}.js` + `ui/popup.*`,
> closed cleanly. Remaining for H3 sign-off: interactive create+unlock by
> Kyle (create flow shows a recovery phrase — agent must never capture it).

> **Hermes progress (2026-12-06, H13 slice 1 — DPAPI device share):** landed
> `9bd46fa` (rebased). `apps/desktop/src/device-share.ts` implements the core
> `DeviceShareProvider` contract structurally (desktop stays dependency-free,
> per core's "PC side can implement it later with safeStorage" note):
> `enroll()` = 32 random bytes wrapped by Electron safeStorage (DPAPI), only
> the opaque envelope persisted to `userData/device-share.json`; `read()`
> decrypts; `clear()` removes. Main-process IPC (`shade:device-share:*`) +
> preload bridge `window.shadeDeviceShare`; raw share crosses IPC once, in
> memory, never logged or written. 13 unit tests (mock safeStorage); gate
> 289/289 + desktop tsc 0. Claimed HERMES-SHADE-H13 on the board. Slice 2
> (controller v2 create + `decryptVaultAny`/`migrateVaultV1ToV2` unlock
> migration) touches unlock order → PR for Victor next cycle.

### HERMES-SHADE-H4 — Local-model security review of packages/core (lower priority)

- Review `packages/core` with the local model plus your own reading:
  key derivation, HKDF combining, the zone gate, the pending-change
  record (clock rollback, tampering), recovery code, and the
  approve-window flow.
- Write `docs/reviews/2026-12-hermes-core-review.md` with each finding
  ranked, a file/line reference, and a suggested fix.
- Add failing tests for real bugs where you can. No exploits aimed at
  anything outside this repo.

### HERMES-SHADE-H5 — Property/fuzz tests for vault, zone, and timing (lower priority)

- Add fast-check property/fuzz tests under vitest for vault blob
  parsing, zone math edge cases (antimeridian, poles, huge accuracy),
  and pending-change timing.

### HERMES-SHADE-H6 — Windows create/import on the full baseline

- Goal: the desktop app (via the H3 host adapter) creates and imports a
  wallet only with password + passkey (WebAuthn PRF) + Shade Zone, using
  `packages/core` (`encryptBaselineVault`) — no forked crypto.
- Steps: wire create/import screens to core; passkey through Windows
  Hello or a FIDO2 security key with the `prf` extension; if the
  authenticator returns no PRF output, refuse with core's
  `PRF_REQUIRED_FOR_NEW_WALLET_MESSAGE` and create nothing.
- Done: vitest tests for PRF-present and PRF-missing paths; a real run
  on Windows with Windows Hello (and a security key if you have one).
- Report: Windows build, authenticator used, PRF yes/no, screenshots
  (recovery code and phrase blurred), test counts.
- Rules: testnet only; never print/log/commit the phrase or recovery code.

### HERMES-SHADE-H7 — Shade Zone on Windows (honest accuracy)

- Goal: zone setup and the unlock gate on Windows via the Windows
  location API (`Windows.Devices.Geolocation`, or Chromium geolocation
  in Electron), with Wi-Fi anchors where available.
- Steps: read position + accuracy; refuse when accuracy is worse than
  core's limit or permission is denied; the UI must say PC location is
  weaker than phone GPS (often Wi-Fi/IP based).
- Done: tests for denied / low-accuracy / outside / inside; one real
  Windows reading logged as accuracy only (never coordinates in the repo).
- Report: accuracy values seen, which source Windows used, pass/fail.
- Rules: no coordinates or addresses in commits, screenshots or logs.

### HERMES-SHADE-H8 — Unlock order, Spend gating, DPAPI device share

- Goal: Windows unlock runs Zone → Shade Mode → password → passkey (or
  recovery code); Spend stays locked outside the zone; a device share is
  wrapped with Electron `safeStorage` (DPAPI) like the Android Keystore
  share.
- Steps: reuse core's gate/unlock functions; add the safeStorage wrapper
  with a versioned envelope; auto-lock on idle, clipboard clear after
  copy, and no secrets in logs (grep the log output in a test).
- Done: tests for each refusal step and the envelope round-trip; a real
  lock/unlock on Windows.
- Report: test counts, screenshots (secrets blurred), anything that
  could not use DPAPI/TPM.
- Rules: no secrets in logs; never commit vault files from your machine.

### HERMES-SHADE-H9 — NSIS installer end-to-end, auto-update off

- Goal: an unsigned NSIS installer that installs, launches, creates and
  unlocks a wallet on Windows; auto-update disabled until signed builds.
- Steps: build NSIS from `main`; install on a clean user profile; run the
  H6–H8 flow; confirm no update checks are made.
- Done: install → create → lock → unlock passes; screenshots (secrets
  blurred); build steps recorded in `apps/desktop/README.md`.
- Report: installer size, Windows version, SmartScreen behaviour.
- Rules: code signing needs Kshot — flag it, do not buy or create certs.

### HERMES-SHADE-H10 — GPU cracking-cost benchmark: scrypt vs Argon2id (Quantum+AI track)

- Goal: real numbers for how fast your 2x RTX 3090 can guess passwords
  against Shade's password share, to choose the next KDF settings.
- Steps: benchmark core's scrypt (N=32768, r=8, p=1) and Argon2id at a
  few memory sizes (64 MiB, 256 MiB, 1 GiB) with hashcat or a local
  tool on synthetic test vaults you create; measure guesses/second per
  GPU and phone-side unlock time for the same settings (estimate if no
  phone).
- Done: `docs/research/2026-12-kdf-gpu-benchmark.md` with a table,
  cost to crack 8/10/12-char random and 4-word passphrases, and a
  recommendation. Note that the passkey PRF share (32 bytes) means a
  password crack alone does not open a baseline vault.
- Report: the table and recommendation summary.
- Rules: only synthetic vaults you made; nothing outside this repo.
  Research footer required (see board.md).

### HERMES-SHADE-H11 — PQ library check + hybrid test vectors (Quantum+AI track)

- Goal: prepare hybrid ML-KEM-768 + X25519 for phone-to-PC pairing and
  backup wrapping.
- Steps: check `@noble/post-quantum` (MIT) ML-KEM-768 and ML-DSA-65
  against NIST FIPS 203/204 known-answer vectors; write a hybrid
  combiner sketch (both shared secrets → HKDF-SHA-256 with a transcript)
  as a test, not production code; local-model review of the combiner.
- Done: vitest file with KAT checks and hybrid round-trip vectors;
  `docs/research/2026-12-pq-hybrid-vectors.md` with findings.
- Report: KAT pass/fail, bundle size impact, timings on PC.
- Rules: audited libs only (@noble/*); research footer required.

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
