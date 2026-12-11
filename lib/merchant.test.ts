import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => {} }));

let row: { data: unknown; error: unknown };
const maybeSingle = vi.fn(async () => row);
const limit = vi.fn(() => ({ maybeSingle }));
const order = vi.fn(() => ({ limit }));
const select = vi.fn(() => ({ order }));
const from = vi.fn(() => ({ select }));

vi.mock("@/lib/supabase/admin", () => ({ getAdminClient: () => ({ from }) }));

const { getDemoMerchant } = await import("./merchant");

describe("getDemoMerchant", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    row = {
      data: { id: "m-1", name: "Mama T's Kitchen", area: "Yaba, Lagos", wallet_address: null },
      error: null,
    };
  });

  it("returns the oldest merchant row", async () => {
    await expect(getDemoMerchant()).resolves.toEqual({
      id: "m-1",
      name: "Mama T's Kitchen",
      area: "Yaba, Lagos",
      walletAddress: null,
    });
    expect(from).toHaveBeenCalledWith("merchants");
    expect(order).toHaveBeenCalledWith("created_at", { ascending: true });
    expect(limit).toHaveBeenCalledWith(1);
  });

  it("returns null when there is no merchant", async () => {
    row = { data: null, error: null };
    await expect(getDemoMerchant()).resolves.toBeNull();
  });

  it("throws on a database error, naming only its code", async () => {
    row = { data: null, error: { code: "PGRST301", message: "secret detail" } };
    await expect(getDemoMerchant()).rejects.toThrow("Could not load the merchant: PGRST301");
  });
});
