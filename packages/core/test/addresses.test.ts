import { describe, expect, it } from "vitest";
import {
  addressPrefix,
  assertAddressMatchesNetwork,
  assertCanEncodeAddress,
  parseAddressPrefix,
} from "../src/addresses.js";

describe("address prefixes", () => {
  it("uses official prefixes, with bare names only on mainnet", () => {
    expect(addressPrefix("preview", "unshielded")).toBe("mn_addr_preview");
    expect(addressPrefix("preview", "shielded")).toBe("mn_shield-addr_preview");
    expect(addressPrefix("preview", "dust")).toBe("mn_dust_preview");
    expect(addressPrefix("preprod", "unshielded")).toBe("mn_addr_preprod");
    expect(addressPrefix("undeployed", "shielded")).toBe("mn_shield-addr_undeployed");
    expect(addressPrefix("mainnet", "unshielded")).toBe("mn_addr");
    expect(addressPrefix("mainnet", "shielded")).toBe("mn_shield-addr");
    expect(addressPrefix("mainnet", "dust")).toBe("mn_dust");
  });

  it("parses kind and network from a Bech32m-looking string without claiming a checksum", () => {
    const preview = parseAddressPrefix("mn_addr_preview1qxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx");
    expect(preview).toEqual({
      kind: "unshielded",
      networkId: "preview",
      prefix: "mn_addr_preview",
    });
    const shielded = parseAddressPrefix(
      "mn_shield-addr_preprod1qxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
    );
    expect(shielded.kind).toBe("shielded");
    expect(shielded.networkId).toBe("preprod");
    const mainnet = parseAddressPrefix(
      "mn_addr1qxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
    );
    expect(mainnet.networkId).toBe("mainnet");
    expect(mainnet.prefix).toBe("mn_addr");
  });

  it("refuses to mix networks and refuses Simulated addresses", () => {
    expect(() =>
      assertAddressMatchesNetwork(
        "mn_addr_preview1qxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
        "preprod",
      ),
    ).toThrow(/not preprod/i);
    expect(() => assertCanEncodeAddress("simulated")).toThrow(/not a chain/i);
    expect(() => assertCanEncodeAddress("preview")).not.toThrow();
  });
});
