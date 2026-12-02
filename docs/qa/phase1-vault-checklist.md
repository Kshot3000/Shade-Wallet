# Phase 1 QA checklist — vault, backup, lock, and addresses

Drafted 2026-11-30 for Shade Wallet Plan Phase 1 (extension shell +
local vault). This is a manual / assisted test checklist, not an
automated suite. Automated coverage lives in `npm test` and is
separate.

**Preview (testnet) only. Not mainnet-ready. Do not use a seed that
holds real funds. Never paste a production mnemonic into this build.**

Hermes' test lane is **OPEN** (Kyle, 2026-12-02 — she is un-paused
for all work except Athena) and she is the assigned operator for the
"On a real PC" steps, per council/feed/HERMES_FEED.md (T1 first). The
steps are written to be followed on a machine that can load an
unpacked Chrome / Brave extension.

## Fixtures (test-only)

Use only official BIP39 **test vectors**, labelled test-only. They
are not secrets and must never be used with real funds.

- 24-word all-zero test vector (checksum word `art`):

  `abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon art`

- Test password used in unit tests: `test-only-password` (or any
  password of at least 8 characters invented for the session).
- Wrong password example: `wrong-password`.

Do not invent a "realistic" 24-word phrase. If a new fixture is
needed, take it from the BIP39 test vectors and label it test-only.

On Preview (testnet), this test-vector wallet is expected to encode
these Bech32m addresses (verified offline against the official codec
in unit tests):

- Unshielded: `mn_addr_preview19kxg8sxrsty37elmm6yd68tuy7prryjst2r48eapf2fdtd8z4gpq8xczf2`
- Shielded: `mn_shield-addr_preview1jsy2ala7ahrtndz7r0xxy8g6yulmvlmhmclkt0amrq2dsnutv5j08tnsd0egept2gpmfpdrgpqd87ksj8efr2qdknapet27d0cvsx2cy9mucu`
- DUST: `mn_dust_preview1wwd54rhuw4nqajtn34qjslfk0hdc6jlspdkqvvlmmjrsuckpzurpwp4004g`

## Setup for a real-PC run

1. From a clone of this repo: `npm install`, then `npm test`
   (expect the current tree's unit tests to pass), then
   `npm run build:extension`.
2. In Chrome or Brave: `chrome://extensions` → Developer mode →
   Load unpacked → select `apps/extension/dist`.
3. Confirm the popup header shows **Preview (testnet)**.
4. The unlocked session lives only in the popup. Closing the popup
   locks the wallet. Auto-lock is 15 minutes of idle time in an
   open popup.

## Cases

### 1. Create a new testnet wallet

- **Steps:** Open the popup → Create wallet → enter a new password
  of at least 8 characters, confirm it, submit.
- **Expected:** The popup shows a 24-word English phrase once, with
  a warning not to use it on mainnet or share it. The phrase is not
  written to `chrome.storage.local` in plaintext. The network label
  remains Preview (testnet).
- **On a real PC:** After create, before confirming the backup, open
  the extension's storage inspector (`chrome.storage.local`) and
  confirm the stored vault JSON does not contain any of the 24
  words or the password. The record's `networkId` is `preview`.

### 2. Backup confirmation

- **Steps:** From the "write down your secret phrase" screen, choose
  to confirm, then type a phrase that does **not** match. Then type
  the shown phrase exactly and confirm.
- **Expected:** A mismatch is refused and the wallet does not mark
  backup as confirmed. A match moves the wallet forward. The phrase
  is no longer shown in later screens.
- **On a real PC:** Repeat the mismatch first and screenshot or note
  the error. After a successful confirm, reload the popup: it should
  ask to unlock (or show the home screen only if this session is
  still unlocked), and must not re-display the mnemonic.

### 3. Wrong-password handling

- **Steps:** Lock the wallet if needed. On the unlock screen, enter
  a password that is not the one used at create / import.
- **Expected:** Unlock fails with an error. The vault is unchanged.
  A later correct password still unlocks. No mnemonic is written to
  storage as a result of the failed attempt.
- **On a real PC:** Try the wrong password three times, then the
  correct one. Confirm storage still has only the encrypted vault.

### 4. Lock

- **Steps:** Unlock, confirm Preview addresses are visible, then
  press Lock (or close the popup and reopen it).
- **Expected:** The session is locked. Addresses and balances are
  not shown. The next screen is Unlock. Secrets are not left on
  screen.
- **On a real PC:** Close the popup and reopen it. It must not still
  be unlocked. This is the intended MV3 behaviour: the popup holds
  the session, and close equals lock.

### 5. Auto-lock (15 minutes)

- **Steps:** Unlock and leave the popup open. Do not click or type
  in it. Wait 15 minutes, or for a faster check use the unit test
  that injects a clock (`apps/extension/test/controller.test.ts`).
- **Expected:** After 15 minutes of idle time the session locks.
  Activity (click / keydown) inside the popup resets the timer.
- **On a real PC:** The honest check is a 15-minute wait with the
  popup left open and idle. Do not shorten the production timer
  for a one-off manual run. The automated controller test covers
  the same policy with a 1-second injected interval.

### 6. Unlock

- **Steps:** With a confirmed vault stored, open the popup, enter
  the correct password, submit.
- **Expected:** The home screen appears, labelled Preview (testnet).
  Official Bech32m addresses for unshielded, shielded, and DUST are
  shown with the `mn_*_preview` prefixes. Mainnet addresses must not
  appear.
- **On a real PC:** Compare prefixes only (`mn_addr_preview1`,
  `mn_shield-addr_preview1`, `mn_dust_preview1`). For a newly created
  wallet the exact strings will differ from the test-vector
  addresses above.

### 7. Import the test-vector seed

- **Steps:** Remove any previous local vault (or use a fresh
  profile). Choose Import, paste the 24-word test vector from the
  fixtures section, set a password of at least 8 characters, import,
  then unlock.
- **Expected:** Import succeeds. After unlock, the three addresses
  match the Preview (testnet) test-vector addresses listed above
  exactly. The pasted mnemonic is not stored in plaintext.
- **On a real PC:** Use a temporary Chrome profile so you can discard
  the imported vault afterwards. Confirm the three addresses against
  this checklist, then remove the unpacked extension or clear
  `chrome.storage.local`.

### 8. Address display and network label

- **Steps:** On the unlocked home screen, read the network label and
  the three address rows.
- **Expected:** The label is **Preview (testnet)**, never "mainnet"
  and never an unlabelled "Preview". Unshielded, shielded, and DUST
  rows are distinct. Addresses are official Bech32m, not truncated
  in a way that hides the prefix.
- **On a real PC:** Copy each address out of the popup and confirm
  the HRP prefix by eye. Do not send funds during this Phase 1
  checklist.

## Automated checks that already exist

These do not replace the real-PC pass, but they should stay green
on the tree being tested:

- `npm test` — core vault / mnemonic / session / address codec, plus
  the extension controller (create, backup mismatch, import of the
  test vector, auto-lock with an injected clock, wrong password,
  Preview address prefixes).
- `npx tsc -p packages/core/tsconfig.json --noEmit` and
  `npx tsc -p apps/extension/tsconfig.json --noEmit`.
- `npm run build:extension` — required before a real-PC load of
  `apps/extension/dist`.

## Out of scope for this Phase 1 checklist

- Sending, signing, or broadcasting (including Preview send).
- Funding from the Preview faucet (that faucet uses a Cloudflare
  Turnstile captcha; do not sign up or bypass it from this checklist).
- DApp Connector approval (`window.midnight`).
- Mainnet. Mainnet stays gated.
- Real seeds, Blockfrost tokens, or any production credential.

A later checklist can cover Preview (testnet) balance sync and send
once those flows are ready to be marked done against live indexer
reads.
