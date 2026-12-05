# Shade Wallet — Independent Security Review of the Vault Design Docs
**Status:** independent review, design only (2026-12-05). Reviewer: Muse, lead reviewer seat — not the author of PRs #95, #97, or #98. Nothing reviewed here is implemented; Vault and Shade Mode are design-only. No mainnet, no keys, no funds.

Scope read 2026-12-05 at main 37faf05: README.md, docs/SECURITY_LAYERS.md,
docs/MULTICHAIN_DESIGN.md, docs/THREAT_MODEL.md, docs/PLAN.md, docs/STACK.md
Stack pins as given: Compact 0.36.1, Midnight.js 5.0.1, proof server 9.0.2 :6301
Wording rule applied throughout: "quantum-hardened", never full quantum resistance.

**Later note (2026-12-05, after this review was written).** This review is a snapshot of the design docs at main `37faf05` and is not amended in place. Since then, Shade Zone v1 and WebAuthn PRF 2FA have shipped on Preview (testnet) in the extension (PRs #104, #107, #110, #111), so Vault / Shade Mode are no longer design-only. Owner decisions later the same day set the required baseline for every wallet as password + passkey + Shade Zone, with optional extras only on top; the Midnight Prover companion stays proving-only and parked; Midnight Passport is in development (optional, not a required unlock factor). L1's earlier reading of "AI-resistant" as anti-phishing UX was also superseded: the term now means layered, conservative cryptography against AI or quantum breaks of primitives, not a claim that Shade is unbreakable.

## Overall verdict
The design docs are unusually honest — they correctly limit the quantum claim,
name GPS spoofing, and admit the Midnight delay vault is unverified. That honesty
is the strength to preserve. The risks below are mostly *gaps between the headline
model and the enforceable mechanism*, especially on Midnight and on recovery.
No finding is a claim about shipped code: Vault / Shade Mode are design-only.

## HIGH

H1. Midnight Vault has no verified chain-enforced backstop — headline overstates it.
README/intro present "on-chain time locks as a backstop" alongside Bitcoin/Cardano,
while MULTICHAIN_DESIGN admits no Compact 0.36.1 withdrawal-delay vault was verified,
TTL is not a delay, and Midnight protection is "client policy" until one is built/proved
on Preview. A user reading only README will price Midnight risk like Bitcoin Miniscript.
Fix: README + SECURITY_LAYERS must label Midnight Vault "client-policy only, no
chain delay yet" everywhere the backstop is mentioned, until a delay contract is
compiled on 0.36.1 and proved live on Preview (testnet).

H2. Shade Mode, as an extension UI gate, is bypassable by a replaced client.
SECURITY_LAYERS correctly says Shade Mode "starts" unlock and is not enough to move
funds. But if any location *share* is released by the same client that checks GPS,
an attacker with the vault file + password can patch out the check / extract the share.
Fix: location must contribute key material held/released independently of the
extension's GPS check (e.g. companion-held share, or a share derived from a secret
not stored alongside the vault file), AND Vault funds must sit under a chain script/
contract wherever claimed. GPS-only extension Shade Mode must be shipped labelled
"deterrent, not a Vault control" — the doc's own Rank-1 verdict for client GPS.

H3. Recovery is the de facto spending path, and its enforcement is unspecified.
2-of-3 plus a backup share usable "after a long delay" is sound in sketch, but no doc
specifies, per chain: who/what enforces the delay, how cancel works during it, how
alerts reach a device the attacker doesn't control, or how the backup share alone is
prevented from becoming a stolen-paper delayed drain. On Midnight (H1) there is
currently no enforcer at all.
Fix: per-chain recovery spec before any Vault UI — script/contract branch, delay
length, cancel-to-safe-address path, alert channel, and rotation on suspected theft.

H4. Policy mutations are spending-equivalent and are not uniformly delayed.
Docs delay: Shade move, allowlist addition. Not explicitly delayed with the same
cancel/alert treatment: raising spending caps, adding/removing a guardian, adding a
passkey/authenticator, unpairing/re-pairing the Prover companion, changing the
recovery share, disabling alerts. An attacker with one unlocked session who can
change policy does not need to defeat the delay — they change it.
Fix: one rule — every Vault policy mutation requires full Vault unlock, a delay,
alerts to all paired devices, and cancel by the pre-change policy. No exceptions list
shipped silently; exceptions (if any) are named in the spec.

H5. Passkey PRF fallback would silently downgrade a share to a UI check.
Docs prefer WebAuthn PRF / hmac-secret so the passkey contributes key material, and
correctly warn plain TOTP is weak. But PRF support is uneven across authenticators/
browsers. If enrollment falls back to "authenticator present = yes" or TOTP, factor 2
stops being key material while the UI still claims 2-of-3.
Fix: v1 enrollment must *refuse* a Vault passkey share when PRF/hmac-secret is
unavailable on that authenticator, offer a hardware key that does support it, and
never downgrade to TOTP for Vault (TOTP, if offered at all, is Spend-only deterrent).

H6. ZK ID via ShieldPass cannot be integrated on current pins — and its trust
boundary is wider than a proof check.
ShieldPass is Compact 0.31.1 / runtime 0.16.0 / proof server 8.1.0 / Midnight.js 4.1.1;
Shade is 0.36.1 / 0.21.0 / 9.0.2 / 5.0.1. That is a re-compile + re-prove project, not
a dependency add. Separately, credential-compact docs (as the design itself notes)
prove a Jubjub signature over a body — not issuer trustworthiness, revocation, DID
authority, or freshness. Treating a valid presentation as "verified holder" without
issuer allowlist + revocation + freshness policy would be a false assurance.
Fix: ZK ID stays Later (Job 2), gated on a re-pinned spike on Preview with all four
policies written, no real identity data.

## MEDIUM

M1. GPS radius is a usability/security trap. 5–50 m outdoors, worse indoors/urban
canyon. Too tight = honest owner locked out at home (pushing them to weaken/disable
Shade Mode); too wide = neighbourhood-scale gate. Require setup-time accuracy
sampling, a recommended minimum radius with an explicit warning, and a tested
"I'm at my Shade but outside radius" recovery that goes through H3 delay — never an
instant override.

M2. Location data is among the most sensitive data Shade will ever hold.
Encrypted on-device storage is specified. Unspecified: encrypted backups/exports
containing Shade coordinates, hint-label leakage, on-chain commitment correlation
(salt reuse, timing), and what happens on device sale/loss. Fix: coordinates + hints
never in plaintext backup, telemetry, logs, or metadata (already stated) *plus*
backup wrapping design, commitment salt rotation on Shade move, and a wipe path.

M3. Remembered-places (YadaCoin-style) entropy is low for real users. Three
meaningful places are often home/work/family — guessable from habits, social posts,
or address history; 4-decimal (~11 m) cells narrow it further. Docs rank it as one
share only — keep it that way; never let place-knowledge be 2 of the 2-of-3 by
combining it with a location-derived second share (correlated factors).

M4. Coercion at the Shade itself. Shade Mode concentrates risk at a known place/time:
an attacker who learns the Shade knows where the Vault *can* be opened. Duress PIN
helps only if the decoy is believable and the duress path doesn't visibly differ.
Fix: duress design (Later) must include believable decoy balance/history, silent
alerting, and no "duress entered" UI tell; user education that the Shade location
itself is a secret.

M5. Alerts are not enforcement. Unlock alerts are client/push, can be delayed,
suppressed, or sent to a device the attacker holds. Docs acknowledge this for cancel;
the phased spec must never count "alert sent" as a control — only a chain-visible
pending withdrawal that can actually be cancelled counts.

M6. Guardian / inheritance griefing and false triggers. M-of-N guardians can collude
or grief; dead-man switch can false-trigger (travel, illness, lost phone) or be waited
out by an attacker who suppresses the heartbeat. Both stay Later, with rotation,
long timeouts, multi-signal heartbeat, and a pre-expiry warning ladder specified first.

M7. Prover companion changes the phone's threat model (see Job 3). Today the Prover
holds no keys and does not sign — its strongest property. Any share-holding companion
mode inherits Android malware, pairing interception, and lost-phone risk. It must be
opt-in, separately named, and the no-keys default must remain the shipped default.

M8. Proof-server witness privacy + port confusion. Shade defaults :6301 and rejects
:6300; the Prover documents :6300. A confused setup could send shielded witnesses to
the wrong / a remote server. Any companion spec must pin the port policy, keep
loopback-only by default, and warn before any off-device proving (witnesses leave
the phone in that case).

M9. Supply chain for new crypto. @noble/post-quantum 0.7.1 (ML-KEM/ML-DSA) is the
right candidate family and MIT-licensed, but it is a new, high-value dependency for
pairing/backup wrapping. No dependency is added until the pairing design lands,
versions are pinned, and the build is reproducible. NOTE FOR OWNER: Shade still has
no .github/workflows CI in this work — flagged to Kshot per instructions, not added.

## LOW

L1. "AI resistance" wording — docs interpret it as anti-phishing/automated theft and
flag the interpretation. Keep that flag in every public surface; never shorten to a
claim of resisting AI attacks in general.
L2. Address hygiene (no reuse, hide pubkey pre-spend) is correct and cheap — promote
it from table row to a Spend+Vault adapter rule with a test, especially on Bitcoin.
L3. KDF: scrypt N=32768 is today's vault; Argon2id is named as later. Record explicit
parameters + a migration note rather than implying scrypt is the long-term answer.
L4. Spending caps: cap *changes* belong under H4 delay; the cap itself is only a
control if chain-enforced — label client-only caps as such (docs mostly do).
L5. Tip wording: surfaces say "Tip" (correct per owner rule), with no alternate
solicitation wording found in the three design docs / README as read.

## What the docs get right (keep)
- "Quantum-hardened", with the explicit Shor/Grover split and the admission that
  on-chain ECC signatures need protocol upgrades Shade cannot supply.
- Every factor must contribute key material; TOTP demoted; 2-of-3 + delayed backup.
- YadaCoin read accurately: remembered places + KEL second factor, NOT live GPS;
  YOSL code not copied, ideas only, Shade implementation original/MIT.
- ShieldPass described as testnet MVP, not audited, pin skew stated in the doc itself.
- Prover described as no-keys today; companion mode framed as a change, not a feature
  the shipped APK already has.
- Testnet labelled testnet, simulated labelled simulated, mainnet gated per chain.
