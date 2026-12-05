# Shade Wallet — Midnight Prover Companion Mode: Spec

**Status:** spec only (2026-12-05). Nothing in this document is implemented
in Shade or in the Midnight Prover app. It follows the owner decisions in
[`POSITIONING.md`](POSITIONING.md) (PR #103), as directed on 2026-12-05:
the Prover companion is **proving-only**.

**Status note (2026-12-05, later owner decision):** the Midnight Prover companion remains **parked**. This document is the proving-only design if work resumes; it is not a build-now plan. It must not be extended to hold a vault key share, and it must not be read as changing the required wallet baseline (password + passkey + Shade Zone for every wallet; optional extras only on top). Midnight Passport is a separate, in-development identity layer.

Companion specs: [`specs/2026-12-05-vault-phased-spec.md`](specs/2026-12-05-vault-phased-spec.md)
§V2.3, [`SECURITY_LAYERS.md`](SECURITY_LAYERS.md) (Prover evaluation),
[`reviews/2026-12-05-vault-design-review.md`](reviews/2026-12-05-vault-design-review.md)
findings M7/M8.

Wording: **quantum-hardened**, never full quantum resistance. Networks:
Midnight **Preview (testnet)** for all companion verification. Stack pins:
Compact 0.36.1, Midnight.js 5.0.1, proof server **9.0.2**. No keys, real
funds, sign-ups, or API keys in any phase.

## 1. The invariant

The Android Midnight Prover's published promise is:

> It does not hold keys, does not sign anything, and contains no wallet.
> It receives a proving payload, talks to the official proof server, and
> hands back a proof.

**Companion mode must never break that promise.** Specifically, the Prover
in companion mode:

- holds **no** seed, mnemonic, private key, or Vault key share — ever;
- does **not** sign transactions or messages;
- is **not** a Shade Zone anchor (it has no location, Wi-Fi, or BLE
  permissions, and this spec does not add any);
- does **not** store payloads or proofs beyond the job the user is running
  (its existing copy / share / save behaviour is the user's choice, per job);
- can be lost, wiped, or replaced without any effect on funds — the worst
  case is "proving is unavailable until another prover is set up."

This **supersedes** the pairing sketch in earlier drafts of
`SECURITY_LAYERS.md` where it proposed sealing a Vault share to the Prover
app (steps "Share provision" and the share-release part of "Unlock").
Those steps are withdrawn. A share-holding companion, if ever wanted, is a
*different app or a differently-named mode*, a new threat model, and a new
owner decision — it is not this spec, and it must never ship under the
Prover's no-keys name.

What companion mode *does* give Shade is real: **shielded proving where
the witnesses never leave the user's phone.** That is a privacy/security
step today, with no change to the Prover's threat model.

## 2. What exists today (verified in the design research, 2026-12-05)

- The Prover app is a Route 3 client for the official proof server 9.0.2:
  `GET /version`, `GET /proof-versions`, `GET /ready`, `POST /prove`
  (raw binary body), app and server on the same Android device.
- Plain HTTP is allowed only to loopback (`127.0.0.1` / `localhost` /
  `::1`); an off-phone server requires an explicit Settings opt-in and
  **https**. The official 9.0.2 server speaks plain HTTP only, so off-phone
  use needs a TLS reverse proxy.
- Payloads import via `content://` (file / share / paste); proofs return
  by copy / share / save. `android:allowBackup="false"`.
- There is **no** pairing protocol, session, or wallet channel in the app
  today. "Pairing" in this spec (§5) is a future, proving-channel-only
  mechanism — it authenticates *which prover Shade is talking to*, and
  carries no key material.

## 3. Companion mode in Shade (opt-in)

- Shade setting, **off by default**: "Use Midnight Prover as proving
  companion." Today's default is unchanged when it is off: Shade proves
  via its configured local proof server (`127.0.0.1:6301`) exactly as now,
  and the simulated prover in unit tests stays labelled simulated.
- Turning it on changes **only the proving route** for shielded actions.
  It does not change unlock, Shade Zone / Shade Mode, signing, or any
  Vault factor. Copy at the toggle must say: "The Prover holds no keys
  and cannot sign or unlock anything. It only turns payloads into proofs
  on your phone."
- If the companion is unreachable or returns an error, Shade fails the
  proving step plainly. There is **no silent fallback** to a remote proof
  server, and no fallback to a different port (see §4).

## 4. Port policy (resolves review finding M8)

The two products document different defaults, and this spec pins them:

| Context | Port | Rule |
|---|---|---|
| Shade's own local proof server (desktop/extension host) | **6301** | Unchanged. Shade rejects :6300 for its own server, as today. |
| Prover on-phone proof server | **6300** | As the Prover documents. Used only when the payload is proved *on the phone*, by the phone's own server. |
| Any companion flow | stated per flow | Every companion flow (§6) names which device proves and therefore which port applies. A flow never tries the other port on failure. |

Rationale: the port identifies *whose* server it is. Silent cross-trying
is how witnesses end up at the wrong server.

## 5. Pairing — proving channel only (future phase C3)

Pairing exists to stop Shade sending witnesses to a stranger's prover on
a shared network. It is **not** a wallet pairing.

- One-time QR shown by Shade, scanned by the phone: a fresh **ML-KEM**
  encapsulation public key (candidate library `@noble/post-quantum`,
  ML-KEM / FIPS 203; **no dependency is added by this spec** — it is
  added, pinned, only when C3 is built) plus a pairing identifier.
- The phone encapsulates a session secret to that key and authenticates
  itself with an **ML-DSA** (FIPS 204) device key generated in Android
  Keystore for this purpose. That key's only power is "this is the paired
  prover." It cannot sign Midnight transactions and is unrelated to any
  wallet key.
- Session traffic (payloads out, proofs back) is encrypted to the session
  secret when it leaves loopback. Loopback-only flows (§6 C1/C2) do not
  need pairing and must not require it.
- **Unpairing is immediate and needs no delay** — unlike Vault policy
  changes — because no key material or funds access is at stake. Unpairing
  is still logged in Shade's activity view and, if the wallet has alert
  devices paired under the Vault spec, an alert fires (a rogue unpair is
  a signal worth seeing).
- A lost phone is handled by unpairing from Shade's side. Nothing about
  the wallet needs rotation, because the phone never held anything.

## 6. Flows, in build order

### C1 — File / share handoff (works with the shipped Prover)

1. Shade builds the shielded transaction and exports the proving payload
   as a file, labelled with network (**Preview, testnet**), a payload
   checksum, and an expiry.
2. The user shares/opens it in the Prover (`content://` import, as the
   app already supports). The Prover proves it against its on-phone
   9.0.2 server (:6300, loopback).
3. The user returns the proof file to Shade; Shade checks the checksum
   binding and expiry, attaches the proof, and submits through the
   normal Shade path (which re-verifies before broadcast, as today).
4. Any mismatch — wrong network label, checksum mismatch, expired
   payload, malformed proof — refuses with a plain error. Nothing is
   submitted.

Acceptance (Preview, testnet): a shielded tNIGHT send proved via C1
lands and is read back from the indexer on both wallets, matching the
existing Phase 3 evidence standard; each refusal case above is
demonstrated in a labelled run.

### C2 — Same-device proving (future mobile Shade)

When Shade itself runs on the phone, companion mode is simply: Shade
hands the payload to the on-device 9.0.2 server the Prover manages,
over loopback. No pairing, no file round-trip. Port per §4 (the phone's
server, :6300), stated in the UI before the first use.

### C3 — Authenticated local-network channel (later)

Shade (desktop/extension) sends payloads directly to the paired phone
over the local network, **https / encrypted session only** (§5), with an
explicit per-send confirmation on the phone showing network, payload
checksum, and expiry. Plain HTTP off-loopback is forbidden in all
phases. This phase is a convenience upgrade to C1, not a security
prerequisite for it.

## 7. Threat model for companion mode

| Threat | Mitigation in this spec |
|---|---|
| Witness leakage to a remote/rogue prover | Loopback by default; off-device only via C3 encryption + phone confirmation; no silent fallback (§3, §4) |
| Wrong server via port confusion | §4 port policy; no cross-trying |
| Malicious / corrupted proof returned | Shade's normal verification before submit; checksum + expiry binding (C1) |
| Malicious payload fed to the Prover | Prover proves opaque payloads; the *wallet* is responsible for what it built — companion mode does not widen Shade's transaction-review duties, and the phone confirmation (C3) shows the binding checksum |
| Phone theft / loss | Nothing to steal: no keys, no shares (§1). Unpair from Shade |
| Pairing interception (C3) | One-time QR, ML-KEM encapsulation, ML-DSA device authentication; pairing carries no wallet material, so a failed/intercepted pairing risks payload privacy on that session only — which the per-send phone confirmation bounds |
| Downgrade to "companion as a factor" in future copy | §1 invariant is normative: any surface describing the Prover as an unlock factor, key holder, or signer is a spec violation and a review blocker |

## 8. Explicit non-goals

- No Vault key share, seed, or signing capability in the Prover — in any
  phase, under any toggle.
- No Shade Zone anchoring (location / Wi-Fi / BLE) in the Prover.
- No changes to the Prover repo, the prover site, or any other repo by
  this spec; Shade-side work only, each flow as its own PR.
- No new dependencies in this spec (including `@noble/post-quantum`);
  C3 introduces it, pinned, with its own review.
- No mainnet proving claims: companion verification is on Preview
  (testnet); mainnet remains gated per chain as everywhere in Shade.
- No `.github/workflows` changes — CI remains a need flagged to the
  owner, not added here.
