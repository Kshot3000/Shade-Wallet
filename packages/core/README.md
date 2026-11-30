# `@shade-wallet/core`

Core, network-free logic for Shade Wallet:

- 24-word BIP39 mnemonic create / validate / import
- Encrypted vault at rest (scrypt + AES-256-GCM)
- HD seeds via `@midnightntwrk/wallet-sdk-hd@4.0.0`
- Network catalog with honest labels and a mainnet gate
- Local proof-server default `http://127.0.0.1:6301` (never port 6300)
- Official Bech32m encode/decode for unshielded, shielded, and DUST addresses

This package does not talk to a chain, does not sign transactions, and
does not enable mainnet. Preview is a testnet. Simulated is simulated.

Do not put real seeds or passwords in tests, logs, or git. The test
mnemonic is the public BIP39 all-zero 24-word vector, labelled test-only.
