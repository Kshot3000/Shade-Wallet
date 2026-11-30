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

  it("rejects a remote prover unless allowRemote is set", () => {
    expect(() => resolveProofServerUrl("https://prover.example.com:443")).toThrow(
      /non-loopback/i,
    );
    const remote = resolveProofServerUrl("https://prover.example.com", { allowRemote: true });
    expect(remote.isLoopback).toBe(false);
  });
});
