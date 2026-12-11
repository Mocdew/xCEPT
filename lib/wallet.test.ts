import { describe, expect, it } from "vitest";

import { networkName, parseWalletAddress, sameAddress } from "./wallet";

// A real checksummed address (the Demo payer from phase 2's proof is not used here).
const CHECKSUMMED = "0x52908400098527886E0F7030069857D2E4169EE7";
const LOWER = CHECKSUMMED.toLowerCase();

describe("parseWalletAddress", () => {
  it("returns the checksum form for lower-case input", () => {
    expect(parseWalletAddress(LOWER)).toBe(CHECKSUMMED);
  });

  it("accepts a valid checksummed address and trims spaces", () => {
    expect(parseWalletAddress(`  ${CHECKSUMMED} `)).toBe(CHECKSUMMED);
  });

  it("accepts all upper-case hex", () => {
    expect(parseWalletAddress(`0x${CHECKSUMMED.slice(2).toUpperCase()}`)).toBe(CHECKSUMMED);
  });

  it("refuses a mixed-case address with a bad checksum", () => {
    const broken = CHECKSUMMED.replace("E0F", "e0F");
    expect(parseWalletAddress(broken)).toBeNull();
  });

  it("refuses the zero address", () => {
    expect(parseWalletAddress(`0x${"0".repeat(40)}`)).toBeNull();
  });

  it.each([
    ["too short", "0x1234"],
    ["no prefix", LOWER.slice(2)],
    ["too long", `${LOWER}00`],
    ["not hex", `0x${"g".repeat(40)}`],
    ["a number", 42],
    ["null", null],
    ["an object", { address: LOWER }],
  ])("refuses %s", (_label, input) => {
    expect(parseWalletAddress(input)).toBeNull();
  });
});

describe("sameAddress", () => {
  it("ignores case", () => {
    expect(sameAddress(LOWER, CHECKSUMMED)).toBe(true);
  });

  it("is false for different or missing addresses", () => {
    expect(sameAddress(LOWER, `0x${"1".repeat(40)}`)).toBe(false);
    expect(sameAddress(null, LOWER)).toBe(false);
    expect(sameAddress(LOWER, undefined)).toBe(false);
  });
});

describe("networkName", () => {
  it("names common networks", () => {
    expect(networkName(1)).toBe("Ethereum Mainnet");
    expect(networkName(56)).toBe("BNB Smart Chain");
    expect(networkName(97)).toBe("BSC Testnet");
  });

  it("falls back to the chain id", () => {
    expect(networkName(31337)).toBe("chain 31337");
    expect(networkName(undefined)).toBe("another network");
  });
});
