import { PRF_UNAVAILABLE_MESSAGE, VaultError, type PrfProvider } from "@shade-wallet/core";

type PrfResults = {
  enabled?: boolean;
  results?: { first?: ArrayBuffer };
};

function asPrfResults(cred: PublicKeyCredential): PrfResults {
  const ext = cred.getClientExtensionResults() as { prf?: PrfResults };
  return ext.prf ?? {};
}

function shareFrom(prf: PrfResults): Uint8Array | null {
  const first = prf.results?.first;
  if (!first || first.byteLength === 0) return null;
  return new Uint8Array(first);
}

function saltBuffer(prfSalt: Uint8Array): ArrayBuffer {
  return prfSalt.buffer.slice(prfSalt.byteOffset, prfSalt.byteOffset + prfSalt.byteLength) as ArrayBuffer;
}

/**
 * Browser WebAuthn PRF adapter. Refuses to enable or evaluate 2FA
 * when the authenticator does not return a PRF share. No TOTP path.
 */
export const browserPrfProvider: PrfProvider = {
  async create({ prfSalt }) {
    if (!navigator.credentials?.create) {
      throw new VaultError(PRF_UNAVAILABLE_MESSAGE);
    }
    const credential = await navigator.credentials.create({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        rp: { name: "Shade Wallet" },
        user: {
          id: crypto.getRandomValues(new Uint8Array(16)),
          name: "shade-wallet",
          displayName: "Shade Wallet",
        },
        pubKeyCredParams: [
          { type: "public-key", alg: -7 },
          { type: "public-key", alg: -257 },
        ],
        authenticatorSelection: { residentKey: "preferred", userVerification: "required" },
        timeout: 60_000,
        extensions: { prf: { eval: { first: saltBuffer(prfSalt) } } },
      },
    });
    if (!credential || credential.type !== "public-key") {
      throw new VaultError(PRF_UNAVAILABLE_MESSAGE);
    }
    const cred = credential as PublicKeyCredential;
    let prf = asPrfResults(cred);
    if (prf.enabled === false) {
      throw new VaultError(PRF_UNAVAILABLE_MESSAGE);
    }
    let share = shareFrom(prf);
    if (!share) {
      share = await this.evaluate({ credentialId: new Uint8Array(cred.rawId), prfSalt });
    }
    if (!share) {
      throw new VaultError(PRF_UNAVAILABLE_MESSAGE);
    }
    return { credentialId: new Uint8Array(cred.rawId), share };
  },

  async evaluate({ credentialId, prfSalt }) {
    if (!navigator.credentials?.get) {
      throw new VaultError(PRF_UNAVAILABLE_MESSAGE);
    }
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        allowCredentials: [{ type: "public-key", id: saltBuffer(credentialId) }],
        userVerification: "required",
        timeout: 60_000,
        extensions: { prf: { eval: { first: saltBuffer(prfSalt) } } },
      },
    });
    if (!assertion || assertion.type !== "public-key") {
      throw new VaultError(PRF_UNAVAILABLE_MESSAGE);
    }
    const prf = asPrfResults(assertion as PublicKeyCredential);
    const share = shareFrom(prf);
    if (!share) {
      throw new VaultError(PRF_UNAVAILABLE_MESSAGE);
    }
    return share;
  },
};
