# Shade Wallet — Security layers

**Status:** design only (2026-12-05). Companion to
[`MULTICHAIN_DESIGN.md`](MULTICHAIN_DESIGN.md). Nothing in the Vault
layer menu is implemented unless a later PR says so and tests prove it
on a named testnet. Preferred public wording is **quantum-hardened**.
Shade does **not** claim full quantum resistance.

Sources below were read on 2026-12-05. File citations for YadaCoin
point at public GitHub trees (commit SHAs listed in that section).

## Layered model (honest)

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
| "AI resistance" | Interpreted here as resistance to **automated phishing, credential-stuffing, and malware-assisted theft**: rate limits, lockout, origin binding, human-verifiable transaction review, allowlists, delays with cancel, alerts to other devices. | **Flag for the owner:** this is a product-security interpretation, not a claim that Shade resists artificial general intelligence or model-level attacks. |

### Marketing wording

Say **quantum-hardened savings vault**. Never say "quantum-proof,"
"quantum-safe wallet," or "quantum-resistant transactions" on
Bitcoin, Cardano, or current Midnight. Per-layer claims must match
the table above.

## Vault unlock: every factor is key material

Owner request (2026-12-05): Vault unlock = **be at the location +
know the password + 2FA**, designed so that **none of these is a
skippable check**.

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

**Recommendation:** optional Vault location layer, off by default;
remembered or measured location **only gates a key share**; Bitcoin /
Cardano timelock multisig is the spoofing backstop; Midnight follows
if a Compact delay vault is later verified.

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

## Relationship to the Phase 0 threat model

[`THREAT_MODEL.md`](THREAT_MODEL.md) remains the Phase 0 draft for
the Midnight extension (malicious dApps, phishing, clipboard,
vault-at-rest, supply chain, proof server, network confusion). This
document extends it to Vault factors, multi-chain adapters, and
honest quantum / "AI resistance" wording. An independent security
review stays a Phase 5 exit criterion.
