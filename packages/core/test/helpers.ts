/**
 * Official BIP39 24-word *test vector* mnemonic (entropy = all zeros
 * except the checksum). This is a well-known fixture used in BIP39
 * test suites. It is NOT a secret, it is NOT a funded wallet, and it
 * must never be used with real funds.
 *
 * 12-word form often seen: "abandon abandon ... about"
 * This is the 24-word form of the same all-zero entropy pattern.
 */
export const TEST_ONLY_MNEMONIC_24 =
  "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon art";

export const TEST_PASSWORD = "test-only-password";

/** Fast scrypt for unit tests that do many encrypt/decrypt cycles. */
export const TEST_KDF = { N: 1024 } as const;
