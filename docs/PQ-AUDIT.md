# Shade Wallet — Post-quantum audit (phone first)

Status: 2026-12-05, written against `main` after PRs #120–#127. Scope: the
Android phone wallet (`apps/android`) and the `packages/core` code it uses.
The extension and the Windows app share the same core, so the same table
applies to them except where a row says "Android only".

Shade's goal is **layered** quantum and AI resistance: no single broken
primitive should open a wallet. It is not "unbreakable", and the chains
Shade talks to still sign with classical elliptic curves (see the last
section).

## How quantum attacks map to primitives

- **Shor's algorithm** breaks public-key crypto built on factoring or
  discrete logs (RSA, ECDSA, Ed25519, Schnorr, X25519, pairing-based
  SNARK curves) once a cryptographically relevant quantum computer
  exists. Bigger keys do not help; the primitive has to be replaced.
- **Grover's algorithm** gives at most a square-root speed-up on brute
  force search. A 256-bit symmetric key or a SHA-256 preimage keeps about
  128-bit security against it, and Grover parallelises badly. AES-256,
  SHA-256, HMAC-SHA-256 and HKDF-SHA-256 stay strong.
- **Low-entropy secrets** (passwords, locations) are weak against
  everyone, quantum or not. Grover can only halve their bits; the real
  defence is a slow KDF plus other shares that are high-entropy.

## Primitive table

| Primitive | Where Shade uses it | Library | Quantum exposure | Mitigation / plan |
|---|---|---|---|---|
| scrypt (N=32768, r=8, p=1, 32-byte out) | Password → password key (`vault.ts`) | `@noble/hashes` | Grover-weakened only; real risk is GPU guessing of weak passwords | Keep; evaluate Argon2id + higher cost in a versioned vault format (track c, Hermes H10 benchmark). Minimum password length enforced by core. |
| HKDF-SHA-256 | Combines password key + 32-byte second-factor share into the v1 vault key (`wrapVaultKey`); combines password, passkey, zone and device shares into the v2 vault key (`combineVaultShares`, `vault-v2.ts`); zone-change key (`zone-change.ts`) | `@noble/hashes` | Grover-weakened, ~128-bit post-quantum | Keep. Future hybrid shares (ML-KEM) feed the same combiner. |
| HMAC-SHA-256 | Pending zone-change record MAC (`zone-change.ts`) | `@noble/hashes` | Grover-weakened, ~128-bit post-quantum | Keep. |
| SHA-256 | Inside HKDF/HMAC; hashing in chain code | `@noble/hashes` | Preimage ~128-bit post-quantum; collisions ~85-bit (BHT) are not used for keys here | Keep. |
| AES-256-GCM | Vault ciphertext (`vault.ts`); Shade Zone record (`shade-zone.ts`); Android Keystore device-share wrap | `@noble/ciphers`; Android Keystore | Grover-weakened, ~128-bit post-quantum | Keep. Random 96-bit nonces, one key per record. |
| WebAuthn / Credential Manager **PRF** | Passkey → 32-byte share (HMAC-SHA-256 `hmac-secret` inside the authenticator) | Platform authenticator | The PRF output is symmetric (~128-bit post-quantum). The passkey's own **assertion signature** is ECDSA P-256 / Ed25519 → Shor-breakable, but Shade never relies on the signature for key material, only on the PRF output | Keep. A quantum attacker who forges assertions still cannot compute the PRF output without the authenticator's secret. |
| Android Keystore / StrongBox AES-256-GCM | Device-share wrap (`ShadeKeystorePlugin.java`, `device-keystore.ts`, Android only) | Hardware-backed Keystore | Symmetric, hardware-bound; ~128-bit post-quantum | Keep. The device share now has a slot in vault format v2 (`vault-v2.ts`, `createAndroidDeviceShareProvider`). Existing wallets get it at the next unlock through the v1 to v2 migration; native Android code is not compiled or run in this repo's CI. |
| Ed25519 / ECDSA (secp256k1) / Schnorr (BIP-340) | Chain spend authorisation (Midnight unshielded, Cardano, Bitcoin) | `@midnightntwrk/*` SDK, chain libs | **Shor-breakable** | Shade cannot fix this client-side. Mitigate exposure: no address reuse, keep public keys unrevealed until spend, move funds when chains ship PQ signatures. |
| Midnight ZK proofs (BLS12-381-based SNARKs) | Shielded transfers, DUST | Midnight ledger / proof server 9.0.2 | Proving system curve is **Shor-breakable** (soundness); privacy of past transactions depends on Midnight's design | Track Midnight's roadmap; never claim quantum-resistant transactions. |
| BIP-39 mnemonic (PBKDF2-HMAC-SHA-512) | Seed phrase → seed | Midnight HD SDK | Grover-weakened; 24 words ≈ 256-bit entropy stays strong | Keep. Phrase shown once at create; never logged. |

The test `packages/core/test/pq-audit.test.ts` fails if `packages/core`
starts importing a `@noble/*` primitive that this table does not name.

## Key split: what each share really adds

Vault format **v1** (still readable) derives the key as
`HKDF-SHA-256(scrypt(password) || PRF share)`.

Vault format **v2** (`packages/core/src/vault-v2.ts`, `version: 2`) derives it as
`HKDF-SHA-256(ikm = scrypt(password) || passkey share || zone share || device share, salt = keySplit.salt, info = "shade-wallet-vault-v2|" + share names)`.
Every share the vault lists is required (`keySplit.shares`); the list is part
of the HKDF info, so removing a share from the header does not help. Each
share is exactly 32 bytes, so the concatenation is unambiguous. Password is
always present; passkey, zone and device are listed only when enrolled.
`migrateVaultV1ToV2` upgrades a v1 vault at the next unlock (Android does this
once a device share is available); v1 vaults still open.

Real strengths:

| Share | Entropy against an offline attacker with the vault file | Notes |
|---|---|---|
| Password (scrypt) | Whatever the password has: ~30–50 bits for typical human passwords, more for long passphrases | Slowed by scrypt; GPU cost measured in H10. |
| Passkey PRF share | 256 bits (32 random bytes from the authenticator) | The main reason a stolen vault file plus a cracked password still fails. |
| Recovery code | Same 32 bytes as the PRF share, encoded; shown once, never stored | Losing both passkey and recovery code loses the wallet. |
| Zone share (v2) | **~10–22 bits at most.** A location cell is as hard to guess as the place is. Legacy v2 (`deriveZoneSecret`, #143) added nothing against a file holder because the zone record's AES key sat beside its ciphertext. **Live zone** (`zoneGridFor`, `zoneSecretCandidates`; new wallets and Android migration) stores no zone record and no key: only a public grid (cell size, radius). The share comes from a real fix's grid cell at unlock; the exact zone lives only inside the ciphertext | Honest wording: it multiplies an attacker's guessing work by ~10–22 bits and binds the key to a place; it is not a secret against someone who knows the place, and GPS can be spoofed. A file holder gets no separate zone oracle, so the place must be guessed together with the password. |
| Device share (v2 slot) | 256 bits when filled by hardware: Android Keystore wraps a random 32-byte share that does not leave the phone; with per-operation auth it releases only on this device | Pluggable (`DeviceShareProvider`); the PC side can fill it later (for example DPAPI/TPM through Electron safeStorage). Without a provider the slot is simply absent. Native code was not compiled or run on a device in this change. |

Zone move and device re-enroll (`zone-move.ts`, `reenrollDeviceShare`): both
re-seal with fresh salts using the same primitives (scrypt, HKDF-SHA-256,
AES-256-GCM), so nothing new is quantum-exposed. A pending move seals the new
zone under a wallet-secret-derived key plus an HMAC, so it adds no plaintext
location. The device recovery wrap is a second path to the device share that
needs password + recovery code + zone; the recovery code (256 bits) therefore
covers both the passkey and device layers. That narrows the device layer's
benefit to attackers lacking the recovery code, and we say so rather than
claim more.

Consequence: an offline attacker needs the password **and** the PRF share
(or recovery code), and on a v2 vault with a device share also the phone's
Keystore share. Breaking any one share gives nothing. The zone share adds only its
~10–22 bits. A quantum computer does not change that, because
all shares go through symmetric primitives only.

## AI-resistance notes

- AI-assisted password guessing lowers the effective bits of the password
  share only; the 256-bit PRF share is unaffected.
- Location spoofing (fake GPS, AI-generated sensor data) attacks the
  policy gate, not the vault key. Anti-spoofing anchors (Wi-Fi, NFC #124)
  and the risk score are the layered answer; they are signals, not
  cryptographic guarantees.

## Planned work (not built yet)

1. Vault format v2 follow-ups. **Done:** key-share split, versioned format,
   migration on next unlock, device-share slot. **Left:** a versioned KDF
   field for Argon2id, a PC device-share provider, moving the zone of a live-zone
   vault (needs a re-seal), and v2 create for the extension/desktop (Hermes).
   **Done in GROK-SHADE-33:** the zone share is derived from a live fix
   (no stored zone key) and new Android/phone-core wallets are v2.
2. Hybrid ML-KEM-768 + X25519 (`@noble/post-quantum`, MIT) for backup
   wrapping and phone-to-PC pairing only, never for chain signatures
   (Hermes H11 prepares test vectors).
3. Chain hygiene: fresh receive addresses, no public-key reuse.

---

Cardano addr1q8hnl6vl5a6k3rw3n5g3jtte696zcl76kfatzv7gpswa9r0dj7fma6klq55y4ffm7tf0em09udnyhuk4ah92pl5x9jpqjae44v
Midnight shielded mn_shield-addr1k5vrk8kh4cj9l6cetlumrjy3w0l9p5tt9mux4mnn2pxn6ck70hlrxasc88v202l8w0c4ne5r03du7s4pxawd6r54a2sw0rgnq253lgsdksa2q
@kshot9000
Independent builder — not affiliated with the Midnight Foundation or IOG.
