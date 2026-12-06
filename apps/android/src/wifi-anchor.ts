import { registerPlugin } from "@capacitor/core";

export type WifiAnchor = { salt: string; hashes: readonly string[] };
export type WifiPlugin = { nearby(options: { salt: string }): Promise<{ hashes: string[] }> };

const wifi = registerPlugin<WifiPlugin>("ShadeWifi");
const sha256Base64 = /^[A-Za-z0-9+/]{43}=$/;

function validHashes(hashes: readonly string[]): string[] {
  return [...new Set(hashes.filter(hash => sha256Base64.test(hash)))];
}

/** Returns only salted hashes. The caller must store the result inside the encrypted vault. */
export async function enrollWifiAnchor(plugin: WifiPlugin = wifi): Promise<WifiAnchor | null> {
  const salt = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
  const { hashes } = await plugin.nearby({ salt });
  const enrolled = validHashes(hashes);
  return enrolled.length ? { salt, hashes: enrolled } : null;
}

export async function matchesWifiAnchor(anchor: WifiAnchor | undefined, plugin: WifiPlugin = wifi): Promise<boolean> {
  if (!anchor || !sha256Base64.test(anchor.salt)) return false;
  try {
    const { hashes } = await plugin.nearby({ salt: anchor.salt });
    const observed = new Set(validHashes(hashes));
    return validHashes(anchor.hashes).some(hash => observed.has(hash));
  } catch {
    return false;
  }
}
