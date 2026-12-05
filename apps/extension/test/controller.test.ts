import { describe, expect, it } from "vitest";
import { isEncryptedVault, type PrfProvider, PRF_UNAVAILABLE_MESSAGE, decodeRecoveryCode } from "@shade-wallet/core";
import { ExtensionWallet } from "../src/controller.js";
import { MemoryWalletStore } from "../src/storage.js";

/** Public BIP39 24-word test vector. Test-only — not a funded wallet. */
const TEST_ONLY_MNEMONIC_24 =
  "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon art";
const TEST_PASSWORD = "test-only-password";

describe("extension wallet controller", () => {
  it("creates a vault, requires backup confirmation, then unlocks on Preview (testnet)", async () => {
    const store = new MemoryWalletStore();
    const wallet = new ExtensionWallet(store, { autoLockMs: 15 * 60 * 1000 });
    await wallet.hydrate();
    expect(wallet.snapshot().screen).toBe("welcome");
    expect(wallet.snapshot().networkLabel).toBe("Preview (testnet)");
    expect(wallet.snapshot().note).toMatch(/testnet/i);

    await wallet.create(TEST_PASSWORD);
    const shown = wallet.pendingMnemonic();
    expect(shown?.split(" ")).toHaveLength(24);
    expect(wallet.snapshot().screen).toBe("show-backup");
    expect(wallet.snapshot().mnemonicToConfirm).toBe(shown);

    const stored = await store.read();
    expect(stored).not.toBeNull();
    expect(isEncryptedVault(stored!.vault)).toBe(true);
    expect(JSON.stringify(stored).includes(shown!)).toBe(false);
    expect(stored!.backupConfirmed).toBe(false);
    expect(stored!.networkId).toBe("preview");

    await expect(wallet.confirmBackup("abandon abandon abandon")).rejects.toThrow(/does not match/i);
    await wallet.confirmBackup(shown!);
    expect((await store.read())!.backupConfirmed).toBe(true);

    wallet.lock();
    expect(wallet.snapshot().screen).toBe("unlock");
    await wallet.unlock(TEST_PASSWORD);
    const snap = wallet.snapshot();
    expect(snap.screen).toBe("home");
    expect(snap.locked).toBe(false);
    expect(snap.networkLabel).toBe("Preview (testnet)");
    expect(snap.addresses?.unshielded.startsWith("mn_addr_preview1")).toBe(true);
    expect(snap.addresses?.shielded.startsWith("mn_shield-addr_preview1")).toBe(true);
    expect(snap.addresses?.dust.startsWith("mn_dust_preview1")).toBe(true);
    expect(snap.balances).toBeNull();
  });

  it("imports the test-vector mnemonic and auto-locks after idle time", async () => {
    const store = new MemoryWalletStore();
    let now = 1_000_000;
    const wallet = new ExtensionWallet(store, {
      autoLockMs: 1_000,
      now: () => now,
    });
    await wallet.importFromMnemonic(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD);
    await wallet.unlock(TEST_PASSWORD);
    expect(wallet.snapshot().screen).toBe("home");
    expect(wallet.snapshot().addresses?.unshielded.startsWith("mn_addr_preview1")).toBe(true);

    now += 999;
    expect(wallet.checkAutoLock()).toBe(false);
    expect(wallet.snapshot().locked).toBe(false);

    now += 2;
    expect(wallet.checkAutoLock()).toBe(true);
    expect(wallet.snapshot().screen).toBe("unlock");
    expect(wallet.snapshot().addresses).toBeNull();
    expect(wallet.snapshot().balances).toBeNull();
  });

  it("rejects a wrong unlock password and does not store the mnemonic", async () => {
    const store = new MemoryWalletStore();
    const wallet = new ExtensionWallet(store);
    await wallet.importFromMnemonic(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD);
    await expect(wallet.unlock("wrong-password")).rejects.toThrow();
    const stored = JSON.stringify(await store.read());
    expect(stored.includes(TEST_ONLY_MNEMONIC_24)).toBe(false);
    expect(stored.toLowerCase().includes(TEST_PASSWORD.toLowerCase())).toBe(false);
  });

  it("wires an injected Preview (testnet) sync into the snapshot", async () => {
    const store = new MemoryWalletStore();
    const wallet = new ExtensionWallet(store, {
      syncBalances: async () => ({
        networkId: "preview",
        networkLabel: "Preview (testnet)",
        kind: "testnet",
        source: "preview-indexer",
        synced: true,
        asOf: "2026-11-30T10:22:00.000Z",
        unshielded: {
          tokens: [
            {
              tokenType: "0000000000000000000000000000000000000000000000000000000000000000",
              amount: "5000",
              isNight: true,
            },
          ],
        },
        shielded: { tokens: [] },
        dust: { amount: "0", coinCount: 0, registration: "no-night", registeredNightCount: 0, unregisteredNightCount: 0, generation: null },
        progress: { unshielded: null, shielded: null, dust: null },
        activity: [],
      }),
    });
    await wallet.importFromMnemonic(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD);
    await wallet.unlock(TEST_PASSWORD);
    expect(wallet.snapshot().balances).toBeNull();
    const balances = await wallet.syncBalances();
    expect(balances.networkLabel).toBe("Preview (testnet)");
    expect(balances.kind).toBe("testnet");
    expect(wallet.snapshot().balances?.unshielded.tokens[0]?.amount).toBe("5000");
    expect(await store.readBalances()).toEqual(balances);
    expect(JSON.stringify(await store.read()).includes(TEST_ONLY_MNEMONIC_24)).toBe(false);
  });

  it("snapshots Preview connector addresses only after unlock", async () => {
    const store = new MemoryWalletStore();
    const wallet = new ExtensionWallet(store);
    await wallet.importFromMnemonic(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD);
    expect(() => wallet.connectorAddresses()).toThrow(/Unlock/);
    await wallet.unlock(TEST_PASSWORD);
    const addresses = wallet.connectorAddresses();
    expect(addresses.networkId).toBe("preview");
    expect(addresses.unshielded.startsWith("mn_addr_preview1")).toBe(true);
    wallet.lock();
    expect(() => wallet.connectorAddresses()).toThrow(/Unlock/);
  });

  it("sends unshielded tNIGHT through an injected Preview (testnet) sender", async () => {
    const store = new MemoryWalletStore();
    const wallet = new ExtensionWallet(store, {
      sendUnshielded: async (_mnemonic, destination, amount) => ({
        networkId: "preview",
        networkLabel: "Preview (testnet)",
        kind: "testnet",
        channel: "unshielded",
        from: "mn_addr_preview1from",
        to: destination,
        amount: amount.toString(),
        tokenType: "0000000000000000000000000000000000000000000000000000000000000000",
        txId: "00abc123",
        transaction: {
          networkId: "preview",
          networkLabel: "Preview (testnet)",
          kind: "testnet",
          identifier: "00abc123",
          hash: "aa".repeat(32),
          indexerId: 1,
          protocolVersion: 2001100,
          blockHeight: 10,
          blockHash: "bb".repeat(32),
          blockTimestampMs: 1796036250000,
          createdOutputs: [],
          spentOutputs: [],
        },
      }),
    });
    await wallet.importFromMnemonic(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD);
    await wallet.unlock(TEST_PASSWORD);
    const result = await wallet.sendUnshielded(
      "mn_addr_preview19kxg8sxrsty37elmm6yd68tuy7prryjst2r48eapf2fdtd8z4gpq8xczf2",
      1_000_000n,
    );
    expect(result.networkLabel).toBe("Preview (testnet)");
    expect(result.kind).toBe("testnet");
    expect(result.amount).toBe("1000000");
    expect(wallet.snapshot().lastSend?.txId).toBe("00abc123");
    expect(wallet.snapshot().balances).toBeNull();
    wallet.lock();
    await expect(
      wallet.sendUnshielded(
        "mn_addr_preview19kxg8sxrsty37elmm6yd68tuy7prryjst2r48eapf2fdtd8z4gpq8xczf2",
        1n,
      ),
    ).rejects.toThrow(/Unlock/);
  });

  it("estimates a DUST fee through an injected simulated estimator before signing", async () => {
    const store = new MemoryWalletStore();
    const wallet = new ExtensionWallet(store, {
      estimateFee: async (_mnemonic, destination, amount) => ({
        networkId: "preview",
        networkLabel: "Preview (testnet)",
        kind: "simulated",
        source: "simulated",
        fee: "42000000000000",
        to: destination,
        amount: amount.toString(),
      }),
    });
    await wallet.importFromMnemonic(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD);
    await wallet.unlock(TEST_PASSWORD);
    const estimate = await wallet.estimateUnshieldedFee(
      "mn_addr_preview19kxg8sxrsty37elmm6yd68tuy7prryjst2r48eapf2fdtd8z4gpq8xczf2",
      1_000_000n,
    );
    expect(estimate.kind).toBe("simulated");
    expect(estimate.source).toBe("simulated");
    expect(estimate.fee).toBe("42000000000000");
    expect(wallet.snapshot().feeEstimate?.fee).toBe("42000000000000");
    wallet.lock();
    await expect(
      wallet.estimateUnshieldedFee(
        "mn_addr_preview19kxg8sxrsty37elmm6yd68tuy7prryjst2r48eapf2fdtd8z4gpq8xczf2",
        1n,
      ),
    ).rejects.toThrow(/Unlock/);
  });
  it("sends shielded tNIGHT through an injected Preview (testnet) sender", async () => {
    const store = new MemoryWalletStore();
    const wallet = new ExtensionWallet(store, {
      sendShielded: async (_mnemonic, destination, amount) => ({
        networkId: "preview",
        networkLabel: "Preview (testnet)",
        kind: "testnet",
        channel: "shielded",
        from: "mn_shield-addr_preview1from",
        to: destination,
        amount: amount.toString(),
        tokenType: "0000000000000000000000000000000000000000000000000000000000000000",
        txId: "00shielded123",
        transaction: {
          networkId: "preview",
          networkLabel: "Preview (testnet)",
          kind: "testnet",
          identifier: "00shielded123",
          hash: "aa".repeat(32),
          indexerId: 1,
          protocolVersion: 2001100,
          blockHeight: 11,
          blockHash: "bb".repeat(32),
          blockTimestampMs: 1796036250000,
          createdOutputs: [],
          spentOutputs: [],
        },
      }),
    });
    await wallet.importFromMnemonic(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD);
    await wallet.unlock(TEST_PASSWORD);
    const to =
      "mn_shield-addr_preview1jsy2ala7ahrtndz7r0xxy8g6yulmvlmhmclkt0amrq2dsnutv5j08tnsd0egept2gpmfpdrgpqd87ksj8efr2qdknapet27d0cvsx2cy9mucu";
    const result = await wallet.sendShielded(to, 1_000_000n);
    expect(result.channel).toBe("shielded");
    expect(result.kind).toBe("testnet");
    expect(result.txId).toBe("00shielded123");
    expect(wallet.snapshot().lastSend?.channel).toBe("shielded");
    wallet.lock();
    await expect(wallet.sendShielded(to, 1n)).rejects.toThrow(/Unlock/);
  });
});

describe("extension wallet controller — DUST registration action", () => {
  it("registers DUST through the injected fn and exposes the result in the snapshot", async () => {
    const store = new MemoryWalletStore();
    const wallet = new ExtensionWallet(store, {
      registerDust: async (_mnemonic, options) => {
        options?.onStatus?.("registering-dust");
        return {
          networkId: "preview",
          networkLabel: "Preview (testnet)",
          kind: "testnet",
          outcome: "registered",
          registeredNightCount: 0,
          unregisteredNightCount: 1,
          txId: "00dustreg123",
        };
      },
    });
    await wallet.importFromMnemonic(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD);
    await wallet.unlock(TEST_PASSWORD);
    const result = await wallet.registerDust();
    expect(result.outcome).toBe("registered");
    expect(result.txId).toBe("00dustreg123");
    const snap = wallet.snapshot();
    expect(snap.registeringDust).toBe(false);
    expect(snap.lastDustRegistration?.txId).toBe("00dustreg123");
    wallet.lock();
    expect(wallet.snapshot().lastDustRegistration).toBeNull();
    await expect(wallet.registerDust()).rejects.toThrow(/Unlock/);
  });

  it("surfaces a registration failure without claiming success", async () => {
    const store = new MemoryWalletStore();
    const wallet = new ExtensionWallet(store, {
      registerDust: async () => {
        throw new Error("Preview (testnet) DUST registration failed: boom");
      },
    });
    await wallet.importFromMnemonic(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD);
    await wallet.unlock(TEST_PASSWORD);
    await expect(wallet.registerDust()).rejects.toThrow(/DUST registration failed/);
    const snap = wallet.snapshot();
    expect(snap.registeringDust).toBe(false);
    expect(snap.dustRegisterError).toMatch(/DUST registration failed/);
    expect(snap.lastDustRegistration).toBeNull();
  });
});

describe("Shade Zone v1 (opt-in)", () => {
  const zone = { latitude: 41.8781, longitude: -87.6298, radiusMeters: 100 };

  it("leaves existing wallets on password-only unlock when they do not opt in", async () => {
    const store = new MemoryWalletStore();
    const wallet = new ExtensionWallet(store);
    await wallet.importFromMnemonic(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD);
    expect(wallet.snapshot().hasShadeZone).toBe(false);
    await wallet.unlock(TEST_PASSWORD);
    expect(wallet.snapshot().screen).toBe("home");
    expect(wallet.snapshot().shadeMode).toBe(false);
    const stored = JSON.stringify(await store.read());
    expect(stored.includes("latitude")).toBe(false);
    expect(stored.includes(String(zone.latitude))).toBe(false);
  });

  it("stores an encrypted Shade Zone and hides unlock until a passing location check", async () => {
    const store = new MemoryWalletStore();
    const wallet = new ExtensionWallet(store);
    await wallet.importFromMnemonic(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, { shadeZone: zone });
    const snap = wallet.snapshot();
    expect(snap.hasShadeZone).toBe(true);
    expect(snap.screen).toBe("unlock");
    expect(snap.shadeMode).toBe(false);

    const stored = JSON.stringify(await store.read());
    expect(stored.includes("latitude")).toBe(false);
    expect(stored.includes("longitude")).toBe(false);
    expect(stored.includes(String(zone.latitude))).toBe(false);
    expect(stored).toMatch(/shade-zone-v1/);

    await expect(wallet.unlock(TEST_PASSWORD)).rejects.toThrow(/Shade Zone/i);

    const denied = wallet.failShadeZone("permission-denied");
    expect(denied.ok).toBe(false);
    expect(wallet.snapshot().shadeMode).toBe(false);
    await expect(wallet.unlock(TEST_PASSWORD)).rejects.toThrow(/permission was denied/i);

    const outside = await wallet.checkShadeZone({
      latitude: zone.latitude + 0.01,
      longitude: zone.longitude,
      accuracyMeters: 15,
    });
    expect(outside.ok).toBe(false);
    expect(outside.reason).toBe("outside-zone");
    expect(wallet.snapshot().shadeMode).toBe(false);
    await expect(wallet.unlock(TEST_PASSWORD)).rejects.toThrow(/outside your Shade Zone/i);

    const inside = await wallet.checkShadeZone({
      latitude: zone.latitude,
      longitude: zone.longitude,
      accuracyMeters: 20,
    });
    expect(inside.ok).toBe(true);
    expect(wallet.snapshot().shadeMode).toBe(true);
    expect(wallet.snapshot().shadeZoneGate?.message).toMatch(/Shade Mode/);
    await wallet.unlock(TEST_PASSWORD);
    expect(wallet.snapshot().screen).toBe("home");
    expect(wallet.snapshot().shadeMode).toBe(true);
  });
});

function mockPrf(share = new Uint8Array(32).fill(5)): PrfProvider {
  return {
    async create() {
      return { credentialId: new Uint8Array([9, 9, 9]), share: new Uint8Array(share) };
    },
    async evaluate() {
      return new Uint8Array(share);
    },
  };
}

describe("Passkey 2FA v1 (WebAuthn PRF)", () => {
  it("does not change unlock for wallets that never enable 2FA", async () => {
    const store = new MemoryWalletStore();
    const wallet = new ExtensionWallet(store);
    await wallet.importFromMnemonic(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD);
    expect(wallet.snapshot().hasSecondFactor).toBe(false);
    await wallet.unlock(TEST_PASSWORD);
    expect(wallet.snapshot().screen).toBe("home");
    expect(wallet.snapshot().pendingRecoveryCode).toBeNull();
  });

  it("requires the PRF share or recovery code after enable, and refuses a no-PRF authenticator", async () => {
    const store = new MemoryWalletStore();
    const wallet = new ExtensionWallet(store);
    await wallet.importFromMnemonic(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD);
    await wallet.unlock(TEST_PASSWORD);

    const unavailable: PrfProvider = {
      async create() {
        throw new Error(PRF_UNAVAILABLE_MESSAGE);
      },
      async evaluate() {
        throw new Error(PRF_UNAVAILABLE_MESSAGE);
      },
    };
    await expect(wallet.enablePasskey(TEST_PASSWORD, unavailable)).rejects.toThrow(/PRF extension/);
    expect(wallet.snapshot().hasSecondFactor).toBe(false);

    const code = await wallet.enablePasskey(TEST_PASSWORD, mockPrf());
    expect(code.startsWith("shade-rc1:")).toBe(true);
    expect(wallet.snapshot().hasSecondFactor).toBe(true);
    expect(wallet.snapshot().pendingRecoveryCode).toBe(code);
    const stored = JSON.stringify(await store.read());
    expect(stored.includes(code)).toBe(false);
    expect(stored.includes(TEST_ONLY_MNEMONIC_24)).toBe(false);

    wallet.confirmRecoveryCodeSaved();
    expect(wallet.snapshot().pendingRecoveryCode).toBeNull();

    wallet.lock();
    await expect(wallet.unlock(TEST_PASSWORD)).rejects.toThrow(/passkey or recovery code/i);

    await wallet.unlock(TEST_PASSWORD, { recoveryCode: code });
    expect(wallet.snapshot().screen).toBe("home");

    wallet.lock();
    await wallet.unlockWithPasskey(TEST_PASSWORD, mockPrf());
    expect(wallet.snapshot().screen).toBe("home");

    wallet.lock();
    await expect(wallet.unlock(TEST_PASSWORD, { recoveryCode: "shade-rc1:AAAA" })).rejects.toThrow();
    expect(decodeRecoveryCode(code).length).toBe(32);
  });
});

describe("Shade Zone change delay (controller)", () => {
  const ZONE = { latitude: 41.8781, longitude: -87.6298, radiusMeters: 100 };
  const NEXT = { latitude: 40.1, longitude: -88.2, radiusMeters: 150 };
  const HOUR = 3_600_000;

  async function setup(now: { t: number }) {
    const store = new MemoryWalletStore();
    const wallet = new ExtensionWallet(store, { autoLockMs: 1e12, now: () => now.t });
    await wallet.importFromMnemonic(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, { shadeZone: ZONE });
    await wallet.hydrate();
    await wallet.checkShadeZone({ latitude: ZONE.latitude, longitude: ZONE.longitude, accuracyMeters: 10 });
    await wallet.unlock(TEST_PASSWORD);
    return { store, wallet };
  }

  it("requests a delayed change, shows it pending, and the old zone still gates after relock", async () => {
    const now = { t: 1_800_000_000_000 };
    const { wallet } = await setup(now);
    const state = await wallet.requestZoneChange(NEXT);
    expect(state.status).toBe("pending");
    expect(wallet.snapshot().zoneChange).toMatchObject({ status: "pending", action: "replace" });
    wallet.lock();
    expect(wallet.snapshot().zoneChange).toBeNull();
    // Old zone still gates: a fix at the NEXT location is refused.
    const far = await wallet.checkShadeZone({ latitude: NEXT.latitude, longitude: NEXT.longitude, accuracyMeters: 10 });
    expect(far.ok).toBe(false);
    const ok = await wallet.checkShadeZone({ latitude: ZONE.latitude, longitude: ZONE.longitude, accuracyMeters: 10 });
    expect(ok.ok).toBe(true);
  });

  it("applies the new zone at the next unlock after the delay", async () => {
    const now = { t: 1_800_000_000_000 };
    const { wallet } = await setup(now);
    await wallet.requestZoneChange(NEXT);
    wallet.lock();
    now.t += 48 * HOUR + 1;
    await wallet.checkShadeZone({ latitude: ZONE.latitude, longitude: ZONE.longitude, accuracyMeters: 10 });
    await wallet.unlock(TEST_PASSWORD);
    expect(wallet.snapshot().zoneChange).toMatchObject({ status: "none" });
    wallet.lock();
    expect((await wallet.checkShadeZone({ latitude: ZONE.latitude, longitude: ZONE.longitude, accuracyMeters: 10 })).ok).toBe(false);
    expect((await wallet.checkShadeZone({ latitude: NEXT.latitude, longitude: NEXT.longitude, accuracyMeters: 10 })).ok).toBe(true);
  });

  it("cancel clears the pending change", async () => {
    const now = { t: 1_800_000_000_000 };
    const { wallet, store } = await setup(now);
    await wallet.requestZoneChange(null);
    expect(wallet.snapshot().zoneChange).toMatchObject({ status: "pending", action: "remove" });
    await wallet.cancelZoneChange();
    expect(wallet.snapshot().zoneChange).toEqual({ status: "none" });
    expect((await store.read())!.vault.pendingZoneChange).toBeUndefined();
  });

  it("surfaces a tampered (backdated) record as invalid and does not apply it", async () => {
    const now = { t: 1_800_000_000_000 };
    const { wallet, store } = await setup(now);
    await wallet.requestZoneChange(null);
    const rec = (await store.read())!;
    const p = rec.vault.pendingZoneChange as { requestedAt: number; effectiveAt: number };
    p.requestedAt -= 49 * HOUR;
    p.effectiveAt -= 49 * HOUR;
    await store.write(rec);
    wallet.lock();
    await wallet.checkShadeZone({ latitude: ZONE.latitude, longitude: ZONE.longitude, accuracyMeters: 10 });
    await wallet.unlock(TEST_PASSWORD);
    expect(wallet.snapshot().zoneChange).toMatchObject({ status: "invalid", reason: "bad-mac" });
    expect(wallet.snapshot().hasShadeZone).toBe(true);
  });
});
