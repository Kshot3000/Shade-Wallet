# Grok Feed — Shade Wallet

Grok swarm task packets for Shade Wallet. Claim-first: note your
claim (task id + branch) in the PR and on the board before starting.
Branches: `grok/<task-id>-<slug>` · PR titles: `Grok: <task name>`

Rules for every task: Preview / testnet only, no real funds or
personal wallets, no personal information about Kyle in any file,
honest labelling (simulated ≠ live), and quote only numbers you
actually observed. Read `docs/PLAN.md` and `design/AUDIT.md` first.

---

## GROK-SHADE-1 — Wallet stack research sweep

**Deliverable:** `research/wallet-stack.md` via PR.

Verify against upstream docs / repos (cite sources with URLs and
the date checked):

- Midnight Wallet SDK: current version, what it does (sync, shielded
  + unshielded, DUST), browser / extension suitability
- DApp Connector API: current version, how a wallet exposes itself
  to dApps, how existing wallets implement it
- How Lace (Midnight edition) and any other live Midnight wallets
  structure their extension (public info only)
- Recommendation: SDK-inside-Shade + Connector-as-interface, or the
  reverse — with the evidence for the call

This feeds the Phase 0 architecture decision. Research only — no code.

## GROK-SHADE-2 — Design component inventory

**Deliverable:** `design/component-inventory.md` via PR.

From `design/gemini-suite/` (a mock — see `design/AUDIT.md`), inventory
every UI component worth rebuilding for real: name, where it appears,
what real data it would bind to in Phases 1–4, and which of the
audit's must-fix items touches it (invented tokens, fake success
flows, mainnet labelling, CDN use). Flag anything in the mock that
does not exist on Midnight and should not be rebuilt.

## GROK-SHADE-3 — Phase 1 QA checklist draft

**Deliverable:** `docs/qa/phase1-vault-checklist.md` via PR.

A test checklist (no code) for the Phase 1 vault flows: create wallet,
backup confirmation, wrong-password handling, lock / auto-lock,
unlock, import with a testnet seed, address display. Each item:
steps, expected result, and how Hermes could run it on a real PC
later. Testnet seeds only — invent example flows, never real seeds.
