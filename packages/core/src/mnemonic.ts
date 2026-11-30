import {
  generateMnemonic,
  mnemonicToSeed,
  validateMnemonic,
} from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";
import { MnemonicError } from "./errors.js";

/** BIP39 entropy for a 24-word mnemonic. */
export const MNEMONIC_STRENGTH_BITS = 256;
export const MNEMONIC_WORD_COUNT = 24;

export type NormalizedMnemonic = {
  phrase: string;
  words: string[];
};

/**
 * Create a new 24-word English BIP39 mnemonic.
 * The caller must show it once, confirm backup, and then store only
 * an encrypted vault. Never log or commit the result.
 */
export function generateWalletMnemonic(): string {
  return generateMnemonic(wordlist, MNEMONIC_STRENGTH_BITS);
}

/**
 * Normalize whitespace/case and check the BIP39 checksum and wordlist.
 * Returns the canonical space-separated phrase.
 */
export function normalizeMnemonic(input: string): NormalizedMnemonic {
  if (typeof input !== "string") {
    throw new MnemonicError("Mnemonic is required.");
  }
  const words = input
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 0);

  if (words.length === 0) {
    throw new MnemonicError("Mnemonic is required.");
  }
  if (words.length !== MNEMONIC_WORD_COUNT) {
    throw new MnemonicError(
      `Mnemonic must be ${MNEMONIC_WORD_COUNT} words (got ${words.length}).`,
    );
  }

  const phrase = words.join(" ");
  if (!validateMnemonic(phrase, wordlist)) {
    throw new MnemonicError("Mnemonic failed checksum or wordlist validation.");
  }
  return { phrase, words };
}

export function isValidMnemonic(input: string): boolean {
  try {
    normalizeMnemonic(input);
    return true;
  } catch {
    return false;
  }
}

/**
 * BIP39 seed (64 bytes) from a mnemonic and optional passphrase.
 * The passphrase is never stored in the vault; the user must supply
 * it again to unlock if they set one.
 */
export async function mnemonicToMasterSeed(
  mnemonic: string,
  passphrase = "",
): Promise<Uint8Array> {
  const { phrase } = normalizeMnemonic(mnemonic);
  return mnemonicToSeed(phrase, passphrase);
}

/** Overwrite a buffer Shade owns. Does not guarantee the bytes leave RAM. */
export function wipeBytes(bytes: Uint8Array | undefined | null): void {
  if (!bytes) return;
  bytes.fill(0);
}
