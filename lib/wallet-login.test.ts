import { parseSiweMessage } from "viem/siwe";
import { describe, expect, it } from "vitest";

import {
  issuedRecently,
  ownerIdForWallet,
  SIGN_IN_TTL_MS,
  shopFieldsSchema,
  signInMessage,
  walletEmail,
} from "./wallet-login";

const WALLET = "0x52908400098527886E0F7030069857D2E4169EE7";

describe("ownerIdForWallet", () => {
  it("gives the same RFC 4122 UUID for an address in any letter case", () => {
    const id = ownerIdForWallet(WALLET);
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(ownerIdForWallet(WALLET.toLowerCase())).toBe(id);
  });

  it("gives different wallets different ids", () => {
    expect(ownerIdForWallet("0x0000000000000000000000000000000000000001")).not.toBe(ownerIdForWallet(WALLET));
  });
});

describe("walletEmail", () => {
  it("is lower-case on a domain that never receives mail", () => {
    expect(walletEmail(WALLET)).toBe(`${WALLET.toLowerCase()}@wallet.xcept.invalid`);
  });
});

describe("shopFieldsSchema", () => {
  it("tidies spaces and turns an empty area into null", () => {
    expect(shopFieldsSchema.parse({ name: "  Mama   T's  ", area: "  " })).toEqual({ name: "Mama T's", area: null });
    expect(shopFieldsSchema.parse({ name: "Shop" })).toEqual({ name: "Shop", area: null });
  });

  it("needs a name of 1 to 80 characters", () => {
    expect(shopFieldsSchema.safeParse({ name: "   " }).success).toBe(false);
    expect(shopFieldsSchema.safeParse({ name: "x".repeat(81) }).success).toBe(false);
    expect(shopFieldsSchema.safeParse({ name: "Shop", area: "y".repeat(81) }).success).toBe(false);
  });
});

describe("signInMessage", () => {
  const base = {
    address: WALLET,
    name: "Mama T's",
    area: null,
    issuedAt: "2026-12-11T10:00:00.000Z",
    domain: "xcept-eight.vercel.app",
    uri: "https://xcept-eight.vercel.app",
    nonce: "abcdef123456",
  };

  it("is a SIWE message for the site, wallet, chain and shop", () => {
    const m = signInMessage(base);
    const parsed = parseSiweMessage(m);
    expect(parsed).toMatchObject({
      domain: "xcept-eight.vercel.app",
      address: WALLET,
      uri: "https://xcept-eight.vercel.app",
      version: "1",
      chainId: 97,
      nonce: "abcdef123456",
    });
    expect(parsed.issuedAt?.toISOString()).toBe("2026-12-11T10:00:00.000Z");
    expect(parsed.expirationTime?.toISOString()).toBe("2026-12-11T10:10:00.000Z");
    expect(parsed.statement).toContain(`"Mama T's"`);
    expect(parsed.statement).toMatch(/no real money/);
    expect(m.startsWith("xcept-eight.vercel.app wants you to sign in with your Ethereum account:")).toBe(true);
  });

  it("names the area when there is one", () => {
    expect(parseSiweMessage(signInMessage({ ...base, area: "Yaba, Lagos" })).statement).toContain(`"Mama T's" in Yaba, Lagos`);
  });

  it("gives the same text for any letter case of the address", () => {
    expect(signInMessage({ ...base, address: WALLET.toLowerCase() })).toBe(signInMessage(base));
  });
});

describe("issuedRecently", () => {
  const now = Date.parse("2026-12-11T10:00:00Z");
  it("accepts a message from the last few minutes", () => {
    expect(issuedRecently("2026-12-11T09:58:00Z", now)).toBe(true);
    expect(issuedRecently("2026-12-11T10:01:00Z", now)).toBe(true);
  });
  it("refuses one too old, too far ahead, or not a time", () => {
    expect(issuedRecently(new Date(now - SIGN_IN_TTL_MS - 1000).toISOString(), now)).toBe(false);
    expect(issuedRecently("2026-12-11T10:10:00Z", now)).toBe(false);
    expect(issuedRecently("yesterday", now)).toBe(false);
  });
});
