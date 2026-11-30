# Shade Wallet — Threat model (Phase 0 draft)

Drafted 2026-11-30. This is a starting model for the vault, the
approval flow, and the first public network (Preview / testnet). It is
not a completed review, and it does not make Shade safe for mainnet
funds.

A longer review belongs in Plan Phase 5, by someone other than the
author of the code under review.

## Assets

- Seed phrase and any BIP39 passphrase (the root of every key).
- Derived seeds and secret keys: unshielded signing key, shielded
  (Zswap) secrets, DUST secret, viewing keys.
- The encrypted vault at rest, and the password that opens it.
- Unshielded, shielded, and DUST balances, and transaction history.
- dApp connection grants (which site, which network, which address).
- Proof-server traffic (shielded preimages and witness data).

## In scope for Shade v1

- A browser extension (plus a companion onboarding page) that holds
  keys on the user's device.
- Preview (testnet) first; `undeployed` / `simulated` for local work.
- Preprod (testnet) only with a user-supplied Blockfrost token, never
  stored in this repo.
- Talking to dApps through the official DApp Connector API.

## Out of scope (v1 does not claim to defend these)

- A compromised operating system, browser, or extension runtime.
- Hardware-wallet grade isolation, or protection against a physical
  attacker who already has the unlocked device and the password.
- Guaranteeing that seed bytes are gone from process memory. JavaScript
  and WebAssembly cannot promise that; the official HD package says the
  same. Shade will drop references and wipe buffers it owns, and will
  not pretend that is a secure enclave.
- Compromised or malicious remote proof servers, if the user points
  Shade at one. The default is a local server.
- Preprod/Mainnet provider outages, Blockfrost quota, or a leaked
  Blockfrost token (a token is not a wallet key, but it can drain quota
  and expose request metadata).
- Social engineering that happens entirely outside the extension
  (phone scams, fake "support" chats).

## Actors and risks

### Malicious or sloppy dApp

A site can ask to connect, request balances, and present a transaction
to be balanced or submitted. Risks: over-broad permissions, misleading
names, transaction fields the UI does not decode, silent network
switching, "sign this message" that is actually a spend.

**Shade will:** show a clear approval screen (amounts, recipient,
contract, shielded vs unshielded, DUST fee, network label); keep a
connected-sites list with revoke; refuse `mainnet` connects while
mainnet is gated; never expose the seed or password to the page.

**Shade will not:** make a hostile page safe if the user approves a
transaction they do not understand.

### Phishing and fake wallets

Look-alike extensions, fake popups, and pages that ask for a seed.

**Shade will:** never ask for a seed except in the extension's own
import flow; never put a seed in a URL, a content-script message, or
the official support channels documented here; label testnet and
simulated states honestly so a mock is not mistaken for mainnet.

**Shade will not:** stop the user from typing a seed into a different
website or a fake extension.

### Clipboard and address poisoning

An attacker copies a look-alike address, or a previously seen address
with a similar prefix.

**Shade will (Phase 3+):** show the full address, the network prefix,
and (later) an address book. Truncation, if any, must keep a unique
prefix and suffix.

### Vault theft at rest (stolen profile / disk)

If the encrypted vault is copied off the machine.

**Shade will:** use a slow KDF and authenticated encryption
(scrypt + AES-256-GCM in the first core); reject empty passwords;
never write plaintext seeds to disk, logs, or git.

**Shade will not:** survive a weak password, or a password typed into
malware.

### Extension supply chain

A malicious dependency, a trojanized build, or a compromised release
channel.

**Shade will (Phase 5):** pin dependencies, avoid runtime CDNs in the
shipped extension, and aim for a reproducible build. The Gemini mock's
Tailwind / Google Fonts CDNs are not acceptable in a shipped wallet.

**Shade will not:** be fully protected until that review lands. Early
development builds are for testnet keys only.

### Compromised or remote proof server

Shielded proving sends private preimage data to the proof server. A
remote server can see that data. Official docs put the server on
`localhost`. In this repo, local checks use **port 6301, never 6300**.

**Shade will:** default to `http://127.0.0.1:6301`; make any non-loopback
proof-server URL an explicit, warned choice; never put proof-server
traffic on a public host by default.

### Network confusion

Showing Preview balances as if they were Mainnet, mixing keys across
networks, or signing a mainnet transaction during development.

**Shade will:** label `preview` and `preprod` as testnet, `undeployed`
as local, `simulated` as simulated, and `mainnet` as mainnet; keep
mainnet sync, sign, and broadcast behind a gate that is off until
Phase 5 and an explicit owner decision; refuse to treat a design-mock
balance as real.

### Clipboard, logs, crash reports, and telemetry

**Shade will:** not log seeds, passwords, or secret keys; not add
telemetry in v1; not include crash reporters that upload vault
material.

### "Support" and social posts

**Shade will:** not ask users to DM seeds or screenshots of seeds.
There is no official support inbox in this draft that should ever
receive a seed.

## Residual risk (accept for now, revisit in Phase 5)

- No independent audit yet.
- No reproducible release process yet.
- Browser-extension storage is only as strong as the password and the
  browser profile.
- First Preview sync, DUST registration, and proving have not been
  verified in this repo.
- Preprod/Mainnet depend on a third-party indexer/RPC (Blockfrost)
  unless the user runs their own.

## Footer

Independent builder — not affiliated with the Midnight Foundation or IOG.

- @kshot9000
- Cardano: addr1q8hnl6vl5a6k3rw3n5g3jtte696zcl76kfatzv7gpswa9r0dj7fma6klq55y4ffm7tf0em09udnyhuk4ah92pl5x9jpqjae44v
- Midnight shielded: mn_shield-addr1k5vrk8kh4cj9l6cetlumrjy3w0l9p5tt9mux4mnn2pxn6ck70hlrxasc88v202l8w0c4ne5r03du7s4pxawd6r54a2sw0rgnq253lgsdksa2q
