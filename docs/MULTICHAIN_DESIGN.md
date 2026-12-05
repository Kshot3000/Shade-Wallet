# Shade Wallet — Multi-chain Spend / Vault design

**Status:** design, updated 2026-12-05. Public tagline: **A crypto
vault tied to a location you choose.** Midnight remains the only live
chain, and only on **Preview (testnet)**. A Midnight `ChainAdapter`
exists as a wrap of that Preview path; Cardano and Bitcoin stay
registry stubs. Mainnet stays gated per chain until Phase 5 is
complete and the owner explicitly opts in for that chain.

This document is the plan of record for a **quantum-hardened**
savings vault for UTXO chains, with a small everyday **Spend** wallet
and a slow, hard-to-open **Vault**. The owner's location is their
**Shade Zone**; **Shade Mode** is the state when the device is inside
it. The Shade Zone gates **opening the whole wallet**, not only the
Vault side. Security layers, the owner definition of
"AI-resistant," and the parked Midnight Prover companion are in
[`SECURITY_LAYERS.md`](SECURITY_LAYERS.md) and
[`POSITIONING.md`](POSITIONING.md).

Shade does **not** claim to be unbreakable or fully quantum-resistant.
Preferred public wording is **quantum-hardened**.

## Goal

Users should be able to treat Shade as **cold / savings storage** for
funds they do not need often and want kept safe, while a separate
**Spend** side holds a small working balance for everyday payments and
dApps.

Target chains (all UTXO-style, testnet-first):

| Chain | First testnet | Spend / dApp | Vault (chain-enforced) | Mainnet |
|---|---|---|---|---|
| Midnight | Preview (already in use) | Existing extension + DApp Connector API 4.1.0 | Withdrawal-delay contract only if Compact 0.36.1 tooling is verified to support it; **not promised in this run** | Gated |
| Cardano | **Preprod** first | CIP-30 connector, planned | Native-script multisig + slot timelock (no Plutus required) | Gated |
| Bitcoin | **Signet** first (testnet as fallback) | Planned | Miniscript / P2WSH or Taproot timelocked multisig | Gated |

Rollout order after Midnight Preview work already in the tree:
**Cardano preprod**, then **Bitcoin signet**. Do not start mainnet,
account sign-ups, or API keys in this phase. Blockfrost is flagged
only; it needs a key from the owner.

## Two-side model: Spend + Vault

```
                    ┌─────────────────────────────┐
  seed / vault file │     shared Shade core       │
  (encrypted at     │  vault, HD root, lock,      │
   rest)            │  activity, network gates    │
                    └─────────────┬───────────────┘
                                  │
              ┌───────────────────┴───────────────────┐
              ▼                                       ▼
     ┌─────────────────┐                    ┌─────────────────────┐
     │  Spend wallet   │   user-initiated   │  Vault (savings)    │
     │  small balance  │   move, delayed    │  slow and hard to   │
     │  easy unlock    │   from Vault ───►  │  open by design     │
     │  dApp connect   │                    │  chain-enforced     │
     └─────────────────┘                    └─────────────────────┘
```

- **Whole-wallet gate (Shade Zone).** If the owner opted in, the
  wallet will not even show unlock unless the device is in the
  **Shade Zone** (then the app is in **Shade Mode**). That gate
  applies to the **whole wallet**, including Spend. Outside the
  zone, or if location is denied or too inaccurate, there is no
  password prompt. Optional and **off by default** for existing
  wallets. Browser location can be spoofed; the UI must say so.
- **Spend.** Everyday keys for a limited balance, after the wallet
  is open. Human-readable transaction review stays mandatory. No
  long withdrawal delay. dApp connectors live here (Midnight
  `window.midnight`; later Cardano CIP-30).
- **Vault.** Savings / cold storage. After the Shade Zone + password
  + 2FA open the wallet, Vault *moves* stay *slow on purpose*.
  Preferred protections are **chain-enforced** (timelocked multisig,
  delayed allowlist changes, recovery after a long delay), not
  JavaScript `if` checks. Client layers contribute **key material**,
  not skippable UI flags. Names and limits:
  [`SECURITY_LAYERS.md`](SECURITY_LAYERS.md#the-shade-zone-and-shade-mode-centerpiece).
  The Android Midnight Prover companion is **parked** as proving-only;
  it must not hold a vault key share.

Moving funds Spend → Vault is immediate from the user's point of view
once they confirm. Moving Vault → Spend (or to an external address)
follows the Vault policy: allowlist, delay, alerts, and the option to
cancel during the delay.

This run does not implement adapters or Vault scripts. A later PR may
refactor the Midnight core behind a chain adapter with no behavior
change.

## Shared core and per-chain adapters

Keep one core, and put chain-specific work behind adapters.

**Shared core (chain-agnostic):**

- Encrypted mnemonic vault (today: scrypt + AES-256-GCM in
  `packages/core/src/vault.ts`; Argon2 is a later KDF option, not a
  swap-in this document)
- Lock / unlock / auto-lock, backup confirmation
- HD master seed handling and account indices
- Network catalog and **per-chain mainnet gates**
- Activity / history types (normalized), honest testnet vs simulated
  labels
- Spend vs Vault policy engine (caps, delays, allowlists, alerts) as
  chain-neutral rules that adapters realize

**Per-chain adapter:**

- Derivation path and address codec
- Indexer / electrum / Koios / Esplora client (no API key where a
  public source exists)
- Balance, UTXO selection, fee estimation, broadcast
- Transaction construction, signing, and (where the chain has one)
  a dApp connector
- Vault script / native-script / Compact circuit for that chain
- Dust / min-UTXO / fee-asset quirks (Midnight DUST, Cardano min-ADA,
  Bitcoin dust limits)

Midnight is the first adapter: today's Preview (testnet) derive,
address, sync, send, activity, and network-gate functions are also
reachable through `midnightAdapter` / `getChainAdapter("midnight")`
in `@shade-wallet/core`, with no behavior change (same functions,
same mainnet gate, same UI and storage keys, same connector).
Cardano and Bitcoin remain registry stubs only — no implementation
and no new dependencies.

### Derivation paths

One mnemonic in the Shade vault; per-chain keys are derived, never
cross-signed.

| Chain | Path | Notes |
|---|---|---|
| Midnight | `m / 44' / 2400' / account' / role / index` | Existing `@midnightntwrk/wallet-sdk-hd` 4.0.0 path in `packages/core/src/derive.ts`. Coin type 2400. |
| Cardano | `m / 1852' / 1815' / account' / role / index` | [CIP-1852](https://cips.cardano.org/cip/CIP-1852). Role 0 = payment, 2 = stake. Preprod and mainnet share the path; network is in the address bech32 (`addr_test` vs `addr`). |
| Bitcoin | `m / 84' / coin' / account' / 0 / index` | [BIP84](https://github.com/bitcoin/bips/blob/master/bip-0084.mediawiki) native SegWit (`bc1p` is Taproot / BIP86, a later Vault option). **Coin type `0'`** on mainnet, **`1'`** on testnet and signet. Shade must refuse to mix coin types in one account view. |

Do not reuse a Midnight address derivation for Cardano or Bitcoin.
Change-address hygiene and **no address reuse** are adapter rules,
especially on Bitcoin (public key is revealed at spend).

### Candidate libraries (do not add in this PR)

Licenses checked 2026-12-05 from package or project docs. No new
dependencies are added here.

| Area | Candidate | License | Role |
|---|---|---|---|
| HD / hashes | `@scure/bip32`, `@noble/hashes`, `@noble/ciphers` (already in core) | MIT | Shared derivation and vault crypto |
| Post-quantum (backups / pairing only) | [`@noble/post-quantum`](https://www.npmjs.com/package/@noble/post-quantum) 0.7.1 | MIT | ML-KEM (FIPS 203), ML-DSA (FIPS 204), SLH-DSA (FIPS 205), Falcon. **Not** for on-chain signatures. Do not add until a backup/pairing design lands. |
| Bitcoin | `@scure/btc-signer`, `bitcoinjs-lib` | MIT | Addresses, PSBTs, signing |
| Bitcoin scripts | [`rust-miniscript`](https://github.com/rust-bitcoin/rust-miniscript) (via a reviewed WASM binding) or `@bitcoinerlab/miniscript` | MIT / Apache-2.0 (rust-miniscript) | Vault policies; prefer the well-reviewed Rust implementation if a binding is acceptable |
| Cardano | `@emurgo/cardano-serialization-lib` | MIT | Addresses, native scripts, transaction bodies |
| Cardano dApp | CIP-30 wallet interface in the extension (`window.cardano`) | CIP | Alongside `window.midnight`, never mixed into one connect call |

### Data sources (no API key first)

| Chain | Network | Source | Key? |
|---|---|---|---|
| Midnight | Preview | Public indexer already used (`indexer.preview.midnight.network`) | No |
| Cardano | Preprod | [Koios](https://preprod.koios.rest) public API | No (public tier; rate limits apply) |
| Bitcoin | Signet / testnet | [mempool.space](https://mempool.space) / Esplora REST | No |
| Any | Mainnet or higher rate limits | [Blockfrost](https://blockfrost.io) | **Yes — owner-supplied key only.** Flag it; do not sign up or commit a key. |

### Connectors

- Midnight: existing DApp Connector API 4.1.0 (`window.midnight`),
  Preview only, mainnet refused, approval screen.
- Cardano: [CIP-30](https://cips.cardano.org/cip/CIP-0030) as a
  separate injected API (`window.cardano.shade`). Enable only on
  preprod until the owner opts in. Do not present a Cardano
  connection as a Midnight one.
- Bitcoin: no standard in-page dApp connector comparable to CIP-30;
  PSBT / wallet-connect style flows are a later design. Vault
  withdrawals should not be dApp-initiated.

## Vault, by chain (prefer chain enforcement)

Client checks are not a Vault. The adapter should compile a policy
into something the chain will enforce even if the extension is
replaced or the password is stolen.

### Bitcoin (signet first)

Recommended policy sketch (Miniscript / P2WSH, or Taproot once
BIP86 paths are designed):

- **Normal spend:** 2-of-2 — device / Spend-side key **and** a second
  key held as a location-gated or offline share (passkey PRF or
  hardware).
- **Recovery / inheritance path:** a recovery key (backup share or
  guardian) may spend **only after** a relative timelock
  ([CSV](https://github.com/bitcoin/bips/blob/master/bip-0112.mediawiki))
  or, where a calendar date is required,
  [CLTV](https://github.com/bitcoin/bips/blob/master/bip-0065.mediawiki).
- **Duress / cancel:** during the delay, the primary keys can move
  funds to a pre-staged safe address (allowlisted) to abort a
  coerced or alert-detected withdrawal.

This is standard Bitcoin script; it does not require a new soft fork
beyond what signet already has. Implementation is planned, not done.

### Cardano (preprod first)

Cardano **native scripts** already express `all` / `any` / `atLeast`
multisig and `after` / `before` slot timelocks, **without Plutus**.
A Vault can be an `all` of two payment keys plus an `after` branch
for a recovery key at a future slot, mirroring the Bitcoin policy.
Native-script addresses are first-class on preprod. Plutus is not
required for v1 Vault and should not be promised.

### Midnight (Preview)

WalletFacade 5.0.1 already constructs Preview transfers, but a
**withdrawal-delay Vault** needs a Compact contract that holds funds
and releases them only after a delay (and, ideally, a cancel path).

This run **did not verify** a stock Compact 0.36.1 /
Midnight.js 5.0.1 withdrawal-delay vault in official examples or the
pinned toolchain. Compact **transaction TTL** is not a Vault delay.
[`@midnightntwrk/credential-compact`](https://www.npmjs.com/package/@midnightntwrk/credential-compact)
1.0.0 (checked 2026-12-05) depends on `@midnight-ntwrk/compact-runtime`
0.21.0, the same runtime pin as [`STACK.md`](STACK.md), and can be
explored for **optional identity proofs** (see the companion doc) —
that is not a withdrawal delay.

Until a Compact delay vault is designed, compiled against 0.36.1, and
testnet-verified, Midnight Vault protection is **client policy plus
any delay the product can honestly implement off-chain**, and must be
labelled as such. Do not advertise an on-chain Midnight time lock
that does not exist yet.

## UX the Vault must have

Regardless of chain, the product design must include:

- **Delay cancellation.** A pending Vault withdrawal is visible on
  every paired device; the owner can cancel (or race to a safe
  allowlisted address) during the delay.
- **Recovery.** Losing one factor must not lose funds. A 2-of-3
  share set plus a long-delay recovery path is the default sketch
  (see [`SECURITY_LAYERS.md`](SECURITY_LAYERS.md)).
- **Inheritance.** A dead-man / heir path is a security-layer option,
  off by default, and must be chain-enforced where the chain allows
  it — never a silent client cron job.
- **Honest labelling.** Spend, Vault, Shade Zone, Shade Mode, testnet,
  simulated, and "client-only policy" are named as what they are.
  GPS-only Shade Zone checks on the extension are labelled weaker than
  mobile anchors.

## Testnet-first working rules

- Preview / preprod / signet only until Phase 5 and an explicit
  per-chain mainnet opt-in.
- No personal information, seed phrases, or real keys in this repo.
- No `.github/workflows` changes in this work; CI is still a need to
  flag to the owner.
- Quote only observed test counts and live results.
- Do not claim Cardano or Bitcoin support in the UI until an adapter
  has been verified on that testnet.

## What this document does not do

- It does not implement adapters, scripts, or connectors.
- It does not enable mainnet.
- It does not add `@noble/post-quantum` or Cardano/Bitcoin
  dependencies.
- It does not copy YadaCoin code (YadaCoin is under YOSL v1.1,
  personal/research use, no commercial use or forks without
  permission). Shade learns from the *ideas* and cites the files;
  any implementation is original and MIT.
