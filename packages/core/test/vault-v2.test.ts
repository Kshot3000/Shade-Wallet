import { describe, expect, it } from "vitest";
import {
  type DeviceShareProvider,
  VAULT_VERSION_V2,
  applyDueZoneChange,
  baselineStatus,
  decodeRecoveryCode,
  decryptVault,
  decryptVaultAny,
  decryptVaultV2,
  deriveZoneSecret,
  encodeRecoveryCode,
  encryptVault,
  encryptVaultV2,
  isEncryptedVaultV2,
  migrateVaultV1ToV2,
  needsVaultMigration,
  requiredVaultShares,
  attachShadeZone,
  readEncryptedShadeZone,
  decryptShadeZone,
  encryptBaselineVaultV2,
  hasLiveZone,
  zoneGridFor,
  zoneSecretCandidates,
} from "../src/index.js";
import { TEST_KDF, TEST_ONLY_MNEMONIC_24, TEST_PASSWORD } from "./helpers.js";

const passkey = () => new Uint8Array(32).fill(7);
const zone = { latitude: 41.8781, longitude: -87.6298, radiusMeters: 100 };
const factor = { version: 1 as const, kind: "webauthn-prf" as const, credentialId: "AQID", prfSalt: "BAUG" };
const fullShares = () => ({ passkey: passkey(), zone: deriveZoneSecret(zone), device: new Uint8Array(32).fill(9) });

function fullVault() {
  return encryptVaultV2(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, {
    testOnlyKdf: TEST_KDF, shares: fullShares(), secondFactor: factor,
  });
}

describe("vault format v2 (key-share split)", () => {
  it("round-trips with password, passkey, zone and device shares", async () => {
    const vault = await fullVault();
    expect(vault.version).toBe(VAULT_VERSION_V2);
    expect(isEncryptedVaultV2(vault)).toBe(true);
    expect(requiredVaultShares(vault)).toEqual(["password", "passkey", "zone", "device"]);
    expect(JSON.stringify(vault)).not.toContain("abandon");
    const payload = await decryptVaultV2(vault, TEST_PASSWORD, fullShares());
    expect(payload.mnemonic).toBe(TEST_ONLY_MNEMONIC_24);
    expect((await decryptVaultAny(vault, TEST_PASSWORD, fullShares())).mnemonic).toBe(TEST_ONLY_MNEMONIC_24);
  });

  it("works with only the password and optional shares absent", async () => {
    const vault = await encryptVaultV2(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, { testOnlyKdf: TEST_KDF, shares: {} });
    expect(vault.keySplit.shares).toEqual(["password"]);
    expect((await decryptVaultV2(vault, TEST_PASSWORD)).mnemonic).toBe(TEST_ONLY_MNEMONIC_24);
  });

  it("fails on a wrong password or any wrong share", async () => {
    const vault = await fullVault();
    await expect(decryptVaultV2(vault, "wrong-password-1", fullShares())).rejects.toThrow("Vault could not be opened.");
    for (const name of ["passkey", "zone", "device"] as const) {
      const shares = fullShares();
      shares[name] = new Uint8Array(32).fill(200);
      await expect(decryptVaultV2(vault, TEST_PASSWORD, shares)).rejects.toThrow("Vault could not be opened.");
    }
  });

  it("fails when any listed share is missing", async () => {
    const vault = await fullVault();
    await expect(decryptVaultV2(vault, TEST_PASSWORD, { zone: fullShares().zone, device: fullShares().device })).rejects.toThrow(/passkey or recovery code/);
    for (const name of ["zone", "device"] as const) {
      const shares = fullShares();
      delete shares[name];
      await expect(decryptVaultV2(vault, TEST_PASSWORD, shares)).rejects.toThrow("Vault could not be opened.");
    }
    await expect(decryptVaultV2(vault, TEST_PASSWORD, {})).rejects.toThrow();
  });

  it("rejects a tampered share list or ciphertext", async () => {
    const vault = await fullVault();
    const dropped = { ...vault, keySplit: { ...vault.keySplit, shares: ["password", "passkey", "zone"] as typeof vault.keySplit.shares } };
    await expect(decryptVaultV2(dropped, TEST_PASSWORD, fullShares())).rejects.toThrow();
    const flipped = { ...vault, ciphertext: Buffer.from(Buffer.from(vault.ciphertext, "base64").map(b => b ^ 1)).toString("base64") };
    await expect(decryptVaultV2(flipped, TEST_PASSWORD, fullShares())).rejects.toThrow();
  });

  it("rejects malformed shares and a passkey share without its metadata", async () => {
    await expect(encryptVaultV2(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, { testOnlyKdf: TEST_KDF, shares: { device: new Uint8Array(5) } })).rejects.toThrow();
    await expect(encryptVaultV2(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, { testOnlyKdf: TEST_KDF, shares: { passkey: passkey() } })).rejects.toThrow();
  });

  it("keeps the recovery-code path working (the code is the passkey share)", async () => {
    const vault = await fullVault();
    const code = encodeRecoveryCode(passkey());
    const shares = { ...fullShares(), passkey: decodeRecoveryCode(code) };
    expect((await decryptVaultV2(vault, TEST_PASSWORD, shares)).mnemonic).toBe(TEST_ONLY_MNEMONIC_24);
  });

  it("zone secret is stable within a cell and differs across cells", () => {
    expect(deriveZoneSecret(zone)).toEqual(deriveZoneSecret({ ...zone, latitude: zone.latitude + 0.0004 }));
    expect(deriveZoneSecret(zone)).not.toEqual(deriveZoneSecret({ ...zone, latitude: zone.latitude + 0.1 }));
  });
});

describe("v1 vaults and migration", () => {
  async function v1WithZone() {
    const vault = await encryptVault(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, {
      testOnlyKdf: TEST_KDF, secondFactorShare: passkey(), secondFactor: factor,
    });
    return attachShadeZone(vault, zone);
  }

  it("v1 vaults still decrypt through the old and the new entry points", async () => {
    const v1 = await v1WithZone();
    expect(needsVaultMigration(v1)).toBe(true);
    expect((await decryptVault(v1, TEST_PASSWORD, { secondFactorShare: passkey() })).mnemonic).toBe(TEST_ONLY_MNEMONIC_24);
    expect((await decryptVaultAny(v1, TEST_PASSWORD, { passkey: passkey() })).mnemonic).toBe(TEST_ONLY_MNEMONIC_24);
  });

  it("migrates v1 to v2, keeping zone and passkey metadata, and the v1 shares keep working", async () => {
    const v1 = await v1WithZone();
    const v2 = await migrateVaultV1ToV2(v1, TEST_PASSWORD, { ...fullShares() }, { testOnlyKdf: TEST_KDF });
    expect(v2.version).toBe(2);
    expect(needsVaultMigration(v2)).toBe(false);
    expect(v2.shadeZone).toEqual(v1.shadeZone);
    expect(v2.secondFactor?.credentialId).toBe(factor.credentialId);
    expect(baselineStatus(v2).complete).toBe(true);
    expect(await decryptShadeZone(readEncryptedShadeZone(v2)!)).toEqual(zone);
    expect((await decryptVaultAny(v2, TEST_PASSWORD, fullShares())).mnemonic).toBe(TEST_ONLY_MNEMONIC_24);
    await expect(decryptVaultAny(v2, TEST_PASSWORD, { passkey: passkey() })).rejects.toThrow();
  });

  it("migration refuses a wrong password or wrong passkey share and changes nothing", async () => {
    const v1 = await v1WithZone();
    const before = JSON.stringify(v1);
    await expect(migrateVaultV1ToV2(v1, "wrong-password-1", fullShares(), { testOnlyKdf: TEST_KDF })).rejects.toThrow();
    await expect(migrateVaultV1ToV2(v1, TEST_PASSWORD, { ...fullShares(), passkey: new Uint8Array(32) }, { testOnlyKdf: TEST_KDF })).rejects.toThrow();
    expect(JSON.stringify(v1)).toBe(before);
  });

  it("zone-change helpers keep working on a v2 vault", async () => {
    const v1 = await v1WithZone();
    const v2 = await migrateVaultV1ToV2(v1, TEST_PASSWORD, fullShares(), { testOnlyKdf: TEST_KDF });
    const { vault, applied } = applyDueZoneChange(v2, new Uint8Array(32), Date.now());
    expect(applied).toBe(false);
    expect(vault.version).toBe(2);
  });
});

describe("device share slot", () => {
  function memoryProvider(): DeviceShareProvider {
    const store = new Map<string, Uint8Array>();
    return {
      async enroll() {
        const share = crypto.getRandomValues(new Uint8Array(32));
        const id = Buffer.from(crypto.getRandomValues(new Uint8Array(6))).toString("hex");
        store.set(id, new Uint8Array(share));
        return { share, envelope: { version: 1, iv: id, ciphertext: "opaque" } };
      },
      async read(envelope) {
        const share = store.get(envelope.iv);
        if (!share) throw new Error("no such share");
        return new Uint8Array(share);
      },
    };
  }

  it("a provider-enrolled share is required and a different device cannot open it", async () => {
    const mine = memoryProvider();
    const other = memoryProvider();
    const { share, envelope } = await mine.enroll();
    const vault = await encryptVaultV2(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, { testOnlyKdf: TEST_KDF, shares: { device: share } });
    expect(requiredVaultShares(vault)).toEqual(["password", "device"]);
    const read = await mine.read(envelope);
    expect((await decryptVaultV2(vault, TEST_PASSWORD, { device: read })).mnemonic).toBe(TEST_ONLY_MNEMONIC_24);
    const foreign = (await other.enroll()).share;
    await expect(decryptVaultV2(vault, TEST_PASSWORD, { device: foreign })).rejects.toThrow();
    await expect(decryptVaultV2(vault, TEST_PASSWORD, {})).rejects.toThrow();
  });
});

describe("live zone (zone share from the location, no stored zone key)", () => {
  const fix = (dLat = 0, dLon = 0) => ({ latitude: zone.latitude + dLat, longitude: zone.longitude + dLon });
  const make = () => encryptVaultV2(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, {
    testOnlyKdf: TEST_KDF, zone, shares: { passkey: passkey() }, secondFactor: factor,
  });
  const open = (vault: Awaited<ReturnType<typeof make>>, at: { latitude: number; longitude: number }, extra = {}) =>
    decryptVaultV2(vault, TEST_PASSWORD, { passkey: passkey(), zoneCandidates: zoneSecretCandidates(at, vault.keySplit.zoneGrid!), ...extra });

  it("stores no zone record and no coordinates outside the ciphertext", async () => {
    const vault = await make();
    expect(vault.keySplit.shares).toEqual(["password", "passkey", "zone"]);
    expect(hasLiveZone(vault)).toBe(true);
    expect(vault.shadeZone).toBeUndefined();
    expect(JSON.stringify(vault)).not.toMatch(/41\.87|87\.62|latitude/);
    expect(baselineStatus(vault).complete).toBe(true);
    expect(vault.keySplit.zoneGrid!.radiusMeters).toBe(100);
  });

  it("opens from fixes inside the zone (any edge) and returns the exact zone from the ciphertext", async () => {
    const vault = await make();
    for (const at of [fix(), fix(0.0009, 0), fix(-0.0009, 0), fix(0, 0.0012), fix(0, -0.0012)]) {
      const payload = await open(vault, at);
      expect(payload.mnemonic).toBe(TEST_ONLY_MNEMONIC_24);
      expect(payload.shadeZone).toEqual(zone);
    }
  });

  it("fails from a far location, with no zone share, and with a wrong password or passkey", async () => {
    const vault = await make();
    await expect(open(vault, fix(0.2, 0.2))).rejects.toThrow("Vault could not be opened.");
    await expect(decryptVaultV2(vault, TEST_PASSWORD, { passkey: passkey() })).rejects.toThrow("Vault could not be opened.");
    await expect(open(vault, fix(), { passkey: new Uint8Array(32) })).rejects.toThrow("Vault could not be opened.");
    await expect(decryptVaultV2(vault, "wrong password!!", { passkey: passkey(), zoneCandidates: zoneSecretCandidates(fix(), vault.keySplit.zoneGrid!) }))
      .rejects.toThrow("Vault could not be opened.");
  });

  it("fails if the grid or share list is tampered with", async () => {
    const vault = await make();
    const regrid = { ...vault, keySplit: { ...vault.keySplit, zoneGrid: { ...vault.keySplit.zoneGrid!, radiusMeters: 200 } } };
    await expect(decryptVaultV2(regrid, TEST_PASSWORD, { passkey: passkey(), zoneCandidates: zoneSecretCandidates(fix(), regrid.keySplit.zoneGrid) }))
      .rejects.toThrow();
    const noZone = { ...vault, keySplit: { ...vault.keySplit, shares: ["password", "passkey"] as ("password" | "passkey")[] } };
    await expect(decryptVaultV2(noZone, TEST_PASSWORD, { passkey: passkey() })).rejects.toThrow();
    const bad = { ...vault, ciphertext: Buffer.from(Buffer.from(vault.ciphertext, "base64").map((b, i) => (i === 3 ? b ^ 1 : b))).toString("base64") };
    await expect(open(bad, fix())).rejects.toThrow();
  });

  it("refuses shares.zone together with a live zone", async () => {
    await expect(encryptVaultV2(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, {
      testOnlyKdf: TEST_KDF, zone, shares: { zone: deriveZoneSecret(zone) },
    })).rejects.toThrow();
  });

  it("zone grid is public metadata only (cells at least as wide as the radius)", () => {
    const g = zoneGridFor({ latitude: 60, longitude: 10, radiusMeters: 5000 });
    expect(g.cellLat * 111_320).toBeGreaterThanOrEqual(5000);
    expect(g.cellLon * 111_320 * Math.cos((60 * Math.PI) / 180)).toBeGreaterThanOrEqual(4990);
  });

  it("migrates v1 to a live-zone v2 vault, dropping the zone record whose key sat beside it", async () => {
    const v1 = await attachShadeZone(
      await encryptVault(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, { testOnlyKdf: TEST_KDF }), zone);
    expect(readEncryptedShadeZone(v1)).not.toBeNull();
    const v2 = await migrateVaultV1ToV2(v1, TEST_PASSWORD, { device: new Uint8Array(32).fill(9) }, { testOnlyKdf: TEST_KDF, zone });
    expect(v2.shadeZone).toBeUndefined();
    expect(v2.keySplit.shares).toEqual(["password", "zone", "device"]);
    const device = new Uint8Array(32).fill(9);
    expect((await decryptVaultV2(v2, TEST_PASSWORD, { device, zoneCandidates: zoneSecretCandidates(fix(), v2.keySplit.zoneGrid!) })).mnemonic)
      .toBe(TEST_ONLY_MNEMONIC_24);
    // v1 still opens as before, and the legacy migration (record kept) still works.
    expect((await decryptVaultAny(v1, TEST_PASSWORD)).mnemonic).toBe(TEST_ONLY_MNEMONIC_24);
    const legacy = await migrateVaultV1ToV2(v1, TEST_PASSWORD, { zone: deriveZoneSecret(zone) }, { testOnlyKdf: TEST_KDF });
    expect(readEncryptedShadeZone(legacy)).not.toBeNull();
  });
});

describe("create as v2 (encryptBaselineVaultV2)", () => {
  const prf = (share = passkey()) => ({
    create: async () => ({ credentialId: new Uint8Array([1, 2, 3]), share: new Uint8Array(share) }),
    evaluate: async () => new Uint8Array(share),
  });

  it("creates a v2 vault with passkey, live zone and device share, and the recovery code opens it", async () => {
    const device = new Uint8Array(32).fill(9);
    const { vault, recoveryCode } = await encryptBaselineVaultV2(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, {
      shadeZone: zone, prf: prf(), deviceShare: device,
    }, { testOnlyKdf: TEST_KDF });
    expect(vault.version).toBe(2);
    expect(vault.keySplit.shares).toEqual(["password", "passkey", "zone", "device"]);
    expect(baselineStatus(vault).complete).toBe(true);
    expect(vault.shadeZone).toBeUndefined();
    const shares = { passkey: decodeRecoveryCode(recoveryCode), device, zoneCandidates: zoneSecretCandidates(zone, vault.keySplit.zoneGrid!) };
    expect((await decryptVaultAny(vault, TEST_PASSWORD, shares)).mnemonic).toBe(TEST_ONLY_MNEMONIC_24);
    await expect(decryptVaultAny(vault, TEST_PASSWORD, { ...shares, device: new Uint8Array(32) })).rejects.toThrow();
    await expect(decryptVaultAny(vault, TEST_PASSWORD, { passkey: shares.passkey, device })).rejects.toThrow();
  });

  it("refuses without a zone, without PRF, or with a short password", async () => {
    await expect(encryptBaselineVaultV2(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, { shadeZone: undefined, prf: prf() })).rejects.toThrow(/Shade Zone/);
    await expect(encryptBaselineVaultV2(TEST_ONLY_MNEMONIC_24, TEST_PASSWORD, { shadeZone: zone, prf: undefined })).rejects.toThrow(/PRF/);
    await expect(encryptBaselineVaultV2(TEST_ONLY_MNEMONIC_24, "short", { shadeZone: zone, prf: prf() })).rejects.toThrow(/Password/);
  });
});
