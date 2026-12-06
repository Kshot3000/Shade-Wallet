# Shade Wallet — Security layers

**Status:** design, updated 2026-12-05 for owner naming and
positioning. Companion to [`MULTICHAIN_DESIGN.md`](MULTICHAIN_DESIGN.md)
and [`POSITIONING.md`](POSITIONING.md). Preferred public wording is
**quantum-hardened**. Shade does **not** claim to be unbreakable or
fully quantum-resistant. Shade Zone / 2FA v1 may land as opt-in
Preview (testnet) features in follow-up PRs; existing wallets stay
on password-only unlock until the owner opts in.

Sources below were read on 2026-12-05. File citations for YadaCoin
point at public GitHub trees (commit SHAs listed in that section).

## The Shade Zone and Shade Mode (centerpiece)

Tagline: **A crypto vault tied to a location you choose.**

The user-chosen protected location is called their **Shade Zone**
(written **SHADE ZONE** in all-caps contexts). When the device is
**inside** that Shade Zone, the app enters **Shade Mode**. Only then
does Shade offer the remaining unlock steps (password, then 2FA /
passkey, then later optional layers such as a ZK identity proof).

**The Shade Zone is required to open the whole wallet**, not only a
later Vault side. Outside the Shade Zone, or if location permission
is denied or the fix is too inaccurate, Shade **will not show the
unlock form**, and it will say why. This is a product name, not a
claim that GPS is trustworthy. Browser and OS location can be
spoofed; the UI must say so clearly. A chain-enforced timelock and
allowlist remain the planned backstop if location is spoofed or the
client is replaced.

Optional and **off by default** for existing wallets. New wallets may
opt in at create or import on Preview (testnet).

### Picking a Shade Zone

- The owner picks a **spot and a radius** (a disk on the map, not a
  single pin). v1 uses the device's current position
  (`navigator.geolocation`) at setup.
- **Minimum radius is about 50 m; default is 100 m.** GPS is typically
  accurate to about 5–50 m outdoors, and can drift further indoors or
  in urban canyons. A tighter radius is a foot-gun; the UI should say
  so. v1 applies an accuracy margin on a haversine check (the
  reported uncertainty plus the distance must still fit inside the
  radius).
- At setup, the device should show the estimated accuracy, not a
  false precise pin.

### What is stored, and what must never be

Shade Zone coordinates and radius are stored **encrypted on-device**,
as a field of the vault blob (AES-256-GCM). They are **never stored
as plaintext JSON**, **never sent** to a server, never published
on-chain in plaintext, and never written into logs, telemetry, or
transaction metadata.

Because the zone must be checked **before** the password is entered,
the zone envelope is not sealed with the password key (that would
make the pre-unlock gate impossible). v1 therefore encrypts the
coordinates with a wrapping key that lives in the same vault
document. That hides the point from casual inspection and from logs.
It is **not** secrecy against someone who already has the full vault
file: they can recover the coordinates. The mnemonic stays sealed
with the password (and, when enabled, the 2FA share). The honest
backstop against a stolen file plus spoofed GPS is later
chain-enforced policy, not this envelope.

A chain-visible policy may use a **commitment** or a script that does
not reveal the point. Hint labels the owner writes for themselves
stay local unless they explicitly export a backup.

### Optional ZK proof of being inside the Shade

Goal: prove "this unlock is happening inside my committed Shade"
**without revealing the coordinates** to a contract, a dApp, or a
peer.

- A feasible sketch is: at setup, commit to `(lat, lng, radius)`
  (and a salt) in the encrypted vault and, if a contract can hold it,
  store only the commitment on-chain; at unlock, a circuit proves
  `distance(current, center) <= radius` and knowledge of the salt
  that opens the commitment.
- **Midnight fit:** Compact can, in general, prove statements about
  private inputs against a public commitment. Official
  `@midnightntwrk/credential-compact` 1.0.0 (runtime 0.21.0, matching
  `STACK.md`) is a **credential / presentation** library, not a
  geolocation circuit. This run **did not write or compile** an
  in-Shade range-proof circuit against Compact 0.36.1. Treat on-chain
  "proof of being in the Shade" as **research**, not a promised
  Preview feature.
- A ZK proof of a **client-supplied** point does not stop GPS
  spoofing. It only stops the contract from learning the Shade. Anti-
  spoofing needs the anchors below, plus the chain timelock.

### Anti-spoofing anchors (beyond GPS)

Use more than the Geolocation API. Each anchor has honest limits.

| Anchor | What it adds | Limits |
|---|---|---|
| Home Wi-Fi BSSID / SSID fingerprint | An attacker spoofing GPS usually will not see the owner's access points | BSSIDs can be sniffed or cloned; networks change; not available in a browser extension (see below) |
| BLE tag or beacon kept at the Shade | Proximity to a physical object at the place | Token can be stolen or replayed; range and batteries; not available in a browser extension |
| Platform mock-location detection | Rejects obvious developer "allow mock locations" / mocked provider flags | Not all spoofs set the flag; rooted / jailbroken devices and external GNSS repeaters can still lie |
| Multi-sample / sanity checks | Speed limits (can't jump continents), accuracy radius, consistency across samples | Heuristic only; a good spoof is consistent |

**Honest limit:** a determined attacker with a GNSS spoofer, cloned
Wi-Fi, or physical access to the beacon can still look "in the
Shade." That is why Shade Mode **unlocks the right to try the other
factors**, and why **Vault withdrawal stays under a chain-enforced
timelock, allowlist, alerts, and cancel-during-delay.**

### Moving the Shade

Changing the spot or radius is a high-risk operation: it would let a
coercer or thief relocate the gate. A move requires a **multi-day
delay**, alerts to every paired device, and the usual cancel path.
Until the delay elapses, the **old** Shade remains the only one that
can enter Shade Mode. The chain-enforced recovery path (timelocked
multisig / delayed allowlist) is the backstop if the owner lost
access to the place itself (moved house, travel) and cannot wait
inside the old Shade.

### Browser extension vs mobile

| Capability | Browser extension (current Shade) | Mobile app (planned, not v1) |
|---|---|---|
| User-defined Shade (spot + radius) | Yes, at setup, stored encrypted on-device | Yes |
| Geolocation API (GPS / OS location) | Possible from an extension page **with permission**, often coarse, tab/background limits | Stronger, can run at unlock time |
| Wi-Fi BSSID fingerprint | **No.** Extensions cannot scan Wi-Fi | Yes, with OS permission (platform-specific) |
| BLE tag / beacon | **No.** Extensions cannot scan Bluetooth | Yes, with OS permission |
| Mock-location flags | Weak or absent | Better on Android; still bypassable |
| Shade Mode as a Vault gate | Client-side only; label it honestly | Same, plus stronger anchors |

**A mobile app is required for strong anti-spoofing anchors.** The
Manifest V3 extension can still implement Shade Mode with the
Geolocation API and encrypted on-device coordinates, and must say
that GPS-only Shade Mode is a weaker gate. Vault funds must not
depend on that gate alone.


## Layered model (honest)

Quantum exposure of every primitive and the real per-share strengths are mapped in [PQ-AUDIT.md](PQ-AUDIT.md).

### (a) What a wallet cannot fix

Bitcoin, Cardano, and Midnight spend-authorization on today's ledgers
uses classical elliptic-curve signatures (Bitcoin/Cardano:
ECDSA/Schnorr or Ed25519; Midnight unshielded: Schnorr / secp256k1
family in the current SDK; shielded spend proofs are a different
circuit set, still not a NIST PQC signature scheme).

A cryptographically relevant quantum computer that can run Shor's
algorithm would forge those on-chain signatures **regardless of what
Shade does in the client**. Fixing that requires **protocol upgrades
on each chain** (new output types / native scripts / Compact circuits
that verify ML-DSA or a similar scheme, plus a migration of funds).
Shade will not advertise "quantum-resistant transactions" on those
chains until the chain itself supports them and Shade has been
verified against that upgrade.

Grover's algorithm weakens symmetric crypto by about a square root.
AES-256 and a high-cost KDF still have a comfortable margin for
at-rest vault encryption; that is **not** the same as protecting
on-chain spends.

### (b) What Shade can own

| Layer | What Shade can actually do | Quantum note |
|---|---|---|
| At-rest vault | Existing scrypt (N=32768, r=8, p=1) + AES-256-GCM in `packages/core/src/vault.ts`. Argon2id is a later KDF option. Wipe buffers where the core already does. | Grover margin on AES-256; scrypt/Argon2 raise classical password cost. This is **vault encryption**, not a signature scheme. |
| Address hygiene | No address reuse; avoid exposing a public key until a spend (especially Bitcoin). | Limits "harvest now, decrypt/spend later" on reused addresses; does not fix a spent output's revealed pubkey. |
| PQ backups and pairing | NIST PQC (ML-KEM / ML-DSA) for **backup wrapping, device pairing, key-share transport, and share authentication** only. Candidate library: [`@noble/post-quantum`](https://www.npmjs.com/package/@noble/post-quantum) 0.7.1, **MIT**, FIPS 203/204/205 + Falcon. **Do not add the dependency until a backup design lands.** | This is the honest PQ surface. |
| Unlock factors | Password, passkey / hardware share, location-gated share, optional identity proof — each must contribute **key material**. Combined with Shamir (or similar) 2-of-3, plus a long-delay chain recovery path. | Factors protect theft and coercion today; they do not replace on-chain PQC. |
| Chain-enforced Vault | Bitcoin Miniscript timelocks, Cardano native-script timelocks; Midnight Compact delay **only if verified**. | Delay and multisig still use classical keys until the chains upgrade. |
| "AI-resistant" | Owner definition (2026-12-05): protecting against AI (or a quantum computer) **breaking cryptography**. Shade does this with conservative, well-studied primitives; post-quantum algorithms around keys (backups, pairing, key-share transport — not today's on-chain signatures); and **layered factors**, so no single broken primitive opens the wallet. | **Never claim unbreakable.** This is not a claim that Shade resists every future attack, nor that on-chain spends are PQ. Phishing / malware defenses (rate limits, human-verifiable review, origin binding) still matter, but they are **not** what this term means in Shade's public wording. |

### Marketing wording

Public tagline: **A crypto vault tied to a location you choose.**
Preferred hardening wording: **quantum-hardened**. Never say
"quantum-proof," "quantum-safe wallet," "unbreakable," or
"quantum-resistant transactions" on Bitcoin, Cardano, or current
Midnight. Per-layer claims must match the table above. See
[`POSITIONING.md`](POSITIONING.md).

## Wallet unlock: every factor is key material

Owner request (2026-12-05, updated the same day): opening the
**whole wallet** = **be in the Shade Zone + know the password +
2FA**, designed so that **none of these is a skippable check**.
More layers may be added later. Opt-in, off by default for existing
wallets.

Recommended construction (optional, **off by default**):

1. **Password** — existing path: scrypt derives the AES-256-GCM key
   that decrypts the on-device vault file (mnemonic / seed envelope).
   Without the password, the file is ciphertext. This already
   contributes key material.
2. **2FA** — a second share held by a **passkey / FIDO2 WebAuthn**
   `prf` or `hmac-secret` extension, or by a hardware key / phone
   that stores a share. Prefer PRF: the authenticator returns a
   key derived from the credential, not an accept/reject bit.
   **Plain TOTP is weak in self-custody:** the TOTP secret usually
   lives on the same device as the wallet, and there is no honest
   remote verifier. TOTP may be offered only as a UX deterrent on
   Spend, never as a Vault share.
3. **Location** — gates a third share (see below). Client-reported
   GPS is spoofable, so location is **not** the final backstop.
   The backstop is **chain-enforced timelocked multisig** (and
   allowlisted delayed withdrawal) if the location share is missing,
   guessed, or spoofed.

Shares combine with **Shamir 2-of-3** (or an equivalent threshold
scheme). Any two of {password-wrapped share, passkey share,
location share} can open the Vault keys; one factor lost is
recoverable. A fourth **offline backup share**, usable only after a
**long on-chain delay**, covers losing two factors or inheritance.
Lost factor ≠ lost funds, if the owner completed backup setup.

### What shipped: vault format v2 (key-share split)

Status 2026-12-05 (`packages/core/src/vault-v2.ts`). The vault key is now
`HKDF-SHA-256` over the concatenated 32-byte outputs of independent shares:
password (scrypt), passkey PRF (or its recovery code), zone, and an optional
pluggable device share. Every listed share is required; a wrong or missing
one fails the AES-GCM tag check. This is a **layered** construction, not a
claim that the wallet cannot be broken.

- **Device share.** Android Keystore fills the slot through
  `createAndroidDeviceShareProvider`. A Windows equivalent can implement the
  same `DeviceShareProvider` interface (DPAPI/TPM via Electron safeStorage).
- **Zone share (live zone, Android and phone-core wallets).** Honest
  strength is ~10–22 bits (a place is guessable). Any secret kept in the
  vault file, sealed or not, would let an attacker with the file read the
  cell offline, so a live-zone vault stores **no zone record and no zone
  key**. It stores only a public grid (cell size and radius). The zone share
  is derived from the grid cell of a **real location fix** at unlock (the
  fix's cell and its eight neighbours are tried, since cells are at least as
  wide as the radius). The exact zone sits only inside the AES-GCM
  ciphertext. Effect: an attacker with the file must guess the password,
  the 256-bit passkey share (and device share) **and** the place, so the
  zone multiplies the guessing work by its ~10–22 bits and no more. It is
  not a secret against someone who knows where the owner lives. Whether the
  owner is really there is still a spoofable GPS policy gate. Old v2 vaults
  from #143 keep the legacy zone record (key beside it) until they are
  migrated again; wallets made by v1 or #143 migrate to live zone at the
  next unlock on Android. v2 is all-shares-required (not Shamir 2-of-3).
- **Moving the zone (live zone).** The zone share is part of the key, so a
  move is a re-seal. `requestLiveZoneMove` records a `pendingZoneMove` on the
  vault: the new public grid, timing, the exact new zone sealed under a key
  derived from the wallet secret (no plaintext location, no key beside it)
  and an HMAC over all fields. The app shows a banner ("Your Shade Zone move
  is pending. It takes effect in 48 hours. Cancel any time."). Until then
  only the old zone opens the wallet. After 48 hours, `completeLiveZoneMove`
  runs on an unlock that proves the old zone (the old key only opens with a
  fix there). Because the new zone is stored in the sealed pending record,
  core reads it, derives the new zone share itself and re-seals the vault
  key under it at once (fresh salt and nonce), so a move to a faraway place
  completes without the owner standing there. The old seal is dropped in the
  same step (simplest design; no staged double seal). Cancel removes the
  record before that. A device clock set backwards or an edited record is
  refused.
  **Honest trade-off:** the move is authorized by the old zone, the 48-hour
  wait and the owner's password, passkey and device; it is *not* proven at
  the new place. The new zone's secrecy relies on the pending record, which
  is encrypted under a key derived from the wallet secret, so whoever can
  read it already opened the wallet. Two costs: a mistyped new zone locks
  the owner out of the wallet until they stand in that (wrong) place, so
  check it before confirming; and someone who already has every other layer
  plus the old zone could schedule a move, which the banner and 48-hour
  cancel window are there to catch. Passing `newFix` to
  `completeLiveZoneMove` still enforces the strict "must be inside the new
  zone" check for callers that want it.
- **Lost device share (new phone, Keystore reset).** New v2 vaults carry
  `keySplit.deviceRecovery`: the device share sealed under HKDF(password key,
  recovery/passkey share, zone share). `reenrollDeviceShare` needs password +
  recovery code + zone, then re-seals under a fresh device share. Honest
  trade-off: the recovery code now stands in for both the passkey and the
  device share, so the device layer protects only against someone who has
  the file, password and zone but not the passkey or recovery code. Vaults
  made before this change have no wrap and cannot use it; v2 wallets from
  #145 stay as they are until re-created or re-sealed.
- **New wallets are v2.** `encryptBaselineVaultV2` (core) and the Android
  create flow make a v2 vault with password, PRF passkey, live zone and a
  Keystore device share. The extension and desktop still create v1.
- **Migration.** v1 vaults still open. On Android, `migrateVaultV1ToV2`
  runs at the next unlock with `zone` set: it drops the v1 zone record,
  keeps the passkey metadata, and still refuses while a legacy zone change is
  pending (that record belongs to the dropped v1 zone and cannot carry over).

### Factor table

| Factor | What it defeats | How it fails | Recovery |
|---|---|---|---|
| Password (scrypt / AES-GCM) | Stolen disk / vault file at rest; casual malware that does not see the password typed | Phishing, keylogger, weak password, coercion | 2-of-3 with passkey + location, or delayed backup share |
| Passkey / FIDO2 PRF or hardware share | Remote phishing of the password; credential stuffing; stolen vault file alone | Lost device; some authenticators lack PRF; malware on a session that already unlocked PRF | Other two shares, or delayed backup; register a second authenticator at setup |
| Location-gated share | Remote attacker who has password + a stolen laptop but is not at the committed places / cannot reconstruct the share | GPS spoofing if the share is released from a client location check; remembered-place schemes leak to anyone who learns the places; coarse quantization | Treat location as one share only; chain timelock + allowlist is the backstop |
| Chain timelock / allowlist | Attacker who has opened the client and tries to drain immediately | Long delay can be waited out; compromised recovery key after delay | Cancel during delay; move to a pre-staged safe address; rotate recovery keys before the delay elapses |
| Offline backup share | Loss of device and passkey together | Stolen backup (safe-deposit, paper) | Delay before the backup share can spend; notify other devices |
| Optional ZK identity proof | Impersonation at setup/unlock if a strong issuer/holder binding exists | See identity section: no official "Midnight passport" product; NFC-passport proofs are other ecosystems; stolen document; coercion | Keep optional; never the only factor |

## Location: what YadaCoin actually does

Kshot asked for a location-locked vault inspired by
[YadaCoin](https://github.com/pdxwebdev/yadacoin). The code was
read on 2026-12-05. **YadaCoin does not implement "the wallet only
unlocks when the device's live GPS is at an exact point."** It
implements **location-based recovery from three remembered map
cells**, plus a **Key Event Log (KEL)** with a second factor that
is a secret, not a coordinate.

### Location recovery (remembered places, not live GPS)

Consensus verifier:
[`yadacoin/core/locationrecovery.py`](https://github.com/pdxwebdev/yadacoin/blob/bb39b3b868ecf69a2892c1b36fa49b23d6c7c580/yadacoin/core/locationrecovery.py)
(node commit `bb39b3b`, 2026-12-03). Module docstring: a
non-interactive Schnorr proof of knowledge of a witness scalar
"derived from the user's three secret locations," verified with
`coincurve` (libsecp256k1). Challenge
`e = SHA-256(R || C || prev_key_hash_or_zeros)`, check
`s·G + e·C == R`. The proof is bound to a KEL tip
(`prev_key_hash`) so it cannot be replayed against another log
entry (`tests/unittests/core/test_locationrecovery.py`).

On-chain envelope:
[`yadacoin/core/recoveryannouncement.py`](https://github.com/pdxwebdev/yadacoin/blob/bb39b3b868ecf69a2892c1b36fa49b23d6c7c580/yadacoin/core/recoveryannouncement.py)
— `{"recovers": {commitment, R, s}}` plus
`{"recovery": {witness_hash, lookup_id, hints_iv, hints_ct}}`.

Wallet UI (separate plugin repo, commit `aa68634`, 2026-10-18):

- [`ui/src/composables/useLocationRecovery.js`](https://github.com/pdxwebdev/yadacoinwallet/blob/aa68634f66cfecb634f73ed299f6b017e2648334/ui/src/composables/useLocationRecovery.js)
  — `LOCATION_COUNT = 3`. Coordinates are quantized to **4 decimal
  places** (`PRECISION = 4`, about 11 m). Encoding is
  `lat,lng|lat,lng|lat,lng`. Witness
  `w = HKDF-SHA256(locations, salt "yadacoin-location-zkp-v1", info "zkp-witness")`.
  The mnemonic is encrypted with a domain-separated AES-256-GCM key
  from the same witness. A Fiat-Shamir Schnorr proof is built with
  `@noble/secp256k1`. A local IndexedDB "location vault" can store
  ciphertext; hint labels can be stored server-side under a recovery
  code (`/wallet/api/location-hints`). Coordinates are described as
  never leaving the device.
- [`ui/src/views/LocationRecoverySetupView.vue`](https://github.com/pdxwebdev/yadacoinwallet/blob/aa68634f66cfecb634f73ed299f6b017e2648334/ui/src/views/LocationRecoverySetupView.vue)
  — "Pick 3 meaningful places on the map," grid-cell selection,
  private hints. This is **memory of places**, not a live
  geofence at unlock.

### Second factor and KEL (stolen-seed / key-rotation path)

[`yadacoin/core/keyrotation.py`](https://github.com/pdxwebdev/yadacoin/blob/bb39b3b868ecf69a2892c1b36fa49b23d6c7c580/yadacoin/core/keyrotation.py)
startup contract: the node requires `seed` in `config.json` **and**
`SECOND_FACTOR` (or `SECOND_FACTOR_FILE`). Inception key
`K0 = derive(BIP32(seed), SECOND_FACTOR)`. An on-chain KEL
pre-commits next keys (`prerotated_key_hash`,
`twice_prerotated_key_hash`). Off-chain auth uses a ratchet;
verifiers do not need `SECOND_FACTOR`. Signing remains
**secp256k1 via coincurve**.

[`docs/protocol_v5_upgrade.md`](https://github.com/pdxwebdev/yadacoin/blob/bb39b3b868ecf69a2892c1b36fa49b23d6c7c580/docs/protocol_v5_upgrade.md)
and the README: store the seed and the second factor in **separate
secure locations** (storage locations, not GPS). Both are required
to recover the node.

### What YadaCoin's "quantum" work actually is

There is **no PQC signature scheme** in the node path we read.
Transaction and KEL proofs are classical secp256k1.

The plugin
[`pdxwebdev/postquantumreadiness`](https://github.com/pdxwebdev/postquantumreadiness)
(commit `705650b`, 2026-10-18) is an **organizational inventory and
scoring tool** for PQ-unsafe crypto (TLS, PKI, wallets, etc.).
[`taxonomy.py`](https://github.com/pdxwebdev/postquantumreadiness/blob/705650bbf4c604c6fc4831b7e4f52def3df3307b/taxonomy.py)
classifies "Blockchain & digital assets" / "Transaction / block
signatures" as **critical** quantum risk because on-chain and wallet
cryptography is "overwhelmingly ECC today."
`MigrationHandler` in `handlers.py` is described as a "KEL migration
tracker only — percent KEL, enhanced classical, PQC." That is a
readiness dashboard, not a claim that YadaCoin consensus is
post-quantum.

**Portable ideas (yes, as ideas; not the YOSL-licensed code):**
treat a second factor as **key derivation material**; pre-commit
rotation / recovery paths; use a location-derived secret as a
**share**, not a boolean GPS check; encrypt a backup to a
user-memorized secret. **Not portable as a quantum fix:** KEL and
location proofs on secp256k1 are still Shor-broken if the curve
is. YadaCoin is licensed **YOSL v1.1** (personal/research, no
commercial use or forks without permission). Shade must not copy
the code; any Shade implementation is original and MIT.

### Location options, ranked by real strength

| Rank | Option | Strength | Verdict |
|---|---|---|---|
| 1 (weak) | Client GPS / IP check at unlock | UX deterrent only. Spoofable. Seed/vault file bypasses it if the password is known. | Not a Vault control. |
| 2 | Remembered places → KDF share (YadaCoin-like) | Knowledge of places, not presence. 4-decimal cells are guessable if the attacker knows the owner's habits. Useful as **one share**. | Adopt only as a share, optional. |
| 3 | Location share + passkey share + password (2-of-3) | Theft of one factor is not enough. Still client-side until funds are under a script. | Recommended client layer. |
| 4 (stronger) | (3) plus **chain-enforced** timelocked multisig, delayed allowlist, cancel during delay | Survives a replaced client and GPS spoofing: the chain will not pay immediately. | **Recommended Vault backstop.** |
| — | YadaCoin on-chain Schnorr location recovery | On-chain proof of a location-derived witness, bound to a KEL tip. Real, but classical ECC, and it is **recovery**, not live presence. | Cite and learn; do not clone. |

**Recommendation:** the owner's **Shade** (spot + radius) is the
optional location layer, off by default. Entering **Shade Mode**
(device inside the Shade, plus anti-spoofing anchors when the
platform allows them) is what *permits* the password / passkey /
optional ZK ID steps and may also release the location key share.
Bitcoin / Cardano timelock multisig is the spoofing backstop;
Midnight follows if a Compact delay vault is later verified. The
extension can ship a GPS-only Shade Mode that is honestly labelled
weaker; a mobile app is required for Wi-Fi / BLE anchors.

## Security layer menu

Recommended **default Vault set** (all testnet, all off until the
owner enables Vault): password, passkey PRF share, location share
(2-of-3), chain timelock + delayed allowlist, unlock alerts with
cancel during delay, human-readable transaction review, failed-attempt
lockout, hardware-wallet support when an adapter exists.

Optional add-ons: ZK identity proof, duress / decoy wallet,
guardians, inheritance / dead-man switch, spending caps (on by
default once Vault exists, with a conservative cap).

Spend-side default: password, human-readable review, phishing /
origin checks, optional passkey; **no** location lock and **no**
long delay.

| Layer | Protects against | Failure mode | Recovery | Enforced by |
|---|---|---|---|---|
| 1. Optional ZK identity proof (Midnight credentials or a researched NFC-passport proof) | Impersonation at Vault setup/unlock if a holder binding is verified | See identity research below. Stolen or borrowed document; no official "Midnight passport" product; toolchain must be re-verified | Never the only factor; 2-of-3 still opens with other shares | Compact circuit **if** a verified credential check is in the Vault contract; otherwise client-only and must be labelled |
| 2. Duress PIN / decoy wallet | Coercion (including at a committed location) | Attacker who knows the system may demand both; decoy must look real and hold a believable spendable balance | Duress path should look like success (open a decoy Spend wallet) while Vault withdrawal alerts fire on a paired device | Client UX; optional on-chain "duress" move to a safe address if pre-staged |
| 3. Withdrawal address allowlist with delayed additions | Stolen unlocked session sending to an attacker address | Attacker waits out the delay after adding their address; social engineering to approve the add | Cancel during the add-delay; out-of-band alert | **Chain** where possible (script / native script / contract); client-only is weaker and must be labelled |
| 4. Spending caps | Drain of the whole Vault in one shot | Caps can be raised if the attacker can pass Vault policy to change them — so cap changes need the same delay | Delayed cap raise; recovery path | Chain if the script can encode it; otherwise client + delay |
| 5. Guardians / social co-sign + recovery | Lost factors; single-device death | Colluding or compromised guardians; griefing | Threshold M-of-N; rotation; long delay before guardian-only spend | Chain multisig / native script |
| 6. Unlock-attempt alerts to other devices + cancel during delay | Covert unlock or withdrawal | No second device paired; delayed alert delivery | Pair at least one watch-only / alert device at Vault setup | Alerts are client/push (honestly labelled). **Cancel** must hit a chain-visible pending withdrawal where the chain supports it |
| 7. Human-readable tx review + phishing checks | Malicious dApps, address poisoning, AI-generated phishing | User rubber-stamps; homograph addresses | Simulation / decoded amounts, origin binding, allowlist, delay | Client, mandatory on Spend and Vault. This is the documented meaning of "AI-resistant" until the owner says otherwise |
| 8. Inheritance / dead-man switch | Loss of the owner with no recovery shares in heirs' hands | Heir cannot prove death; attacker waits for the timeout; false trigger | Long timeout, heartbeat from Spend or a guardian, heir key in the script | **Chain** timelock (CSV/CLTV or Cardano `after`). A client cron is not sufficient |
| 9. Hardware wallet support + lockout after failed attempts | Malware on the Shade host; online password guessing | Unsupported device; lockout used as denial of service | Official backup / delayed recovery; lockout cooldown rather than wipe unless the user chose wipe | Hardware signs; lockout is client (and device PIN) |

### (1) ZK identity proof — research findings (2026-12-05)

**Do not name a "Midnight passport" product.** No official Midnight
product by that name was found.

**What exists on Midnight:** the official identity concept page
([Identity on Midnight](https://docs.midnight.network/concepts/identity))
and the [midnight-verifiable-credentials](https://github.com/midnightntwrk/midnight-verifiable-credentials)
project. Compact contracts can include
`@midnightntwrk/credential-compact` (npm **1.0.0** on 2026-12-05,
description "Schema-neutral Compact VC and VP semantics") and check,
in-circuit, a **Jubjub Schnorr** signature over a credential or
presentation body, with context separation (issuance vs presentation).
Holders can present predicates (for example an age threshold) without
disclosing every claim, when a credential family defines them. Official
docs are explicit about the trust boundary: a valid proof shows that a
given Jubjub key signed the exact body. It does **not** by itself prove
that the issuer is trustworthy, that a DID still authorizes the key,
that the credential is unrevoked, or that the presentation is fresh.
Those are application policy.

**Feasibility with Shade's pins:**
`@midnightntwrk/credential-compact` 1.0.0 depends on
`@midnight-ntwrk/compact-runtime` **0.21.0**, which matches
[`STACK.md`](STACK.md) (Compact toolchain 0.36.1, Compact runtime
0.21.0, Midnight.js 5.0.1). That is encouraging, but this run **did
not compile or execute** a credential circuit. An older scoped
package `@midnight-ntwrk/credential-compact` 0.3.0 (docs as of
2026-10-05 described 0.3.0 targeting Compact runtime 0.16.0) should
not be mixed with the 0.21.0 pin. Next step, if the owner wants this
layer: a testnet spike that includes the 1.0.0 Compact sources in a
throwaway circuit, proved on `:6301`, with no real identity data.

**NFC e-passport ZK projects (other ecosystems, not Midnight
products):**

- [ZKPassport](https://zkpassport.id/) — NFC chip read, on-device
  proofs, verification documented on Ethereum / Base. Public
  materials emphasize chip signatures, not a Midnight integration.
- [Self](https://github.com/selfxyz/self) (formerly OpenPassport;
  `github.com/zk-passport/openpassport` redirects here) — NFC /
  document proofs, historically associated with Celo. Enterprise and
  "legacy" permissionless paths should be re-checked before any
  dependency.
- [Rarimo ZK Passport](https://docs.rarimo.com/zk-passport/) —
  registration in a Merkle registry, light vs full verification;
  docs note no biometric check in the first implementation (a stolen
  or borrowed passport can be scanned) and limited Active
  Authentication for recovery.

Recasting those proofs into Compact so a Midnight Vault contract can
verify "same holder as at setup, without storing the ID" is a
**research project**, not a current Shade feature. Privacy: even a
correct ZK presentation can be correlatable (nullifiers, setup-time
issuer metadata). Keep the layer **optional and off by default**.
Never require a government ID to use Spend, and never store passport
images or MRZ data in the Shade vault file.

## Companion: Midnight Prover app

**Parked (2026-12-05 owner decision).** The Android Midnight Prover
app is a viable **proving-only** companion. It must **not** be used
as a holder of a vault key share or as the 2FA factor: that would
break the app's published promise that it holds no keys and does no
signing. Do not implement a pairing protocol that installs a share
on the Prover app. The research below is kept for context and for a
future companion that *does* opt into holding keys, which would be a
different product surface.


Kshot asked (2026-12-05) whether the just-launched Android **Midnight
Prover** should be one of Shade's security steps. The repos below were
read the same day. **Those repositories were not modified.** Nothing
in this section is implemented in Shade.

### What exists today (cited)

**Official site** — [prover.kshot.tech](https://prover.kshot.tech),
source [`Kshot3000/midnight-prover-site`](https://github.com/Kshot3000/midnight-prover-site)
(commit `f86ea8c`, 2026-12-05). README: the site is GitHub Pages for
the Android app; the app itself lives in
`Kshot3000/Midnight-Dapps-Sites-Research` under `apps/android-prover/`.
`index.html` and `whitepaper/index.html` describe an on-phone client
for Midnight's official **proof server 9.0.2**: the app and the server
run on the **same Android device**. Setup copy points the Server tab
at `http://127.0.0.1:6300`. Packages:
`tech.kshot.midnightprover` (testnet preview v0.8.3, Preview and
Preprod only) and `tech.kshot.midnightprover.mainnet` (signed APK
v0.8.2-mainnet, Android 8+). The whitepaper abstract states the app
**does not reimplement the prover, hold keys, or sign anything**: it
sends the same serialized proving payload Midnight.js / the wallet
SDK send, over the official HTTP API, and hands the proof back to the
wallet. "There is no seed phrase, no signing key, and no wallet
inside Midnight Prover." A 2026-12-05 mainnet DUST spend is reported
as proven on a Galaxy Z Fold7 and confirmed in block 3,754,184.

**App source** —
[`apps/android-prover/`](https://github.com/Kshot3000/Midnight-Dapps-Sites-Research/tree/1d66127d14e165f2704c33edb11c08b274cb968f/apps/android-prover)
(Dapps repo commit `1d66127`, 2026-12-05). README v0.8.3: Route 3
client for `GET /version`, `GET /proof-versions`, `GET /ready`, and
`POST /prove` (raw binary body). HTTP to loopback is the default;
plain http is allowed only to `127.0.0.1` / `localhost` / `::1`
(`network_security_config.xml`); an off-phone server needs an
explicit Settings opt-in and **https**. The official 9.0.2 server
speaks only plain http, so off-phone use needs a TLS reverse proxy.
Proofs can be copied, shared, or saved; payloads import via
`content://` only. `android:allowBackup="false"`.

Communication today is **that HTTP API**, not a wallet pairing
session. [`ProofServerClient.kt`](https://github.com/Kshot3000/Midnight-Dapps-Sites-Research/blob/1d66127d14e165f2704c33edb11c08b274cb968f/apps/android-prover/app/src/main/java/tech/kshot/midnightprover/ProofServerClient.kt)
and `ProofJob.kt` (`DEFAULT_BASE_URL = "http://127.0.0.1:6300"`)
implement it.

[`AndroidManifest.xml`](https://github.com/Kshot3000/Midnight-Dapps-Sites-Research/blob/1d66127d14e165f2704c33edb11c08b274cb968f/apps/android-prover/app/src/main/AndroidManifest.xml)
requests `INTERNET`, foreground-service, notifications, and
`WAKE_LOCK`. There is **no** `ACCESS_FINE_LOCATION`, Bluetooth, or
Wi-Fi-scan permission. A source search did not find Geolocation,
BLE, BSSID fingerprints, WebAuthn, key shares, or Shade Mode.

**GPU tests** —
[`Kshot3000/Midnight-Prover-Gpu-Tests-for-BIG-HOSSSS-`](https://github.com/Kshot3000/Midnight-Prover-Gpu-Tests-for-BIG-HOSSSS-)
(commit `50fe68f`, 2026-11-22). README: records for testing the
optional CUDA prover in `midnightntwrk/midnight-zk` PR #667 on a
desktop **NVIDIA RTX 3090**. It is a bench/log repo, not a phone
companion and not a pairing protocol.

**`Kshot3000/kshot-android`** (commit `8e67142`, 2026-11-02) is a
shared **Expo / React Native** codebase for other Kshot Applications
Android apps (scoreboards, a Crypto Tools scaffold that "never
handles keys or funds"). The Midnight Prover is a **native Kotlin**
app in the Dapps repo, not an app in this Expo monorepo. Do not
assume they share a proving or vault stack.

**Port note:** Shade Wallet's local proof-server default is
`http://127.0.0.1:6301` and it **rejects :6300**. Midnight Prover's
documented default is `:6300`. Any joint use needs an explicit,
documented port policy; this run does not change either repo.

### Evaluation as a Shade companion

**Decision: parked as a proving-only companion.** A key-share role is
rejected because it would break the no-keys promise documented in
the app and site copy. The rows below describe what was evaluated,
not a plan to ship those roles on this app.


| Role | Fit today | What would have to be built |
|---|---|---|
| On-device proving for Shade (shielded sends, future Compact Vault or in-Shade circuits) | **Yes — this is what the app already does.** A future Shade extension or desktop wallet can hand a proving payload to the phone's official 9.0.2 server via the existing `/prove` path (payload in, proof out). | A careful, authenticated handoff from Shade to the app (today: import file / paste / share). Align ports. Keep private witnesses on-device. Do not send payloads to an off-phone server without the existing https opt-in warning. |
| Location / Shade Mode check with Wi-Fi / BLE anchors | **Not present.** No location or radio permissions, no Shade Mode UI. | New Android work: location permission, BSSID fingerprint, optional BLE beacon, mock-location checks, encrypted on-device Shade coordinates, a Shade Mode signal to the wallet. This is new product surface, not a config flag. |
| Holder of a Vault key share (possession / 2FA factor) | **Not present.** The whitepaper and README are explicit that the app holds **no keys** and does not sign. Adding a share would **change the threat model**. | Opt-in "Shade companion" mode, clearly separated from proving: generate or import one Shamir share, store it in Android Keystore / StrongBox, release it only in Shade Mode after user consent. Do not put the mnemonic in the Prover app. |
| On-device ZK proof of being inside the Shade | **Not present.** The app can *run* a Compact circuit once one exists, because that is proving. There is no in-Shade circuit in these repos. | Design and compile a range-proof circuit (see Shade Mode section), prove it on the phone's 9.0.2 server, return the proof to Shade. Still does not, by itself, stop GPS spoofing. |

**Recommendation:** use Midnight Prover as Shade's **phone proving
companion** now (payload ↔ proof), which is a real security step
(witnesses need not leave the phone). Treat Shade Mode anchors, a
vault key share, and an in-Shade ZK proof as a **later, explicit
companion mode** that must be designed, permissioned, and documented
as a change to the current "no keys" model — not as something the
shipped APK already does.

### Pairing protocol sketch (to be built, not in the app today)

There is no pairing or ML-KEM session in the Prover app today.
A Shade-compatible sketch, if the owner wants the companion mode:

1. **Setup (once), in Shade Mode or during Vault creation.** The
   extension (or a future desktop app) and the phone display or
   scan a setup QR that carries a fresh **ML-KEM** encapsulation
   public key (candidate: `@noble/post-quantum` ML-KEM, MIT; do not
   add the dependency until this is implemented). The phone
   authenticates with an **ML-DSA** (or similar) device key kept in
   Android Keystore. Result: a paired device identifier and a
   shared pairing secret, never uploaded.
2. **Share provision.** Shade splits Vault material 2-of-3; one
   share is sealed to the phone (ML-KEM wrap). The phone never
   receives the mnemonic.
3. **Unlock.** Outside the Shade, the phone refuses to release the
   share. In Shade Mode (GPS + anchors, when built), the phone
   either returns the share over the paired channel or produces an
   in-Shade ZK proof and a signed "I am the paired device" statement.
4. **Revocation.** Unpairing is a delayed Vault operation with
   alerts, like moving the Shade. A lost phone uses the delayed
   backup share, not a cloud reset.

Until that protocol exists, the only honest "pairing" is the
already-shipped **prove** path: the wallet (or user) gives the app a
payload; the app talks to `localhost` proof server; the proof comes
back by copy / share / save.

## ShieldPass as a base for optional ZK identity

[`Kshot3000/ShieldPass`](https://github.com/Kshot3000/ShieldPass)
(commit `90a7d32`, 2026-10-11) is a **Midnight Buildathon** "ZK
compliance gate": a holder proves KYC / sanctions-clear / not in a
blocked country / minimum age (and optional accreditation) so a
dApp learns only that **session `S` passed the policy**. README:
no name, passport scan, birthday, country, or wallet history
reaches the dApp or the chain. Status: **testnet MVP, not
audited.**

[`contracts/src/shieldpass.compact`](https://github.com/Kshot3000/ShieldPass/blob/90a7d32a87b48f19d1d6ca6ddf449c2c8399f8fd/contracts/src/shieldpass.compact)
compiles with **compactc 0.31.1**. Circuits include a 2-of-3 issuer
committee (`approveCredential` / `revokeCredential`), versioned app
policies, and `verifySession(appId, sessionId, now)` — Merkle
membership plus predicates (age, country-not-blocked, KYC level,
sanctions, expiry). Credentials stay off-chain except a salted
leaf. `@shieldpass/verify` reads contract state (the Preprod
deployment notes a **Blockfrost** Midnight indexer, which needs a
project id — owner-supplied key only; do not sign up in this work).

[`deployments/preprod.json`](https://github.com/Kshot3000/ShieldPass/blob/90a7d32a87b48f19d1d6ca6ddf449c2c8399f8fd/deployments/preprod.json):
network `midnight-preprod`, status `deployed-drill-passed`,
compiler 0.31.1, runtime `compact-runtime 0.16.0`, midnight-js
4.1.1, **proof server 8.1.0**, contract
`797d3066eb9e2e36762b9cd7751ea845e4f9bafe5b62b701b58bac3711ca78c9`.

**Reuse for Shade's optional ZK ID layer:** the idea (issuer
committee, holder-held credential, predicate proof, session
nullifier) is a good base for "prove the same verified holder as at
Vault setup without storing the ID in Shade." It is **not** an NFC
passport product, and it is **not** compiled against Shade's
current pins (Compact toolchain **0.36.1**, Compact runtime
**0.21.0**, proof server **9.0.2**, Midnight.js **5.0.1**). A
reuse spike must re-compile and re-prove on 0.36.1 / 9.0.2, or
honestly stay on a labelled older testnet toolchain. KYC issuers
and any government-ID path stay optional, off by default, and must
not be required for Spend.

## Relationship to the Phase 0 threat model

[`THREAT_MODEL.md`](THREAT_MODEL.md) remains the Phase 0 draft for
the Midnight extension (malicious dApps, phishing, clipboard,
vault-at-rest, supply chain, proof server, network confusion). This
document extends it to Vault factors, multi-chain adapters, and
honest quantum / "AI resistance" wording. An independent security
review stays a Phase 5 exit criterion.
