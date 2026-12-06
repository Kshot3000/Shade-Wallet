import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..", "..", "..");
const audit = readFileSync(join(root, "docs", "PQ-AUDIT.md"), "utf8");

/** Map each @noble module to the name the audit table must mention. */
const PRIMITIVE_NAMES: Record<string, string> = {
  "@noble/ciphers/aes.js": "AES-256-GCM",
  "@noble/hashes/scrypt.js": "scrypt",
  "@noble/hashes/hkdf.js": "HKDF-SHA-256",
  "@noble/hashes/hmac.js": "HMAC-SHA-256",
  "@noble/hashes/sha2.js": "SHA-256",
};
const NON_PRIMITIVE = new Set(["@noble/ciphers/utils.js", "@noble/hashes/utils.js"]);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith(".ts") ? [path] : [];
  });
}

function nobleImports(): Set<string> {
  const found = new Set<string>();
  for (const file of sourceFiles(join(root, "packages", "core", "src"))) {
    for (const match of readFileSync(file, "utf8").matchAll(/from\s+["'](@noble\/[^"']+)["']/g)) {
      if (match[1]) found.add(match[1]);
    }
  }
  return found;
}

describe("docs/PQ-AUDIT.md", () => {
  it("names every @noble primitive packages/core imports", () => {
    const imports = [...nobleImports()].filter(m => !NON_PRIMITIVE.has(m));
    expect(imports.length).toBeGreaterThan(0);
    for (const mod of imports) {
      const name = PRIMITIVE_NAMES[mod];
      expect(name, `${mod} is imported by core but has no PQ-AUDIT mapping`).toBeDefined();
      expect(audit).toContain(name);
    }
  });

  it("covers the non-library primitives and states exposure classes", () => {
    for (const term of ["WebAuthn", "Android Keystore", "Ed25519", "ECDSA", "Schnorr", "Midnight ZK", "Shor-breakable", "Grover-weakened"]) {
      expect(audit).toContain(term);
    }
  });

  it("states the Shade Zone strength honestly and keeps the attribution footer", () => {
    expect(audit).toMatch(/10–22 bits/);
    expect(audit).not.toMatch(/impossible to hack|\bis unbreakable\b/i);
    expect(audit).toContain("Independent builder — not affiliated with the Midnight Foundation or IOG.");
    expect(audit).toContain("@kshot9000");
  });
});
