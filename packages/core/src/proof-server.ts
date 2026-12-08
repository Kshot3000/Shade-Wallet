import { ProofServerError } from "./errors.js";

/**
 * Official Midnight docs default the local proof server to port 6300.
 * In this project, local checks use port 6301 and never 6300 — port
 * 6300 is often already taken on the builder's machines, and the
 * standing rule is to leave it alone.
 */
export const OFFICIAL_DOCS_PROOF_SERVER_PORT = 6300;
export const SHADE_LOCAL_PROOF_SERVER_PORT = 6301;
export const SHADE_LOCAL_PROOF_SERVER_URL = `http://127.0.0.1:${SHADE_LOCAL_PROOF_SERVER_PORT}`;

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

export type ProofServerCheck = {
  url: URL;
  isLoopback: boolean;
};

/**
 * Parse and accept a proof-server URL.
 * - Default (no argument): http://127.0.0.1:6301
 * - Port 6300 is always rejected, including official-docs examples
 * - Embedded credentials (`user:pass@host`) are always rejected: a
 *   pasted URL must never smuggle a secret into prover traffic
 * - Non-loopback hosts are accepted only with `allowRemote: true`,
 *   because a remote prover sees shielded preimage data
 */
export function resolveProofServerUrl(
  raw?: string,
  options: { allowRemote?: boolean } = {},
): ProofServerCheck {
  const value = (raw ?? SHADE_LOCAL_PROOF_SERVER_URL).trim();
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ProofServerError("Proof server URL is invalid.");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new ProofServerError("Proof server URL must be http or https.");
  }

  if (url.username !== "" || url.password !== "") {
    throw new ProofServerError(
      "Proof server URL must not contain embedded credentials.",
    );
  }

  const port = url.port === "" ? defaultPort(url.protocol) : Number(url.port);
  if (port === OFFICIAL_DOCS_PROOF_SERVER_PORT) {
    throw new ProofServerError(
      `Proof server port ${OFFICIAL_DOCS_PROOF_SERVER_PORT} is not used in this project. Use port ${SHADE_LOCAL_PROOF_SERVER_PORT} (default ${SHADE_LOCAL_PROOF_SERVER_URL}).`,
    );
  }

  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  const isLoopback = LOCAL_HOSTS.has(url.hostname) || LOCAL_HOSTS.has(hostname);
  if (!isLoopback && options.allowRemote !== true) {
    throw new ProofServerError(
      "A non-loopback proof server is refused by default because it receives shielded preimage data. Pass allowRemote: true only for an explicit, warned choice.",
    );
  }

  return { url, isLoopback };
}

function defaultPort(protocol: string): number {
  return protocol === "https:" ? 443 : 80;
}
