import { beforeEach, describe, expect, it, vi } from "vitest";
import { privateKeyToAccount } from "viem/accounts";

import { signInMessage } from "@/lib/wallet-login";

vi.mock("server-only", () => ({}));

const openShopForWallet = vi.fn();
vi.mock("@/lib/merchant", () => ({
  openShopForWallet: (...args: unknown[]) => openShopForWallet(...args),
}));
vi.mock("@/lib/supabase/admin", () => ({ getAdminClient: () => ({}) }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "xcept.test" }) }));

const { openShop } = await import("./actions");

// Test-only keys (Hardhat's well-known dev accounts): nothing real is behind them.
const merchant = privateKeyToAccount("0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80");
const stranger = privateKeyToAccount("0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d");

async function signed(overrides: Record<string, unknown> = {}, signer = merchant) {
  const fields = {
    address: merchant.address,
    name: "Mama T's Kitchen",
    area: "Yaba, Lagos",
    issuedAt: new Date().toISOString(),
    domain: "xcept.test",
    uri: "https://xcept.test",
    nonce: "abcdef123456",
    ...overrides,
  };
  const signature = await signer.signMessage({
    message: signInMessage({
      address: fields.address as string,
      name: fields.name as string,
      area: (fields.area as string) || null,
      issuedAt: fields.issuedAt as string,
      domain: fields.domain as string,
      uri: fields.uri as string,
      nonce: fields.nonce as string,
    }),
  });
  return { ...fields, signature };
}

describe("openShop", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    openShopForWallet.mockImplementation(async (_admin, address, fields) => ({ id: "m-1", ...fields, walletAddress: address }));
  });

  it("opens the shop for a wallet that signed the sign-in message", async () => {
    const result = await openShop(await signed());
    expect(result).toEqual({
      ok: true,
      shop: { id: "m-1", name: "Mama T's Kitchen", area: "Yaba, Lagos", walletAddress: merchant.address },
    });
    expect(openShopForWallet).toHaveBeenCalledWith({}, merchant.address, { name: "Mama T's Kitchen", area: "Yaba, Lagos" });
  });

  it("accepts a lower-case address and no area", async () => {
    const input = await signed({ address: merchant.address.toLowerCase(), area: "" });
    const result = await openShop(input);
    expect(result.ok).toBe(true);
    expect(openShopForWallet).toHaveBeenCalledWith({}, merchant.address, { name: "Mama T's Kitchen", area: null });
  });

  it("refuses a signature from another wallet", async () => {
    await expect(openShop(await signed({}, stranger))).resolves.toEqual({ ok: false, error: "signature" });
    expect(openShopForWallet).not.toHaveBeenCalled();
  });

  it("refuses a signed message whose shop name was changed afterwards", async () => {
    const input = { ...(await signed()), name: "Someone else's shop" };
    await expect(openShop(input)).resolves.toEqual({ ok: false, error: "signature" });
  });

  it("refuses a sign-in signed for another site", async () => {
    const input = await signed({ domain: "evil.example", uri: "https://evil.example" });
    await expect(openShop(input)).resolves.toEqual({ ok: false, error: "invalid" });
    const sameDomainOtherUri = await signed({ uri: "https://evil.example" });
    await expect(openShop(sameDomainOtherUri)).resolves.toEqual({ ok: false, error: "invalid" });
    expect(openShopForWallet).not.toHaveBeenCalled();
  });

  it("refuses a signed message whose nonce was changed afterwards", async () => {
    const input = { ...(await signed()), nonce: "zzzzzzzzzzzz" };
    await expect(openShop(input)).resolves.toEqual({ ok: false, error: "signature" });
  });

  it("refuses an old sign-in", async () => {
    const input = await signed({ issuedAt: new Date(Date.now() - 60 * 60 * 1000).toISOString() });
    await expect(openShop(input)).resolves.toEqual({ ok: false, error: "expired" });
  });

  it.each([null, "x", {}, { address: "0x123", name: "Shop", issuedAt: "", signature: "0x" }])(
    "refuses malformed input %#",
    async (input) => {
      await expect(openShop(input)).resolves.toEqual({ ok: false, error: "invalid" });
    },
  );

  it("refuses an empty shop name", async () => {
    await expect(openShop(await signed({ name: "  " }))).resolves.toEqual({ ok: false, error: "invalid" });
  });

  it("reports a database failure without details", async () => {
    openShopForWallet.mockRejectedValue(new Error("Could not open the shop (save): PGRST000"));
    await expect(openShop(await signed())).resolves.toEqual({ ok: false, error: "failed" });
  });
});
