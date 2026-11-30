# Shade Wallet — Verified stack pins

Recorded 2026-11-30. These versions were checked against the npm registry
and against [docs.midnight.network](https://docs.midnight.network) (the
[compatibility matrix](https://docs.midnight.network/relnotes/support-matrix),
the [Wallet SDK 2.0.1 release notes](https://docs.midnight.network/relnotes/wallet/wallet-sdk-2-0-1.md),
and the [networks and environments](https://docs.midnight.network/guides/networks-and-environments)
guide). They must be re-checked at the start of each phase.

Nothing in this file claims that Shade already uses these packages. The
repo still has no wallet code at the time of this record.

**Re-verified 2026-11-30 (Phase 2 start, Muse builder loop):** npm
registry `latest` for every pin below still matches this record —
`@midnightntwrk/wallet-sdk` 2.0.1, `@midnightntwrk/wallet-sdk-facade`
5.0.1, `@midnightntwrk/wallet-sdk-hd` 4.0.0,
`@midnightntwrk/wallet-sdk-address-format` 4.0.1,
`@midnightntwrk/ledger-v9` 1.0.2, `@midnight-ntwrk/midnight-js` 5.0.1,
`@midnightntwrk/dapp-connector-api` 4.1.0. No mismatch; the shared
Midnight Dapps stack matrix stays aligned. The live Preview indexer
also answered the Phase 2 slice-1 block queries on 2026-11-30
(latest block height 336047, protocolVersion 2001100).

## Current pins (ledger 9)

Mainnet, Preview, and Preprod all run ledger 9 (`9.1.0.1` on the
networks; client packages use `@midnightntwrk/ledger-v9` `1.0.2`).
Preview relaunched as a new chain on 7 November 2026. Preprod upgraded
in place on 9 November 2026.

| Piece | Version | Source |
|---|---|---|
| Wallet SDK (barrel) | 2.0.1 | npm `@midnightntwrk/wallet-sdk`; docs matrix |
| Wallet SDK facade | 5.0.1 | npm `@midnightntwrk/wallet-sdk-facade`; 2.0.1 notes |
| Wallet SDK HD | 4.0.0 | npm `@midnightntwrk/wallet-sdk-hd` (pulled by the barrel) |
| Address format | 4.0.1 | npm `@midnightntwrk/wallet-sdk-address-format` |
| Dust wallet | 5.1.0 | 2.0.1 notes |
| Shielded / unshielded wallets | 4.0.1 | 2.0.1 notes |
| Indexer / node / prover clients | 2.0.1 | 2.0.1 notes |
| Ledger v9 client | 1.0.2 | npm `@midnightntwrk/ledger-v9`; 2.0.1 notes |
| Midnight.js | 5.0.1 | npm `@midnight-ntwrk/midnight-js`; docs matrix |
| DApp Connector API | 4.1.0 | npm `@midnightntwrk/dapp-connector-api`; docs matrix |
| Compact toolchain | 0.36.1 | docs matrix (`language_version` 0.28.0) |
| Compact.js | 3.0.2 | docs matrix |
| Compact runtime | 0.21.0 | docs matrix |
| Proof server | 9.0.2 | docs matrix; 2.0.1 notes |
| Indexer | 4.4.101 | docs matrix; 2.0.1 notes |
| Node | 2.1.101 | docs / 2.0.1 test stacks |
| Node.js (runtime) | 22+ | official network guide |

The 17 November 2026 client patch (Compact 0.36.1, Wallet SDK 2.0.1,
Midnight.js 5.0.1, proof server 9.0.2, ledger-v9 1.0.2) is the line the
docs tell wallets to move to. Ledger-v9 key material is unchanged
(circuit generation 10) from Wallet SDK 2.0.0, so no re-derivation is
needed for that bump.

## Package names — do not mix orgs

Midnight publishes two npm scopes. Shade will use the ones the current
docs and the Wallet SDK 2.0.1 barrel use:

- Wallet and connector packages: `@midnightntwrk/…` (no hyphen), e.g.
  `@midnightntwrk/wallet-sdk`, `@midnightntwrk/wallet-sdk-facade`,
  `@midnightntwrk/dapp-connector-api`.
- Midnight.js remains under `@midnight-ntwrk/…` (with a hyphen), e.g.
  `@midnight-ntwrk/midnight-js` 5.0.1.

A hyphenated `@midnight-ntwrk/wallet-sdk-facade` also exists on npm at
5.0.1. Shade should not depend on it. Use the no-hyphen facade that the
official barrel depends on.

Do not install a sub-package at the barrel's version number. Sub-packages
have their own lines (facade 5.0.1, HD 4.0.0, and so on). Prefer the
barrel `@midnightntwrk/wallet-sdk@2.0.1` and import from its exports
(`./facade`, `./hd`, `./address-format`, …) unless a pin is required.

## API notes that matter for a wallet

- `WalletFacade.init`, `waitForSyncedState`, `transferTransaction`,
  `signRecipe`, `finalizeRecipe`, `submitTransaction`, and
  `registerNightUtxosForDustGeneration` live on the facade.
- `balanceUnboundTransaction`, `balanceFinalizedTransaction`, and
  `tokenKindsToBalance` also live on `@midnightntwrk/wallet-sdk-facade@5.0.1`
  / Wallet SDK 2.0.1. They are not Midnight.js 5.0.1 APIs.
- HD derivation (`HDWallet`, `WalletSeeds.fromMasterSeed`, `Roles`) lives
  in `@midnightntwrk/wallet-sdk-hd@4.0.0`. Path:
  `m / 44' / 2400' / account' / role / index`. Roles: Night External `0`,
  Night Internal `1`, Dust `2`, Zswap `3`, ECDSA Unshielded `4`. Default
  unshielded role is `NightExternal` (works on both sides of the ledger 8/9
  boundary). `EcdsaUnshielded` is ledger 9 only.
- Bech32m address codecs live in `@midnightntwrk/wallet-sdk-address-format@4.0.1`.
  Prefixes are listed in [`networks` in the gap audit](GAP_AUDIT.md#networks).
- DApps talk to a wallet through `@midnightntwrk/dapp-connector-api@4.1.0`.
  Wallets inject `window.midnight[uuid]` as an `InitialAPI` (`rdns`,
  `name`, `icon`, `apiVersion`, `connect(networkId)`).

## Proof server port

Official docs show the local proof server at `http://localhost:6300`.
In this repo, **local proof-server checks use port 6301, never 6300**.
Shade's default will be `http://127.0.0.1:6301`. The official `:6300`
figure is recorded here only so the difference is explicit.

## Networks and endpoints

From the official environment reference (2026-11-30). Preview is
Midnight-hosted and needs no token. Preprod and Mainnet public RPC and
indexer are served by Blockfrost and need a per-network project token.
Midnight-hosted Preprod and Mainnet endpoints were retired (indexer
410 since 9 October 2026; RPC shut down 18 November 2026).

| Network | Kind | Node | Indexer | Token? |
|---|---|---|---|---|
| `undeployed` | local / simulated-adjacent | `http://localhost:9944` | `http://localhost:8088/api/v4/graphql` | no |
| `preview` | testnet | `https://rpc.preview.midnight.network` | `https://indexer.preview.midnight.network/api/v4/graphql` | no |
| `preprod` | testnet | `https://rpc.midnight-preprod.blockfrost.io` | `https://midnight-preprod.blockfrost.io/api/v0` | Blockfrost Preprod token (`nightpreprod…`) |
| `mainnet` | mainnet (gated in Shade) | `https://rpc.midnight-mainnet.blockfrost.io` | `https://midnight-mainnet.blockfrost.io/api/v0` | Blockfrost Mainnet token (`nightmainnet…`) |

WebSocket counterparts use `ws://` or `wss://` on the same hosts (Preview
indexer WS is `wss://indexer.preview.midnight.network/api/v4/graphql/ws`;
Blockfrost indexer WS is `/api/v0/ws`).

Faucets (testnet only, 5,000 tNIGHT per request, rate limited):

- Preview: https://faucet.preview.midnight.network/ or https://midnight-tmnight-preview.nethermind.dev/
- Preprod: https://midnight-tmnight-preprod.nethermind.dev/
- Mainnet: none
- undeployed: no faucet; genesis wallet and the local funding menu

Shade will not create Blockfrost accounts, will not commit tokens, and
will not request faucet funds that need a site sign-in. Preview is the
first public network because it needs no token. Preprod is supported
only when the user supplies a token at runtime. Mainnet stays gated.

## Footer

Independent builder — not affiliated with the Midnight Foundation or IOG.

- @kshot9000
- Cardano: addr1q8hnl6vl5a6k3rw3n5g3jtte696zcl76kfatzv7gpswa9r0dj7fma6klq55y4ffm7tf0em09udnyhuk4ah92pl5x9jpqjae44v
- Midnight shielded: mn_shield-addr1k5vrk8kh4cj9l6cetlumrjy3w0l9p5tt9mux4mnn2pxn6ck70hlrxasc88v202l8w0c4ne5r03du7s4pxawd6r54a2sw0rgnq253lgsdksa2q
