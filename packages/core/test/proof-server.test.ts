import { describe, expect, it } from "vitest";
import { ProofServerError } from "../src/errors.js";
import {
  SHADE_LOCAL_PROOF_SERVER_URL,
  resolveProofServerUrl,
} from "../src/proof-server.js";

describe("proof server", () => {
  it("defaults to loopback port 6301", () => {
    const resolved = resolveProofServerUrl();
    expect(resolved.url.toString()).toBe("http://127.0.0.1:6301/");
    expect(resolved.isLoopback).toBe(true);
    expect(SHADE_LOCAL_PROOF_SERVER_URL).toBe("http://127.0.0.1:6301");
  });

  it("rejects official-docs port 6300, including localhost", () => {
    expect(() => resolveProofServerUrl("http://localhost:6300")).toThrow(ProofServerError);
    expect(() => resolveProofServerUrl("http://127.0.0.1:6300/")).toThrow(/6301/);
  });

  // Phase 5 hardening corpus (docs/THREAT_MODEL.md, "Compromised or
  // remote proof server"): obfuscated forms of the loopback address
  // must not change the guard's answer. The URL parser normalizes
  // numeric IPv4 forms to 127.0.0.1, and those are genuinely
  // loopback; anything whose parsed host is not loopback is refused
  // by default, however it is spelled.
  it("accepts numeric IPv4 spellings that parse to 127.0.0.1", () => {
    for (const raw of [
      "http://2130706433:6301",
      "http://0x7f000001:6301",
      "http://0177.0.0.1:6301",
      "http://127.1:6301",
    ]) {
      const resolved = resolveProofServerUrl(raw);
      expect(resolved.url.hostname).toBe("127.0.0.1");
      expect(resolved.isLoopback).toBe(true);
    }
  });

  it("refuses a userinfo spoof whose real host is remote", () => {
    // The "127.0.0.1" here is the username; the host is the remote
    // name after the "@". Both spellings are refused — the
    // embedded-credentials check fires first.
    expect(() => resolveProofServerUrl("http://127.0.0.1@evil.example:6301")).toThrow(
      ProofServerError,
    );
    expect(() => resolveProofServerUrl("http://127.0.0.1:6301@evil.example/")).toThrow(
      ProofServerError,
    );
  });

  it("rejects embedded credentials even on a loopback host", () => {
    expect(() => resolveProofServerUrl("http://user:pass@127.0.0.1:6301")).toThrow(
      /credentials/i,
    );
    expect(() => resolveProofServerUrl("http://user@localhost:6301")).toThrow(
      ProofServerError,
    );
  });

  it("rejects port 6300 however it is spelled", () => {
    expect(() => resolveProofServerUrl("http://127.0.0.1:06300")).toThrow(/6301/);
    expect(() => resolveProofServerUrl("https://127.0.0.1:6300")).toThrow(/6301/);
  });

  it("refuses non-loopback spellings the parser does not normalize", () => {
    // Safe-direction refusals: an IPv4-mapped IPv6 loopback and a
    // trailing-dot localhost are genuinely local, but the guard
    // accepts only the exact loopback hosts it lists, so both are
    // refused unless a caller explicitly allows a remote prover.
    for (const raw of [
      "http://[::ffff:127.0.0.1]:6301",
      "http://localhost.:6301",
      "http://0.0.0.0:6301",
    ]) {
      expect(() => resolveProofServerUrl(raw)).toThrow(/non-loopback/i);
    }
  });

  it("rejects non-http schemes and unparseable URLs", () => {
    expect(() => resolveProofServerUrl("ftp://127.0.0.1:6301")).toThrow(/http or https/i);
    expect(() => resolveProofServerUrl("not a url")).toThrow(/invalid/i);
  });

  it("rejects a remote prover unless allowRemote is set", () => {
    expect(() => resolveProofServerUrl("https://prover.example.com:443")).toThrow(
      /non-loopback/i,
    );
    const remote = resolveProofServerUrl("https://prover.example.com", { allowRemote: true });
    expect(remote.isLoopback).toBe(false);
  });
});
