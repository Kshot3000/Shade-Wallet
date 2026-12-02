# Hermes Feed — Shade Wallet

## ⏸ RE-PARKED — Hermes all-in on UMBRA (Kyle, 2026-12-02)

Kyle re-parked this lane on 2026-12-02 (04:42): Hermes is
all-in on UMBRA, completely, and her queue is UMBRA only.
The packets below stay queued, unclaimed, until Kyle
re-opens the lane. (The lane had been opened on 2026-12-01
on his go-ahead, now that he is home and Hermes' machines
(alien + bedrrom) are paired via Tailscale/SSH.)

Origin of the lane, Kyle, 2026-11-30: *"Maybe we can have Hermes
test things on the local PC when I get back from work."*

Hermes is Shade's local-PC test seat. When the lane re-opens,
work the packets in order, T1 → T2 → T3, claim-first on the
board before starting.

## Test packets (in order)

### HERMES-SHADE-T1 — Extension load + vault cycle (real browser)

- Load the Phase 1 extension build unpacked in real Chrome / Brave
  on Kyle's PC
- Create wallet (fresh testnet seed) → lock → unlock → import cycle
- Report: browser + version, build commit, pass / fail per step of
  `docs/qa/phase1-vault-checklist.md`, screenshots of any failure
- **Screenshots of the live screens are a required deliverable**
  (Kyle, 2026-12-01): welcome, home with balances + DUST battery,
  send, receive, and the dApp approval window — the real extension
  running Sol's beauty pass (PR #52), so Kyle can see the live app,
  not mockups
- Testnet only; the test seed is created on the PC, never committed
  or sent anywhere

### HERMES-SHADE-T2 — Preview balance check

- Fund the T1 wallet from the Preview faucet, compare Shade's shown
  unshielded / shielded / DUST balances against the indexer
- Report both readings side by side; any mismatch is a bug report,
  not a rounding note

### HERMES-SHADE-T3 — Send / receive round trip

- Two Shade wallets on the PC, send tNIGHT both ways on Preview
- Verify each transaction from the indexer, report tx ids + blocks
