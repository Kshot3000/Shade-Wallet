# ADR 0001 — Phase 0 decisions

- Status: Accepted for development, 2026-11-30. The owner confirmed
  the MIT license on 2026-11-30. Mainnet enablement is still
  explicitly not decided.
- Context: [`docs/PLAN.md`](../PLAN.md) Phase 0, plus the
  [gap audit](../GAP_AUDIT.md) and [stack pins](../STACK.md).

These decisions unblock core wallet work. They can be revised with
another ADR if the owner wants a different form factor or stack.

## 1. Form factor

**Decision:** Browser extension first (Chrome / Brave, Manifest V3),
with a companion onboarding / recovery page that is part of the same
extension (not a hosted web wallet holding keys on a server).

A mobile app and a standalone website-as-wallet are later phases, as
already listed in the plan. The Gemini design frames stay a visual
reference only.

**Why:** This is the Phantom-shaped product the README already aims
at, and it is the right place to inject `window.midnight` for dApps.
A hosted web wallet would change the threat model (origin, XSS, server
compromise) and is out of scope for v1.

## 2. Wallet core

**Decision:** Shade holds keys in its own vault. Inside the extension
it uses the official Wallet SDK — barrel `@midnightntwrk/wallet-sdk@2.0.1`,
facade `@midnightntwrk/wallet-sdk-facade@5.0.1` — for sync, balances,
DUST, proving, and submit. dApps talk to Shade only through the
DApp Connector API `@midnightntwrk/dapp-connector-api@4.1.0`
(`window.midnight`).

Midnight.js 5.0.1 is for dApps and contracts. It is not the wallet
runtime. In particular, `balanceUnboundTransaction`,
`balanceFinalizedTransaction`, and `tokenKindsToBalance` are facade
APIs, not Midnight.js APIs.

Proposed connector `rdns`: `dev.kshot.shade`. Proposed display name:
`Shade Wallet`. Both can change before a public release, but should
then stay stable.

## 3. Key storage

**Decision:** A versioned encrypted vault, stored only on the device
(extension `storage.local` later; files and tests use the same format).

First implementation target (next engineering PR):

- 24-word BIP39 mnemonic, English wordlist.
- Optional BIP39 passphrase, entered at unlock, never stored in the
  vault.
- KDF: scrypt. Cipher: AES-256-GCM. Random salt and nonce.
- Unlock holds derived material in memory only. Lock drops references
  and wipes buffers Shade owns. Auto-lock policy default: 15 minutes
  idle (timer lives in the extension, not in the core format).
- No plaintext seeds in logs, git, or crash output.
- Test mnemonics are well-known BIP39 test vectors, clearly labelled
  test-only.

This is not a hardware enclave. See the [threat model](../THREAT_MODEL.md).

## 4. Networks

**Decision:**

- First public target: Midnight **Preview**, always labelled **testnet**.
- `undeployed` is labelled **local**. A Shade-only `simulated` mode is
  labelled **simulated** and never talks to a chain.
- `preprod` is labelled **testnet**. It requires a user-supplied
  Blockfrost token at runtime. Shade will not sign up for Blockfrost
  and will not commit tokens.
- `mainnet` is catalogued (endpoints and `mn_addr` / `mn_shield-addr` /
  `mn_dust` prefixes) but **gated**: no sync with wallet keys, no
  sign, no broadcast, and the connector must refuse `connect('mainnet')`
  until Plan Phase 5 is done and the owner opts in in writing.
- Keys and balances for different networks are never shown as one
  mixed list.
- Local proof-server default: `http://127.0.0.1:6301`, never `:6300`
  for checks in this project.

## 5. License

**Decision (owner, 2026-11-30):** MIT. Copyright (c) 2026 Kshot
Applications. The license text is in the root `LICENSE` file, and
package manifests set `"license": "MIT"`.

An earlier draft of this ADR proposed Apache-2.0 to match official
Midnight packages. The owner chose MIT instead.

## 6. Threat model

**Decision:** The draft in [`docs/THREAT_MODEL.md`](../THREAT_MODEL.md)
is the working model for v1. Phase 5 still requires an independent
review before any mainnet consideration.

## CI (proposal only)

This repository has no GitHub Actions workflows, and this change does
not add any (the usual project token cannot update `.github/workflows`).

Proposed workflow, for the owner to add if they want CI:

- Trigger: pull requests and pushes to `main`.
- Runner: Node.js 22, `npm ci`, `npm test`.
- No secrets, no faucet, no mainnet, no wallet signing.

## Consequences

Engineering can start on the core package (mnemonic, vault, HD seeds,
network catalog, tests) without waiting on UI polish or Blockfrost.
The license is MIT, as confirmed by the owner on 2026-11-30.

Still needed from the owner before mainnet, and in some cases before
a public release: a security review, any Blockfrost token they choose
to use, faucet use in a browser if a captcha is required, and an
explicit mainnet decision.

## Footer

Independent builder — not affiliated with the Midnight Foundation or IOG.

- @kshot9000
- Cardano: addr1q8hnl6vl5a6k3rw3n5g3jtte696zcl76kfatzv7gpswa9r0dj7fma6klq55y4ffm7tf0em09udnyhuk4ah92pl5x9jpqjae44v
- Midnight shielded: mn_shield-addr1k5vrk8kh4cj9l6cetlumrjy3w0l9p5tt9mux4mnn2pxn6ck70hlrxasc88v202l8w0c4ne5r03du7s4pxawd6r54a2sw0rgnq253lgsdksa2q
