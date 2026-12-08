# Phase 5 — Hardening pass (Muse, 2026-12-01)

First hardening pass over merged main `369bc22` (102/102 tests).
This is Muse's own review pass — it does **not** by itself satisfy
the Phase 5 exit criterion ("independent security review"); the
independent seats are Sol (verifier) and the Grok swarm's
malicious-dApp packet (GROK-SHADE-20). Findings below are stated
exactly as observed.

## Checked and holding

- **Vault cryptography** (`packages/core/src/vault.ts`): scrypt
  KDF (production N=32768, r=8, p=1, dkLen 32) with AES-256-GCM
  (@noble). Stored KDF parameters are validated on decrypt
  (N must be a power of two at or above the floor; r/p/dkLen are
  pinned) — a tampered vault record cannot downgrade the KDF.
  The weaker test-only KDF is behind an explicit `testOnlyKdf`
  option and is never used by the extension.
- **Seed handling**: no `console.log` / `console.debug` anywhere
  in `packages/core/src` or `apps/extension/src`. The seed exists
  in memory only while unlocked; `chrome.storage.local` holds
  the encrypted vault record, cached balances, and approvals —
  no plaintext seed or key material (storage.ts, reviewed).
- **Auto-lock**: 15 minutes idle by default
  (`DEFAULT_AUTO_LOCK_MS`, controller.ts), enforced on the
  session, not just the popup.
- **Mainnet gate** (`packages/core/src/networks.ts`): mainnet is
  `gated: true` in the catalog; `assertActionAllowed` refuses
  sync / sign / broadcast on mainnet (and on the simulated
  network); the UI label renders "Mainnet (gated)". Viewing the
  catalog is allowed so the gate is visible. There is no opt-in
  path in code yet — mainnet support remains a separate owner
  decision after Phase 5, per the plan.
- **Reproducible extension build**: two consecutive
  `npm run build:extension` runs produced byte-identical `dist`
  output (diff clean; tree hash `5b8bd5af05f82835…`).

## Not yet done / honest gaps

- **Dependency audit**: `npm audit` could not run in the build
  sandbox — the registry audit endpoint is refused by the
  sandbox egress policy (403 policy_denied). The audit still
  needs one run where the endpoint is reachable (CI once GitHub
  Actions billing is restored, or the owner's machine) before
  Phase 5 can close.
- **Independent review**: vault / seed / approval flow still
  needs a reviewer who did not write the code (Sol's seat;
  GROK-SHADE-20 covers malicious-dApp and phishing cases from
  the Phase 0 threat model and is still open in the Grok feed).
- **In-app mainnet warnings**: the gate refuses actions and the
  label says "gated", but there is no dedicated warning screen
  or explicit opt-in flow — by design until the owner decides
  on mainnet; boarded here so it is not mistaken for done.

## GROK-SHADE-39 — mainnet-refusal regression sweep (2026-12-08)

`packages/core/test/mainnet-refusal.test.ts` (8 tests) pins the
refusal at the entry points the earlier per-module tests did not
reach as a group. No uncovered surface was found, so no red alert
was filed.

- The **live** (non-simulated) `sendUnshieldedPreview` and
  `sendShieldedPreview` refuse a mainnet destination with
  `MainnetGatedError`, and a status spy proves no send phase
  (`starting` / `syncing` / …) was ever entered — the refusal
  precedes any network or proving work. Both live fee estimators
  refuse the same way.
- The **connector executor** (`executePreviewConnectorTransaction`)
  refuses a mainnet `makeTransfer` recipient and a mainnet address
  inside `submitTransaction` with `MainnetGatedError`, before the
  facade is opened.
- **Session unlock** checks the gate before credentials:
  `unlockWallet(..., { networkId: "mainnet" })` refuses with
  `MainnetGatedError` even with a wrong password, and even before
  a malformed vault is parsed — there is no "unlock first, refuse
  later" ordering.
- The Preview sync / send / DUST-registration entry points take
  **no network parameter at all** — they are Preview-only by
  construction (`buildPreviewSyncConfig` always yields the
  Preview (testnet) config, pinned) — so their only mainnet
  surface is the destination address, covered above. The
  catalog-level gate (`assertActionAllowed` / `prepareEndpoints`)
  and the connector connect gate were already pinned in
  `networks.test.ts`, `session.test.ts`, and
  `connector-host.test.ts`.

## GROK-SHADE-40 — vault tamper-evidence tests (2026-12-08)

`packages/core/test/vault-tamper.test.ts` (12 tests) pins the
stored-blob threat: a vault file is attacker-controlled input.
No tamper opened a vault, so no red alert was filed.

- **v1:** flipped ciphertext (first and last byte), nonce, or KDF
  salt; truncated ciphertext / nonce; empty ciphertext; unknown
  version (99), wrong kind, and unknown kdf / cipher labels are
  all refused with the generic error. Stripping the second-factor
  metadata from a 2FA vault does not open it with the password
  alone under the two-factor key.
- **KDF downgrade:** a vault encrypted at the production
  parameters (N = 32768) with its stored N tampered to 8192,
  1024, or a non-power-of-two, or with r / dkLen weakened, never
  opens. Honest mechanism note: the decrypt-side parameter check
  floors N at 1024 (so test-KDF vaults stay openable in tests);
  a downgrade tamper is refused because the changed parameters
  derive a different key and the AES-GCM tag check fails — not
  because the floor check itself rejects N between 1024 and
  16384. A vault *created* at a weak N can only come from the
  explicit `testOnlyKdf` option, which production create paths
  never pass.
- **v2:** flipped ciphertext, nonce, KDF salt, and key-split
  salt; truncated ciphertext; unknown version (3); a share list
  reordered or with a share renamed; and a downgraded KDF on a
  production-parameter vault are all refused. The
  device-recovery wrap is refused when actually used: a
  lost-device re-enrol over a wrap with a flipped ciphertext or
  nonce byte fails, while the untampered control re-enrol
  succeeds.
- **Non-oracle errors:** for both formats, a wrong password, a
  tampered ciphertext, a downgrade tamper, and an unknown
  version all produce the identical message ("Vault could not
  be opened.") — the error never says which check failed.

## GROK-SHADE-41 — lock-state + approval-replay tests (2026-12-08)

`apps/extension/test/lock-state.test.ts` (9 tests) pins the
locked-wallet threat: a lock must end every key-using path, and an
approval granted in one session must not be replayable in the
next. No path acted while locked, so no red alert was filed.

- **Controller, manual + auto-lock + never-unlocked:** after any
  of the three, `syncBalances`, both sends, both fee estimators,
  `registerDust`, `executeConnectorTransaction`,
  `connectorAddresses`, `enablePasskey`, and the zone-change
  entry points all refuse with "Unlock the wallet first." —
  and counting spies prove the refusal happens before any
  injected network function is called (zero calls while locked),
  so no path keeps a usable key from the unlocked session.
- **Core session:** `UnlockedSession.lock()` flips `locked` and
  `addresses` / `connectorAddresses` / `exportSeeds` /
  `revealMnemonic` / `switchNetwork` all throw afterwards; a
  second `lock()` is a no-op.
- **Approval replay (connector host):** request ids are
  single-use. A consumed connect id throws on a second
  `approve`; a completed transaction id ignores later
  completions and rejections (the settled result stands); a
  rejected or cancelled id cannot be approved afterwards; an
  expired id (timeout settles it closed, code `Rejected`) throws
  on a late approve. Honest scope note: pending host requests
  live in the service worker, not the popup session, so a popup
  lock does not cancel them — they remain single-use, the
  approval window must itself be unlocked before it can act on
  one, and they time out closed within the host's 5-minute
  window. No replay path exists through them.
- **Retained location fix:** locking clears the fix retained
  from a passing Shade Zone check (H13 slice 4 state) and the
  gate state with it — a post-lock unlock of a live-zone v2
  vault refuses with "fresh, precise location fix" until a new
  check runs, then unlocks.

## GROK-SHADE-42 — stored-approval + proving-grant lifecycle tests (2026-12-08)

`apps/extension/test/approval-lifecycle.test.ts` (7 tests) pins
the lifecycle of the two connector trust records. No secret
material was found in a persisted approval and no grant survived
rehydration, so no red alert was filed.

- **Persisted record shape:** an approval round-tripped through
  the store (`writeApprovals(host.listApprovals())` →
  `readApprovals()`, the service worker's persistence path)
  carries exactly the five public keys (origin, network id,
  network label, addresses, approval timestamp) and the
  addresses carry exactly the six public fields. A mechanical
  scan of the serialized record finds none of the test wallet's
  password, mnemonic (full or any 3-word window), master seed,
  or derived role seeds in hex or base64 — while the public
  unshielded address is asserted present, so the scan is not
  vacuous (official BIP39 test vector only).
- **Proving grants are memory-only:** after a grant, a fresh
  host rehydrated via `loadApprovals` (the service-worker
  restart path) restores the connection — status reads
  connected — but `hasProvingGrant` is false and
  `dispatchProve` refuses with the proving-provider message
  until a fresh `getProvingProvider` approval is granted in
  the new session, after which proving works again. Calling
  `loadApprovals` on the live host clears its existing grant
  the same way.
- **No grant without an approved completion:** a rejected
  `getProvingProvider` request, and one completed with a
  failure result, both leave the origin ungranted. A grant is
  per-origin: a second connected origin still has no grant.
- **Revoke is complete:** `revoke(origin)` removes the
  approval and the proving grant together; afterwards the
  connection status reads disconnected, reads refuse as not
  connected, a transaction request is refused with no approval
  screen, and proving refuses as not connected. A second
  revoke is a no-op returning false, revoking a
  never-connected origin changes nothing, and a second
  connected origin is untouched throughout.

## Phase 5 exit status

Not met yet. Remaining: (1) one completed dependency audit,
(2) independent review findings closed or documented here,
(3) GROK-SHADE-20 malicious-dApp results. Mainnet remains a
separate owner decision and does not follow from this phase.
