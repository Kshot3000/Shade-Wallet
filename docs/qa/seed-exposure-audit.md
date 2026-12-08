# Seed / password exposure audit (GROK-SHADE-38)

Phase 5 prep. Audited 2026-12-08 by Muse on the exact tree of
`main` at `14c8c45` (merge of PR #176), in a clean worktree.
Preview / testnet only — the only wallet material used anywhere in
this audit is the official BIP39 test vector in the test helpers,
which is public, unfunded, and labelled test-only in the
helpers file itself.

**Result: no exposure found.** The seed phrase, the vault
password, and the derived secret keys appear in exactly one place
in the shipped code paths: inside the extension's own wallet
session (popup / approval-window context, in memory, while
unlocked) and inside the encrypted vault blob at rest. They never
cross to a web page, never ride a connector or content-script
message, are never logged, never appear in a URL, and are never
written to storage in plaintext. The mechanical half of this audit
is pinned by `apps/extension/test/seed-exposure.test.ts` (6 tests);
this doc records the grep-level sweep behind it.

This is an audit, not the independent Phase 5 security review —
that stays an exit criterion in `docs/PLAN.md`.

## 1. Connector page messages (`window.midnight` traffic)

Surfaces swept: `apps/extension/src/connector/host.ts`,
`content.ts`, `inject.ts`, `messages.ts`, and
`apps/extension/src/background.ts`.

- A grep for secret-material identifiers (`mnemonic`, `password`,
  `master seed`, `seed phrase`, `private key`, case-insensitive)
  across all five files returns **0 hits**. The connector surface
  never names the material it must not carry.
- What the host actually returns to a page (host.ts `#read` +
  decisions): the approved public addresses (unshielded, shielded
  + its two public keys, DUST), token balances, the DUST balance,
  the static Preview configuration, connection status, transaction
  summaries/decisions, and the proving provider's results. Error
  payloads are serialized `DAppConnectorAPIError`s (code + reason).
- The mechanical test drives the host as a connected dApp —
  connect decision, all ten read methods, transaction pending
  requests / approved / rejected decisions, the proving grant and
  simulated prove/check results, and the error paths (unknown
  method, disconnected origin, mainnet refusal) — serializes every
  payload, and asserts none contains the test wallet's password,
  full mnemonic, any 3-word mnemonic window, or the master seed /
  three derived role seeds in hex or base64. The public unshielded
  address IS asserted present, so the scan is not vacuous.
- The content script (`content.ts`) forwards only the dApp's own
  `method` / `args` / `networkId` plus the frame's real origin, and
  posts back only the host's response. The injected page script
  (`inject.ts`) holds no wallet state at all.

## 2. Console / log calls

`grep -rn "console\." packages/core/src apps/extension/src
apps/desktop/src` returns **0 hits** — there is no logging call in
any shipped source file to leak into. (The desktop H8 packet asks
for a log-grep test on the Windows seat; on this tree there is
nothing to grep.) The source pin in the test file walks all three
source trees and fails if a `console.` call is introduced.

## 3. URL parameters

Exactly one URL in the extension carries a query string: the
approval window, `approve.html?requestId=<id>` (background.ts,
built with `encodeURIComponent`). The id is a random UUID minted
per request — it names a pending approval, nothing else.
`approve.ts` reads exactly one parameter, `requestId`. No secret
material is ever placed in a URL; the source pin fails if another
parameter is added to a `getURL` template or read in `approve.ts`.

## 4. Storage keys

The extension writes exactly three `chrome.storage.local` keys
(`apps/extension/src/storage.ts`):

| key | content |
| --- | --- |
| `shade-wallet/v1` | the stored wallet record — the **encrypted** vault blob (scrypt + AES-256-GCM; v2 adds the share wraps) plus `backupConfirmed` and the network id |
| `shade-wallet/v1/preview-balances` | the last synced public balances snapshot |
| `shade-wallet/v1/connector-approvals` | approved origins with their public addresses |

No `localStorage` / `sessionStorage` use exists in any shipped
source (0 grep hits). The desktop store (`apps/desktop`) uses the
same vault key and additionally wraps the vault record with
Electron `safeStorage` (DPAPI) when available. The mechanical test
asserts the stored vault blob's JSON contains no plaintext
mnemonic, password, or seed material, and pins the three key
constants so a fourth key cannot appear silently.

## 5. Where the secrets legitimately live (for the reviewer)

- `packages/core/src/session.ts` — `UnlockedSession` holds the
  mnemonic + derived seeds in memory after unlock; the controller
  (`apps/extension/src/controller.ts`) reveals the mnemonic from
  the session only to call the core sync/send functions inside the
  extension's own context. The background service worker's header
  states the rule it follows: "The unlocked session lives in the
  popup or the approval window, never here."
- The BIP39 passphrase, when set, is never stored (derive.ts).
- Derived seed buffers are wiped after facade start material is
  built (`wipeDerivedSeeds`); core docs state honestly that
  wiping is not a guarantee the bytes have left process memory.

## Open items

- None from this audit. A real hit would have been a red alert
  (stop, file on the board, no same-PR fix); there was none.
- The independent Phase 5 security review remains an exit
  criterion and is a Kyle-gated / outside step.
