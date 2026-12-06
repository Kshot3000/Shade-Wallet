import { registerPlugin } from "@capacitor/core";
import { type ShadeZone, wipeBytes } from "@shade-wallet/core";
import { unwrapDeviceShare, wrapDeviceShare, type DeviceShareEnvelope } from "./device-keystore.js";
import { checkNativeZone } from "./native-location.js";

type TagReader = { scan(options: { salt: string }): Promise<{ hash: string }> };
export type NfcAnchor = {
  version: 1;
  anchorId: string;
  salt: string;
  encryptedHash: DeviceShareEnvelope;
};

const reader = registerPlugin<TagReader>("ShadeNfc");
const defaults = { reader, wrap: wrapDeviceShare, unwrap: unwrapDeviceShare, check: checkNativeZone };

async function readHash(salt: string, tagReader: TagReader): Promise<Uint8Array> {
  if (!/^[A-Za-z0-9+/]{43}=$/.test(salt)) throw new Error("Invalid NFC anchor salt.");
  const { hash } = await tagReader.scan({ salt });
  if (!/^[A-Za-z0-9+/]{43}=$/.test(hash)) throw new Error("Invalid NFC tag hash.");
  const decoded = atob(hash);
  if (btoa(decoded) !== hash) throw new Error("Invalid NFC tag hash.");
  return Uint8Array.from(decoded, ch => ch.charCodeAt(0));
}

export function androidNfcAnchor(bridge = defaults) {
  async function requireZone(zone: ShadeZone) {
    if (!(await bridge.check(zone)).allowed) throw new Error("Return to your Shade Zone before using its NFC anchor.");
  }

  return {
    async enroll(zone: ShadeZone, tap: () => void = () => {}): Promise<NfcAnchor> {
      await requireZone(zone);
      const salt = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
      const anchorId = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join("");
      tap();
      const hash = await readHash(salt, bridge.reader);
      try {
        const encryptedHash = await bridge.wrap(anchorId, hash);
        await requireZone(zone);
        return { version: 1, anchorId, salt, encryptedHash };
      } finally {
        wipeBytes(hash);
      }
    },
    async matches(zone: ShadeZone, anchor: NfcAnchor, tap: () => void = () => {}): Promise<boolean> {
      if (anchor.version !== 1) throw new Error("Unsupported NFC anchor record.");
      await requireZone(zone);
      tap();
      const hash = await readHash(anchor.salt, bridge.reader);
      let saved: Uint8Array | undefined;
      try {
        saved = await bridge.unwrap(anchor.anchorId, anchor.encryptedHash);
        await requireZone(zone);
        let difference = saved.length ^ hash.length;
        for (let i = 0; i < hash.length; i++) difference |= hash[i] ^ saved[i];
        return difference === 0;
      } finally {
        wipeBytes(hash);
        wipeBytes(saved);
      }
    },
  };
}
