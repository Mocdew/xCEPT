import { getAddress } from "viem";
import { describe, expect, it, vi } from "vitest";

import { findPayee, PayeeLookupError, type MerchantLookupClient } from "./payee";

const ID = "1279a95a-e79b-4737-adc0-fa3828ce0b13";

function client(data: unknown, error: unknown = null) {
  const maybeSingle = vi.fn(async () => ({ data, error }));
  const eq = vi.fn(() => ({ maybeSingle }));
  const select = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ select }));
  return { stub: { from } as unknown as MerchantLookupClient, from, select, eq };
}

describe("findPayee", () => {
  it("returns the checksummed wallet of a merchant that has one", async () => {
    const lower = "0xf3f4a6b1c2d3e4f5a6b7c8d9e0f1a2b3c4d58c96";
    const { stub, from, select, eq } = client({
      id: ID,
      name: "Mama T's Kitchen",
      wallet_address: lower,
    });
    await expect(findPayee(stub, ID)).resolves.toEqual({
      kind: "found",
      merchantId: ID,
      name: "Mama T's Kitchen",
      walletAddress: getAddress(lower),
    });
    expect(from).toHaveBeenCalledWith("merchants");
    expect(select).toHaveBeenCalledWith("id, name, area, wallet_address");
    expect(eq).toHaveBeenCalledWith("id", ID);
  });

  it("reports an unknown merchant", async () => {
    await expect(findPayee(client(null).stub, ID)).resolves.toEqual({ kind: "not_found" });
  });

  it.each([null, "", "  ", "0x123", "not-an-address"])(
    "reports no wallet for wallet_address %j",
    async (wallet) => {
      const result = await findPayee(
        client({ id: ID, name: "Shop", wallet_address: wallet }).stub,
        ID,
      );
      expect(result).toEqual({ kind: "no_wallet", merchantId: ID, name: "Shop" });
    },
  );

  it("throws a PayeeLookupError, with the code only, when the query fails", async () => {
    const failing = client(null, { code: "PGRST301", message: "JWT secret-ish detail" }).stub;
    const err = await findPayee(failing, ID).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PayeeLookupError);
    expect((err as Error).message).toBe("merchant lookup failed: PGRST301");
  });
});
