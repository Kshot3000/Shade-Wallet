# Shade Wallet

> Published on the Shade site as **The Black Paper**. This filename is unchanged.

**A crypto vault tied to a location you choose.**

Draft v0.2 — December 2026  
This draft supersedes [Draft v0.1](https://github.com/Kshot3000/Shade-Wallet/pull/108). It records the required baseline, integrates the location prior-art review, and updates status as of 5 December 2026.  
Team brief for Muse, Sol, the Grok swarm, and Hermes  
License: MIT · Repo: [Kshot3000/Shade-Wallet](https://github.com/Kshot3000/Shade-Wallet)

This paper is a brief for the team, not a mainnet promise, and not a claim that Shade is unbreakable. Work described as live is on **Preview (testnet)** unless a sentence says otherwise. Simulated provers and invented demo data are labelled **simulated**. Mainnet stays gated until hardening is done and Kshot opts in.

Companion documents, which this paper summarizes rather than replaces: [positioning](POSITIONING.md), [Spend / Vault design](MULTICHAIN_DESIGN.md), [security layers](SECURITY_LAYERS.md), [Shade Zone hardening](ZONE-HARDENING.md), [location-security prior art](research/LOCATION-PRIOR-ART.md), [stack pins](STACK.md), [Phase 0 threat model](THREAT_MODEL.md), [why `makeIntent` is refused](MAKEINTENT.md), and the [plan](PLAN.md).

---

## The Location Vault

Shade is a **Location Vault**: a Midnight savings wallet that stays closed until you are in a place you chose. This section is written for everyday use. It describes what the Preview (testnet) apps do today, and it labels anything that is still in progress. It is not a claim that Shade is unbreakable.

Everything in Shade runs on **Midnight**. NIGHT and DUST are native. BTC, USDC, ADA, and later coins appear only as wrapped Midnight tokens, and only once a real Midnight version of that token exists.

### Your Shade Zone

A **Shade Zone** is a trusted place plus a radius around it. When you create a wallet you pick the radius (50 to 5,000 metres; the default is 100) and the app uses your device's current location as the centre. Mock or spoofed locations cannot set a Zone. The centre and radius are stored encrypted on your device. Shade never uploads them.

There is no password-only wallet. Every wallet needs a Shade Zone, a password, and a passkey. The Zone cannot be removed.

### How the zone check works

Shade treats you as inside the Zone only when the distance to the centre, plus the GPS accuracy of that reading, still fits inside the radius. If the reading is missing, or if its accuracy circle is larger than the Zone, unlock is refused — a vague reading cannot be used to walk past the gate. If location is denied, unavailable, or you are outside the Zone, the wallet stays closed and the unlock form is not shown.

On Android, the check also requires a fresh GPS (or fused) fix no older than 15 seconds, and it rejects OS-reported mock locations. Optional Wi-Fi and NFC anchors can corroborate a passing GPS fix; they cannot replace it. Those anchors are identifiers, not a cryptographic proof — a copied network or a cloned NFC tag can look the same, and challenge-response tags are still planned.

When the check passes, the app enters **Shade Mode**. Only then can you continue.

### How you unlock

The unlock order is the same for the whole wallet, including Spend:

1. The device must pass the Shade Zone check.
2. The app enters Shade Mode.
3. You enter your password.
4. You confirm with your passkey, or with your recovery code.
5. Optional extras, if you enabled them, run only after that baseline.

Android checks your location again before it decrypts the vault, and again before it shows Spend or Vault. Leaving the app, locking, or letting the session sit idle closes both sides.

### Moving the Zone

You can move the Zone to a new place, but the change waits **48 hours**, shows a banner, and can be cancelled. The current Zone still gates the wallet during the wait. After 48 hours you apply the move from an unlocked session. The Zone itself cannot be removed. Removing an optional extra is designed to use the same 48-hour wait once that extra ships.

### Optional extras

These sit only on top of the required baseline. They are not required to open the wallet, and most are still planned:

- **ZK ID** — a Midnight Passport slot. In development. Never required, and never faked.
- **Timelock** — a waiting period on withdrawals, planned as a chain-enforced delay where Midnight can support it.
- **Caps** — a limit on how much can leave the Vault at once.
- **Allowlist plus delay** — withdrawals only to approved addresses, with a wait before the list itself changes.
- **Alerts** — notices of sensitive activity, such as a pending Zone move (the in-app Zone-change banner is already shipped on Preview testnet).
- **Duress PIN** — a decoy wallet for coercion, planned.
- **Guardians** — delayed social recovery, planned.

### What it protects against, and what it does not

The Shade Zone is an unlock gate today. It adds **no key bits** yet. The Zone record is encrypted, but the wrapping key sits beside that ciphertext so the check can run before you type your password. Someone who copies the vault file can skip that pre-password check. What actually seals the seed today is your password plus the passkey (or the one-time recovery code).

Vault format v2, in progress, is meant to split the vault key into independent password, passkey, Zone, and device shares. On Android, a device share is already wrapped in the hardware Keystore during setup, but it is not yet mixed into the vault key. A Zone share would still be a weak, password-bound contribution (on the order of tens of bits, not a secret), and it needs patent counsel before it goes past testnet.

This is **layered resistance** against AI- and quantum-driven breaks of the cryptography Shade controls — not a claim that the wallet is unbreakable. A stolen vault file plus a cracked password still needs the passkey or recovery code today. GPS can be spoofed, so the Zone is one required layer, not a complete defense. On-chain spends on Midnight still use classical signatures until Midnight itself upgrades. Current builds are for Midnight Preview (testnet) only.

---

## Abstract

Shade is a savings vault on Midnight — holding NIGHT, DUST, and wrapped Midnight versions of tokens such as BTC, USDC, and ADA — built for funds people do not need often and want kept safe. A small Spend wallet sits beside that Vault for everyday amounts. Every wallet is unlocked the same way. The owner chooses a **Shade Zone** (a spot and a radius). Outside that Zone, the **whole wallet** stays closed, including Spend. Inside it, the app enters **Shade Mode** and then requires a password and a 2FA passkey that contributes real key material (WebAuthn PRF). The Shade Zone, the password, and the passkey are the **required baseline for every wallet**. There is no Basic or Standard tier, and no password-only path.

Optional extras sit only on top of that baseline: Midnight Passport (a zero-knowledge identity layer, in development, behind a pluggable provider slot), on-chain timelocks and withdrawal delays, spending caps, an allowlist with delay, unlock alerts, a duress PIN / decoy wallet, and guardians. Moving or removing the Zone, and removing an optional extra, takes a **48-hour delay**, a banner, and a cancel path. The Zone-change delay is already shipped on Preview (testnet).

The Zone is one layer, not a complete defense. Browser and phone location can be spoofed. GPS is typically accurate only to about 5–50 metres. A copy of the vault file can today skip the pre-password location check. That is why optional chain-enforced delays remain the planned backstop, and why any future location-derived key must be a weak, password-bound share — never treated as a secret. Shade is **quantum-hardened** and **AI-resistant** in a narrow sense: conservative cryptography for what the wallet controls; NIST post-quantum algorithms around backups, pairing, and key shares; no address reuse; and layered factors so that no single broken primitive opens the wallet. On-chain spend authorization still uses classical elliptic-curve signatures until Midnight upgrades. This draft does not enable mainnet and does not ask anyone to put real funds in a current build.

---

## Executive summary

- **Pitch.** A crypto vault tied to a location you choose: a Midnight savings vault for NIGHT, DUST, and wrapped Midnight versions of tokens such as BTC, USDC, and ADA, plus a small Spend wallet.
- **Required baseline, for every wallet.** Shade Zone → Shade Mode → password → 2FA passkey (WebAuthn PRF). Those three are required. There is no Basic or Standard (password-only) tier. The Zone gates the **whole wallet**, including Spend. Draft v0.1 left this as an open question; this draft records the decision.
- **Optional extras only on top.** Midnight Passport (in development; a pluggable provider slot, not an official Midnight Foundation product); on-chain timelock / withdrawal delay; spending caps; allowlist + delay; alerts; duress PIN / decoy; guardians. None of these replaces the baseline.
- **48-hour delay.** Changing or removing the Zone, or removing an optional extra, takes effect only after 48 hours, with a banner and a cancel path. The Zone-change delay, with an integrity-protected pending record, shipped in pull request #111 on Preview (testnet). The same policy applies as extras land.
- **Location, honestly.** Coordinates are encrypted on the device only. The extension's Shade Mode is **GPS-only and labelled weak**. An Android app (Sol, in progress: Capacitor, reusing `packages/core`) is where mock-location detection, Wi-Fi anchors, BLE / NFC tags, and multi-signal zone scoring belong. An in-Zone zero-knowledge presence proof is research; it can prove a statement, not that the fix is authentic.
- **Prior art.** YadaCoin inspired thinking about location, but it is *recovery from remembered map cells*, not a live presence lock. Its code is YOSL v1.1 (no commercial reuse, no forks into a competing crypto product). US patent 11,509,469 B2 covers a location-based recovery method. Shade learns the ideas, copies no code, keeps location-derived values local, and will seek counsel before any location-derived key goes past testnet. Lessons and ranked recommendations from [`LOCATION-PRIOR-ART.md`](research/LOCATION-PRIOR-ART.md) now shape the roadmap.
- **Quantum-hardened / AI-resistant.** Protection against AI- or quantum-driven breaks of cryptography in the layers Shade controls — not a claim that Shade is unbreakable, and not a claim that today's AI can already break AES or elliptic-curve math. On-chain ECC signatures depend on protocol upgrades.
- **Where the code is, 5 December 2026.** Shipped on Midnight Preview (testnet): Shade Zone v1, passkey PRF 2FA, the 48-hour Zone delay, and a real-browser end-to-end suite reported at **20/20**. The public website, README, and mascot have merged. Making the baseline required in the running extension (it landed as an opt-in prototype) is in progress. Wrapped Midnight versions of BTC, USDC, and ADA appear only once those tokens exist. Chain-enforced timelocks are still planned. Midnight Prover remains a parked proving-only companion. Mainnet is Kshot's decision, after hardening.

---

## 1. What Shade is

Shade is not an everyday hot wallet that opens from anywhere. It is a **Vault** for savings, with a small **Spend** side for a working balance, and a single required unlock path for the whole wallet.

The user-chosen protected place is their **Shade**, also called their **Shade Zone**: a spot plus a radius. When the device is inside that Zone, the application enters **Shade Mode**. Only then are the password and the passkey accepted. Outside the Zone, or if location is denied or too inaccurate, Shade will not show the unlock form — not for Vault, and not for Spend.

Everything runs on **Midnight** only. NIGHT and DUST are native. BTC, USDC, ADA, and any later coin exist only as wrapped Midnight tokens, and a wrapped token is shown only once a real Midnight version of it exists. The wallet does not connect to Bitcoin, Cardano, or Ethereum.

| Network | First environment | Spend / dApp | Vault backstop (planned, optional extra) | Mainnet |
|---|---|---|---|---|
| Midnight | Preview (testnet), already in use | Existing extension and DApp Connector API 4.1.0 | Compact withdrawal-delay contract, **only if later verified** | Gated |

No mainnet, no account sign-ups, and no API keys are part of this phase. One mnemonic lives in the Shade vault. Keys are derived with Midnight `m / 44' / 2400' / account' / role / index`. Address reuse is forbidden.

---

## 2. The Shade Zone, Shade Mode, and platforms

The owner picks a **spot and a radius** — a disk on the map, not a single pin. GPS is typically accurate to about **5–50 metres** outdoors, and can drift further indoors or in urban canyons. The radius must be wide enough to absorb that error. A practical floor of about **50 metres** is the working minimum. At setup, the device should sample several readings and show estimated accuracy, not a false precise pin.

Zone coordinates and radius are stored **encrypted on the device only**. They are never sent to Shade servers, never published on-chain in plaintext, and never written into logs, telemetry, or transaction metadata. Today the Zone is a *gate*, not a secret: a wrapping key sits beside the ciphertext so the check can run before the password is entered ([`ZONE-HARDENING.md`](ZONE-HARDENING.md)). A copy of the storage file can therefore skip the pre-password check. Closing that bypass — by binding a weak, password-stretched zone share into the vault key — is planned, and it needs patent counsel first (see [Section 4](#4-location-prior-art-and-what-shade-takes-from-it)).

The Geolocation API, and even a phone's GNSS fix, can be spoofed. Cloned Wi-Fi and a stolen or relayed beacon can also look “in the Zone.” So the Zone is the **gate that is allowed to start unlock**. It is not, by itself, enough to move funds against a determined attacker. The planned backstop is a **chain-enforced timelock, an allowlist, alerts, and a cancel-during-delay path**.

### 2.1 Moving the Zone

Changing the spot or radius is a high-risk operation. A move requires a **48-hour delay**, a banner in the unlocked UI, and a cancel path. Until the delay elapses, the **old** Zone remains the only one that can enter Shade Mode. The pending record is integrity-protected (HMAC under a key derived from the wallet secret) so a storage edit cannot honestly backdate it, shorten the delay, or swap the new Zone. This shipped in pull request #111 on Preview (testnet). The Zone cannot be removed. Android rejects a removal record if one is present.

Honest limits, already documented: an attacker who has the password, the passkey (or recovery code), and a passing Zone check can start a change and wait; the banner is only seen when someone unlocks the wallet (it is not a push notification); the clock is the device clock; a file-copy plus offline password guess is not stopped by the delay at all.

### 2.2 Platform plan

| Capability | Browser extension (current, GPS-only, labelled weak) | Android app (Sol, in progress) |
|---|---|---|
| User-defined Zone (spot + radius) | Yes, stored encrypted on-device | Yes, reusing `packages/core` |
| Geolocation / GNSS | Extension page with permission; often coarse; DevTools override is trivial | Stronger; require a fresh, non-mocked fix before anchor confidence |
| Mock-location detection | Weak or absent | Native plugin planned (mock-location APIs and provider checks) |
| Wi-Fi BSSID anchors | **No.** Extensions cannot scan Wi-Fi | Native plugin planned |
| BLE / NFC tags | **No.** Extensions cannot scan them | Native plugins planned; tags must be challenge-response, not a static ID |
| Multi-signal zone scoring | Not available; GPS-only remains weak | Planned: a score (and, later, k-of-n key shares) over independent signals |
| Form factor | Manifest V3 popup, shipped on Preview (testnet) | Capacitor shell, reusing `@shade-wallet/core`. Pull request #114 is open; native sensors and wallet integration are still pending. Nothing in that shell is claimed as verified on a physical device in this draft. |

```mermaid
flowchart TB
  subgraph ext ["Browser extension — today"]
    G[GPS / Geolocation API]
    G --> L["Label: GPS-only (weak)"]
  end
  subgraph andr ["Android app — in progress"]
    N[Fresh GNSS fix]
    M[Mock-location detection]
    W[Wi-Fi BSSID anchors]
    T[BLE / NFC challenge-response tags]
    N --> S[Multi-signal zone score]
    M --> S
    W --> S
    T --> S
    S --> L2["GPS-only still labelled weak if anchors are absent"]
  end
```

**A mobile app is required for strong anti-spoofing anchors.** Vault and Spend funds must not depend on the GPS-only gate alone. The extension must keep saying, in the UI, that GPS-only Shade Mode is a weaker gate.


---

## 3. Unlock flow

Required baseline for opening the wallet, including Spend:

```mermaid
flowchart TD
  A[User opens Shade] --> B{Device is inside the Shade Zone?}
  B -->|No, or location denied / too inaccurate| C[Whole wallet stays closed<br/>Spend and Vault — no unlock screen]
  B -->|Yes| D[App enters Shade Mode]
  D --> E[Password<br/>scrypt derives the AES-256-GCM vault key]
  E --> F[2FA passkey<br/>WebAuthn PRF contributes key material]
  F --> H[Required baseline met<br/>Wallet unlocks]
  H --> X[Optional extras, if the owner enabled them<br/>Midnight Passport, delays, caps, allowlist, duress, guardians]
```

Each required factor must contribute **key material** where the design already allows it, not a skippable tick in the interface.

1. **Shade Zone.** Presence inside the chosen disk is required to even offer unlock.
2. **Shade Mode.** A named application state. Later factors are accepted only in this state.
3. **Password.** scrypt derives the AES-256-GCM key that decrypts the on-device vault file. Without the password, the file is ciphertext.
4. **2FA passkey.** A second share held by a FIDO2 / WebAuthn authenticator using the `prf` (or `hmac-secret`) extension, so the authenticator returns a key derived from the credential, not merely an accept/reject bit. Plain TOTP is a weak factor in self-custody. A recovery code, or a second registered authenticator, is required so a lost passkey does not mean lost funds. Passkey PRF 2FA has shipped on Preview (testnet).

Optional extras, if enabled, run only after the baseline. Removing an extra uses the same **48-hour delay, banner, and cancel** rule as a Zone change.

---

## 4. Location prior art and what Shade takes from it

[`LOCATION-PRIOR-ART.md`](research/LOCATION-PRIOR-ART.md) (pull request #112) is the review of record. This section restates what the team needs in the white paper.

**YadaCoin is not a live lock.** It offers *location-based recovery from remembered map cells*. The owner picks three grid cells (about 11 metres on a side). Those cells become a number that encrypts a mnemonic; the chain stores only a hash of a commitment. Recovery is “tap the same three cells again.” Coordinates never go on-chain. It is something you *remember*, not somewhere you *are*. Shade's Zone is the other primitive: a live presence check at unlock. The two should not be confused in copy or in design.

**Licence.** YadaCoin's node is under **YOSL v1.1**: personal or research use only; no commercial use; no use, in whole or in part, to create a competing cryptocurrency or blockchain product. Shade **cannot reuse YadaCoin code under MIT**. Reading to learn the technique is fine. Copying lines, structure, or constants is not. Any Shade implementation is original and MIT, written from the idea, in a clean room.

**Patent.** Matthew Vogel / Reynold Vogel, Inc. hold **US 11,509,469 B2**, “Methods and systems for password recovery based on user location,” granted 22 November 2022 (CPC H04L9/0872, key derivation using geo-location information). Independent claim 1, summarised in the prior-art review, includes building an identifier from location **and a username**, **sending that identifier to a server**, and later matching it. Shade's current and planned design uses no username, no server, and no stored relationship identifier. That is not a legal clearance. A location-derived key is exactly the class the patent describes. Before any location-derived key material goes past testnet, Shade will: keep every location-derived value local; never publish a hash of it to a server, a chain, or a relay; not add a username-plus-location recovery identifier; and have a **patent attorney review the design**. MIT grants copyright rights, not a patent licence. This paragraph is not legal advice.

**Five lessons, used as design rules:**

1. **Where you are and where you remember are different.** Presence checks are only as strong as the sensor. GPS, Wi-Fi positioning, and browser location have been spoofable for years. Never let the Zone be the only thing standing between a thief and funds.
2. **A location-derived key is low-entropy.** A 50-metre cell, even if the attacker only knows the city, is on the order of 10–20 bits — a small multiplier on an offline password guess, not a secret. Bind any zone share to the password-hardened scrypt key. Never publish a hash of it. Say “adds 10–20 bits,” never “secret.”
3. **Delay beats deny** as a long-term recovery and withdrawal pattern. A hard gate (which Shade uses at unlock today) must be paired with delayed, alertable recovery for lockout (moved house, travel, GPS off), and with chain delays for withdrawal. The 48-hour Zone-change delay is the first shipped piece of that pattern.
4. **Plan recovery and coercion first.** Location-gated vaults fail in two human ways: the owner cannot get to the place, or an attacker makes the owner go there. A home-address Zone is exactly where a coercer already is. Recovery must exist, must not be weaker than the lock, and must be delayed and alertable. Duress / decoy, allowlists, and chain delay are what help under coercion; the Zone is not.
5. **Zero-knowledge proves a statement, not authenticity.** An in-Zone ZK proof can hide coordinates from a contract. It does not prove the location fix is real. Do not market it as anti-spoofing.

Those lessons become ranked roadmap work in [Section 11](#11-roadmap): chain timelock as the security boundary; lockout recovery; password-bound zone shares after counsel review; scored anti-spoofing signals; multi-signal zones on Android; ZK location proofs only as a privacy research slot after Midnight Passport.

---

## 5. Quantum-hardened and AI-resistant

Preferred public wording is **quantum-hardened**, never “quantum-proof,” “quantum-safe wallet,” or “quantum-resistant transactions” on current Midnight.

**AI-resistant** and **quantum-hardened** mean the same kind of thing here: Shade is built to protect against **AI- or quantum-driven breaks of cryptography** in the layers the wallet controls. Today's AI cannot already break AES or elliptic-curve mathematics directly. The real risk is a future break from better cryptanalysis — including analysis that AI systems may accelerate — or from a cryptographically relevant quantum computer.

In practice: **AES-256-GCM** and **scrypt** (N=32768, r=8, p=1 in the current core) for the on-device vault; **ML-KEM** (FIPS 203) and **ML-DSA** (FIPS 204) later, for backup wrapping, device pairing, and key-share transport only, via `@noble/post-quantum` (MIT), and not for on-chain signatures; **no address reuse**; and **layered factors**, so that no single broken primitive opens the wallet.

What a wallet cannot fix: Midnight authorizes spends on today's ledger with classical elliptic-curve signatures. A cryptographically relevant quantum computer that can run Shor's algorithm would forge those signatures **regardless of what Shade does in the client**. Fixing that requires a **protocol upgrade on Midnight**. Shade will not advertise quantum-resistant transactions until the chain itself supports them and Shade has been verified against that upgrade.

Human-readable transaction review, origin binding, allowlists, and delays remain essential defenses against phishing and hostile dApps. They are complementary. They are not what “AI-resistant” means in this paper.

Per-primitive quantum exposure and the real strength of each key share (including that the Shade Zone is a policy gate, not key material, today) are in [PQ-AUDIT.md](PQ-AUDIT.md).

**Shade never claims to be unbreakable.**

---

## 6. Spend, Vault, and optional extras

**Spend** holds a limited working balance for payments and dApps. Human-readable transaction review is mandatory. dApp connectors live here (`window.midnight` today). Vault withdrawals should not be dApp-initiated. Spend does **not** bypass the Zone.

**Vault** is savings. Unlock is slow on purpose and follows the required baseline. Preferred *additional* protections are **chain-enforced** where the chain allows it: timelocked multisig, delayed allowlist changes, and recovery after a long delay — not JavaScript checks that a replaced client can skip.

Moving funds from Spend to Vault is immediate once the user confirms. Moving funds from Vault to Spend, or to an external address, should follow Vault policy once those extras are enabled: allowlist, delay, alerts, and cancel during the delay.

Optional extras, all off until the owner enables them, on testnet first:

| Extra | Protects against | Honest limit | Status |
|---|---|---|---|
| Midnight Passport (ZK identity) | Impersonation at unlock, if a holder binding exists | Optional; in development; issuer trust is not free; not required to open the wallet | Planned; pluggable provider slot. See [Section 7](#7-midnight-passport-optional) |
| On-chain timelock / withdrawal delay | Immediate drain after a stolen session or a spoofed Zone | Delay can be waited out; Midnight Compact delay is unverified research | Planned. A Midnight Compact delay is the first sketch |
| Spending caps | Draining the Vault in one shot | Cap raises need the same delay as other policy changes | Planned |
| Withdrawal allowlist with delay | Sending to an attacker address | An attacker can wait out the add-delay | Planned; **chain** where possible |
| Unlock alerts | Covert unlock or a pending Zone / policy change | Today's banner is in-app only, and only after unlock | Zone-change banner shipped; push / second-device alerts planned |
| Duress PIN / decoy wallet | Coercion, including at the Zone | An attacker who knows the system may demand both | Planned |
| Guardians / Shamir social recovery | Lost factors; single-device loss | Colluding or compromised guardians | Planned; long delay before guardian-only spend |

A Midnight Compact withdrawal-delay remains planned rather than implemented, and only if a spike against Compact 0.36.1 actually works. Until then, Midnight Vault delay is **client policy** and must be labelled as such. Compact transaction TTL is not a Vault delay.

---

## 7. Midnight Passport (optional)

Midnight Passport is Shade's name for an **optional** zero-knowledge identity layer, **in development**. It sits on top of the required baseline. It is **not** required to open the wallet, and it must not replace the Shade Zone, the password, or the passkey.

It is **not an official product of the Midnight Foundation or IOG**. Midnight does have an official identity concept and a verifiable-credentials project, including `@midnightntwrk/credential-compact` 1.0.0, whose runtime pin matches Shade's stack. A valid proof in that model shows that a given key signed an exact body. It does not, by itself, prove that the issuer is trustworthy, that a credential is unrevoked, or that a presentation is fresh.

The implementation plan is a **pluggable provider slot**. Kshot's [ShieldPass](https://github.com/Kshot3000/ShieldPass) is a candidate provider: a testnet MVP on Midnight Preprod, **not audited**, compiled against older pins (compactc 0.31.1, proof server 8.1.0). A reuse spike must re-compile and re-prove on Shade's current pins (Compact 0.36.1, proof server 9.0.2) and be audited before it is offered. Other providers could be swapped in later. NFC e-passport projects in other ecosystems remain research references only.

**What may be proved:** that the current unlock belongs to the same enrolled holder; that a credential is unexpired and unrevoked under the policy in force; perhaps a narrow predicate bound to this session — not the underlying document.

**What is never stored in Shade, and never placed on-chain in plaintext:** passport or ID images, machine-readable zone data, government ID numbers, raw name or birthday, or a photocopy of the credential. Shade will not require a government ID document to be uploaded into the vault file.

**Recovery.** An expired or replaced ID must not brick the wallet. Renewal happens in Shade Mode with the required baseline. The delayed recovery path is the backstop. Passport must never be the only factor that can eventually move funds.

**Issuer trust** remains an open research question: who attests, how revocation works, and how Shade avoids a single-issuer choke point.

---

## 8. Architecture, platforms, and current status

Keep one core, and put Midnight-specific work behind a `ChainAdapter`. The shared core holds the encrypted mnemonic vault, lock and auto-lock, backup confirmation, HD master seed, the Midnight mainnet gate, honest testnet versus simulated labels, the Shade Zone gate, passkey PRF, and the 48-hour delayed-change machinery. The adapter owns derivation, data sources, fees, signing, the dApp connector, and Vault scripts.

The **extension** is the current client. The **Android** app, in progress, should be the same wallet on Capacitor, not a fork: it imports `@shade-wallet/core` and adds native plugins only where the extension cannot (mock-location, Wi-Fi, BLE / NFC, scoring).

**Status in this repository, 5 December 2026:**

- **Midnight adapter:** implemented on Preview (testnet). `connect('mainnet')` is refused.
- **Wrapped tokens:** BTC, USDC, and ADA appear only as Midnight-wrapped assets, and only once a real Midnight version exists. The wallet does not connect to Bitcoin, Cardano, or Ethereum, and it uses no Koios, mempool.space, or API keys.
- **Required baseline, in progress.** Shade Zone v1 (pull request #104) and WebAuthn PRF 2FA (pull request #107) have shipped on Preview (testnet). The 48-hour Zone-change delay and banner shipped in pull request #111. A real-browser end-to-end suite for the Zone gate and passkey 2FA was reported at **20/20** (pull request #110). The running extension still landed these as an **opt-in prototype**; making them required for every wallet, with no password-only path, is in progress (README rewrite in pull request #113).
- **Website, README, and mascot:** merged (pull requests #100, #113, #106).
- **Android shell:** Sol's Capacitor shell and zone-scoring work is in pull request #114 (open at the time of this draft). Native sensors, Keystore, and on-device verification are not claimed here.
- **Extension surface:** Manifest V3 popup for create / import / lock / unlock, Preview balance sync, Send and Receive, a DUST status panel, and a DApp Connector (`window.midnight`, API 4.1.0, rdns `dev.kshot.shade`). Default unit tests stay offline and use a clearly labelled **simulated** prover. A local proof server is expected at **port 6301, never 6300**.
- **`makeIntent`:** refused on WalletFacade 5.0.1. Details are in [`MAKEINTENT.md`](MAKEINTENT.md).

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

**Midnight Prover companion (parked).** The Android Midnight Prover is a client for official proof server 9.0.2 and **holds no keys**. **Decision unchanged:** keep it as an on-device proving companion. Do not give it a Vault key share. A port mismatch remains: the Prover's documented default is `:6300`; Shade uses `:6301`.

---

## 9. Threat model

This extends [`THREAT_MODEL.md`](THREAT_MODEL.md) and the attack catalogue in [`LOCATION-PRIOR-ART.md`](research/LOCATION-PRIOR-ART.md). It is a starting model, not a completed review, and it does not make Shade safe for mainnet funds. An independent review remains a hardening-phase exit criterion.

**In scope:** the browser extension and the planned Android app; Preview / preprod / signet (all testnet) first; official dApp connectors; the required baseline and optional extras as they are implemented.

**Out of scope, and not claimed:** a compromised operating system, browser, or extension runtime; hardware-wallet-grade isolation in the current extension; a promise that seed bytes are gone from process memory; a compromised remote proof server if the user points Shade at one (the default is local); social engineering that happens entirely outside the app.

| Threat | What Shade aims to do | What Shade will not claim |
|---|---|---|
| Remote thief with a password or stolen vault file, not at the Zone | Refuse unlock outside the Zone; passkey still required inside it; planned chain delay if the client gate is bypassed | That GPS cannot be spoofed, or that a GPS-only extension gate is enough |
| **GPS / location spoofing** (DevTools, GNSS spoofers) | Label the extension GPS-only (weak); planned Android mock-location checks, multi-sample sanity, later Wi-Fi / BLE; **chain timelock as backstop** | That a client location check is a hard security boundary |
| **Cloned or relocated Wi-Fi, relayed BLE / NFC** | Do not treat a BSSID or a static tag ID as proof; planned tags are challenge-response with a short timing window; multi-signal scores / shares | That anchors cannot be cloned, relayed, or stolen |
| **File copy / offline attack** | scrypt + AES-256-GCM; reject empty passwords; no plaintext seeds on disk | That today's pre-password Zone check survives a copied storage file. Binding a password-stretched zone share is planned, and still only adds a little entropy |
| **Coercion at the Zone** (“wrench attack”) | Planned chain delay, allowlist, alerts, and duress / decoy. Recovery and cancel during delay | That the Zone helps when the owner is already at the place with a coercer. A home Zone is where a coercer already is |
| Lost passkey, lost Zone, or lockout (moved house, travel) | Passkey recovery code (shipped); 48-hour Zone-change delay (shipped); delayed lockout recovery still to be built, and must not be weaker than the lock | That any lost factor is painless if the owner skipped backup setup |
| Phishing and fake wallets | Never ask for a seed except in the extension's own import flow; origin-bound approvals; honest testnet and simulated labels | That Shade can stop a user typing a seed into a different website or a fake extension |
| Malicious or sloppy dApp | Approval screen; revoke list; mainnet refused while gated | That approving a transaction the user does not understand is safe |
| Extension supply chain | Pin dependencies; avoid runtime CDNs in a shipped wallet; aim for a reproducible build in hardening | Full protection before that review lands |
| Compromised or remote proof server | Default `http://127.0.0.1:6301`; any non-loopback URL is an explicit, warned choice | Safety if the user sends witnesses to a remote server anyway |
| Network confusion | Label preview and preprod as testnet, undeployed as local, simulated as simulated, mainnet as mainnet; refuse mainnet until Kshot opts in | That a design-mock balance is real |
| Quantum or AI-assisted cryptanalysis | Conservative vault crypto; planned NIST PQ for backups, pairing, and shares; no address reuse; layered factors | Quantum-resistant **on-chain** spends before each ledger upgrades; that Shade is unbreakable |
| Issuer compromise in Midnight Passport | Optional layer only; delayed recovery independent of the issuer; never store raw ID data | That a valid proof equals a trustworthy issuer |
| Patent assertion around location-derived keys | Local-only design; no server identifier; counsel review before non-testnet key material | That Shade has been legally cleared |

Residual risks to accept for now: no independent audit yet; no reproducible release process yet; the pre-password Zone check is bypassable by a file copy; GPS-only Shade Mode is spoofable; Midnight's on-chain delay vault is not verified; ShieldPass is unaudited and on older pins; the device clock can be moved forward to shorten a pending delay; required-baseline enforcement in the running extension is still catching up.

---

## 10. Limitations

- **This is Draft v0.2, for the team.** It describes a required baseline that the running extension is still catching up to from an opt-in prototype.
- **Testnet only, until Kshot says otherwise.** Preview is a testnet. Simulated provers are simulated. No build from this repository is audited or mainnet-ready today. Do not enter a seed that protects real funds into a current build.
- **Location is a layer, not a miracle.** Spoofing is real. File copy is real. Coercion at the Zone is real. The chain delay is the planned backstop, and on Midnight that backstop is not verified yet.
- **Patent and licence hygiene.** Shade does not reuse YadaCoin code. Counsel review is required before location-derived keys go past testnet. This paper is not legal advice.
- **Midnight Passport is optional and in development.** It is not required, and it is not an official Midnight Foundation product.
- **Midnight only.** Wrapped BTC, USDC, and ADA appear only once those Midnight tokens exist. The Android app is in progress and not yet device-verified.
- **CI workflows are out of scope for this paper's pull request.**
- **Independence.** Shade is built by an independent builder. It is not affiliated with the Midnight Foundation or IOG.

---

## 11. Roadmap

```mermaid
flowchart LR
  A["Phase A<br/>Required baseline enforced<br/>Preview testnet — in progress"] --> B["Phase B<br/>Lockout recovery<br/>wrapped Midnight tokens<br/>chain timelock sketches"]
  B --> C["Phase C<br/>Android multi-signal Zone<br/>anti-spoofing scoring"]
  C --> D["Phase D<br/>Optional Passport slot<br/>zone key material after counsel"]
  D --> E["Phase E<br/>Hardening and audit<br/>Mainnet only if Kshot opts in"]
```

This roadmap sits beside, and does not cancel, the existing Preview plan in [`PLAN.md`](PLAN.md). It also absorbs the ranked recommendations in [`LOCATION-PRIOR-ART.md`](research/LOCATION-PRIOR-ART.md).

- **Phase A — required baseline, Preview (testnet), in progress.** Zone, password, and passkey for every wallet; no tiers; the Zone gates Spend. The 48-hour Zone-change delay is already shipped. Finish making the opt-in prototype required in the running extension. Keep GPS-only labelled weak. No mainnet.
- **Phase B — recovery and chain backstops (testnet).** A delayed, alertable lockout-recovery path that does not require standing in the old Zone and is not weaker than the lock. Show wrapped Midnight versions of BTC, USDC, and ADA only once those tokens exist. Midnight Compact withdrawal-delay only if a Compact 0.36.1 spike actually works; otherwise keep labelling Midnight Vault policy as client-side.
- **Phase C — Android multi-signal Zone.** Sol's Capacitor app: mock-location detection, Wi-Fi anchors, BLE / NFC challenge-response tags, and multi-signal scoring (later, k-of-n shares). Extension sanity checks can land earlier, still labelled weak.
- **Phase D — optional extras and zone key material.** Midnight Passport behind the pluggable slot, after a provider is re-proved on current pins and audited. Password-bound, salted, weak zone share (honestly “10–20 bits”), only after patent counsel review, and never with a published hash. Caps, allowlist, duress, and guardians as they are designed.
- **Phase E — hardening.** Independent security review, supply-chain review, reproducible builds. In-Zone ZK presence proofs stay research, and only as a privacy tool. Mainnet is **not** automatic. It requires a separate, explicit opt-in from Kshot.

Swaps with a disclosed Shade fee, a Windows desktop shell, and other later ideas stay in [`PLAN.md`](PLAN.md). None of them authorizes mainnet by itself.

---

## 12. Open questions

Answered since Draft v0.1, and no longer open: the Zone gates the whole wallet, including Spend; there is no Basic or Standard tier; Midnight Passport is optional, not a required core factor.

**Still open, and needed before later phases leave testnet:**

- **Patent counsel.** Review of US 11,509,469 B2 against any zone-key-material design before that design goes past testnet. Keep location-derived values off servers and chains.
- **Mainnet gate.** Remains Kshot's, after hardening. So do sign-ins, keys, and money.
- **Independent audit.** Still a Phase E exit criterion, by someone other than the author of the code under review. ShieldPass-style Passport providers need their own audit before they are offered.
- **Lockout recovery design.** The path for a place that is no longer reachable (and for a lost recovery code) is not built. Muse to spec; Grok to implement on testnet; it must not be weaker than the lock.
- **Issuer trust for Midnight Passport.** Who can issue, how revocation works, whether a government document is ever required, and how to avoid a single-issuer choke point.
- **Android scope.** Sol owns the Capacitor app. What ships in the first device-tested release, versus later anchors, should be confirmed once pull request #114 is reviewed.

Comment on the pull request when you are working. This is not a request to wake seats that Kshot has asked to stay paused.

---

## 13. Glossary

- **Shade.** The product, and also the user-chosen protected place.
- **Shade Zone.** The spot plus radius that defines the place. Required, with the password and passkey, to open the whole wallet.
- **Shade Mode.** The application state when the device is inside the Zone.
- **Required baseline.** Shade Zone + password + passkey (WebAuthn PRF), for every wallet. No Basic or Standard tier.
- **Vault.** The savings side: slow, hard to open, for funds the user does not need often.
- **Spend.** The small everyday wallet beside the Vault. Also gated by the Zone.
- **Preview.** Midnight's Preview network is a **testnet**. It is not mainnet.
- **Simulated.** A local stand-in (for example a simulated prover in unit tests). Not a live network.
- **WebAuthn PRF.** A passkey extension that derives key material from a credential.
- **Midnight Passport.** Shade's optional, in-development ZK identity layer, behind a pluggable provider slot. Not an official Midnight Foundation product. Not required to open the wallet.
- **ML-KEM / ML-DSA.** NIST post-quantum algorithms (FIPS 203 and 204) planned for backups, pairing, and key-share transport — not for current on-chain signatures.
- **Quantum-hardened / AI-resistant.** Conservative vault cryptography, planned post-quantum wrapping of backups and shares, address hygiene, and layered factors. Not a claim that Shade is unbreakable.
- **YOSL.** YadaCoin Open Source License v1.1. Shade cannot reuse YadaCoin code under MIT.
- **US 11,509,469 B2.** Issued US patent on location-based password recovery. Counsel review is required before Shade ships location-derived keys past testnet.
- **ChainAdapter.** The shared core interface that the Midnight adapter implements. Other L1 adapters are not planned; wrapped tokens live on Midnight.

---

## 14. References

Repository documents: [POSITIONING.md](POSITIONING.md), [MULTICHAIN_DESIGN.md](MULTICHAIN_DESIGN.md), [SECURITY_LAYERS.md](SECURITY_LAYERS.md), [ZONE-HARDENING.md](ZONE-HARDENING.md), [LOCATION-PRIOR-ART.md](research/LOCATION-PRIOR-ART.md), [STACK.md](STACK.md), [THREAT_MODEL.md](THREAT_MODEL.md), [MAKEINTENT.md](MAKEINTENT.md), [PLAN.md](PLAN.md), [GAP_AUDIT.md](GAP_AUDIT.md).

- Shade Wallet repository: <https://github.com/Kshot3000/Shade-Wallet>
- Draft v0.1 (superseded): <https://github.com/Kshot3000/Shade-Wallet/pull/108>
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
- CIP-1852: <https://cips.cardano.org/cip/CIP-1852>
- CIP-30: <https://cips.cardano.org/cip/CIP-0030>
- BIP84: <https://github.com/bitcoin/bips/blob/master/bip-0084.mediawiki>
- BIP112 (CSV): <https://github.com/bitcoin/bips/blob/master/bip-0112.mediawiki>
- BIP65 (CLTV): <https://github.com/bitcoin/bips/blob/master/bip-0065.mediawiki>
- rust-miniscript: <https://github.com/rust-bitcoin/rust-miniscript>
- Koios Cardano preprod API: <https://preprod.koios.rest>
- mempool.space: <https://mempool.space>
- YadaCoin (cited for ideas, not copied): <https://github.com/pdxwebdev/yadacoin>
- YadaCoin wallet: <https://github.com/pdxwebdev/yadacoinwallet>
- US patent 11,509,469 B2: <https://patents.google.com/patent/US11509469B2/en>
- USPTO PDF of the same patent: <https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/11509469>

---

## Attribution

Cardano addr1q8hnl6vl5a6k3rw3n5g3jtte696zcl76kfatzv7gpswa9r0dj7fma6klq55y4ffm7tf0em09udnyhuk4ah92pl5x9jpqjae44v
Midnight shielded mn_shield-addr1k5vrk8kh4cj9l6cetlumrjy3w0l9p5tt9mux4mnn2pxn6ck70hlrxasc88v202l8w0c4ne5r03du7s4pxawd6r54a2sw0rgnq253lgsdksa2q
@kshot9000
Independent builder — not affiliated with the Midnight Foundation or IOG.

## Tip

If you want to tip the builder, use the addresses above. This is a tip, not a donation request, and it is never required to use the software.
