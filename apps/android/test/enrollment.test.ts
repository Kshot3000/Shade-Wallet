import { describe, expect, it, vi } from "vitest";
import { baselineStatus, encryptBaselineVault, generateWalletMnemonic, PRF_REQUIRED_FOR_NEW_WALLET_MESSAGE } from "@shade-wallet/core";
import { androidPrfProvider } from "../src/credential-manager.js";
import { androidEnrollment, type AndroidWalletRecord } from "../src/enrollment.js";

const zone = { latitude: 0, longitude: 0, radiusMeters: 100 };
const credentialId = "AQ";
const share = "A".repeat(43);
const credential = (first?: string) => ({
  json: JSON.stringify({ type: "public-key", rawId: credentialId, clientExtensionResults: { prf: { results: { first } } } }),
});
const request = { mode: "create" as const, password: "wallet-test-password", radiusMeters: 100 };

function fixture(prf = androidPrfProvider("shade.example", {
  create: async () => credential(share),
  get: async () => credential(share),
})) {
  let record: AndroidWalletRecord | undefined;
  const storage = { hasWallet: () => Boolean(record), create: vi.fn((data: AndroidWalletRecord) => { record = data; }) };
  const wrap = vi.fn(async () => ({ version: 1 as const, iv: "test-iv", ciphertext: "test-ciphertext" }));
  const capture = vi.fn(async () => zone);
  const check = vi.fn(async () => ({ allowed: true as const, confidence: "weak" as const, developerOptionsEnabled: false }));
  const encrypt: typeof encryptBaselineVault = (phrase, password, input) =>
    encryptBaselineVault(phrase, password, input, { testOnlyKdf: { N: 1024 } });
  return { storage, wrap, capture, check, enrollment: androidEnrollment(storage, prf, { capture, check, wrap, encrypt }) };
}

describe("Android enrollment", () => {
  it.each(["create", "import"] as const)("enrolls %s through core and exposes recovery once", async mode => {
    const { enrollment, storage, wrap } = fixture();
    await enrollment.enroll({ ...request, mode, mnemonic: mode === "import" ? generateWalletMnemonic() : undefined });
    const record = storage.create.mock.calls[0][0];
    expect(record.network).toBe("preview");
    expect(baselineStatus(record.vault).complete).toBe(true);
    expect(wrap).toHaveBeenCalledOnce();
    const recovery = enrollment.takeRecoveryCode();
    expect(Boolean(recovery)).toBe(true);
    expect(JSON.stringify(record).includes(recovery!)).toBe(false);
    expect(enrollment.takeRecoveryCode()).toBeUndefined();
    await expect(enrollment.enroll(request)).rejects.toThrow(/already exists/);
  });

  it("refuses a credential without PRF without persisting a wallet", async () => {
    const { enrollment, storage, wrap } = fixture(androidPrfProvider("shade.example", {
      create: async () => credential(),
      get: async () => credential(),
    }));
    await expect(enrollment.enroll(request)).rejects.toThrow(PRF_REQUIRED_FOR_NEW_WALLET_MESSAGE);
    expect(storage.create).not.toHaveBeenCalled();
    expect(wrap).not.toHaveBeenCalled();
    expect(enrollment.takeRecoveryCode()).toBeUndefined();
  });

  it("does not persist or display recovery if device wrapping fails", async () => {
    const { enrollment, storage, wrap } = fixture();
    wrap.mockRejectedValueOnce(new Error("Device authentication cancelled."));
    await expect(enrollment.enroll(request)).rejects.toThrow(/cancelled/);
    expect(storage.create).not.toHaveBeenCalled();
    expect(enrollment.takeRecoveryCode()).toBeUndefined();
  });

  it("requests user verification and evaluates PRF using the same credential", async () => {
    const get = vi.fn(async (_options: { json: string }) => credential(share));
    const provider = androidPrfProvider("shade.example", { create: async () => credential(), get });
    const result = await provider.create({ prfSalt: new Uint8Array(32) });
    expect(result.share.length).toBe(32);
    expect(JSON.parse(get.mock.calls[0][0].json)).toMatchObject({
      rpId: "shade.example", userVerification: "required", allowCredentials: [{ id: credentialId }],
      extensions: { prf: { eval: { first: share } } },
    });
  });

  it("requires a configured relying party", () => {
    expect(() => androidPrfProvider("")).toThrow(/Configure/);
  });
});
