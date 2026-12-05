# Location-security prior art for Shade (YadaCoin and others)

Status: research, read 2026-12-05 (America/Chicago). Docs only: no code, no
dependency, no claim about what Shade ships. Companion to
[`SECURITY_LAYERS.md`](../SECURITY_LAYERS.md),
[`ZONE-HARDENING.md`](../ZONE-HARDENING.md) and the white paper
(`docs/WHITEPAPER.md` on `grok/shade-whitepaper`, PR #108).

Shade pitch: **A crypto vault tied to a location you choose.** The user-picked
Shade Zone (spot + radius) gates unlock; password, passkey PRF 2FA, a future ZK
ID (Midnight Passport, in development) and user-chosen security levels sit
behind it; weakening a layer waits 48 hours.

**How to read the evidence tags.**

- **[read]**: I read this file or page in this run. The URL or the file path +
  commit SHA is given.
- **[calc]**: my own arithmetic from numbers in the code. Assumptions stated.
- **[analysis]**: my reasoning from what I read. Not tested against a live
  node, not confirmed by the authors.
- **[vendor claim]**: a project's own marketing or docs, not independently
  checked.
- **[uncertain]**: could not confirm. Do not rely on it.

This is engineering research, **not legal advice**. The patent and licence
sections below say what the texts say; Shade needs a patent attorney before it
ships a location-derived key.

---

## 0. Summary

**What YadaCoin does, in plain English.** YadaCoin does **not** lock a wallet to
where your phone is right now. It offers *location-based recovery from
remembered places*. You tap three map cells on a grid (each about 11 m on a
side). The wallet turns the three cells into a secret number, encrypts a wallet
mnemonic with a key from that number, and (on the chain side) publishes only a
hash of a commitment to the number. To recover, you tap the same three cells
again. The wallet re-derives the number and decrypts; the chain accepts a new
key log only if the user proves, with a Schnorr zero-knowledge proof, that they
know the number behind the published hash. Your coordinates never go on-chain.
It is "something you remember", not "somewhere you are".

**Top 5 lessons for Shade.**

1. **Where you *are* and where you *remember* are different primitives.**
   YadaCoin is the second (a low-entropy memorised secret); Shade's Zone is the
   first (a presence check). Presence checks are only as strong as the sensor,
   and GPS, Wi-Fi positioning and browser location have been spoofed for
   about 15 years ([Humphreys 2008], [Tippenhauer 2009], [Tippenhauer 2011]).
   Never let the Zone be the only thing standing between a thief and funds.
2. **A location-derived key is a *low-entropy* secret, and its public
   verifier is an offline guessing oracle.** YadaCoin publishes
   `SHA-256(commitment)` on-chain and uses plain HKDF with no stretching. Anyone
   who can guess three cells can test them offline for free. Meaningful places
   (home, work, a parent's house) are guessable from public data. Shade must
   bind any zone-derived share to the password-hardened key (scrypt) and must
   never publish a hash of it anywhere.
3. **Delay beats deny.** The most shippable real-world pattern we found
   (Bron "GeoLock") does not hard-block outside trusted places; it *delays*
   transfers and *restricts account changes*. That matches Shade's 48 h delay
   and the planned chain timelock, and it solves lockout (moved house,
   travelling, GPS off) far better than a hard gate does.
4. **Plan recovery and coercion before key material.** Location-gated vaults
   fail in two human ways: the owner cannot get to the place, or an attacker
   makes the owner go there. A home-address Zone is exactly where a coercer
   already is. Recovery must exist, must not be weaker than the lock, and must
   be delayed and alertable.
5. **IP and licence hygiene matter here more than usual.** YadaCoin's code is
   under a personal/research-only licence (not MIT), **and** its location-key
   method is the subject of an issued US patent (US 11,509,469 B2). Learn the
   ideas; copy nothing; keep Shade's design local-only (no server-held
   location-derived identifier); get counsel before shipping a location-derived
   KDF.

**Ranked recommendations (detail in section 5).**

| # | Recommendation | Backlog item |
|---|---|---|
| 1 | Chain timelock + delayed allowlist stay the security boundary; outside-Zone = *delay* tier, not only hard deny | On-chain timelock vaults |
| 2 | Design and test lockout recovery first (delayed, alertable, not weaker than the lock) | Recovery |
| 3 | Zone key material only as a password-bound, salted, *weak* share; say "10-20 bits", never "secret" | Zone key material |
| 4 | Anti-spoofing as a scored, tiered signal set; label the extension "GPS-only (weak)"; mobile adds mock flags, GNSS hints, Wi-Fi/BLE | Anti-spoofing signals |
| 5 | Multi-signal zone (k-of-n of GPS cell, Wi-Fi set, BLE/NFC tag) as *key shares*, with challenge-response tags | Multi-signal zones |
| 6 | ZK location proofs: research only, after Midnight Passport; value is privacy, not authenticity | ZK location proofs |
| 7 | Patent counsel check; no server-side location identifier; no YOSL code | Legal hygiene |

---

## 1. YadaCoin

### 1.1 What was read

| Item | Where | Pinned to |
|---|---|---|
| Node (consensus side) | <https://github.com/pdxwebdev/yadacoin> | `bb39b3b868ecf69a2892c1b36fa49b23d6c7c580` (2026-12-03) |
| Wallet plugin (UI side) | <https://github.com/pdxwebdev/yadacoinwallet> | `aa68634f66cfecb634f73ed299f6b017e2648334` (2026-10-18) |

Files **[read]**: `yadacoin/core/locationrecovery.py` (126 lines),
`yadacoin/core/recoveryannouncement.py`, the recovery sections of
`yadacoin/core/keyeventlog.py` (`verify_recovery_inception`,
`find_active_recovery_witness_hash`, `find_recovery_successor`), the
`KEL_RECOVERY_FORK = 596000` constant in `yadacoin/core/chain.py`,
`tests/unittests/core/test_locationrecovery.py`;
`ui/src/composables/useLocationRecovery.js` (the wallet-side logic),
`ui/src/views/LocationRecoverySetupView.vue`, `LocationRecoveryView.vue`,
`ui/src/components/Map.vue` and `handlers.py` (the hint server).

Public pages **[read]**: the YEL whitepaper
(<https://yadacoin.io/yadacoinstatic/YEL-Whitepaper/YEL-Whitepaper.html>), the
`did:yadacoin` draft
(<https://pdxwebdev.github.io/yadacoin-agent-auth-spec/did-yadacoin-method-spec.html>),
the wallet marketing page (<https://yadacoin.io/hardware-wallet>) and a Jan 2024
announcement
(<https://www.reddit.com/r/yadacoin/comments/194b4a1/breakthrough_in_center_identitys_wallet/>).
I found no dedicated location-recovery whitepaper; the code is the spec.

### 1.2 How it works, step by step

**Key terms.**

- **KEL (Key Event Log).** YadaCoin transactions carry the hash of the *next*
  key (`prerotated_key_hash`) and the one after (`twice_prerotated_key_hash`).
  This is pre-rotation, in the same family as KERI. The signing key for a log
  is derived from a seed plus a "key derivation parameter" such as a PIN or
  password (YEL whitepaper). A key is burned once its address appears.
- **Witness.** A 32-byte value derived from the three locations.
- **Commitment `C = x·G`.** The witness read as a secp256k1 scalar `x`,
  multiplied by the curve generator.
- **witnessHash `H = SHA-256(C)`.** What goes on-chain in advance.

**Setup (wallet, `useLocationRecovery.js`).**

1. The user taps **3** cells on a map (`LOCATION_COUNT = 3`). The map shows a
   grid at **4 decimal places**: `Map.vue` draws squares of
   `1/10^4` degrees. That is 11.1 m north-south, and 5.6-11.1 m east-west
   depending on latitude **[calc]**. Each pick also gets a free-text *hint*
   (max 80 chars) such as "where I was born".
2. Each coordinate is rounded to 4 decimals and the three are joined as
   `lat,lng|lat,lng|lat,lng`. Order matters.
3. `w = HKDF-SHA256(ikm = that string, salt = "yadacoin-location-zkp-v1",
   info = "zkp-witness")`. The salt is a **fixed public constant**, the same for
   every user. There is no password, no per-user salt and no slow KDF.
4. Two outputs from `w`: the scalar `x` (for the proof) and, by a second HKDF
   with a different info string, an AES-256-GCM key. The mnemonic is encrypted
   with that key and stored in the browser's IndexedDB.
5. A Schnorr proof of knowledge of `x` is built (below). `witnessHash = H` is
   computed.
6. A random **recovery code** is generated: 8 characters from a 32-letter
   alphabet, shown once. The hints are posted to the wallet server under that
   code.

**Announce (on-chain, before you need it).** A KEL rotation signed by your
current key carries `{"recovery": H}`. The newer extended form is
`{"recovery": {"witness_hash", "lookup_id", "hints_iv", "hints_ct"}}`:
`lookup_id` is a SHA-256 of the normalised recovery code and `hints_ct` is the
hint labels encrypted (AES-GCM) so that "the chain itself stores no plaintext"
(comment in `recoveryannouncement.py`). Only the **latest** announcement counts.

**Recover (on a new device).** The user enters the recovery code to fetch hints,
then re-taps the same three cells. The wallet recomputes `x` and `C`, checks `C`
against the stored commitment, verifies its own proof, and decrypts the
mnemonic. To take over the *on-chain identity*, it broadcasts a new KEL
**inception** whose `prev_public_key_hash` points at the lost log's tip and
whose relationship holds `{"recovers": {commitment, R, s}}`.

**The Schnorr proof (no trusted setup).** `R = r·G` for random `r`;
`e = SHA-256(R ‖ C ‖ prev_key_hash_or_32_zero_bytes) mod N`;
`s = r − e·x mod N`. A verifier checks `s·G + e·C == R`. The same maths runs in
JS (`@noble/secp256k1`) and in the node (`coincurve`/libsecp256k1).
`prev_key_hash` is the previous log tip's address, hashed as UTF-8 text.

**Node validation (`verify_recovery_inception` in `keyeventlog.py`).** Must hold:
(1) activated after block height 596000; (2) `prev_public_key_hash` equals the
tip of a known KEL (on-chain, or in the mempool for mempool submissions);
(3) that KEL has a recovery announcement; (4) `SHA-256(commitment) ==` the
announced witnessHash; (5) the Schnorr proof verifies with that tip bound in; (6)
the old KEL has no *other* recovery successor, **except** a second recovery is
allowed when it reuses the same commitment (the old KEL is otherwise "sealed").

### 1.3 What is on-chain, and what is not

| On-chain (public) | Never on-chain |
|---|---|
| `SHA-256(C)` (witnessHash) | The coordinates, the witness `x` |
| Later, at recovery: `C`, `R`, `s` (the proof) | The mnemonic (stored locally; "a backup carrier might" hold it) |
| `lookup_id = SHA-256(recovery code)` (extended form) | The recovery code |
| `hints_ct`: hint labels encrypted under the recovery code (extended form) | Plaintext hints (in the *node* design) |

The wallet plugin in the pinned snapshot still uses a **server** for hints:
`handlers.py` keeps them as plaintext labels in an in-memory dict keyed by the
8-character code (comments say to move to MongoDB). The node comments say the
on-chain `hints_ct` "removes the previous server-side collection". I did not find
the client code that builds `hints_ct` in the plugin snapshot **[uncertain]**.

### 1.4 Stated threat model vs what the code gives

Stated: "Lose your seed phrase? Recover your wallet from places you remember";
"Your memories become your backup" (<https://yadacoin.io/hardware-wallet>,
marketing, [vendor claim]). Implicit goals from the code: no coordinates leave
the device; a recovery proof for one log cannot be replayed on another log
(`prev_key_hash` is in the challenge, tested in
`test_locationrecovery.py`); recovery is single-use per log.

There is **no stated threat model** for guessing attacks, coercion, or
location spoofing, because the scheme is not about live presence.

A note on internal consistency **[uncertain]**: the pinned wallet code encrypts a
mnemonic and keeps it in local IndexedDB ("No location recovery found on this
device" is the error if it is missing), while `handlers.py` and the 2024 post
describe a mnemonic *derived deterministically* from locations ("algorithm
version 2"). Both ideas appear. The server stubs also disagree (`8` hints vs
`3` locations). Treat the wallet plugin as evolving.

### 1.5 Strengths (what to learn from)

- **Honest separation of roles.** Location is used for *recovery*, with the
  node enforcing a separate, signed key-event discipline. Location is never the
  only thing between a thief and the funds in normal spending.
- **Discretised input.** Taps on a fixed grid avoid GPS jitter: the same cell
  gives the same bytes every time. This is the key reason a location-derived
  key can work at all (see fuzzy-extractor note, section 4).
- **Domain separation.** Proof scalar and encryption key come from different
  HKDF info labels, so publishing `C` does not hand over the AES key.
- **Binding to context.** Putting the previous log tip into the Fiat-Shamir
  challenge stops cross-log replay.
- **Nothing sensitive on-chain** beyond a hash of a commitment and, later, an
  opened commitment.
- **Pre-rotation** (commit to the next key before using the current one) is a
  solid, well-studied recovery pattern.
- **Small, testable verifier** (126 lines) with unit tests.

### 1.6 Weaknesses and open questions

Everything in this list is **[analysis]** unless it says [read] or [calc].

1. **The public hash is an offline guessing oracle.** `H = SHA-256(C)` is
   public, and the derivation is `HKDF → scalar → C → SHA-256`: a few
   microseconds per guess on a CPU, no secret, no per-user salt, no
   memory-hard step ([read], salt is the constant `yadacoin-location-zkp-v1`).
   An attacker needs only to enumerate candidate cells. That makes the *whole*
   security the entropy of three cells.
2. **Entropy of "meaningful places" is small.** A 4-decimal cell is about
   88 m² at 45° latitude [calc]. Uniform guessing over all land would be about
   2^40 cells per place, so three independent uniform places look huge (2^120).
   But the UI tells users to pick *meaningful* places. If an attacker knows the
   city (50 km radius) that is about 2^26 cells per place [calc]; knowing the
   street or a 1 km neighbourhood is about 2^15 [calc]. Home and workplace
   addresses are available from data brokers and social media, and geocoding
   gives a cell within a few of the right one. The honest strength depends on
   whether the user picks guessable places, which most will. The hint labels
   (server-held, or on-chain encrypted under a 40-bit code) shrink the search
   further.
3. **40-bit recovery code, and its hash is on-chain.** 8 chars × 5 bits = 40
   bits [calc]. `lookup_id = SHA-256(normalised code)` is public in the extended
   form, so the code is brute-forceable offline (2^40 SHA-256 is minutes to
   hours on a GPU farm [calc, assuming ~10^10 hashes/s]), after which `hints_ct`
   decrypts. The leak is only the hint labels, but those are exactly the
   "where I was born" clues that collapse item 2.
4. **Boundary problem.** A fixed grid is brittle: a pick one cell off yields a
   completely different key. This works for deliberate map taps; it does **not**
   work for raw GPS (accuracy 5-50 m, drifting).
5. **The proof does not bind the *new* key (my reading of the code).** The
   challenge hashes `R ‖ C ‖ prev_key_hash` only. The new inception's public key
   is not in it. The proof is published when the recovery is broadcast. Two
   consequences, both worth asking the maintainers about **[uncertain; not
   tested on a node]**: (a) a mempool observer could copy the `recovers`
   relationship into their own inception and race the owner; (b) because a second
   recovery is allowed when it reuses the same commitment (the exception in
   `verify_recovery_inception`), a public, already-opened proof may be reusable
   for a competing successor of the same old log. How consensus then picks a
   winner I did not trace.
6. **It is recovery, not presence.** No sensor is consulted. An attacker who
   learns the three cells recovers from anywhere on Earth. No GPS spoofing is
   needed.
7. **No coercion story.** No duress option, no delay, no alert to the old
   key's owner beyond the single-use rule.
8. **Classical ECC.** Schnorr over secp256k1 is Shor-breakable like the chain's
   own signatures. The "post-quantum readiness" plugin in the same org is an
   inventory tool, not a PQ scheme (already recorded in `SECURITY_LAYERS.md`).
9. **Recovery depends on a stored ciphertext or on exact re-derivation.** If the
   mnemonic ciphertext only lives in one browser's IndexedDB, losing the browser
   loses the backup; if it is derived deterministically, there is no ciphertext
   but the whole thing leans on item 1-2.
10. **Server hints in the pinned wallet code** are plaintext, unauthenticated,
    in-memory, looked up by a 40-bit code. Not a design to copy.

### 1.7 Licence and patent: can Shade reuse ideas or code?

**Code licence [read].** `LICENSE` in the node repo is the **YadaCoin Open Source
License (YOSL) v1.1** (Feb 2025). In short: personal or research use only; **no
commercial use** without a paid licence; **no use "in whole or in part" to
create or operate another cryptocurrency, token, blockchain or ledger, or any
competing product or service related to cryptocurrency or blockchain**; no
branding; no relicensing; public modifications must stay under the same terms.
GitHub reports the licence as "other / NOASSERTION". The wallet plugin repo
(`yadacoinwallet`) had **no LICENSE file** in the pinned snapshot, which means
all rights reserved by default **[read: directory listing]**.

**Answer: Shade cannot reuse YadaCoin code under MIT.** MIT would be a
relicensing the YOSL forbids, and Shade is a crypto-related product. Reading the
code to learn the technique is fine; copying lines, structure or the
`yadacoin-location-zkp-v1` constants is not. Any Shade version must be written
from the *idea*, in a clean room, and say so (the white paper already says
"does not copy YadaCoin code").

**Patent [read].** Matthew Vogel / Reynold Vogel, Inc. hold **US 11,509,469 B2**,
"Methods and systems for password recovery based on user location", filed
2021-02-26 (priority 2020-02-28), granted 2022-11-22. Google Patents lists a
legal status of Active, adjusted expiry 2041-06-20, CPC H04L9/0872 ("key
derivation using geo-location information"). Sources:
<https://patents.google.com/patent/US11509469B2/en> and the USPTO PDF
<https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/11509469>.
The inventor's LinkedIn profile lists it as issued. The yadacoin.io page calls the
wider wallet security "patent-pending/granted"; I did not tie those other
claims to specific patent numbers **[uncertain]**.

Independent claim 1, summarised: obtain location info from a first device;
build "header data" from part of the location **and a username**; hash it to an
encryption key, hash that again to a **relationship identifier**; **send the
identifier to a server for storage**; later obtain location from a second device,
derive a second key and identifier the same way, **retrieve the first
identifier from the server and compare**. Claim 12 is the system version (server
+ device + computing device). Dependent claims add repeated hashing to a
difficulty target, an obfuscation hash, "geographic coordinates", and SHA-256.

**What this means for Shade [analysis, not legal advice].** Shade's current and
planned design differs on the elements claim 1 spells out: no username, no
server, no stored relationship identifier, and the location data would be used
as one key share rather than a server-matched identifier. Claims are read
element by element, and a differing design is the usual route around a claim,
but I am not qualified to say Shade is clear. A **location-derived key** is the
very thing the patent's class describes, so: (a) keep every location-derived
value local; never publish a hash of it to any server, on-chain script or
relay; (b) do not add a username-plus-location "recovery identifier"; (c) have a
patent attorney review the zone-key-material design before it ships to
non-testnet users; (d) MIT grants copyright rights, not a patent licence, so
Shade's own licence does not help downstream users here.

**A second patent-claimed product** we found: Freemindtronic's SeedNFC says its
geozone-plus-password "segmented key" system is internationally patented
(section 2.3). Same advice.

---

## 2. Other projects and papers

Only things I opened and read are listed. Status words are what the sources
said on the read date.

### 2.1 Proof-of-location networks (proving location *to someone else*)

| Project | What it is | Mechanism | Status / lessons | Source |
|---|---|---|---|---|
| **FOAM** (Proof of Location) | Ethereum-based location layer | Crypto-Spatial Coordinates (geohash + contract address, ~1 m cell); radio **Zones** of at least 4 synchronised **anchors** using time-of-flight; Tendermint log; verifiers check fraud | Whitepaper-level. Needs dedicated stationary radio hardware. I did not confirm current operating status **[uncertain]**. Lesson: strong presence needs physical infrastructure. | <https://foam.space/publicAssets/FOAM_Whitepaper.pdf>, <https://blog.foam.space/the-anatomy-of-a-zone-e8abc4ceca85> |
| **XYO** | Location oracle network | **Bound Witness**: two devices co-sign that they met; chains of such records form an "origin chain"; diviners score them | Active docs site. Proof is relative proximity plus scoring, not absolute spoof-proof GPS. Lesson: co-signed proximity from independent parties is the strongest soft signal short of hardware. | <https://xyo.network/white-paper-2018.pdf>, <https://docs.xyo.network/xyo-layer-one/xyo-layer-one-features/bound-witness> |
| **Helium Proof-of-Coverage** | Wireless coverage network | Radio challenges witnessed by neighbours; RSSI/SNR/GPS/assert-location | Documented, repeated **location cheating**: hotspots asserting false locations, forged RSSI, colluding witnesses, a verification bug that skipped RF checks. Helium's own proposals say GPS, RSSI and assert location "can be easily modified or spoofed". Lesson: self-reported location plus an incentive gets gamed; cross-checks must use an independent physical channel. | <https://doi.org/10.1145/3487552.3487846>, <https://github.com/helium/HIP/blob/main/0014-poc-ripple-method.md>, <https://github.com/helium/HIP/blob/main/0037-omni-protocol-poc.md>, <https://blog.helium.com/upcoming-proof-of-coverage-bug-fix-4916e819b1aa> |
| **Platin** | Proof-of-location blockchain | Signal harvesting, ZK location proofs (claimed) | **Shut down 2019-11-01**. Lesson: the market for location proofs was thin. | <https://medium.com/@platin_io/a-letter-to-the-platin-community-9cb603b3d0e> |

### 2.2 Zero-knowledge location proofs

| Project | Mechanism | What it does NOT prove | Licence / status | Source |
|---|---|---|---|---|
| **zkLocus** (Mina / o1js) | Prove a point is inside a polygon; AND/OR composition; optional "authenticated" geolocation via an integration oracle | That the input point is where the device really is (relies on an oracle for authenticity) | Contracts folder LICENSE is Apache-2.0 **[read]**; repo last pushed 2024-06-06, 45 stars; early-stage | <https://github.com/iluxonchik/zkLocus>, <https://zklocus.dev/> |
| **ZKLP** (TUM/UCL, arXiv 2404.14983) | Prove membership in a region with IEEE-754-compliant floating-point SNARK circuits; peer-to-peer proximity test in 0.26 s to prove | Authenticity of the GPS fix: the paper's introduction treats spoofing as a separate problem | Academic | <https://arxiv.org/abs/2404.14983> |
| **zk-PoL** (Tongji, arXiv 2406.18389) | User gets a **signed location certificate** from a nearby access point, then proves in ZK that it holds a valid one without revealing coordinates | Anything beyond what the AP certified | Academic | <https://arxiv.org/abs/2406.18389> |
| **zkmap** (ETHGlobal Istanbul winner) | Noir circuits: verify a trusted-hardware signature over a GPS fix, then a polygon-membership proof; recursive | Anything if the "trusted hardware" is fooled. States the assumption outright | Hackathon project | <https://ethglobal.com/showcase/zkmap-n2z06> |
| **Astral Location Protocol** | Signed location records on EAS; compute service attests "A contains B" | "User was actually at location B". Its own security page says GPS is spoofable, replay is the resolver's job, and it is a research preview | Preview; audit pending | <https://docs.astral.global/trust-model/security> |

**Pattern across all of them:** ZK proves a statement *about an input*; it does
not authenticate the input. Authenticity always comes from something else
(a signing AP, trusted hardware, an oracle, an authenticated GNSS signal). So
a ZK "I am in my Shade" proof protects the zone from being *revealed*, not from
being *faked* (the `SECURITY_LAYERS.md` text already says this).

### 2.3 Wallets and custody with location policies

| Product | What location does | Notes | Source |
|---|---|---|---|
| **Bron Wallet** "GeoLock" | Outside trusted locations it **delays transfers** and **restricts changes** (adding a passkey, trusting a new device). Needs location access. | MPC wallet; a review also notes 30-day waits on some recovery routes. Best match to Shade's delay model. | <https://cryptoslate.com/crypto-wallets/bron-wallet-review/> (reviewer site, secondary) |
| **Monero One (iPhone)** "Trusted Locations" | Warn-only or **Block Sync** outside chosen places; list stored on the phone | Privacy-flavoured sync control, not a spend lock. Vendor docs. | <https://monero.one/blog/how-to-store-monero-safely> |
| **SeedNFC HSM** (Freemindtronic) | Adds a **geozone** and/or password as "trust criteria" that are "encapsulated in the encryption as two distinct segmented keys" | **[vendor claim]**: says it is internationally patented and licenses the technology. Offline NFC device; I did not find an independent review or technical spec of how the geozone becomes key bytes. | <https://freemindtronic.com/seednfc-hsm-cold-wallet/> |
| **BitGo** | **IP** allowlist and unfamiliar-IP safeguards; time-of-day policies; liveness check as an action | IP address, not GPS; policy is enforced server-side by the custodian co-signing. | <https://bitgo.com/resources/blog/new-bitgo-security-controls-preparing-your-organization-for-holidays-and-beyond/> |
| Fireblocks, Anchorage | Destination allowlists, quorum, time windows | Search results for these policy pages showed allowlists, quorums and time windows but no geographic geofencing; I did not read the pages in full **[uncertain]**. | <https://www.fireblocks.com/platforms/governance-and-policies>, <https://docs.anchorage.com/knowledge-base/platform/users/policies> |

I did not find documentation of location policies for Casa or Unchained
**[uncertain: absence of evidence, not proof]**, and I found no consumer
self-custody wallet whose spend key is *cryptographically* derived from a live
location fix and independently reviewed.

### 2.4 Academic foundations

| Work | Idea | Why it matters for Shade | Source |
|---|---|---|---|
| Denning & MacDoran, *Location-Based Authentication: Grounding Cyberspace for Better Security*, Computer Fraud & Security, Feb 1996 | A GPS-derived "location signature" as a fourth authentication factor next to know/have/are | Original statement of Shade's idea. It claimed signatures were "virtually impossible to forge" using a purpose-built receiver; that assumption was later broken for civilian GPS. | <https://faculty.nps.edu/dedennin/publications/Grounding.pdf> |
| Scott & Denning, *Geo-Encryption: Using GPS to Enhance Data Security*, GPS World, Apr 2003 | Ciphertext decryptable only at authorised position/time/velocity; a "GeoLock" derived from position/velocity/time is XORed with the session key (per the paper's abstract as summarised by search); needs a spoof-resistant receiver | The ancestor of "location as key material". Depends on an anti-spoofing receiver Shade does not have. | <https://hdl.handle.net/10945/37168> |
| Dodis, Ostrovsky, Reyzin, Smith, *Fuzzy Extractors*, Eurocrypt 2004 / SIAM J. Comput. | Turn noisy, non-uniform input into a stable uniform key plus public helper data | The principled answer to GPS jitter, but it tolerates small *Hamming/edit* distance on a high-entropy source; a coarse place has low entropy, so it would not make a strong key | <https://eprint.iacr.org/2003/235> |
| Brands & Chaum, *Distance-Bounding Protocols*, Eurocrypt 1993 | Rapid challenge/response bounds how far away a prover can be | The standard answer to relay attacks on a BLE/NFC tag factor | <https://dl.acm.org/doi/10.5555/188307.188361> |

### 2.5 Platform signals (what the OS and browser can and cannot tell you)

| Signal | What it does | Limits | Source |
|---|---|---|---|
| Android `Location.isMock()` | Flags locations from the mock-location provider API | Apps "should generally reject mock locations only when it is essential"; other tampering (root, hooks, lower-level injection) can still lie. Android only | <https://developer.android.com/reference/android/location/Location#isMock()> |
| iOS 15+ `CLLocationSourceInformation` | `isSimulatedBySoftware`, `isProducedByAccessory` | Report whether a fix was software-simulated or from an accessory. My reading: a jailbroken device cannot be trusted to report honestly **[analysis]** | <https://developer.apple.com/documentation/corelocation/cllocationsourceinformation> |
| Play Integrity API | Server-verified device/app integrity verdict; `requestHash` and timestamp bind a token to a request | A device/app attestation, **not** a GPS-spoofing detector; it needs a verifying **server** (Shade is local-only) | <https://developer.android.com/google/play/integrity/verdicts> |
| Chrome DevTools Sensors panel | Lets anyone override `navigator.geolocation` with any coordinates | This is the Shade extension's actual exposure: a built-in, supported browser feature fakes the browser fix | <https://developer.chrome.com/docs/devtools/sensors> |
| Android Wi-Fi scan APIs | BSSID list for fingerprinting | Needs fine-location permission and location services on; foreground apps can scan about 4 times per 2 minutes, background about once per 30 minutes (Android 9+). Not available to a browser extension | <https://developer.android.com/develop/connectivity/wifi/wifi-scan> |
| Galileo OSNMA on Android | Authenticated satellite navigation messages exposed via `GnssNavigationMessage`; research shows ~30-40% of pages authenticated with 4-5 s latency and spoof detection | Galileo only; needs an app-level implementation; research stage. The 30-40% / 4-5 s figures are from the paper's abstract as summarised by search, not the full text **[uncertain]** | <https://developer.android.com/reference/android/location/GnssNavigationMessage>, <https://doi.org/10.33012/2026.20753> |

### 2.6 Spoofing literature

- Humphreys et al., *Assessing the Spoofing Threat: Development of a Portable
  GPS Civilian Spoofer*, ION GNSS 2008 (<https://www.ion.org/publications/abstract.cfm?articleID=8132>):
  a portable civilian-GPS spoofer, and defences.
- Tippenhauer, Pöpper, Rasmussen, Čapkun, *On the Requirements for Successful
  GPS Spoofing Attacks*, ACM CCS 2011 (<https://dl.acm.org/doi/10.1145/2046707.2046719>):
  (per the paper's abstract page) covert lock takeover needs about +2 dB over the real signal, timing offset
  under about 75-80 ns, and an initial location offset up to about 500 m.
  Meaning: a spoofer near the target is cheap and quiet; you cannot "see" it
  from a single fix.
- Tippenhauer et al., *Attacks on Public WLAN-based Positioning Systems*,
  MobiSys 2009 (<https://dl.acm.org/doi/abs/10.1145/1555816.1555820>): Skyhook
  Wi-Fi positioning spoofed with rogue APs and by poisoning the AP database,
  moving an iPhone/iPod to a remote location. Meaning: "OS location" built on
  Wi-Fi databases is also spoofable.

---

## 3. Attack catalogue: what prior art teaches

| Attack | Seen in prior art | Shade today | Mitigation direction |
|---|---|---|---|
| **GPS / Wi-Fi spoofing** | Humphreys 2008; Tippenhauer 2009/2011; Helium PoC | Browser location only; DevTools override is trivial | Treat as a *soft* gate; tiered signals; chain delay as boundary |
| **Replay of a location proof** | Astral docs (resolver must check freshness and single use); YadaCoin binds proof to log tip | No remote proofs yet | Nonces, freshness window, single-use, bind to the unlock session |
| **Relay / "mafia fraud" on a tag** | Brands-Chaum 1993; Platin/XYO-style co-signing | No tag yet | Challenge-response tag + short timing window; never a static beacon ID |
| **File copy / offline attack** | YadaCoin hash oracle; Shade's own wrapper key sits beside the ciphertext (`ZONE-HARDENING.md`) | Password scrypt + AES-GCM only; Zone is app-enforced | Make the zone a password-bound share; never publish hashes of it |
| **OSINT guessing of "meaningful places"** | YadaCoin (hints; 4-decimal cells) | Zone is the owner's chosen place, often home | Do not call it a secret; pair with strong secrets |
| **Coercion ("wrench attack")** | Not addressed in any project read; Bron delays instead | Zone at home puts owner where the coercer is | Chain delay + allowlist + alerts; duress/decoy; document it |
| **Lockout** | YadaCoin recovery sealed after one use; Bron 30-day waits | Zone move delayed 48 h; lost-zone recovery not built | Delayed, alertable recovery not requiring the Zone |
| **Insider / server oracle** | YadaCoin server hint store | Local only | Keep it local; no server-held identifiers |
| **Clock tricks** | n/a in prior art; Shade's own doc notes forward clock | Device clock only | Trusted time from chain height/slot for delays |
| **Weak-radius foot-gun** | Not in prior art; GPS 5-50 m | Min radius 50 m | Keep; show measured accuracy |
| **Patent assertion** | US 11,509,469 B2 | n/a | Counsel review; local-only design |

---

## 4. Lessons

**Copy.**

- Discretise before deriving anything (YadaCoin's grid). Raw GPS never goes into a KDF.
- Domain-separate every derived key (YadaCoin's two HKDF info labels).
- Bind proofs to a context so they cannot be replayed (YadaCoin's `prev_key_hash`; Astral's freshness and used-attestation checks).
- Delay and restrict, rather than only block, outside the place (Bron GeoLock).
- Use independent physical channels to cross-check location (XYO bound witness, FOAM anchors, Helium's RF checks), and treat the fix as a score.
- Pre-rotation: commit to the next key/recovery before you need it.
- Say plainly what the signal cannot prove (Astral's security page is a good template).

**Avoid.**

- A fixed public salt and no key stretching on a low-entropy input.
- Publishing any hash of a location-derived value (YadaCoin's `witnessHash`; the patent's server "relationship identifier").
- Calling a location a secret.
- Short human codes whose hash is public (YadaCoin's 40-bit code and `lookup_id`).
- Plaintext hint stores, and hint text that describes the place.
- Treating ZK as an authenticity fix.
- Proofs that do not commit to who they are for (YadaCoin: new key not in the challenge).
- Copying YOSL-licensed code or the patented server-match flow.

**Fuzzy extractors, specifically.** They are the textbook way to turn noisy
input into a stable key, but they need high-entropy input. A 100 m place has
~10-22 bits of entropy even in the best case (below), so a fuzzy extractor would
stabilise the key but not make it strong. The practical alternative for Shade is
the "many wrappings" trick: wrap the zone share once under each grid cell that
covers the zone (a 100 m disk on a 50 m grid is about a dozen cells), so any
cell inside the zone unlocks it. That fixes jitter, and it is honest that the
share is weak.

**Entropy numbers for the zone share [calc].** Cells of 50 m on a side
(2,500 m²). Attacker knows the city (50 km radius): about 3.1 million cells,
about 21.6 bits. Attacker knows the neighbourhood (1 km radius): about 1,260
cells, about 10.3 bits. Compare a password: the zone adds a small, fixed
multiplier to an offline guess, never a hard barrier. This is why the zone must
be password-bound and why the chain delay is the boundary.

---

## 5. Ranked recommendations, mapped to the Shade backlog

Effort is a rough guess: S under a day of work, M a few days, L longer.
"Needs Kshot" means a product or money-like decision.

1. **Keep the chain timelock + delayed allowlist as the real boundary, and add a
   delay tier outside the Zone.** *(Backlog: on-chain timelock vaults, Cardano
   preprod / Bitcoin signet first.)* Prior art: Bron GeoLock (delay + restrict
   outside places), Helium (self-reported location gets gamed), Astral (replay
   and spoofing are the consumer's problem). Design: inside the Zone and all
   factors = normal path. Outside the Zone or location denied = either no unlock
   (strict level) or a long-delay, alertable unlock (user's choice, "Fortress"
   level). Effort L (chain work), benefit highest, risk low.
2. **Build lockout recovery before zone key material.** *(Backlog: recovery.)*
   Prior art: YadaCoin single-use "sealed" recovery, Bron 30-day waits. Needs a
   documented path for: moved house, travelling, location denied, radius too
   tight, passkey lost, recovery code lost. Rules: not weaker than the lock;
   delayed (reuse the 48 h machinery, longer); alerts; cancel. Include a
   "this place is no longer reachable" flow. Effort M, risk medium (a recovery
   path is an attack path, per `ZONE-HARDENING.md`).
3. **Zone key material as a password-bound, salted, weak share.** *(Backlog:
   zone key material.)* Do: per-vault random salt; stretch with the existing
   scrypt together with the password (so cell guesses multiply password
   guesses); wrap the share under every covering grid cell; Shamir or n-of-n
   with the passkey share; never publish any hash of it. Avoid: YadaCoin's public
   fixed salt and public hash oracle. Say in the UI and docs "adds 10-20 bits to
   an offline guess, not a secret". Patent counsel review before non-testnet.
   Effort M, benefit modest (but it ends the "copy the file and skip the gate"
   bypass noted in `ZONE-HARDENING.md`), risk: legal and lockout.
4. **Anti-spoofing signals as a scored, tiered set.** *(Backlog: anti-spoofing
   signals.)* Extension: accept that DevTools sensor override and VPN-style tools
   defeat it; add cheap sanity checks (fresh timestamp, reported accuracy,
   multiple samples over a few seconds, speed from the last fix) and label the
   tier "Zone: GPS-only (weak)". Mobile (Android first, given the Prover
   experience): `Location.isMock()` plus provider checks, raw GNSS measurements,
   Galileo OSNMA where the device supports it (research-stage), Wi-Fi BSSID set.
   Play Integrity only if a verifying server exists; Shade is local-only, so
   skip it. Never present the result as a pass/fail "proof". Effort S for the
   extension checks, L for the mobile tier.
5. **Multi-signal zones as key shares.** *(Backlog: multi-signal zones.)* A zone
   = a policy over independent signals: GPS cell, a salted hash of the home
   Wi-Fi BSSID set, an NFC or BLE tag the owner keeps at the place. Each
   contributes a *key share* (Shamir k-of-n) rather than a boolean, so spoofing
   one signal does not open anything. BLE/NFC tags need **challenge-response
   with a secret in the tag and a short timing window** (Brands-Chaum), not a
   static advertised ID, or a relay or replay defeats them. Needs the mobile app
   (extensions cannot scan Wi-Fi/BLE, per `SECURITY_LAYERS.md`). Effort L.
6. **ZK location proofs: research slot, after Midnight Passport.**
   *(Backlog: ZK location proofs.)* Value is *privacy* (a contract learns "in my
   zone" without learning where), not authenticity. Prototype only when an
   on-chain policy needs it. If built: prove membership in a grid-cell set
   with integer arithmetic (ZKLP's floating-point circuits are heavy; the
   geohash/H3-cell approach avoids floats), bind to a fresh nonce and the
   unlock session, and take authenticity from signals in item 4/5. Do not market
   it as anti-spoofing. Effort L, benefit speculative.
7. **Legal hygiene.** Counsel review of US 11,509,469 B2 against the zone-key
   design; clean-room only; keep location-derived values off servers and
   chains; record in the ADRs that the YOSL code and the patent were
   considered. Effort S (a conversation), blocks item 3 for production.
8. **Document the coercion trade-off.** A Zone at the owner's home is the place
   a coercer already has them. The Zone does not help there; chain delay,
   allowlist, alerts and a duress/decoy option do. Add to the white paper's
   threat model. Effort S.

---

## 6. What I could not confirm

- Whether YadaCoin's consensus lets a public, opened recovery proof be reused
  for a competing successor (section 1.6, item 5). Needs a test node or a
  question to the maintainers.
- Whether the on-chain `hints_ct` client exists in the wallet plugin (the
  snapshot read still posts plaintext hints to a server).
- FOAM's and XYO's current operational status and whether their location claims
  have ever been independently tested.
- How SeedNFC actually derives key bytes from a geozone, and its patent numbers.
- Whether YadaCoin's other "patent-pending/granted" claims on its marketing page
  map to specific patents.
- Casa/Unchained location features (none found).
- Real-device behaviour: nothing here was run against a live GPS, a real spoofer
  or a real node. Everything is from reading code, documents and papers.

## 7. Sources

YadaCoin: <https://github.com/pdxwebdev/yadacoin>,
<https://github.com/pdxwebdev/yadacoinwallet>,
<https://yadacoin.io/yadacoinstatic/YEL-Whitepaper/YEL-Whitepaper.html>,
<https://pdxwebdev.github.io/yadacoin-agent-auth-spec/did-yadacoin-method-spec.html>,
<https://yadacoin.io/hardware-wallet>,
<https://www.reddit.com/r/yadacoin/comments/194b4a1/breakthrough_in_center_identitys_wallet/>,
<https://patents.google.com/patent/US11509469B2/en>,
<https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/11509469>.

Others: as linked inline in section 2 (FOAM, XYO, Helium, Platin, zkLocus, ZKLP,
zk-PoL, zkmap, Astral, Bron, Monero One, SeedNFC, BitGo, Fireblocks, Anchorage,
Denning & MacDoran, Scott & Denning, fuzzy extractors, Brands-Chaum, Android and
Apple platform docs, Chrome DevTools, Humphreys, Tippenhauer).

## Footer

Cardano addr1q8hnl6vl5a6k3rw3n5g3jtte696zcl76kfatzv7gpswa9r0dj7fma6klq55y4ffm7tf0em09udnyhuk4ah92pl5x9jpqjae44v
Midnight shielded mn_shield-addr1k5vrk8kh4cj9l6cetlumrjy3w0l9p5tt9mux4mnn2pxn6ck70hlrxasc88v202l8w0c4ne5r03du7s4pxawd6r54a2sw0rgnq253lgsdksa2q
@kshot9000
Independent builder — not affiliated with the Midnight Foundation or IOG.
