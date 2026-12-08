# Dependency + reproducible-build audit (GROK-SHADE-19)

Phase 5 prep. Audited 2026-12-08 by Muse on the exact tree of
`main` at `61d5027` (merge of PR #170), in a clean worktree:
`npm ci` exit 0, lockfile v3, 343 packages in `package-lock.json`.
Preview / testnet only — nothing here touches a network wallet.

## 1. `npm audit` — BLOCKED in this sandbox (not run)

`npm audit --json` could not run from Muse's sandbox: the egress
proxy refuses the npm security-advisory endpoint
(`POST https://registry.npmjs.org/-/npm/v1/security/audits/quick`
→ `403 policy_denied`). That is an environment limit, not a clean
bill of health: **no advisory result is claimed either way.** The
audit must be re-run from a machine with normal registry access
(Hermes' PC seat, or CI once the GitHub Actions billing block is
fixed) before Phase 5's supply-chain exit item can be checked off.
Deprecation warnings seen during `npm ci` (informational only, not
vulnerabilities): `node-domexception@1.0.0`,
`@substrate/connect@0.8.11` (transitive, via the Polkadot.js stack
the Midnight SDK pulls in).

## 2. Reproducible extension build — VERIFIED

Two clean `npm run build:extension` runs from the same commit
(dist deleted between runs) produced **byte-identical output**:
all 18 files under `apps/extension/dist` match sha256-for-sha256
across both runs. Aggregate hash of the sorted per-file hash list:
`8d313fc7bb48410264f28b9bc1b449b3ac3733e1dc8733b43821504b0a508e4c`.
Key files:

| file | sha256 |
| --- | --- |
| popup.js | `f76499aaa5aa3b1200ea14f387c95a199b329c3e6aa4a17d1798832f6d05673e` |
| approve.js | `89289fd1dbc8e98a0b66c703260c79a58b70454a989e38ecdb372179102c097d` |
| background.js | `8b0cfee834cd077bd37747dfaa45057a2ad15b04d5ff332b2859d18026e12061` |
| content.js | `c7fe1d60bd0ccf050b53956711bb6b5c28feec18de2ecb9973b0f29377053878` |
| inject.js | `79434f53db4d26dfa66fca58677cd220baa1db9f111d1db3fbc0f849bc24ffc9` |
| manifest.json | `0d4b08f63ddd6c22312a587ac00dd7e118c462cb94e796413b027abfeac2f7bc` |
| midnight_ledger_wasm_v9_bg.wasm | `116a5e5a61b9e3e39ceed896b4b00b1cf2ca28a10a36af7a84e609ba6d3c59e2` |

## 3. Remote code in the shipped bundle — none loaded

- `popup.html` / `approve.html` load only local scripts
  (`popup.js`, `approve.js`, `type="module"`). No CDN or remote
  `<script src>` anywhere in `dist` (the Gemini mock's CDN use was
  not adopted).
- No dynamic `import("https://…")` and no `importScripts("…")`
  with a remote URL in any bundle file.
- The only remote endpoints present as strings are the configured
  Midnight network endpoints (Preview indexer/RPC, plus the
  catalogued Preprod/mainnet entries in the network registry —
  mainnet stays gated in code, no sync/sign/broadcast) and the
  local proof server `http://127.0.0.1:6301`. The many other
  `https://` strings in the bundles are Substrate chain-registry
  *data* inside the bundled Polkadot.js dependencies, never
  fetched by Shade code.
- Manifest CSP: `script-src 'self' 'wasm-unsafe-eval'; object-src
  'self'` — remote script execution is refused by policy, and
  `host_permissions` cover only the Preview indexer/RPC hosts.
- Code-generation constructs found in bundled dependencies
  (recorded, not hidden): the 10 `eval(` matches in `popup.js` /
  `approve.js` are the Effect library's `eval(fiber)` *method
  definitions*, not the global `eval`. Three real `new Function`
  sites exist: two are the standard wasm-bindgen glue shims that
  build functions from strings exported by the bundled Midnight
  ledger WASM itself, and one is msgpackr's optimized structure
  decoder codegen (built from the local structure definition).
  None of them loads or executes remote input; under the MV3 CSP
  above (`'self'`, no `'unsafe-eval'`), string-to-function
  construction in extension pages is blocked by the browser in
  any case — whether msgpackr's optimized path falls back
  cleanly at runtime is a real-browser question for Hermes' H1
  lane, not settled here.

## 4. Verified stack pins — unchanged

Installed versions read from the exact tree match
`docs/STACK.md`: Wallet SDK 2.0.1 / facade 5.0.1 / HD 4.0.0 /
address-format 4.0.1 / ledger-v9 1.0.2 / DApp Connector API
4.1.0. No dependency was upgraded or moved by this audit; no
lockfile or build fix proved necessary (the reproducible-build
check passed as-is).

## Open items this audit leaves

1. Run `npm audit` from an unrestricted machine and record the
   findings here (Hermes PC seat or restored CI).
2. Hermes H1 real-browser lane: confirm the packed extension's
   runtime behavior under the MV3 CSP (see §3, msgpackr note).
3. The independent security review remains a separate Phase 5
   exit criterion — this audit is not that review.
