import { describe, expect, it } from "vitest";
import {
  isEncryptedVault,
  type PrfProvider,
  PRF_UNAVAILABLE_MESSAGE,
  PRF_REQUIRED_FOR_NEW_WALLET_MESSAGE,
  attachShadeZone,
  decodeRecoveryCode,
  enableWebAuthnPrf,
  encryptVaultV2,
  importWallet,
} from "@shade-wallet/core";
import { ExtensionWallet, SHADE_ZONE_UNREMOVABLE_MESSAGE } from "../src/controller.js";
import { MemoryWalletStore } from "../src/storage.js";

/** Public BIP39 24-word test vector. Test-only — not a funded wallet. */
const TEST_ONLY_MNEMONIC_24 =
  "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon art";
const TEST_PASSWORD = "test-only-password";

/** Made-up test coordinates (Preview testnet tests only). */
const ZONE = { latitude: 41.8781, longitude: -87.6298, radiusMeters: 100 };
const INSIDE = { latitude: ZONE.latitude, longitude: ZONE.longitude, accuracyMeters: 10 };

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

function noPrf(): PrfProvider & { created: number } {
  const p = {
    created: 0,
    async create(): Promise<{ credentialId: Uint8Array; share: Uint8Array }> {
      p.created += 1;
      throw new Error(PRF_UNAVAILABLE_MESSAGE);
    },
    async evaluate(): Promise<Uint8Array> {
      throw new Error(PRF_UNAVAILABLE_MESSAGE);
    },
  };
  return p;
}

const BASELINE = () => ({ shadeZone: ZONE, prf: mockPrf() });

/** Import the test vector with the required baseline, then Zone check -> password -> passkey. */
async function importAndOpen(wallet: ExtensionWallet): Promise<void> {
  await wallet.importFromMnemonic(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, BASELINE());
  wallet.confirmRecoveryCodeSaved();
  await wallet.checkShadeZone(INSIDE);
  await wallet.unlockWithPasskey(TEST_PASSWORD, mockPrf());
}

/**
 * An older wallet stored before the baseline was required (written
 * straight to the store, as an earlier build would have).
 */
async function seedLegacyWallet(
  store: MemoryWalletStore,
  layers: { shadeZone?: boolean; passkey?: boolean } = {},
): Promise<string | null> {
  let vault = await importWallet(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD);
  let code: string | null = null;
  if (layers.passkey) {
    const enabled = await enableWebAuthnPrf(vault, TEST_PASSWORD, mockPrf());
    vault = enabled.vault;
    code = enabled.recoveryCode;
  }
  if (layers.shadeZone) vault = await attachShadeZone(vault, ZONE);
  await store.write({ vault, backupConfirmed: true, networkId: "preview" });
  return code;
}

describe("extension wallet controller", () => {
  it("creates a vault, requires backup confirmation, then unlocks on Preview (testnet)", async () => {
    const store = new MemoryWalletStore();
    const wallet = new ExtensionWallet(store, { autoLockMs: 15 * 60 * 1000 });
    await wallet.hydrate();
    expect(wallet.snapshot().screen).toBe("welcome");
    expect(wallet.snapshot().networkLabel).toBe("Preview (testnet)");
    expect(wallet.snapshot().note).toMatch(/testnet/i);

    await wallet.create(TEST_PASSWORD, BASELINE());
    const shown = wallet.pendingMnemonic();
    expect(shown?.split(" ")).toHaveLength(24);
    // Recovery code first (shown once), then the phrase backup.
    expect(wallet.snapshot().screen).toBe("show-recovery");
    expect(wallet.snapshot().mnemonicToConfirm).toBeNull();
    expect(wallet.snapshot().pendingRecoveryCode?.startsWith("shade-rc1:")).toBe(true);
    wallet.confirmRecoveryCodeSaved();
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
    expect(wallet.snapshot().missingBaseline).toEqual([]);
    await wallet.checkShadeZone(INSIDE);
    await wallet.unlockWithPasskey(TEST_PASSWORD, mockPrf());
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
    await importAndOpen(wallet);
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
    await wallet.importFromMnemonic(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, BASELINE());
    await wallet.checkShadeZone(INSIDE);
    await expect(wallet.unlockWithPasskey("wrong-password", mockPrf())).rejects.toThrow();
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
    await importAndOpen(wallet);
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
    await wallet.importFromMnemonic(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, BASELINE());
    expect(() => wallet.connectorAddresses()).toThrow(/Unlock/);
    await wallet.checkShadeZone(INSIDE);
    await wallet.unlockWithPasskey(TEST_PASSWORD, mockPrf());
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
    await importAndOpen(wallet);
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
    await importAndOpen(wallet);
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
    await importAndOpen(wallet);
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
    await importAndOpen(wallet);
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
    await importAndOpen(wallet);
    await expect(wallet.registerDust()).rejects.toThrow(/DUST registration failed/);
    const snap = wallet.snapshot();
    expect(snap.registeringDust).toBe(false);
    expect(snap.dustRegisterError).toMatch(/DUST registration failed/);
    expect(snap.lastDustRegistration).toBeNull();
  });
});

describe("Required baseline at create and import (Shade Zone + password + passkey PRF)", () => {
  it("create refuses without a Shade Zone and stores nothing", async () => {
    const store = new MemoryWalletStore();
    const wallet = new ExtensionWallet(store);
    const prf = noPrf();
    await expect(
      wallet.create(TEST_PASSWORD, { shadeZone: undefined as never, prf }),
    ).rejects.toThrow(/needs a Shade Zone/);
    expect(prf.created).toBe(0); // no orphan passkey
    expect(await store.read()).toBeNull();
    expect(wallet.snapshot().screen).toBe("welcome");
  });

  it("create refuses without a passkey provider (no password-only wallet)", async () => {
    const store = new MemoryWalletStore();
    const wallet = new ExtensionWallet(store);
    await expect(wallet.create(TEST_PASSWORD, { shadeZone: ZONE, prf: undefined as never })).rejects.toThrow(
      PRF_REQUIRED_FOR_NEW_WALLET_MESSAGE,
    );
    expect(await store.read()).toBeNull();
  });

  it("a device without passkey PRF cannot create a wallet: plain message, nothing stored, no TOTP", async () => {
    const store = new MemoryWalletStore();
    const wallet = new ExtensionWallet(store);
    const prf = noPrf();
    await expect(wallet.create(TEST_PASSWORD, { shadeZone: ZONE, prf })).rejects.toThrow(
      /cannot create a Shade wallet.*no TOTP or password-only option/,
    );
    expect(prf.created).toBe(1);
    expect(await store.read()).toBeNull();
    expect(wallet.pendingMnemonic()).toBeNull();
    expect(wallet.snapshot().screen).toBe("welcome");
  });

  it("a short password is refused before the passkey prompt", async () => {
    const wallet = new ExtensionWallet(new MemoryWalletStore());
    const prf = noPrf();
    await expect(wallet.create("short", { shadeZone: ZONE, prf })).rejects.toThrow(/at least 8/);
    expect(prf.created).toBe(0);
  });

  it("import enforces the same baseline (zone, then PRF) and stores nothing on refusal", async () => {
    const store = new MemoryWalletStore();
    const wallet = new ExtensionWallet(store);
    await expect(
      wallet.importFromMnemonic(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, { shadeZone: undefined as never, prf: mockPrf() }),
    ).rejects.toThrow(/needs a Shade Zone/);
    await expect(
      wallet.importFromMnemonic(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, { shadeZone: ZONE, prf: noPrf() }),
    ).rejects.toThrow(PRF_REQUIRED_FOR_NEW_WALLET_MESSAGE);
    await expect(
      wallet.importFromMnemonic("not a real phrase", TEST_PASSWORD, { shadeZone: ZONE, prf: noPrf() }),
    ).rejects.toThrow();
    expect(await store.read()).toBeNull();
  });

  it("an imported wallet has all three layers, shows the recovery code once, and stores no secrets", async () => {
    const store = new MemoryWalletStore();
    const wallet = new ExtensionWallet(store);
    await wallet.importFromMnemonic(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, BASELINE());
    const snap = wallet.snapshot();
    expect(snap.hasShadeZone).toBe(true);
    expect(snap.hasSecondFactor).toBe(true);
    expect(snap.missingBaseline).toEqual([]);
    expect(snap.screen).toBe("show-recovery");
    const code = snap.pendingRecoveryCode!;
    expect(code.startsWith("shade-rc1:")).toBe(true);
    const stored = JSON.stringify(await store.read());
    expect(stored.includes(code)).toBe(false);
    expect(stored.includes(TEST_ONLY_MNEMONIC_24)).toBe(false);
    expect(stored.includes(String(ZONE.latitude))).toBe(false);
    expect(stored).toMatch(/shade-zone-v1/);
    expect(stored).toMatch(/webauthn-prf/);
    wallet.confirmRecoveryCodeSaved();
    expect(wallet.snapshot().screen).toBe("unlock");
    // A reopened popup never shows the code again.
    await wallet.hydrate();
    expect(wallet.snapshot().pendingRecoveryCode).toBeNull();
  });

  it("unlock order: Shade Zone check -> Shade Mode -> password -> passkey", async () => {
    const store = new MemoryWalletStore();
    const wallet = new ExtensionWallet(store);
    await wallet.importFromMnemonic(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, BASELINE());
    const code = wallet.snapshot().pendingRecoveryCode!;
    wallet.confirmRecoveryCodeSaved();

    // 1. No Zone check yet: password + passkey are not even tried.
    let evaluated = 0;
    const counting: PrfProvider = { ...mockPrf(), evaluate: async () => { evaluated += 1; return new Uint8Array(32).fill(5); } };
    await expect(wallet.unlock(TEST_PASSWORD, { recoveryCode: code })).rejects.toThrow(/Shade Zone/);
    // 2. Outside the zone: still refused.
    const outside = await wallet.checkShadeZone({ ...INSIDE, latitude: ZONE.latitude + 0.01 });
    expect(outside.ok).toBe(false);
    await expect(wallet.unlockWithPasskey(TEST_PASSWORD, counting)).rejects.toThrow(/outside your Shade Zone/);
    // 3. Inside: Shade Mode.
    expect((await wallet.checkShadeZone(INSIDE)).ok).toBe(true);
    expect(wallet.snapshot().shadeMode).toBe(true);
    // 4. Password alone is not enough.
    await expect(wallet.unlock(TEST_PASSWORD)).rejects.toThrow(/passkey or recovery code/);
    // 5. Wrong password with the right passkey fails.
    await expect(wallet.unlockWithPasskey("wrong-password-1", counting)).rejects.toThrow();
    // 6. Password + passkey opens it.
    await wallet.checkShadeZone(INSIDE);
    await wallet.unlockWithPasskey(TEST_PASSWORD, counting);
    expect(wallet.snapshot().screen).toBe("home");
    expect(evaluated).toBeGreaterThan(0);
  });

  it("keeps the recovery-code path: zone + password + recovery code opens without the passkey", async () => {
    const store = new MemoryWalletStore();
    const wallet = new ExtensionWallet(store);
    await wallet.create(TEST_PASSWORD, BASELINE());
    const code = wallet.snapshot().pendingRecoveryCode!;
    wallet.confirmRecoveryCodeSaved();
    expect(decodeRecoveryCode(code).length).toBe(32);
    wallet.lock();
    await wallet.checkShadeZone(INSIDE);
    await expect(wallet.unlock(TEST_PASSWORD, { recoveryCode: "shade-rc1:AAAA" })).rejects.toThrow();
    await wallet.checkShadeZone(INSIDE);
    await wallet.unlock(TEST_PASSWORD, { recoveryCode: code });
    expect(wallet.snapshot().screen).toBe("confirm-backup"); // phrase backup still owed after a popup close
  });

  it("the Shade Zone cannot be removed (baseline); moving it still uses the delay", async () => {
    const store = new MemoryWalletStore();
    const wallet = new ExtensionWallet(store, { autoLockMs: 1e12 });
    await importAndOpen(wallet);
    await expect(wallet.requestZoneChange(null)).rejects.toThrow(SHADE_ZONE_UNREMOVABLE_MESSAGE);
    expect((await store.read())!.vault.pendingZoneChange).toBeUndefined();
    const state = await wallet.requestZoneChange({ latitude: 40.1, longitude: -88.2, radiusMeters: 150 });
    expect(state.status).toBe("pending");
  });
});

describe("Older wallets made before the baseline was required still open", () => {
  it("a password-only wallet still unlocks with the password and reports what it lacks", async () => {
    const store = new MemoryWalletStore();
    await seedLegacyWallet(store);
    const wallet = new ExtensionWallet(store);
    await wallet.hydrate();
    expect(wallet.snapshot().screen).toBe("unlock");
    expect(wallet.snapshot().hasShadeZone).toBe(false);
    expect(wallet.snapshot().missingBaseline).toEqual(["shade-zone", "passkey"]);
    await wallet.unlock(TEST_PASSWORD);
    expect(wallet.snapshot().screen).toBe("home");
    expect(wallet.snapshot().shadeMode).toBe(false);
  });

  it("a prototype wallet with only a zone keeps the zone gate, then password", async () => {
    const store = new MemoryWalletStore();
    await seedLegacyWallet(store, { shadeZone: true });
    const wallet = new ExtensionWallet(store);
    await wallet.hydrate();
    expect(wallet.snapshot().missingBaseline).toEqual(["passkey"]);
    await expect(wallet.unlock(TEST_PASSWORD)).rejects.toThrow(/Shade Zone/);
    await wallet.checkShadeZone(INSIDE);
    await wallet.unlock(TEST_PASSWORD);
    expect(wallet.snapshot().screen).toBe("home");
  });

  it("a prototype wallet with only a passkey keeps password + passkey (or recovery code)", async () => {
    const store = new MemoryWalletStore();
    const code = await seedLegacyWallet(store, { passkey: true });
    const wallet = new ExtensionWallet(store);
    await wallet.hydrate();
    expect(wallet.snapshot().missingBaseline).toEqual(["shade-zone"]);
    await expect(wallet.unlock(TEST_PASSWORD)).rejects.toThrow(/passkey or recovery code/);
    await wallet.unlock(TEST_PASSWORD, { recoveryCode: code! });
    expect(wallet.snapshot().screen).toBe("home");
    wallet.lock();
    await wallet.unlockWithPasskey(TEST_PASSWORD, mockPrf());
    expect(wallet.snapshot().screen).toBe("home");
  });
});

describe("Shade Zone gate (controller)", () => {
  it("stores an encrypted Shade Zone and hides unlock until a passing location check", async () => {
    const store = new MemoryWalletStore();
    const wallet = new ExtensionWallet(store);
    await wallet.importFromMnemonic(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, BASELINE());
    wallet.confirmRecoveryCodeSaved();
    const zone = ZONE;
    const snap = wallet.snapshot();
    expect(snap.hasShadeZone).toBe(true);
    expect(snap.screen).toBe("unlock");
    expect(snap.shadeMode).toBe(false);

    const stored = JSON.stringify(await store.read());
    expect(stored.includes("latitude")).toBe(false);
    expect(stored.includes("longitude")).toBe(false);
    expect(stored.includes(String(zone.latitude))).toBe(false);
    expect(stored).toMatch(/shade-zone-v1/);

    await expect(wallet.unlockWithPasskey(TEST_PASSWORD, mockPrf())).rejects.toThrow(/Shade Zone/i);

    const denied = wallet.failShadeZone("permission-denied");
    expect(denied.ok).toBe(false);
    expect(wallet.snapshot().shadeMode).toBe(false);
    await expect(wallet.unlockWithPasskey(TEST_PASSWORD, mockPrf())).rejects.toThrow(/permission was denied/i);

    const outside = await wallet.checkShadeZone({
      latitude: zone.latitude + 0.01,
      longitude: zone.longitude,
      accuracyMeters: 15,
    });
    expect(outside.ok).toBe(false);
    expect(outside.reason).toBe("outside-zone");
    expect(wallet.snapshot().shadeMode).toBe(false);
    await expect(wallet.unlockWithPasskey(TEST_PASSWORD, mockPrf())).rejects.toThrow(/outside your Shade Zone/i);

    const inside = await wallet.checkShadeZone({
      latitude: zone.latitude,
      longitude: zone.longitude,
      accuracyMeters: 20,
    });
    expect(inside.ok).toBe(true);
    expect(wallet.snapshot().shadeMode).toBe(true);
    expect(wallet.snapshot().shadeZoneGate?.message).toMatch(/Shade Mode/);
    await wallet.unlockWithPasskey(TEST_PASSWORD, mockPrf());
    expect(wallet.snapshot().screen).toBe("home");
    expect(wallet.snapshot().shadeMode).toBe(true);
  });
});

describe("Passkey 2FA v1 (WebAuthn PRF) on an older wallet", () => {
  it("an older password-only wallet can still add a passkey; a no-PRF authenticator is refused", async () => {
    const store = new MemoryWalletStore();
    await seedLegacyWallet(store);
    const wallet = new ExtensionWallet(store);
    await wallet.hydrate();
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
    expect(wallet.snapshot().screen).toBe("show-recovery");
    const stored = JSON.stringify(await store.read());
    expect(stored.includes(code)).toBe(false);
    expect(stored.includes(TEST_ONLY_MNEMONIC_24)).toBe(false);

    wallet.confirmRecoveryCodeSaved();
    expect(wallet.snapshot().pendingRecoveryCode).toBeNull();
    expect(wallet.snapshot().screen).toBe("home");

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

describe("Passkey 2FA on a v2 vault (H13 slice 3)", () => {
  it("a password-only v2 wallet can add a passkey post-hoc and then requires it", async () => {
    const store = new MemoryWalletStore();
    const vault = await encryptVaultV2(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, { shares: {} });
    await store.write({ vault, backupConfirmed: true, networkId: "preview" });
    const wallet = new ExtensionWallet(store);
    await wallet.hydrate();
    await wallet.unlock(TEST_PASSWORD);
    expect(wallet.snapshot().hasSecondFactor).toBe(false);

    const code = await wallet.enablePasskey(TEST_PASSWORD, mockPrf());
    expect(code.startsWith("shade-rc1:")).toBe(true);
    expect(wallet.snapshot().hasSecondFactor).toBe(true);
    const stored = JSON.stringify(await store.read());
    expect(stored.includes(code)).toBe(false);
    expect(stored.includes(TEST_ONLY_MNEMONIC_24)).toBe(false);

    wallet.lock();
    await expect(wallet.unlock(TEST_PASSWORD)).rejects.toThrow(/passkey or recovery code/i);
    await wallet.unlock(TEST_PASSWORD, { recoveryCode: code });
    expect(wallet.snapshot().screen).toBe("home");
    wallet.lock();
    await wallet.unlockWithPasskey(TEST_PASSWORD, mockPrf());
    expect(wallet.snapshot().screen).toBe("home");
  });
});

describe("Live-zone v2 fix flow (H13 slice 4)", () => {
  it("unlock and passkey opt-in reuse the fix from the passing zone check; lock clears it", async () => {
    const store = new MemoryWalletStore();
    const vault = await encryptVaultV2(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, { shares: {}, zone: ZONE });
    await store.write({ vault, backupConfirmed: true, networkId: "preview" });
    const wallet = new ExtensionWallet(store);
    await wallet.hydrate();
    expect(wallet.snapshot().liveZone).toBe(true);
    expect(wallet.snapshot().hasSecondFactor).toBe(false);

    // No fix supplied and no zone check yet: the live zone refuses.
    await expect(wallet.unlock(TEST_PASSWORD)).rejects.toThrow(/fresh, precise location fix/);

    // The popup flow: the zone check runs first and its fix is retained,
    // so unlock needs no fix argument (the popup's handlers pass none).
    const gate = await wallet.checkShadeZone(INSIDE);
    expect(gate.ok).toBe(true);
    await wallet.unlock(TEST_PASSWORD);
    expect(wallet.snapshot().screen).toBe("home");

    // Passkey opt-in in the same session also reuses the retained fix.
    const code = await wallet.enablePasskey(TEST_PASSWORD, mockPrf());
    expect(code.startsWith("shade-rc1:")).toBe(true);
    expect(wallet.snapshot().hasSecondFactor).toBe(true);
    const stored = JSON.stringify(await store.read());
    expect(stored.includes(code)).toBe(false);
    expect(stored.includes(TEST_ONLY_MNEMONIC_24)).toBe(false);
    wallet.confirmRecoveryCodeSaved();

    // Lock clears the retained fix: a fresh check is required again, and
    // after it the passkey unlock works with no fix argument either.
    wallet.lock();
    await expect(wallet.unlockWithPasskey(TEST_PASSWORD, mockPrf())).rejects.toThrow(/fresh, precise location fix/);
    await wallet.checkShadeZone(INSIDE);
    await wallet.unlockWithPasskey(TEST_PASSWORD, mockPrf());
    expect(wallet.snapshot().screen).toBe("home");
  });

  it("an explicit fix still works, and a wrong-location fix fails at decryption, not at the gate", async () => {
    const store = new MemoryWalletStore();
    const vault = await encryptVaultV2(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, { shares: {}, zone: ZONE });
    await store.write({ vault, backupConfirmed: true, networkId: "preview" });
    const wallet = new ExtensionWallet(store);
    await wallet.hydrate();

    await wallet.unlock(TEST_PASSWORD, { fix: INSIDE });
    expect(wallet.snapshot().screen).toBe("home");
    wallet.lock();

    const gate = await wallet.checkShadeZone({ latitude: ZONE.latitude + 0.05, longitude: ZONE.longitude, accuracyMeters: 10 });
    expect(gate.ok).toBe(true); // live-zone gate defers enforcement to decryption
    await expect(wallet.unlock(TEST_PASSWORD)).rejects.toThrow();
    expect(wallet.snapshot().locked).toBe(true);
  });
});

describe("Shade Zone change delay (controller)", () => {
  const NEXT = { latitude: 40.1, longitude: -88.2, radiusMeters: 150 };
  const HOUR = 3_600_000;

  async function open(wallet: ExtensionWallet) {
    await wallet.checkShadeZone(INSIDE);
    await wallet.unlockWithPasskey(TEST_PASSWORD, mockPrf());
  }

  async function setup(now: { t: number }) {
    const store = new MemoryWalletStore();
    const wallet = new ExtensionWallet(store, { autoLockMs: 1e12, now: () => now.t });
    await wallet.importFromMnemonic(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, BASELINE());
    await wallet.hydrate();
    await open(wallet);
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
    const ok = await wallet.checkShadeZone(INSIDE);
    expect(ok.ok).toBe(true);
  });

  it("applies the new zone at the next unlock after the delay", async () => {
    const now = { t: 1_800_000_000_000 };
    const { wallet } = await setup(now);
    await wallet.requestZoneChange(NEXT);
    wallet.lock();
    now.t += 48 * HOUR + 1;
    await open(wallet);
    expect(wallet.snapshot().zoneChange).toMatchObject({ status: "none" });
    wallet.lock();
    expect((await wallet.checkShadeZone(INSIDE)).ok).toBe(false);
    expect((await wallet.checkShadeZone({ latitude: NEXT.latitude, longitude: NEXT.longitude, accuracyMeters: 10 })).ok).toBe(true);
  });

  it("cancel clears the pending change", async () => {
    const now = { t: 1_800_000_000_000 };
    const { wallet, store } = await setup(now);
    await wallet.requestZoneChange(NEXT);
    expect(wallet.snapshot().zoneChange).toMatchObject({ status: "pending", action: "replace" });
    await wallet.cancelZoneChange();
    expect(wallet.snapshot().zoneChange).toEqual({ status: "none" });
    expect((await store.read())!.vault.pendingZoneChange).toBeUndefined();
  });

  it("surfaces a tampered (backdated) record as invalid and does not apply it", async () => {
    const now = { t: 1_800_000_000_000 };
    const { wallet, store } = await setup(now);
    await wallet.requestZoneChange(NEXT);
    const rec = (await store.read())!;
    const p = rec.vault.pendingZoneChange as { requestedAt: number; effectiveAt: number };
    p.requestedAt -= 49 * HOUR;
    p.effectiveAt -= 49 * HOUR;
    await store.write(rec);
    wallet.lock();
    await open(wallet);
    expect(wallet.snapshot().zoneChange).toMatchObject({ status: "invalid", reason: "bad-mac" });
    expect(wallet.snapshot().hasShadeZone).toBe(true);
  });
});
