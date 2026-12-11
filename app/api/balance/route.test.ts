import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SupabaseConfigError } from "@/lib/supabase/env";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => {} }));

let merchantImpl: () => Promise<unknown>;
vi.mock("@/lib/merchant", () => ({ getDemoMerchant: () => merchantImpl() }));

const readCngnBalance = vi.fn();
vi.mock("@/lib/chain", async () => {
  const actual = await vi.importActual<typeof import("@/lib/chain")>("@/lib/chain");
  return { ConfigError: actual.ConfigError, readCngnBalance: (a: string) => readCngnBalance(a) };
});

const { GET } = await import("./route");
const { ConfigError } = await import("@/lib/chain");

const WALLET = "0x52908400098527886E0F7030069857D2E4169EE7";

describe("GET /api/balance", () => {
  beforeEach(() => {
    merchantImpl = async () => ({ id: "m-1", name: "Mama T's Kitchen", area: null, walletAddress: WALLET.toLowerCase() });
    readCngnBalance.mockResolvedValue({
      balance: BigInt("12500000000"),
      decimals: 6,
      blockNumber: BigInt("147805416"),
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it("returns the saved wallet's balance and the block it was read at, as strings", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    await expect(res.json()).resolves.toEqual({
      address: WALLET,
      balance: "12500000000",
      decimals: 6,
      blockNumber: "147805416",
    });
    expect(readCngnBalance).toHaveBeenCalledWith(WALLET);
  });

  it("is 409 when no wallet is saved yet (or no merchant row)", async () => {
    merchantImpl = async () => ({ id: "m-1", name: "Mama T's Kitchen", area: null, walletAddress: null });
    expect((await GET()).status).toBe(409);
    merchantImpl = async () => null;
    expect((await GET()).status).toBe(409);
    expect(readCngnBalance).not.toHaveBeenCalled();
  });

  it("is 502 when the database errors", async () => {
    merchantImpl = async () => {
      throw new Error("Could not load the merchant: PGRST000");
    };
    expect((await GET()).status).toBe(502);
  });

  it("is 502 when BSC Testnet doesn't answer, without leaking the error", async () => {
    readCngnBalance.mockRejectedValue(new Error("https://rpc.example/?key=secret timed out"));
    const res = await GET();
    expect(res.status).toBe(502);
    expect(JSON.stringify(await res.json())).not.toMatch(/secret/);
  });

  it("is 500 when the token config is missing", async () => {
    readCngnBalance.mockRejectedValue(new ConfigError("CNGN_TOKEN_ADDRESS", "is not set"));
    expect((await GET()).status).toBe(500);
  });

  it("is 500 when Supabase isn't configured", async () => {
    merchantImpl = async () => {
      throw new SupabaseConfigError("SUPABASE_SECRET_KEY");
    };
    expect((await GET()).status).toBe(500);
  });
});
