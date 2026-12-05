# Shade Wallet — Vault Security Layers: Phased Spec

**Status:** spec only (2026-12-05). Nothing in this document is implemented.
It turns the layer menu in [`SECURITY_LAYERS.md`](SECURITY_LAYERS.md) into
build phases, incorporating the findings of the independent review in
[`reviews/2026-12-05-vault-design-review.md`](reviews/2026-12-05-vault-design-review.md)
(PR #102) and the owner positioning decisions in
[`POSITIONING.md`](POSITIONING.md) (PR #103).

**Superseded in part by Dec 5 decisions (recorded after this spec was drafted).** Password + passkey + Shade Zone are now the **required baseline for every wallet**, not an opt-in / off-by-default option. Optional extras sit only on top of that baseline. The Midnight Prover companion remains proving-only and parked. Midnight Passport is in development as an optional identity layer, not a required unlock factor. Shade Zone v1, WebAuthn PRF 2FA, and delayed zone change have since shipped on Preview (testnet). The rest of this spec (every factor contributes key material, policy mutations are delayed, honest client-vs-chain labels, no PRF downgrade to TOTP) still stands.

Terminology (per POSITIONING.md): the user-chosen spot + radius is the
**Shade Zone**; the app state inside it is **Shade Mode**. For wallets that
opt in, the Shade Zone is required to open the **whole wallet**, together
with password and 2FA. Wallets that have not opted in keep today's
password-only unlock — Shade Zone is opt-in, off by default.

Wording: **quantum-hardened**, never full quantum resistance. "AI-resistant"
in Shade's public wording means layered, conservative cryptography and
post-quantum protection around keys (backups, pairing, key-share transport —
not today's on-chain signatures), so no single broken primitive opens the
wallet. It is not a claim of being unbreakable. On-chain spends on Midnight,
Cardano, and Bitcoin still use classical signatures until each protocol
upgrades.

Networks: Midnight **Preview (testnet)** first, then Cardano **preprod
(testnet)**, then Bitcoin **signet (testnet)**. Simulated flows are labelled
simulated. Mainnet stays gated per chain until Phase 5 hardening is complete
and the owner explicitly opts in for that chain. Stack pins: Compact 0.36.1,
Midnight.js 5.0.1, proof server 9.0.2 on `127.0.0.1:6301`. No keys, real funds,
sign-ups, or API keys in any phase of this spec.

## Global rules (apply to every phase)

G1. **Every factor contributes key material.** No layer ships as a skippable
UI check. If a layer cannot contribute key material on a given platform, it
ships labelled as a deterrent and does not count toward the unlock threshold.

G2. **Threshold.** Vault/whole-wallet unlock for opted-in wallets is 2-of-3
shares — {password-wrapped share, passkey PRF share, location-gated share} —
plus a fourth offline recovery share usable only after the long delay in §V1.5.
Losing any one factor must not lose funds, if backup setup was completed.

G3. **Policy mutations are spending-equivalent** (review finding H4). Creating
or moving a Shade Zone, adding a withdrawal address, raising a spending cap,
adding/removing an authenticator or guardian, changing the recovery share, or
disabling alerts each require: full unlock under the *pre-change* policy, a
delay (§V1.6), alerts to every paired/alert device, and cancellation under the
pre-change policy during the delay. There is no silent exceptions list.

G4. **Alerts are not enforcement** (review finding M5). An alert is a
notification. A control only counts if the underlying action is actually
blocked or cancellable — on-chain where the chain supports it, and labelled
client-only where it does not.

G5. **Honest per-chain enforcement labels.** Every surface states, per chain,
whether a protection is chain-enforced or client-policy only. In particular,
Midnight has **no verified chain-enforced delay** until a Compact 0.36.1 delay
contract is compiled and proved live on Preview (review finding H1); until
then Midnight Vault protections are client-policy only and are labelled so.

G6. **Location data stays on-device.** Shade Zone coordinates, radius, and
hint labels are stored only inside the encrypted vault envelope (scrypt /
AES-256-GCM today), never sent to a server, never on-chain in plaintext,
never in logs, telemetry, transaction metadata, or plaintext backups. A Shade
Zone move rotates any commitment salt.

G7. **No downgrade paths.** If a required capability is unavailable (e.g.
WebAuthn PRF on an authenticator), enrollment refuses that factor rather than
falling back to a weaker check (§V1.3).

---

## V1 — ships first (extension, Midnight Preview testnet)

### V1.1 Shade Mode: GPS + radius (opt-in)

- Setup: user picks a spot + radius on a map. The UI samples multiple
  readings, shows the OS-reported accuracy, and warns below a recommended
  minimum radius (default guidance: not under 100 m; indoors accuracy can be
  far worse than the 5–50 m outdoor figure — review finding M1). Setup
  requires password unlock and is itself a policy mutation under G3 for
  wallets that already have a Shade Zone.
- Storage: per G6, inside the encrypted vault envelope only.
- Unlock behaviour (opted-in wallets): outside the Shade Zone, or if
  location is denied / accuracy is worse than the radius, the app **does not
  show the unlock form** (per POSITIONING.md). Inside, Shade Mode offers the
  remaining steps (V1.2, V1.3, later optional layers).
- Location share: entering Shade Mode releases the location-gated share of
  G2. For the GPS-only extension this release is client-side, so v1 copy must
  label GPS-only Shade Mode **"a weaker gate — a deterrent, not the final
  backstop"**; the backstop is V1.4 + V1.5 (review finding H2). The location
  share must not be stored as plaintext alongside the vault file; it is
  wrapped by a key derived from the Shade Zone secret material so that a
  copied vault file alone does not contain it in usable form.
- Spoofing posture: multi-sample consistency + speed/jump sanity checks;
  mock-location signals used where the platform exposes them. Documented
  limit: a determined GPS spoof is not stopped by v1 — that is what V1.4/V1.5
  are for.
- Acceptance (Preview, testnet): opted-in wallet refuses unlock UI outside
  the zone in a live run; unlocks inside; a wallet that never opted in is
  unchanged (password-only); coordinates absent from logs/storage plaintext
  in tests; accuracy-too-low case refuses with a plain explanation, and the
  only recovery offered is the delayed recovery path (V1.5) — never an
  instant "override" button.

### V1.2 Password (existing, hardened into the threshold)

- Existing scrypt (N=32768, r=8, p=1) + AES-256-GCM vault remains the
  password-wrapped share of G2. Stored KDF parameters are validated on
  unlock (already shipped). 15-minute auto-lock unchanged.
- Failed-attempt lockout with exponential cooldown ships with v1 (no wipe
  unless the user explicitly chose wipe at setup).
- Acceptance: existing vault tests stay green; lockout behaviour unit-tested
  with labelled simulated time.

### V1.3 Passkey share via WebAuthn PRF

- Enrollment: register a passkey / FIDO2 authenticator and derive the second
  share using the WebAuthn `prf` extension (or `hmac-secret` where that is
  the platform equivalent). The authenticator returns key material, not an
  accept/reject bit.
- **Refusal rule (G7, review finding H5):** if PRF/hmac-secret is unavailable
  for that authenticator/browser combination, v1 enrollment **refuses** the
  passkey share and tells the user to use an authenticator that supports it.
  No fallback to plain WebAuthn presence, and **no TOTP as a Vault share**
  (TOTP may exist later as a Spend-side deterrent only, labelled as such).
- Users are prompted to register a **second authenticator** at setup; loss
  of the only authenticator routes to V1.5 recovery, not to a bypass.
- The PRF-derived share never leaves the device and is never stored in
  plaintext; only the wrapped share is stored.
- Acceptance: enrollment succeeds with a PRF-capable (simulated, labelled)
  authenticator in tests; enrollment is refused, with the specified copy,
  when PRF is unavailable; unlock requires the passkey share in the 2-of-3
  combination tests.

### V1.4 Withdrawal allowlist with delay

- Vault withdrawals (Vault → Spend or Vault → external) can only go to
  allowlisted addresses. Adding an address is a policy mutation under G3.
- Delays (v1 defaults, owner-adjustable only upward in the UI):
  new-address activation **48 h**; Vault withdrawal to an already-active
  allowlisted address **24 h** pending window during which it is visible on
  every alert device and cancellable; Spend-side sends are not delayed and
  are not allowlist-bound (Spend policy is unchanged).
- Cancellation: during either delay the owner (or the recovery path) can
  cancel; a cancelled address addition never activates.
- Enforcement label (G5): on Midnight Preview this is **client-policy only**
  until the Compact delay work in §Later is verified; the UI says so on the
  allowlist screen. Cardano/Bitcoin enforcement is specified in their
  adapter phases, not claimed here.
- Acceptance (Preview, testnet): a withdrawal to a non-allowlisted address
  is refused in product code, not just UI; a newly added address cannot
  receive a Vault withdrawal before 48 h in simulated-time tests; a pending
  withdrawal can be cancelled inside its window and cannot be cancelled
  after it executes.

### V1.5 Unlock alerts + recovery share with long delay

- Alerts: every Vault unlock, failed-unlock threshold, policy mutation,
  pending withdrawal, and recovery start fires an alert to every paired
  alert device the user registered (at minimum: an in-app persistent banner
  on next open of any other Shade install the user pairs, plus any channel
  the user opts into). Alerts are labelled notifications, not enforcement
  (G4). v1 does not add telemetry or a Shade server to do this; if no second
  device/channel is paired, setup warns that alerts will only be visible on
  this device.
- Recovery share: at Vault setup the user creates an offline recovery share
  (fourth share, G2) — printed/exported by the user, never uploaded, never
  stored by Shade. Using it starts a **7-day** recovery delay: alerts fire
  immediately and repeatedly, the pre-existing factors can cancel recovery
  at any point during the delay, and only after 7 days without cancellation
  does the recovery share + a newly set password re-wrap the wallet.
- Shade Zone loss (moved house, lost place) uses this same path — there is
  no separate location bypass (review findings H3, M1).
- Acceptance: recovery cannot complete before the delay in simulated-time
  tests; cancellation by any pre-existing factor aborts it; alert events
  are generated for unlock, policy change, and recovery start in tests,
  with no seed/share material in any alert payload.

### V1.6 Delay summary (single source of truth)

| Action | Delay |
|---|---|
| Add withdrawal address | 48 h before active |
| Vault withdrawal to active allowlisted address | 24 h pending, cancellable |
| Move / change Shade Zone | 72 h, old Zone stays active until then |
| Recovery share use | 7 days, cancellable by existing factors |
| Raise spending cap / change guardians or authenticators | 48 h (G3) |

### V1 exit criteria

All V1.1–V1.5 acceptance items pass on **Midnight Preview (testnet)** in
live runs read back from the indexer where a transaction is involved, and
in labelled simulated runs where only client policy is being tested; the
full existing suite, typecheck, and extension build stay green on the exact
tree of each shipping PR; every v1 surface carries the G5 enforcement label.

---

## V2 — waits for the mobile companion

The browser extension cannot scan Wi-Fi or Bluetooth, and its location
signals are weak. These layers require the planned mobile app and do not
ship in the extension.

### V2.1 Wi-Fi / BLE anchors for Shade Mode

- Home Wi-Fi BSSID fingerprint and/or a BLE beacon kept in the Shade Zone
  become additional anchors: Shade Mode on mobile requires GPS-inside-zone
  **plus** at least one anchor the user enrolled, where available.
- Honest limits, shown at enrollment: BSSIDs can be sniffed/cloned, beacons
  can be stolen/replayed, networks and hardware change (re-enrollment is a
  G3 policy mutation).
- Acceptance: on a real Android device, Shade Mode is refused with GPS
  spoofed inside the zone but no anchor present (test report, not a
  simulator claim).

### V2.2 In-Shade ZK proof

- Goal: prove "unlock is happening inside the committed Shade Zone" without
  revealing coordinates — commitment to (lat, lng, radius, salt) at setup;
  a Compact circuit proving distance ≤ radius against the commitment.
- Gate before any build claim: a spike circuit compiled with **Compact
  0.36.1**, proved on the local proof server **9.0.2 :6301** on Preview
  (testnet), with no real location data. `@midnightntwrk/credential-compact`
  1.0.0 is a credential library, not this circuit (per SECURITY_LAYERS.md).
- Documented limit, in-product: a ZK proof over a client-supplied point does
  **not** stop GPS spoofing; it protects coordinate privacy. Anti-spoofing
  remains V2.1 anchors + V1.4/V1.5 backstop.

### V2.3 Midnight Prover as proving companion (proving only)

Per POSITIONING.md (PR #103): the Android Midnight Prover is a
**proving-only** companion. It holds no keys, does not sign, and **must not
hold a Vault key share** — that would break its published no-keys promise.
V2 uses it only as the on-phone proof server path (payload in, proof out,
loopback by default), with the port policy resolved explicitly: Shade's
default is :6301, the Prover documents :6300 — any joint flow states which
port it uses and never silently sends witnesses off-device. A share-holding
companion, if ever pursued, is a different app/mode and a new owner
decision; it is not part of this spec. (This supersedes the pairing sketch
in SECURITY_LAYERS.md where it proposed sealing a share to the Prover app.)

---

## Later — designed, not scheduled

L1. **ZK ID via a re-pinned ShieldPass.** ShieldPass today is Compact
0.31.1 / runtime 0.16.0 / proof server 8.1.0 / Midnight.js 4.1.1; Shade is
0.36.1 / 0.21.0 / 9.0.2 / 5.0.1. Entry gate: re-compile + re-prove on
Shade's pins on Preview, plus written issuer-allowlist, revocation, and
freshness policies (a valid credential proof alone proves none of those —
review finding H6). Optional, off by default, never required for Spend,
never the only Vault factor, no government-ID data stored in Shade.

L2. **Guardians (social co-sign / recovery).** M-of-N, chain-enforced where
the chain supports it (Bitcoin multisig / Cardano native script first).
Entry gate: collusion, griefing, rotation, and guardian-replacement-under-
delay (G3) spec, per review finding M6.

L3. **Inheritance / dead-man switch.** Chain timelock only (Bitcoin CSV/CLTV,
Cardano `after` slot); never a client cron. Entry gate: false-trigger ladder
(multi-signal heartbeat, escalating warnings well before expiry) and heir-key
handling spec, per review finding M6.

L4. **Duress PIN / decoy wallet.** Entry gate: believable decoy (balance and
history), no visible duress tell, silent alerting, and user education that
the Shade Zone location itself is a secret (review finding M4). Client UX
layer; labelled as such.

L5. **Chain-enforced Vault upgrades.** Bitcoin Miniscript timelocked
multisig on signet; Cardano native-script multisig + slot timelock on
preprod; Midnight Compact delay contract **if and when** verified per G5.
Each lands as its own adapter PR with testnet-live verification, and only
then does the G5 label for that chain change from client-policy to
chain-enforced.

L6. **PQ backup wrapping / pairing transport.** ML-KEM / ML-DSA via
`@noble/post-quantum` for backup wrapping and device pairing transport
only — not on-chain signatures. Entry gate: the backup/pairing design
lands first; dependency is pinned and the build reproducible (review
finding M9). No `.github/workflows` change is made by this spec — CI is
flagged to the owner as a separate need.

## Explicit non-goals of this spec

- No mainnet enablement on any chain; no real funds.
- No implementation code, no new dependencies, no API keys or sign-ups.
- No claim of full quantum resistance, on any layer, in any phase.
- No Prover key-share pairing (see V2.3).
