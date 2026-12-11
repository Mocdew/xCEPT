import { AuthRetryableFetchError } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SupabaseConfigError } from "@/lib/supabase/env";

vi.mock("server-only", () => ({}));

let claims: { data: { claims: { sub: string } } | null; error: unknown };
let row: { data: { wallet_address: string | null } | null; error: { code: string } | null };
const maybeSingle = vi.fn(async () => row);
const eq = vi.fn(() => ({ maybeSingle }));
const select = vi.fn(() => ({ eq }));
const from = vi.fn(() => ({ select }));
let createClientImpl: () => Promise<unknown>;
vi.mock("@/lib/supabase/server", () => ({ createClient: () => createClientImpl() }));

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
    claims = { data: { claims: { sub: "user-1" } }, error: null };
    row = { data: { wallet_address: WALLET.toLowerCase() }, error: null };
    createClientImpl = async () => ({ auth: { getClaims: async () => claims }, from });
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
    expect(eq).toHaveBeenCalledWith("owner", "user-1");
  });

  it("is 401 when signed out, without reading the chain", async () => {
    claims = { data: null, error: null };
    const res = await GET();
    expect(res.status).toBe(401);
    expect(readCngnBalance).not.toHaveBeenCalled();
  });

  it("is 502 when auth can't be reached", async () => {
    claims = { data: null, error: new AuthRetryableFetchError("down", 0) };
    expect((await GET()).status).toBe(502);
  });

  it("is 409 when no wallet is saved yet (or no merchant row)", async () => {
    row = { data: { wallet_address: null }, error: null };
    expect((await GET()).status).toBe(409);
    row = { data: null, error: null };
    expect((await GET()).status).toBe(409);
    expect(readCngnBalance).not.toHaveBeenCalled();
  });

  it("is 502 when the database errors", async () => {
    row = { data: null, error: { code: "PGRST000" } };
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
    createClientImpl = async () => {
      throw new SupabaseConfigError("NEXT_PUBLIC_SUPABASE_URL");
    };
    expect((await GET()).status).toBe(500);
  });
});
