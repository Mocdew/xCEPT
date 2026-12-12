import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => {} }));

const readCngnBalance = vi.fn();
vi.mock("@/lib/chain", async () => {
  const actual = await vi.importActual<typeof import("@/lib/chain")>("@/lib/chain");
  return { ConfigError: actual.ConfigError, readCngnBalance: (a: string) => readCngnBalance(a) };
});

const { GET } = await import("./route");
const { ConfigError } = await import("@/lib/chain");

const WALLET = "0x52908400098527886E0F7030069857D2E4169EE7";
const get = (address?: string) =>
  GET(new Request(`http://localhost/api/balance${address === undefined ? "" : `?address=${address}`}`));

describe("GET /api/balance", () => {
  beforeEach(() => {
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

  it("returns the wallet's balance and the block it was read at, as strings", async () => {
    const res = await get(WALLET.toLowerCase());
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

  it("is 400 without a usable address", async () => {
    expect((await get()).status).toBe(400);
    expect((await get("0x123")).status).toBe(400);
    expect((await get("0x0000000000000000000000000000000000000000")).status).toBe(400);
    expect(readCngnBalance).not.toHaveBeenCalled();
  });

  it("is 502 when BSC Testnet doesn't answer, without leaking the error", async () => {
    readCngnBalance.mockRejectedValue(new Error("https://rpc.example/?key=secret timed out"));
    const res = await get(WALLET);
    expect(res.status).toBe(502);
    expect(JSON.stringify(await res.json())).not.toMatch(/secret/);
  });

  it("is 500 when the token config is missing", async () => {
    readCngnBalance.mockRejectedValue(new ConfigError("CNGN_TOKEN_ADDRESS", "is not set"));
    expect((await get(WALLET)).status).toBe(500);
  });
});
