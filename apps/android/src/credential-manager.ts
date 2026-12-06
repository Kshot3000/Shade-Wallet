import { registerPlugin } from "@capacitor/core";
import { PRF_UNAVAILABLE_MESSAGE, type PrfProvider } from "@shade-wallet/core";

export type PasskeyBridge = {
  create(options: { json: string }): Promise<{ json: string }>;
  get(options: { json: string }): Promise<{ json: string }>;
};

const passkeys = registerPlugin<PasskeyBridge>("ShadePasskeys");

function encode(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function decode(value: unknown): Uint8Array {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,2048}$/.test(value)) {
    throw new Error(PRF_UNAVAILABLE_MESSAGE);
  }
  const bytes = Uint8Array.from(atob(value.replaceAll("-", "+").replaceAll("_", "/")), char => char.charCodeAt(0));
  if (encode(bytes) !== value) throw new Error(PRF_UNAVAILABLE_MESSAGE);
  return bytes;
}

function readCredential(json: string) {
  const credential = JSON.parse(json);
  if (credential?.type !== "public-key") throw new Error(PRF_UNAVAILABLE_MESSAGE);
  const id = decode(credential.rawId);
  const prf = credential.clientExtensionResults?.prf;
  if (prf?.enabled === false) throw new Error(PRF_UNAVAILABLE_MESSAGE);
  const share = prf?.results?.first === undefined ? undefined : decode(prf.results.first);
  if (share && share.length !== 32) throw new Error(PRF_UNAVAILABLE_MESSAGE);
  return { id, share };
}

export function androidPrfProvider(rpId: string, bridge: PasskeyBridge = passkeys): PrfProvider {
  if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(rpId)) {
    throw new Error("Configure the Shade Wallet Android passkey domain before enrolling a wallet.");
  }

  function prfRequest(prfSalt: Uint8Array) {
    return {
      challenge: encode(crypto.getRandomValues(new Uint8Array(32))),
      timeout: 60_000,
      extensions: { prf: { eval: { first: encode(prfSalt) } } },
    };
  }

  async function evaluate({ credentialId, prfSalt }: Parameters<PrfProvider["evaluate"]>[0]) {
    const json = JSON.stringify({
      ...prfRequest(prfSalt),
      rpId,
      userVerification: "required",
      allowCredentials: [{ type: "public-key", id: encode(credentialId) }],
    });
    const { id, share } = readCredential((await bridge.get({ json })).json);
    if (!share || encode(id) !== encode(credentialId)) throw new Error(PRF_UNAVAILABLE_MESSAGE);
    return share;
  }

  return {
    evaluate,
    async create({ prfSalt }) {
      const json = JSON.stringify({
        ...prfRequest(prfSalt),
        rp: { id: rpId, name: "Shade Wallet" },
        user: {
          id: encode(crypto.getRandomValues(new Uint8Array(16))),
          name: "shade-wallet",
          displayName: "Shade Wallet",
        },
        pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
        authenticatorSelection: { residentKey: "required", userVerification: "required" },
        attestation: "none",
      });
      const { id, share } = readCredential((await bridge.create({ json })).json);
      return { credentialId: id, share: share ?? await evaluate({ credentialId: id, prfSalt }) };
    },
  };
}
