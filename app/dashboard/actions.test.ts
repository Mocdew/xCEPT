import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const refresh = vi.fn();
vi.mock("next/cache", () => ({ refresh: () => refresh() }));

type Merchant = { id: string; name: string; area: string | null; walletAddress: string | null } | null;
let merchantImpl: () => Promise<Merchant>;
vi.mock("@/lib/merchant", () => ({ getDemoMerchant: () => merchantImpl() }));

let updateResult: { data: { id: string }[] | null; error: { code: string } | null };
const select = vi.fn(async () => updateResult);
const is = vi.fn(() => ({ select }));
const eq = vi.fn(() => ({ is }));
const update = vi.fn(() => ({ eq }));
const from = vi.fn(() => ({ update }));
vi.mock("@/lib/supabase/admin", () => ({ getAdminClient: () => ({ from }) }));

const { saveWalletAddress } = await import("./actions");

const CHECKSUMMED = "0x52908400098527886E0F7030069857D2E4169EE7";
const OTHER = "0x0000000000000000000000000000000000000001";
const shop = (walletAddress: string | null): Merchant => ({ id: "m-1", name: "Mama T's Kitchen", area: null, walletAddress });

describe("saveWalletAddress", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    merchantImpl = async () => shop(null);
    updateResult = { data: [{ id: "m-1" }], error: null };
  });

  it("saves the checksummed address on the demo shop while it has none, and re-renders", async () => {
    await expect(saveWalletAddress(CHECKSUMMED.toLowerCase())).resolves.toEqual({
      ok: true,
      address: CHECKSUMMED,
    });
    expect(from).toHaveBeenCalledWith("merchants");
    expect(update).toHaveBeenCalledWith({ wallet_address: CHECKSUMMED });
    expect(eq).toHaveBeenCalledWith("id", "m-1");
    expect(is).toHaveBeenCalledWith("wallet_address", null);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it.each([["0x1234"], [42], [null], [`0x${"0".repeat(40)}`], ["robert'); drop table merchants;--"]])(
    "refuses %s before touching the database",
    async (input) => {
      await expect(saveWalletAddress(input)).resolves.toEqual({ ok: false, error: "invalid" });
      expect(from).not.toHaveBeenCalled();
      expect(refresh).not.toHaveBeenCalled();
    },
  );

  it("won't replace a wallet that's already saved", async () => {
    merchantImpl = async () => shop(OTHER);
    await expect(saveWalletAddress(CHECKSUMMED)).resolves.toEqual({ ok: false, error: "locked" });
    expect(update).not.toHaveBeenCalled();
  });

  it("treats saving the same wallet again as done", async () => {
    merchantImpl = async () => shop(CHECKSUMMED.toLowerCase());
    await expect(saveWalletAddress(CHECKSUMMED)).resolves.toEqual({ ok: true, address: CHECKSUMMED });
    expect(update).not.toHaveBeenCalled();
  });

  it("reports locked when another save got there first", async () => {
    updateResult = { data: [], error: null };
    await expect(saveWalletAddress(CHECKSUMMED)).resolves.toEqual({ ok: false, error: "locked" });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("reports no-shop when there's no merchant", async () => {
    merchantImpl = async () => null;
    await expect(saveWalletAddress(CHECKSUMMED)).resolves.toEqual({ ok: false, error: "no-shop" });
  });

  it("reports a database error without detail", async () => {
    updateResult = { data: null, error: { code: "23514" } };
    await expect(saveWalletAddress(CHECKSUMMED)).resolves.toEqual({ ok: false, error: "failed" });
  });

  it("reports a failure when the shop can't be read", async () => {
    merchantImpl = async () => {
      throw new Error("SUPABASE_SECRET_KEY is not set");
    };
    await expect(saveWalletAddress(CHECKSUMMED)).resolves.toEqual({ ok: false, error: "failed" });
  });
});
