# Shade Wallet

**A crypto vault tied to a location you choose.**

Draft v0.2 — December 2026  
Updated 5 December 2026 for the required baseline (password + passkey + Shade Zone for every wallet; optional extras only on top; Midnight Passport in development). Team review draft for Muse, Sol, the Grok swarm, and Hermes  
License: MIT · Repo: [Kshot3000/Shade-Wallet](https://github.com/Kshot3000/Shade-Wallet)

This paper records the product direction set on 5 December 2026 and restates the design already in this repository. It is a brief for the team, not a mainnet promise, and not a claim that Shade is unbreakable. Work described as live is on **Preview (testnet)** unless a sentence says otherwise. Simulated provers and invented demo data are labelled **simulated**. Mainnet stays gated until hardening is done and Kshot opts in, per chain.

Companion documents, which this paper summarizes rather than replaces: [multi-chain Spend / Vault design](MULTICHAIN_DESIGN.md), [security layers](SECURITY_LAYERS.md), [stack pins](STACK.md), [Phase 0 threat model](THREAT_MODEL.md), [why `makeIntent` is refused](MAKEINTENT.md), and the [plan](PLAN.md).

---

## Abstract

Shade is a savings vault for UTXO chains — Midnight, Cardano, and Bitcoin — built for funds people do not need often and want kept safe. A small Spend wallet sits beside that Vault for everyday amounts. The centerpiece is the **Shade Zone**: a location and radius the user chooses. Outside the Zone, the **whole wallet** stays closed — Spend as well as Vault. Inside it, the app enters **Shade Mode** and only then accepts the required unlock steps, in this order: password, then a 2FA passkey that contributes real key material (WebAuthn PRF). Those three — Shade Zone, password, and passkey — are the **required baseline for every wallet**. There is no Basic or Standard tier, and no password-only path. Optional extras (including Midnight Passport / a zero-knowledge identity proof) sit only on top of that baseline.

The Zone is one layer, not a complete defense. Browser and phone location can be spoofed, and GPS is typically accurate only to about 5–50 metres, so chain-enforced withdrawal delays and timelocked multisig are the backstop. Shade is **quantum-hardened** and **AI-resistant** in a narrow sense: conservative, well-studied cryptography for what the wallet controls; NIST post-quantum algorithms around backups, pairing, and key shares; no address reuse; and layered factors so that no single broken primitive opens the Vault. On-chain spend authorization on today's ledgers still uses classical elliptic-curve signatures; those become post-quantum only when each chain upgrades. This draft is for team comment. It does not enable mainnet and does not ask anyone to put real funds in a current build.

---

## Executive summary

- **Pitch.** A crypto vault tied to a location you choose: a UTXO multi-chain savings vault for Midnight, Cardano, and Bitcoin, plus a small Spend wallet.
- **Required baseline.** Shade Zone → Shade Mode → password → 2FA passkey (WebAuthn PRF). Those three are required for every wallet. There is no Basic or Standard (password-only) tier. The Zone gates the **whole wallet**, including Spend. Optional extras sit only on top of this baseline. Earlier design docs kept Spend usable outside the Zone and treated the Zone as opt-in; that is superseded.
- **Location, honestly.** Coordinates are encrypted on the device only. GPS-only Shade Mode in a browser extension is weaker than a future mobile app with Wi-Fi or Bluetooth anchors. An optional zero-knowledge proof of “I am inside my Shade” is research, not a promised feature. Changing the Zone takes a multi-day delay plus alerts.
- **Backstop.** Vault withdrawals should be enforced by the chain: Bitcoin Miniscript timelocked multisig; Cardano native-script multisig and slot timelock (no Plutus required for this sketch); a Midnight Compact withdrawal-delay vault only if it is designed, compiled against current pins, and verified on testnet. That Midnight contract is **unverified research** today.
- **Quantum-hardened / AI-resistant.** These phrases mean protection against AI- or quantum-driven breaks of cryptography in the layers Shade controls — not that Shade is unbreakable, and not that today's AI can already break AES or elliptic-curve math. On-chain ECC signatures depend on protocol upgrades.
- **Midnight Passport is in development** as an optional identity layer, not a required unlock factor. Work may build on Kshot's [ShieldPass](https://github.com/Kshot3000/ShieldPass) (Preprod testnet MVP, unaudited, older pins). It must be re-proved on Shade's current pins and audited before it is offered. It never replaces Zone, password, or passkey.
- **Midnight Prover is parked** as a security factor. It is a sound on-device proving companion. Holding a Vault key share would break its published no-keys promise.
- **Where the code is.** Midnight Preview (testnet) has a local vault, balance sync, send and receive, and a DApp Connector (`window.midnight`, API 4.1.0) with mainnet refused. `ChainAdapter` is in core: Midnight is implemented; Cardano and Bitcoin are stubs. Connector `makeIntent` is unsupported on WalletFacade 5.0.1. Mainnet is Kshot's decision, per chain, after hardening.

---

## 1. What Shade is

Shade is not an everyday hot wallet that opens from anywhere. It is a **Vault** for savings, with a small **Spend** side for a working balance. The user-chosen protected place is their **Shade**, also called their **Shade Zone**: a spot plus a radius. When the device is inside that Zone, the application enters **Shade Mode**. Only then can the remaining factors be attempted. Outside the Zone, Shade will not offer unlock.

Target chains are all UTXO-style, and all start on testnet:

| Chain | First network | Spend / dApp | Vault backstop (planned) | Mainnet |
|---|---|---|---|---|
| Midnight | Preview (testnet), already in use | Existing extension and DApp Connector API 4.1.0 | Compact withdrawal-delay contract, **only if later verified** | Gated |
| Cardano | Preprod (testnet) first | CIP-30, planned | Native-script multisig and slot timelock; no Plutus required for this sketch | Gated |
| Bitcoin | Signet first (testnet as fallback) | Planned | Miniscript / P2WSH or Taproot timelocked multisig | Gated |

Rollout after the Midnight Preview work already in the tree is **Cardano preprod**, then **Bitcoin signet**. No mainnet, no account sign-ups, and no API keys are part of this phase. Where a service such as Blockfrost needs a key, the key comes from the owner at runtime and is never committed.

One mnemonic lives in the Shade vault. Per-chain keys are derived from it and never cross-signed. Derivation stays chain-native: Midnight `m / 44' / 2400' / account' / role / index`; Cardano CIP-1852 `m / 1852' / 1815' / account' / role / index`; Bitcoin BIP84 `m / 84' / coin' / account' / 0 / index` (coin type `0'` on mainnet, `1'` on signet and testnet). Address reuse is forbidden, especially on Bitcoin, where a public key is revealed at spend.

---

## 2. The Shade Zone and Shade Mode

The owner picks a **spot and a radius** — a disk on the map, not a single pin. GPS is typically accurate to about **5–50 metres** outdoors, and can drift further indoors or in urban canyons. The radius must be wide enough to absorb that error, or the honest owner will be locked out of their own Zone. A too-tight radius (for example five metres indoors) is a foot-gun; the interface should say so. At setup, the device should sample several readings and show estimated accuracy, not a false precise pin. A practical floor of about **50 metres** is the working minimum for a first testnet prototype.

Zone coordinates and radius are stored **encrypted on the device only**, inside the existing vault envelope (scrypt and AES-256-GCM) or a companion record unlocked by the same password. They are never sent to Shade servers, never published on-chain in plaintext, and never written into logs, telemetry, or transaction metadata. A chain-visible policy may use a commitment or a script that does not reveal the point.

The Geolocation API, and even a phone's GNSS fix, can be spoofed. A determined attacker with a GNSS spoofer, cloned Wi-Fi, or physical access to a beacon can still look “in the Zone.” So the Zone is the **gate that is allowed to start unlock**. It is not, by itself, enough to move Vault funds. The backstop is a **chain-enforced timelock, an allowlist, alerts, and a cancel-during-delay path**. If the client is replaced or location is faked, the chain should still refuse to pay immediately.

Changing the spot or radius would let a coercer or thief relocate the gate. A move requires a **multi-day delay**, alerts to every paired device, and the usual cancel path. Until the delay elapses, the **old** Zone remains the only one that can enter Shade Mode. If the owner loses access to the place itself, the chain-enforced recovery path is the backstop, not a silent client override.

The first form factor is a browser extension. It can implement Shade Mode with the Geolocation API and encrypted on-device coordinates, and it must say plainly that **GPS-only Shade Mode is a weaker gate**.

| Capability | Browser extension (current target) | Mobile app (later, not v1) |
|---|---|---|
| User-defined Zone (spot + radius) | Yes, stored encrypted on-device | Yes |
| Geolocation API | Possible from an extension page with permission; often coarse | Stronger, can run at unlock time |
| Wi-Fi BSSID fingerprint | **No.** Extensions cannot scan Wi-Fi | Yes, with OS permission |
| Bluetooth tag or beacon | **No.** Extensions cannot scan Bluetooth | Yes, with OS permission |
| Mock-location flags | Weak or absent | Better on Android; still bypassable |

**A mobile app is required for strong anti-spoofing anchors.** Vault funds must not depend on the GPS-only gate alone. An optional zero-knowledge proof of “this unlock is happening inside my committed Shade,” without revealing coordinates, is **research**. This repository does not contain a compiled in-Zone range-proof circuit. A proof of a client-supplied point also does not stop GPS spoofing; it only stops the contract from learning the Zone.

YadaCoin's public wallet work was an inspiration for thinking about location, and is cited in [Security layers](SECURITY_LAYERS.md). That work is primarily **remembered places used in recovery**, not a live geofence at unlock. Shade's Zone is a live presence gate. Shade learns from the ideas and does not copy YadaCoin code (YadaCoin is under YOSL v1.1, which does not permit commercial use or forks without permission). Any Shade implementation is original and MIT.

---

## 3. Unlock flow

Product intent for opening the wallet:

```mermaid
flowchart TD
  A[User opens Shade] --> B{Device is inside the Shade Zone?}
  B -->|No| C[Wallet stays closed<br/>No unlock screen]
  B -->|Yes| D[App enters Shade Mode]
  D --> E[Password<br/>scrypt derives the AES-256-GCM vault key]
  E --> F[2FA passkey<br/>WebAuthn PRF contributes key material]
  F --> H[Wallet unlocks<br/>Spend and Vault — both gated by the Zone]
  H -.-> I[Optional extras on top<br/>Midnight Passport / ZK identity, later]
```

Each factor must contribute **key material**, not a skippable tick in the interface.

1. **Shade Zone.** Presence inside the chosen disk is required to even offer unlock. In the full cryptographic sketch, presence may also release a location-gated key share.
2. **Shade Mode.** A named application state. Later factors are accepted only in this state.
3. **Password.** scrypt derives the AES-256-GCM key that decrypts the on-device vault file. Without the password, the file is ciphertext.
4. **2FA passkey.** A second share held by a FIDO2 / WebAuthn authenticator using the `prf` (or `hmac-secret`) extension, so the authenticator returns a key derived from the credential, not merely an accept/reject bit. Plain TOTP is a weak Vault factor in self-custody: the TOTP secret usually lives on the same device, and there is no honest remote verifier. A recovery code, or a second registered authenticator, is required so a lost passkey does not mean lost funds.
5. **Optional extras only on top.** Midnight Passport / a zero-knowledge identity proof, described in [Section 7](#7-zero-knowledge-identity-optional-midnight-passport). These are never required to open the wallet and never replace the baseline. They land later, after ShieldPass (or the Passport work) is re-proved on current pins and audited.

Shares should combine so that losing one baseline factor does not lose funds — a threshold such as Shamir 2-of-3 among password-wrapped, passkey, and location shares, plus a long-delay recovery path. The Zone must remain a required gate in the normal unlock path for both Spend and Vault, while recovery after a chain delay still works if the owner cannot stand in the old Zone. Password + passkey + Shade Zone is the **required baseline for every wallet**; there is no Basic or Standard (password-only or zone-optional) tier.

---

## 4. Quantum-hardened and AI-resistant

Preferred public wording is **quantum-hardened**, never “quantum-proof,” “quantum-safe wallet,” or “quantum-resistant transactions” on Bitcoin, Cardano, or current Midnight.

**AI-resistant** and **quantum-hardened** mean the same kind of thing here: Shade is built to protect against **AI- or quantum-driven breaks of cryptography** in the layers the wallet controls. Today's AI cannot already break AES or elliptic-curve mathematics directly. The real risk is a future break from better cryptanalysis — including analysis that AI systems may accelerate — or from a cryptographically relevant quantum computer.

What that means in practice:

- Conservative, well-studied cryptography for the on-device vault: **AES-256-GCM** and **scrypt** (N=32768, r=8, p=1 in the current core). Argon2id is a later KDF option, not a swap in this draft. Grover's algorithm weakens symmetric cryptography by about a square root; AES-256 still has a comfortable margin for at-rest encryption. That margin is **vault encryption**, not a signature scheme.
- **NIST post-quantum algorithms** — ML-KEM (FIPS 203) and ML-DSA (FIPS 204) — for **backup wrapping, device pairing, key-share transport, and share authentication only**. The candidate library is `@noble/post-quantum` (MIT). It must not be added until a backup or pairing design lands, and it is **not** for on-chain signatures.
- **No address reuse**, so a public key is not left sitting on-chain longer than a spend requires. This limits a “harvest now, spend later” path on unused addresses. It does not fix a public key that has already been revealed.
- **Layered factors**, so that no single broken primitive opens the Vault.

What a wallet cannot fix: Bitcoin, Cardano, and Midnight authorize spends on today's ledgers with classical elliptic-curve signatures (ECDSA, Schnorr, or Ed25519, depending on the chain). Midnight shielded spend proofs are a different circuit set, and they are still not a NIST post-quantum signature scheme. A cryptographically relevant quantum computer that can run Shor's algorithm would forge those on-chain signatures **regardless of what Shade does in the client**. Fixing that requires **protocol upgrades on each chain**, plus a migration of funds. Shade will not advertise quantum-resistant transactions until the chain itself supports them and Shade has been verified against that upgrade.

Human-readable transaction review, origin binding, allowlists, and delays remain essential defenses against phishing and hostile dApps, including automated and AI-generated attempts. They are complementary. They are not what “AI-resistant” means in this paper.

**Shade never claims to be unbreakable.**

---

## 5. Spend and Vault

```mermaid
flowchart TB
  subgraph core ["Shared Shade core"]
    V[Encrypted mnemonic vault]
    HD[HD root and account indices]
    P[Lock, policy, network gates]
  end
  V --> Spend
  V --> VaultBox
  HD --> Mid
  HD --> Ada
  HD --> Btc
  P --> Spend
  P --> VaultBox
  Spend["Spend — small everyday balance"]
  VaultBox["Vault — slow savings, hard to open"]
  Mid["Midnight adapter — Preview testnet, live"]
  Ada["Cardano adapter — preprod, stub"]
  Btc["Bitcoin adapter — signet, stub"]
```

**Spend** holds a limited working balance for payments and dApps. Human-readable transaction review is mandatory. dApp connectors live here (Midnight `window.midnight` today; Cardano CIP-30 later). Bitcoin has no CIP-30-style in-page connector; PSBT-style flows are a later design, and Vault withdrawals should not be dApp-initiated.

**Vault** is savings. Unlock is slow on purpose and follows the Zone-first order in [Section 3](#3-unlock-flow). Preferred protections after the client gate are **chain-enforced**: timelocked multisig, delayed allowlist changes, and recovery after a long delay — not JavaScript checks that a replaced client can skip.

Moving funds from Spend to Vault is immediate once the user confirms. Moving funds from Vault to Spend, or to an external address, follows Vault policy: allowlist, delay, alerts, and the option to cancel during the delay. A pending withdrawal must be visible on every paired device.

The 5 December 2026 product direction is that the **Shade Zone is required to even open the wallet**. A limited Spend path that works outside the Zone, which earlier design docs described, would be an explicit, labelled exception if Kshot later wants one. Until then, Spend does not bypass the Zone.

---

## 6. Security layers

The default Vault set, all on testnet and off until the owner enables it, should grow toward: Shade Zone, password, passkey PRF share, chain timelock and delayed allowlist, ZK identity proof, unlock alerts with cancel during delay, human-readable transaction review, failed-attempt lockout, and hardware-wallet support when an adapter exists.

| Layer | Protects against | Honest limit | Recovery / enforcement |
|---|---|---|---|
| Shade Zone / Shade Mode | Remote unlock away from the place | Location can be spoofed; GPS-only Mode is weaker than mobile anchors | Multi-day delay to move the Zone; **chain timelock is the backstop** |
| Password | Stolen disk or vault file at rest | Phishing, keylogger, weak password, coercion | Other shares or delayed backup. Client: scrypt / AES-256-GCM |
| Passkey / WebAuthn PRF | Remote phishing; a stolen vault file alone | Lost authenticator; some authenticators lack PRF | Second authenticator at setup; delayed backup. Authenticator holds key material |
| Midnight Passport / ZK identity (optional extra) | Impersonation; a thief who is not the enrolled holder | In development; ShieldPass is unaudited and on older pins; issuer trust is not free; never a required factor | Renewal rules in [Section 7](#7-zero-knowledge-identity-optional-midnight-passport); delayed recovery must still work without it |
| Duress PIN / decoy wallet | Coercion, including at the Zone | An attacker who knows the system may demand both | Duress looks like success (a decoy Spend wallet) while Vault alerts fire elsewhere |
| Withdrawal allowlist with delay | An unlocked session sending to an attacker | An attacker can wait out the delay | Cancel during the add-delay. **Chain** where possible; client-only must be labelled weaker |
| Spending caps | Draining the Vault in one shot | Cap raises need the same delay as other policy changes | Delayed cap raise. Chain if the script can encode it |
| Guardians / Shamir recovery | Lost factors; single-device loss | Colluding or compromised guardians | Threshold M-of-N; long delay before guardian-only spend. Chain multisig |
| Unlock alerts and cancel | Covert unlock or withdrawal | No second device paired | Pair an alert device at setup. **Cancel** should hit a chain-visible pending withdrawal |
| Human-readable tx review | Malicious dApps, address poisoning, automated phishing | Users can still rubber-stamp | Mandatory on Spend and Vault. Decoded amounts, origin binding |
| Inheritance / dead-man switch | Loss of the owner with no heir shares | False trigger; an attacker waiting out the timeout | Long timeout and heir key in a **chain** timelock. A client cron job is not enough |
| Hardware wallet | Malware on the Shade host | Unsupported devices | Official backup / delayed recovery. Hardware signs |

Chain sketches remain planned rather than implemented:

- **Bitcoin (signet first).** Normal spend: 2-of-2 (a device key and a second share). Recovery: a recovery key may spend only after a relative timelock (CSV) or, where a calendar date is required, CLTV. During the delay, primary keys can move funds to a pre-staged safe address.
- **Cardano (preprod first).** Native scripts already express `all` / `any` / `atLeast` and `after` / `before` slot timelocks, without Plutus. A Vault can be an `all` of two payment keys plus an `after` branch for a recovery key.
- **Midnight (Preview testnet).** WalletFacade 5.0.1 already constructs Preview transfers. A withdrawal-delay Vault needs a Compact contract that holds funds and releases them only after a delay, with a cancel path. Compact transaction TTL is not a Vault delay. Until a delay vault is designed, compiled against Compact 0.36.1, and testnet-verified, Midnight Vault protection is **client policy** and must be labelled as such.

---

## 7. Zero-knowledge identity (optional Midnight Passport)

Midnight Passport / ZK identity is an **optional extra** on top of the required baseline, not a required unlock factor. It still **lands later** than Zone, password, and passkey, because the work it depends on is not ready to ship. When offered, the holder may prove **identity or ownership** — “I am the same enrolled person or holder who set this Vault up” — **without revealing identity data** to the wallet's logs, to a dApp, or to the chain.

**Midnight Passport is in development** as an optional identity layer on top of the required baseline. It is not a required unlock factor and does not replace Shade Zone, password, or passkey. Official Compact support includes `@midnightntwrk/credential-compact` 1.0.0, whose runtime pin (0.21.0) matches Shade's stack. A valid proof in that model shows that a given key signed an exact body. It does **not**, by itself, prove that the issuer is trustworthy, that a credential is unrevoked, or that a presentation is fresh. Those are application policy. This paper does not claim that a credential circuit has already been compiled or proved in Shade. Work may also draw on Kshot's ShieldPass (Preprod testnet MVP, unaudited, older pins), which must be re-proved on current pins and audited before it is offered. NFC e-passport projects in other ecosystems (ZKPassport, Self, Rarimo, and similar) are research references only.

The plan is to build on Kshot's [ShieldPass](https://github.com/Kshot3000/ShieldPass): a Midnight Buildathon “ZK compliance gate” in which a holder proves policy facts so a dApp learns only that a session passed a rule. The ShieldPass README is explicit that name, passport scan, birthday, country, and wallet history do not reach the dApp or the chain. Status, as recorded from that repository: **testnet MVP, not audited**, deployed as a drill on **Midnight Preprod (testnet)**. Those pins are older than Shade's: compactc **0.31.1**, compact-runtime **0.16.0**, Midnight.js **4.1.1**, proof server **8.1.0**. Shade is pinned to Compact toolchain **0.36.1** (`language_version` 0.28.0), compact-runtime **0.21.0**, Midnight.js **5.0.1**, and proof server **9.0.2**. A reuse spike must **re-compile and re-prove on the current pins**, or honestly stay on a labelled older testnet toolchain. It must also be **audited** before it is offered as an optional extra. That is why Midnight Passport is a later phase than the required baseline (Zone + password + 2FA), and why it never becomes required to open the wallet.

**What may be proved:** that the current unlock belongs to the same enrolled holder; that a credential is unexpired and unrevoked under the policy in force; perhaps a predicate (for example an age threshold) if a credential family defines one. The verifier should learn a yes or no, or a narrow predicate, bound to this unlock session — not the underlying document.

**What is never stored in Shade, and never placed on-chain in plaintext:** passport or ID images, machine-readable zone data, government ID numbers, raw name or birthday, or a photocopy of the credential. Credentials stay off-chain except perhaps a salted commitment or leaf, in the same spirit as ShieldPass. Shade will not log identity data, and will not require a government ID document to be uploaded into the vault file. Even a correct zero-knowledge presentation can be correlatable (nullifiers, issuer metadata at setup). Session binding and careful nullifier design are part of the work.

**Recovery if an ID changes or expires.** An expired, renewed, or replaced ID must not brick the Vault. The design needs a **renewal path**, completed in Shade Mode with the existing factors, that binds a new credential without revealing the new document to the chain; a **grace or overlap rule** so a short expiry gap does not lock the owner out; and the **long-delay chain recovery path** as the backstop if the holder can no longer obtain a successor credential. Recovery after delay is slower and louder on purpose. An optional identity layer must never be the only factor that can eventually move funds, and it must never be required to open the wallet.

**Issuer and attestation trust.** A proof that a key signed a credential body is not the same thing as a proof that the issuer should be trusted. Who attests, how keys are authorized and revoked, whether a government document is required or only one option, and how Shade avoids centralizing trust in a single issuer, are open questions for the team. See [Section 12](#12-open-questions-per-seat).

---

## 8. Architecture and current status

Keep one core, and put chain-specific work behind a `ChainAdapter`. The shared core is chain-agnostic: the encrypted mnemonic vault, lock and auto-lock, backup confirmation, HD master seed and account indices, the network catalog and **per-chain mainnet gates**, honest testnet versus simulated labels, and a Spend / Vault policy engine as chain-neutral rules that adapters realize. Each adapter owns derivation and address codecs, the data source, fees, transaction construction and signing, a dApp connector where the chain has one, Vault scripts or circuits, and dust / min-UTXO / fee-asset quirks (Midnight DUST, Cardano min-ADA, Bitcoin dust limits).

**Status in this repository today:**

- **Midnight adapter:** implemented. Preview (testnet) derive, address, sync, send, activity, and network-gate functions are reachable through `midnightAdapter` / `getChainAdapter("midnight")` in `@shade-wallet/core`, with no behavior change to the existing UI and storage keys. `connect('mainnet')` is refused.
- **Cardano and Bitcoin:** registry stubs only. No implementation and no new dependencies. First data sources, when those adapters are built, should need no API key: Koios on Cardano preprod, and mempool.space / Esplora on Bitcoin signet.
- **Required baseline (in progress).** Shade Zone v1 and WebAuthn PRF 2FA have shipped on Preview (testnet) in the extension, currently still opt-in in the running code. Owner direction is that they become required for every wallet, with no Basic/Standard or password-only path. Delayed, MAC-protected Zone changes have also shipped.
- **Extension:** Manifest V3 popup for create / import / lock / unlock, Preview balance sync, Send and Receive, a DUST status panel, and a DApp Connector (`window.midnight`, API 4.1.0, rdns `dev.kshot.shade`). Only Preview (testnet) is accepted. Default unit tests stay offline and use a clearly labelled **simulated** prover. A local proof server is expected at **port 6301, never 6300**.
- **`makeIntent`:** DApp Connector API 4.1.0 declares `makeIntent` with a required `intentId`. WalletFacade 5.0.1 has no `makeIntent` method, and `initSwap` does not honor `intentId`. Shade therefore **refuses** `makeIntent` rather than pretend to support it. Details are in [`MAKEINTENT.md`](MAKEINTENT.md).

**Stack pins**, re-verified against npm and [docs.midnight.network](https://docs.midnight.network) on 30 November 2026, and recorded in [`STACK.md`](STACK.md). Re-check at the start of each phase.

| Piece | Version |
|---|---|
| Wallet SDK | 2.0.1 (`@midnightntwrk/wallet-sdk`) |
| Wallet SDK facade | 5.0.1 |
| Midnight.js | 5.0.1 (`@midnight-ntwrk/midnight-js`) |
| DApp Connector API | 4.1.0 |
| Compact toolchain | 0.36.1 (`language_version` 0.28.0) |
| Proof server | 9.0.2 (Shade local default: port **6301**, never 6300) |
| Indexer | 4.4.101 |
| Ledger | 9 (`@midnightntwrk/ledger-v9` 1.0.2) |
| Node.js | 22+ |

Wallet and connector packages use the `@midnightntwrk/…` scope (no hyphen). Midnight.js remains under `@midnight-ntwrk/…` (with a hyphen). Do not mix the two.

**Midnight Prover companion (parked as a factor).** Kshot's Android Midnight Prover is a client for the official proof server 9.0.2 on the same phone. Its own materials state that the app **holds no keys and does not sign**. It has no location, Bluetooth, or Wi-Fi-scan permission, and no Shade Mode. **Decision:** keep it as an on-device **proving** companion (witnesses need not leave the phone). **Do not** give it a Vault key share; that would break the app's no-keys promise. A later, explicit “Shade companion” mode could be designed if the team revisits this; it is parked for now. Any joint use must also resolve a port mismatch: the Prover's documented default is `:6300`, and Shade rejects `:6300` in favor of `:6301`.

---

## 9. Threat model

This extends the Phase 0 threat model in [`THREAT_MODEL.md`](THREAT_MODEL.md). It is a starting model, not a completed review, and it does not make Shade safe for mainnet funds. An independent review remains a hardening-phase exit criterion, by someone other than the author of the code under review.

**In scope:** a browser extension (and later a mobile app) that holds keys on the user's device; Preview / preprod / signet (all testnet) first; official dApp connectors; the Shade Zone and the other unlock factors as they are implemented.

**Out of scope, and not claimed:** a compromised operating system, browser, or extension runtime; hardware-wallet-grade isolation in v1; a promise that seed bytes are gone from process memory (JavaScript and WebAssembly cannot honestly promise that); a compromised remote proof server, if the user points Shade at one (the default is local); social engineering that happens entirely outside the app.

| Threat | What Shade aims to do | What Shade will not claim |
|---|---|---|
| Remote thief with a password or stolen vault file, not at the Zone | Refuse unlock outside the Zone (Spend and Vault); password and passkey still required inside it; optional extras do not replace them; chain delay if the client gate is bypassed | That GPS cannot be spoofed, or that a GPS-only extension gate is enough |
| Stolen laptop at the Zone | Password and passkey still required; alerts; allowlist and delay on Vault withdrawal | That coercion at the place is solved without a duress path |
| GPS / location spoofing | Multi-sample checks; later mobile Wi-Fi / Bluetooth anchors; **chain timelock as backstop** | That a client location check is a hard security boundary |
| Phishing and fake wallets | Never ask for a seed except in the extension's own import flow; origin-bound approvals; honest testnet and simulated labels | That Shade can stop a user typing a seed into a different website or a fake extension |
| Malicious or sloppy dApp | Approval screen with amounts, recipient, network, and DUST fee; revoke list; mainnet refused while gated | That approving a transaction the user does not understand is safe |
| Vault theft at rest | scrypt + AES-256-GCM; reject empty passwords; no plaintext seeds on disk, in logs, or in git | Survival of a weak password, or a password typed into malware |
| Lost passkey, expired ID, or lost Zone | Second authenticator or recovery code; ID renewal and delayed chain recovery; delayed Zone move | That any lost factor is painless if the owner skipped backup setup |
| Extension supply chain | Pin dependencies; avoid runtime CDNs in a shipped wallet; aim for a reproducible build in hardening | Full protection before that review lands. Early builds are for testnet keys only |
| Compromised or remote proof server | Default `http://127.0.0.1:6301`; any non-loopback URL is an explicit, warned choice | Safety if the user sends witnesses to a remote server anyway |
| Network confusion | Label preview and preprod as testnet, undeployed as local, simulated as simulated, mainnet as mainnet; refuse mainnet until Kshot opts in | That a design-mock balance is real |
| Quantum or AI-assisted cryptanalysis | Conservative vault crypto; NIST PQ for backups, pairing, and shares; no address reuse; layered factors | Quantum-resistant **on-chain** spends before each ledger upgrades; that Shade is unbreakable |
| Issuer compromise or a bad ZK ID attestation | Treat issuer trust as application policy; keep delayed recovery independent of the issuer; never store raw ID data | That a valid proof equals a trustworthy issuer |

Residual risks to accept for now and revisit in hardening: no independent audit yet; no reproducible release process yet; browser-extension storage is only as strong as the password and the browser profile; Midnight's on-chain delay vault is not verified; ShieldPass is unaudited and on older pins; GPS-only Shade Mode is spoofable.

---

## 10. Limitations

- **This is a draft for the team.** Shade Zone v1 and WebAuthn PRF 2FA have shipped on Preview (testnet) in the extension (PRs #104, #107, #110, #111). Chain-enforced Vault scripts and Midnight Passport have not. This paper should stay aligned with that work.
- **Testnet only, until Kshot says otherwise.** Preview, preprod, and signet are testnets. Simulated provers are simulated. No build from this repository is audited or mainnet-ready today. Do not enter a seed that protects real funds into a current build.
- **Location is a layer, not a miracle.** Spoofing is real. Extension Shade Mode will be weaker than a future mobile app. The chain delay is the backstop, and on Midnight that backstop is not verified yet.
- **Midnight Passport is in development and remains optional.** It is not part of the required baseline. ShieldPass (if used) must be re-proved and audited. Issuer trust is unresolved.
- **Multi-chain is a plan.** Cardano and Bitcoin are stubs. Do not claim those chains in the UI until an adapter has been verified on the named testnet.
- **CI workflows are out of scope for this paper's pull request.** Needs around `.github/workflows` should be flagged to Kshot, not silently changed.
- **Independence.** Shade is built by an independent builder. It is not affiliated with the Midnight Foundation or IOG.

---

## 11. Roadmap

```mermaid
flowchart LR
  A["Phase A<br/>Shade Zone v1 + password + passkey<br/>Midnight Preview testnet"] --> B["Phase B<br/>Cardano preprod and Bitcoin signet adapters<br/>chain timelock sketches"]
  B --> C["Phase C<br/>ZK identity on current pins<br/>ShieldPass re-proved and audited"]
  C --> D["Phase D<br/>Hardening, independent review,<br/>mobile anchors"]
  D --> E["Mainnet<br/>only if Kshot opts in, per chain"]
```

This roadmap sits beside, and does not cancel, the existing Preview plan in [`PLAN.md`](PLAN.md) (extension vault, Preview balances, send / receive, DApp connect, then hardening). Phase letters below are product slices on top of that plan.

- **Phase A — required baseline on Preview (testnet).** Shade Zone, password, and passkey 2FA for every wallet. Create a Zone from the current location with a safe minimum radius. Store coordinates encrypted on-device. Outside the Zone, do not offer unlock — including Spend. Inside it, enter Shade Mode, then password, then a passkey PRF factor with a recovery path. There is no Basic or Standard tier and no password-only path. Honest labelling that GPS-only Mode is weaker. No mainnet. (Shade Zone v1 and passkey PRF 2FA have already landed as opt-in in the current extension; making them required is the remaining product change.)
- **Phase B — Adapters and chain backstops (testnet).** Cardano preprod adapter (Koios, no key). Bitcoin signet adapter. Design and, where the chain already allows it, prototype timelocked multisig or native-script delays. Midnight Compact withdrawal-delay vault only if a spike against Compact 0.36.1 actually works; otherwise keep labelling Midnight Vault policy as client-side.
- **Phase C — Midnight Passport / ZK identity (testnet, later than A, optional).** Continue Midnight Passport development. Re-compile and re-prove ShieldPass-style circuits on current pins, on port 6301, with no real identity data in development. Define privacy, expiry, renewal, and issuer policy. Independent audit before this optional extra is offered. It does not become a required unlock factor.
- **Phase D — Hardening and stronger anchors.** Independent security review, supply-chain review, reproducible builds, phishing test cases. A mobile app, when it exists, can add Wi-Fi and Bluetooth anchors. Optional in-Zone zero-knowledge presence proof remains research until a circuit is written and verified. Mainnet is **not** automatic at the end of this phase. It requires a separate, explicit opt-in from Kshot, **per chain**.

Swaps with a disclosed Shade fee, a Windows desktop shell, and other later ideas stay in [`PLAN.md`](PLAN.md). They are not a substitute for the Vault work above, and none of them authorizes mainnet by itself.

---

## 12. Open questions per seat

These are the questions this draft is meant to settle in review, not a request to wake seats that Kshot has asked to stay paused. Comment on the pull request when you are working.

**Muse (specs and review).** Does the required baseline (password + passkey + Shade Zone for every wallet, Zone gating Spend as well as Vault) read cleanly in a spec, including recovery when the owner cannot enter the old Zone? How should expiry, renewal, and grace periods for optional Midnight Passport / ZK identity be specified so an expired credential cannot brick funds, and so raw ID data is never specified into storage? Please review tone in public-facing copy: quantum-hardened, AI-resistant, testnet labels, and no claim that Shade is unbreakable.

**Sol (website and app).** How should the website and GitHub rewrite the product around the tagline *A crypto vault tied to a location you choose*, including Shade, Shade Zone, and Shade Mode, without over-claiming GPS? Where does the extension (and later the mobile app) explain GPS accuracy, the 50-metre-class radius floor, and the weaker GPS-only gate — without burying the warning? Visual identity for Zone setup, Shade Mode, and the staged unlock should stay consistent with the existing design suite and with honest testnet labelling.

**Hermes (local testing).** A repeatable testnet pass for Zone setup, out-of-Zone refusal, in-Zone unlock with password and passkey, lost-passkey recovery, and “move Zone” delay behaviour, once those features land. Port policy checks for any Prover-plus-wallet proving path (`:6301` versus `:6300`). Nothing in this paper requires a mainnet test.

**Grok (research and QA).** A Compact 0.36.1 spike for a Midnight withdrawal-delay vault, reported honestly if it does not work. ShieldPass / Midnight Passport re-compile and re-prove on current pins, still with dummy credentials only. Issuer and attestation trust: who can issue an optional Shade ZK ID credential, how revocation works, whether a government document is ever required, and how to avoid a single issuer becoming a choke point. Whether an in-Zone presence proof is feasible on Compact 0.36.1, still labelled research until it is.

**For Kshot.** This draft now records: Spend has no out-of-Zone exception; password + passkey + Shade Zone are required for every wallet; Midnight Passport is in development as an optional extra only. Mainnet remains yours, per chain. So do sign-ins, keys, and money.

---

## 13. Glossary

- **Shade.** The product, and also the user-chosen protected place.
- **Shade Zone.** The spot plus radius that defines the place. Required to even open the wallet.
- **Shade Mode.** The application state when the device is inside the Zone. Later unlock steps are accepted only in this state.
- **Vault.** The savings side: slow, hard to open, for funds the user does not need often.
- **Spend.** The small everyday wallet beside the Vault.
- **UTXO.** Unspent transaction output; the account model used by Bitcoin, Cardano, and Midnight.
- **Preview, preprod, signet.** Named **testnets**. They are not mainnet.
- **Simulated.** A local stand-in (for example a simulated prover in unit tests). Not a live network.
- **WebAuthn PRF.** A passkey extension that derives key material from a credential, so 2FA can contribute a cryptographic share rather than a yes/no check.
- **ML-KEM / ML-DSA.** NIST post-quantum algorithms (FIPS 203 and 204) planned for backups, pairing, and key-share transport — not for current on-chain signatures.
- **Quantum-hardened.** Conservative vault cryptography, post-quantum wrapping of backups and shares, address hygiene, and layered factors, while on-chain spends still use classical signatures.
- **AI-resistant.** In this paper: built to protect against AI- or quantum-driven breaks of cryptography in layers Shade controls. Not a claim that Shade is unbreakable.
- **ShieldPass.** Kshot's unaudited testnet MVP for predicate proofs on Midnight Preprod. Planned base for Shade's ZK identity layer after it is re-proved on current pins and audited.
- **ChainAdapter.** The shared core interface that Midnight already implements and that Cardano and Bitcoin will implement behind stubs.
- **Miniscript.** A structured language for Bitcoin scripts, used here for planned timelocked multisig Vault policies.
- **Compact.** Midnight's circuit language. Shade's pin is toolchain 0.36.1, language 0.28.0.

---

## 14. References

Repository documents: [MULTICHAIN_DESIGN.md](MULTICHAIN_DESIGN.md), [SECURITY_LAYERS.md](SECURITY_LAYERS.md), [STACK.md](STACK.md), [THREAT_MODEL.md](THREAT_MODEL.md), [MAKEINTENT.md](MAKEINTENT.md), [PLAN.md](PLAN.md), [GAP_AUDIT.md](GAP_AUDIT.md).

- Shade Wallet repository: <https://github.com/Kshot3000/Shade-Wallet>
- ShieldPass: <https://github.com/Kshot3000/ShieldPass>
- Midnight Dapps — Sites & Research (includes the Android Prover source): <https://github.com/Kshot3000/Midnight-Dapps-Sites-Research>
- Midnight Prover site: <https://prover.kshot.tech>
- Midnight documentation: <https://docs.midnight.network>
- Midnight identity concept: <https://docs.midnight.network/concepts/identity>
- Midnight compatibility matrix: <https://docs.midnight.network/relnotes/support-matrix>
- Midnight networks and environments: <https://docs.midnight.network/guides/networks-and-environments>
- Midnight verifiable credentials: <https://github.com/midnightntwrk/midnight-verifiable-credentials>
- `@midnightntwrk/credential-compact`: <https://www.npmjs.com/package/@midnightntwrk/credential-compact>
- `@noble/post-quantum`: <https://www.npmjs.com/package/@noble/post-quantum>
- FIPS 203 (ML-KEM): <https://csrc.nist.gov/pubs/fips/203/final>
- FIPS 204 (ML-DSA): <https://csrc.nist.gov/pubs/fips/204/final>
- WebAuthn Level 3, PRF extension: <https://w3c.github.io/webauthn/#prf-extension>
- CIP-1852 (Cardano HD wallets): <https://cips.cardano.org/cip/CIP-1852>
- CIP-30 (Cardano dApp connector): <https://cips.cardano.org/cip/CIP-0030>
- BIP84 (native SegWit derivation): <https://github.com/bitcoin/bips/blob/master/bip-0084.mediawiki>
- BIP112 (CSV): <https://github.com/bitcoin/bips/blob/master/bip-0112.mediawiki>
- BIP65 (CLTV): <https://github.com/bitcoin/bips/blob/master/bip-0065.mediawiki>
- rust-miniscript: <https://github.com/rust-bitcoin/rust-miniscript>
- Koios Cardano preprod API: <https://preprod.koios.rest>
- mempool.space: <https://mempool.space>
- YadaCoin (cited for ideas, not copied): <https://github.com/pdxwebdev/yadacoin>
- YadaCoin wallet (location recovery UI): <https://github.com/pdxwebdev/yadacoinwallet>
- ZKPassport (other ecosystem, research only): <https://zkpassport.id/>
- Self (other ecosystem, research only): <https://github.com/selfxyz/self>
- Rarimo ZK Passport (other ecosystem, research only): <https://docs.rarimo.com/zk-passport/>

---

## Attribution

Cardano addr1q8hnl6vl5a6k3rw3n5g3jtte696zcl76kfatzv7gpswa9r0dj7fma6klq55y4ffm7tf0em09udnyhuk4ah92pl5x9jpqjae44v
Midnight shielded mn_shield-addr1k5vrk8kh4cj9l6cetlumrjy3w0l9p5tt9mux4mnn2pxn6ck70hlrxasc88v202l8w0c4ne5r03du7s4pxawd6r54a2sw0rgnq253lgsdksa2q
@kshot9000
Independent builder — not affiliated with the Midnight Foundation or IOG.

## Tip

If you want to tip the builder, use the addresses above. This is a tip, not a donation request, and it is never required to use the software.
