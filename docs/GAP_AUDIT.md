# Shade Wallet — Gap audit

Recorded 2026-11-30 against a production Midnight wallet, on commit
`0d8c57e` (scaffold + Gemini design reference only). This is a reading
of the repo, official docs, and npm. No wallet code was executed,
because none exists yet.

Verified pins and endpoints: [`STACK.md`](STACK.md).
Phase 0 decisions: [`adr/0001-phase-0-decisions.md`](adr/0001-phase-0-decisions.md).
Threat model: [`THREAT_MODEL.md`](THREAT_MODEL.md).

## What is in the repo today

| Item | Status |
|---|---|
| README and [`PLAN.md`](PLAN.md) | Present. Honest: "plan / scaffold only", "no working wallet". |
| Gemini design suite under `design/gemini-suite/` | Design mock only. Invented balances and success toasts. See [`design/AUDIT.md`](../design/AUDIT.md). |
| Wallet code, binaries, package.json, tests, CI | Missing. There is no `.github/workflows` directory. |
| License | MIT (owner, 2026-11-30). Copyright (c) 2026 Kshot Applications. |
| Board / claim file | None. This repo has no council board. |

The design suite is a visual reference (tokens, DUST Fee Battery,
shielded / unshielded filter, popup layout). It must not be loaded as
a wallet, and it must not be shown to anyone as a live product: it
defaults to "Midnight Mainnet" with invented prices and no demo label.

## Capability gaps

Status key: **Missing** = not in this repo. **Mock only** = appears in
the design suite with invented data. **Partial** = some planning text,
no implementation.

| Capability | Status | What a production wallet needs | Shade notes |
|---|---|---|---|
| Key generation | Missing | BIP39 mnemonic, 24-word default, shown once, confirm-backup | Plan Phase 1. Use `@scure/bip39` / `@midnightntwrk/wallet-sdk-hd` helpers. Test vectors only, never real seeds in git. |
| HD derivation | Missing | BIP-32 / BIP-44 / CIP-1852, coin type `2400`, roles 0–4, `WalletSeeds.fromMasterSeed` | Package `@midnightntwrk/wallet-sdk-hd@4.0.0`. Default unshielded role: `NightExternal`. |
| Secure seed storage / encryption at rest | Missing | Password KDF, authenticated encryption, no plaintext in storage or logs | Plan Phase 1. No vault format exists yet. |
| Lock / unlock / auto-lock | Missing | Password unlock, memory wiped on lock as far as JS allows, idle timer | Plan Phase 1. |
| Backup and restore | Missing | Create (show once + confirm), import mnemonic, optional BIP39 passphrase not stored | Plan Phase 1. |
| Unshielded addresses | Missing | Bech32m `mn_addr` (mainnet) or `mn_addr_<network>` | `@midnightntwrk/wallet-sdk-address-format@4.0.1`. |
| Shielded addresses | Missing | Bech32m `mn_shield-addr` / `mn_shield-addr_<network>` (coin + encryption public keys) | Same package. Viewing keys use `mn_shield-esk`. |
| DUST addresses | Missing | Bech32m `mn_dust` / `mn_dust_<network>` | Same package. |
| NIGHT / unshielded balance | Missing | Sync via indexer, show as unshielded, labelled by network | `WalletFacade.waitForSyncedState().unshielded.balances`. Preview first. |
| Shielded balance | Missing | Sync + prove path, shown separately | `syncedState.shielded.balances`. |
| DUST generation, registration, fees | Partial | Popup shows registration, spendable DUST, and generation progress / ETA. Send confirmation shows a DUST fee estimate before signing. Register-when-unregistered still runs as part of send. | `syncedState.dust.balance(new Date())`, `registerNightUtxosForDustGeneration`. Unregistered NIGHT generates nothing. Official known issue: a fresh Preprod wallet can take hours to sync DUST. Shade exposes the official `skipLedgerV8DustHistory` switch (midnight-examples) as an opt-in. A 2026-11-30 Preview probe with it on still had spendable DUST 0 and `highestIndex` 0, so the Preview default stays off. No unpublished timeline cursor is used. |
| Transaction build / balance / prove / submit | Partial (Preview) | Unshielded and shielded tNIGHT send are in core and the popup, with confirmation and a DUST fee estimate. Unit tests use a labelled simulated prover. A live unshielded Preview send is still blocked when spendable DUST is 0. | Use the facade: `transferTransaction` → `signRecipe` (unshielded) → `finalizeRecipe` → `submitTransaction`. Live proving is on :6301. |
| Indexer sync (4.4.101) | Missing | HTTP + WS GraphQL; discard any state moved between indexers | Preview needs no token. Preprod/Mainnet need a Blockfrost token supplied at runtime, never committed. |
| Proof server 9.0.2 | Missing | Local proving for shielded work; honest progress and failure | Shade local checks use **port 6301, never 6300**. Official docs default to `:6300`; that difference is deliberate in this repo. WASM proving (`makeWasmProvingService`) is a later option, not v1. |
| Network switching | Missing | `undeployed`, `preview`, `preprod`, plus a Shade `simulated` label for offline tests | Never mix networks in one key view. Label testnet as testnet and simulated as simulated. |
| Mainnet | Missing, must stay gated | Real funds, Blockfrost Mainnet token, no faucet | Catalog the endpoints, but disable sync, sign, and broadcast until Phase 5 is done and the owner opts in. |
| DApp Connector (`window.midnight`) | Partial (Preview) | API 4.1.0 `InitialAPI` under a fresh UUIDv4, rdns `dev.kshot.shade`. Connect approval, address and cached-balance reads, connection status, revoke. Connected Preview dApps can request `balanceUnsealedTransaction`, `balanceSealedTransaction`, `submitTransaction`, and `getProvingProvider`, each behind a second per-origin approval screen with a plain-language summary (network, origin, method, recipient, contract, stage, DUST fee). `connect('mainnet')` and mainnet destinations are refused. Unit tests use a labelled simulated executor/prover. Live balancing and submit use WalletFacade 5.0.1 and the proof server on :6301 after approval. `makeTransfer` and `signData` are behind the approval screen; `makeIntent` is not in this build (see `docs/MAKEINTENT.md`: WalletFacade 5.0.1 has no `makeIntent` and `initSwap` does not accept the required `intentId` option). | Phase 4 signing started. Remaining: live dApp testing against Midnight Dapps Preview apps, and any later mainnet opt-in. `makeIntent` waits on a facade that can honor `intentId`. |
| Extension shell / UI | Partial | MV3 popup (onboarding, lock / unlock, Preview balance sync, Send (unshielded or shielded) with a confirmation screen, Receive QR + copy-address, Preview connector). A recent-activity list is in the popup. DUST battery UI polish is still open. | Build remaining surfaces fresh against Preview. Do not ship mock success toasts or invented tokens (zUSD, zBTC, Zswap, `dex.midnight.network`). |
| Activity history / explorers | Mock only | Indexer history + Preview explorer links | Explorers listed by the docs: preview.midnightexplorer.com, midnight-preview.subscan.io, explorer.1am.xyz. Not verified live in this audit. |
| Tests | Missing | Unit tests for vault, derivation, address codecs, network gates; later live Preview rounds | A feature is not done until it is verified on the surface it describes. |
| CI | Missing | Node 22, `npm test`, no secrets | This repo's token cannot add `.github/workflows`. A workflow is proposed in the Phase 0 ADR for the owner to add. |
| Independent security review | Missing | Vault, seed handling, approval prompts, supply chain, reproducible build | Plan Phase 5. Required before any mainnet talk. |
| Hardware wallet, mobile, swaps, staking | Missing (v1 non-goals) | Later phases in the plan | Do not show them as shipping features. |

## Networks

Address prefixes, from the official environment reference:

| Network | Label in Shade | Unshielded | Shielded | DUST |
|---|---|---|---|---|
| `undeployed` | local | `mn_addr_undeployed` | `mn_shield-addr_undeployed` | `mn_dust_undeployed` |
| `preview` | testnet | `mn_addr_preview` | `mn_shield-addr_preview` | `mn_dust_preview` |
| `preprod` | testnet | `mn_addr_preprod` | `mn_shield-addr_preprod` | `mn_dust_preprod` |
| `mainnet` | mainnet (gated) | `mn_addr` | `mn_shield-addr` | `mn_dust` |
| `simulated` (Shade only) | simulated | not a chain | not a chain | not a chain |

`simulated` is an offline Shade mode for tests and dry runs. It is not
a Midnight network id and must never be presented as Preview or Mainnet.

## Highest-value build order

1. Phase 0 record (this audit, stack pins, threat model, decisions) — this change.
2. Core package: mnemonic, encrypted vault, HD seeds, network catalog with a mainnet gate, proof-server default `:6301`, tests.
3. Address encode / decode via the official address-format package, still offline / simulated.
4. Wallet session (create / import / lock / unlock) ready for an extension to sit on.
5. Preview sync: balances (unshielded, shielded, DUST) and registration status — labelled testnet. No mainnet, no committed tokens.
6. Preview send / receive, verified from the indexer, local proving on `:6301`.
7. DApp Connector (`window.midnight`) and an approval screen, tested against Kshot's Preview dApps.
8. Hardening and an independent review. Mainnet only after that, and only if the owner decides.

## What this audit did not do

- Did not run a wallet, a proof server, or an indexer.
- Did not hit Preview, Preprod, or Mainnet with keys.
- Did not sign up for Blockfrost or use a faucet.
- Did not load or execute the Gemini design suite.
- Did not review Lace or any other wallet's source for copy.

## Footer

Independent builder — not affiliated with the Midnight Foundation or IOG.

- @kshot9000
- Cardano: addr1q8hnl6vl5a6k3rw3n5g3jtte696zcl76kfatzv7gpswa9r0dj7fma6klq55y4ffm7tf0em09udnyhuk4ah92pl5x9jpqjae44v
- Midnight shielded: mn_shield-addr1k5vrk8kh4cj9l6cetlumrjy3w0l9p5tt9mux4mnn2pxn6ck70hlrxasc88v202l8w0c4ne5r03du7s4pxawd6r54a2sw0rgnq253lgsdksa2q
