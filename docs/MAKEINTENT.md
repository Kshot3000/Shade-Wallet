# Why Shade does not support `makeIntent` in this build

Evaluated 2026-12-05 against DApp Connector API 4.1.0 and
WalletFacade 5.0.1 (the pins already in this repo). This is a
documentation finding, not a shipped feature. Preview (testnet)
only; mainnet stays gated.

## What the connector API asks for

`@midnightntwrk/dapp-connector-api` 4.1.0 declares:

```ts
makeIntent(
  desiredInputs: DesiredInput[],
  desiredOutputs: DesiredOutput[],
  options: { intentId: number | 'random'; payFees: boolean },
): Promise<{ tx: string }>
```

The comment in
`node_modules/@midnightntwrk/dapp-connector-api/dist/api.d.ts`
(lines 146–160) says the primary use case is to **init a swap**,
and that `intentId` is required:

- `1` — make sure no later merge runs this intent after earlier
  actions in the same transaction
- a specific number — assign that ledger segment id
- `"random"` — let the wallet pick a segment (for example for a swap)

Shade must either honor that option or refuse the method. Silently
dropping `intentId` would be a contract break.

## What WalletFacade 5.0.1 actually exposes

WalletFacade 5.0.1 has **no `makeIntent` method**. The public typings
in `@midnightntwrk/wallet-sdk-facade` 5.0.1 (`dist/index.d.ts`) list
transaction helpers such as `transferTransaction` (used by Shade's
`makeTransfer`), `initSwap`, `balanceUnprovenTransaction`,
`signRecipe`, `finalizeRecipe`, and `submitTransaction`. None of
them is named `makeIntent`, and none takes `intentId`.

The closest method is `initSwap`:

```ts
initSwap(
  desiredInputs: CombinedSwapInputs,
  desiredOutputs: CombinedSwapOutputs[],
  options: { ttl: Date; payFees?: boolean },
): Promise<UnprovenTransactionRecipe>
```

`CombinedSwapInputs` / `CombinedSwapOutputs` could be mapped from the
connector's `DesiredInput[]` / `DesiredOutput[]` in the same way
`makeTransfer` already maps outputs for `transferTransaction`. Input
shape is not the blocker.

The compiled `initSwap` implementation
(`wallet-sdk-facade/dist/index.js`, `async initSwap`) only
destructures `{ ttl, payFees = false }`. It then calls
`this.shielded.initSwap(..., ttl)` and
`this.unshielded.initSwap(..., ttl)`. There is no `intentId` or
`segmentId` parameter at either layer, so a caller cannot request
segment `1`, a specific id, or `"random"` through the facade.

## Decision

Shade will not implement connector `makeIntent` on WalletFacade
5.0.1. The method stays in `UNSUPPORTED_SIGN_METHODS` and the
existing refusal path (`unsupportedConnectorSignRefusal`) remains
in force for Preview (testnet) dApps.

A later WalletFacade release that accepts the connector's
`intentId: number | 'random'` option (or a documented equivalent
segment-id control that `initSwap` honors) would unblock a small
follow-up, behind the same per-origin approval screen as
`makeTransfer`. Until then, claiming `makeIntent` support would
misrepresent the API.

This finding does not change UI, storage keys, or any implemented
connector method. Mainnet stays refused.
