import { describe, expect, it } from "vitest";
import { ConnectorError, MainnetGatedError, SessionError } from "../src/errors.js";
import { isValidMnemonic } from "../src/mnemonic.js";
import {
  createWallet,
  importWallet,
  unlockWallet,
} from "../src/session.js";
import { TEST_KDF, TEST_ONLY_MNEMONIC_24, TEST_PASSWORD } from "./helpers.js";

describe("session", () => {
  it("creates, unlocks, locks, and does not put the mnemonic in the vault JSON", async () => {
    const { vault, mnemonic } = await createWallet(TEST_PASSWORD, { testOnlyKdf: TEST_KDF });
    expect(isValidMnemonic(mnemonic)).toBe(true);
    expect(JSON.stringify(vault).includes(mnemonic)).toBe(false);

    const session = await unlockWallet(vault, TEST_PASSWORD, { networkId: "preview" });
    expect(session.networkLabel).toBe("Preview (testnet)");
    expect(session.revealMnemonic()).toBe(mnemonic);
    expect(session.proofServerUrl).toBe("http://127.0.0.1:6301");
    const seeds = session.exportSeeds();
    expect(seeds.shielded).toHaveLength(32);

    session.switchNetwork("simulated");
    expect(session.networkLabel).toBe("Simulated (simulated)");
    expect(() => session.switchNetwork("mainnet")).toThrow(MainnetGatedError);
    expect(session.networkId).toBe("simulated");

    session.lock();
    expect(session.locked).toBe(true);
    expect(() => session.revealMnemonic()).toThrow(SessionError);
    expect(() => session.exportSeeds()).toThrow(SessionError);
    expect(seeds.shielded.some((b) => b !== 0)).toBe(true); // copies are the caller's to wipe
  });

  it("imports the test-only mnemonic and refuses to unlock onto mainnet", async () => {
    const vault = await importWallet(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, {
      testOnlyKdf: TEST_KDF,
    });
    await expect(
      unlockWallet(vault, TEST_PASSWORD, { networkId: "mainnet" }),
    ).rejects.toThrow(MainnetGatedError);

    const session = await unlockWallet(vault, TEST_PASSWORD, {
      networkId: "undeployed",
      proofServerUrl: "http://localhost:6301",
    });
    expect(session.networkLabel).toBe("Undeployed (local)");
    expect(session.revealMnemonic()).toBe(TEST_ONLY_MNEMONIC_24);
    session.lock();
  });

  it("rejects unlock when the proof server is on port 6300", async () => {
    const vault = await importWallet(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, {
      testOnlyKdf: TEST_KDF,
    });
    await expect(
      unlockWallet(vault, TEST_PASSWORD, { proofServerUrl: "http://127.0.0.1:6300" }),
    ).rejects.toThrow(/6301/);
  });

  it("exposes Preview connector addresses and refuses them on simulated", async () => {
    const vault = await importWallet(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, {
      testOnlyKdf: TEST_KDF,
    });
    const session = await unlockWallet(vault, TEST_PASSWORD, { networkId: "preview" });
    const addresses = session.connectorAddresses();
    expect(addresses.networkId).toBe("preview");
    expect(addresses.unshielded.startsWith("mn_addr_preview1")).toBe(true);
    expect(addresses.shielded.startsWith("mn_shield-addr_preview")).toBe(true);
    expect(addresses.dust.startsWith("mn_dust_preview1")).toBe(true);
    expect(addresses.shieldedCoinPublicKey.startsWith("mn_")).toBe(true);
    expect(addresses.shieldedEncryptionPublicKey.startsWith("mn_")).toBe(true);
    session.switchNetwork("simulated");
    expect(() => session.connectorAddresses()).toThrow(ConnectorError);
    session.lock();
  });
});
