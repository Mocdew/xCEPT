import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SupabaseConfigError } from "@/lib/supabase/env";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => {} }));

let merchantImpl: () => Promise<unknown>;
vi.mock("@/lib/merchant", () => ({ getDemoMerchant: () => merchantImpl() }));

const getTodaysPaymentRows = vi.fn();
vi.mock("@/lib/payments", () => ({ getTodaysPaymentRows: (id: string) => getTodaysPaymentRows(id) }));

const { GET } = await import("./route");

const ROW = {
  id: "p-1",
  number: 1,
  amount_kobo: 50000,
  status: "confirmed",
  tx_hash: "0xabc",
  block_number: 1,
  created_at: "2026-12-11T10:00:00Z",
  confirmed_at: "2026-12-11T10:00:01Z",
};

describe("GET /api/payments", () => {
  beforeEach(() => {
    merchantImpl = async () => ({ id: "m-1", name: "Mama T's Kitchen", area: null, walletAddress: null });
    getTodaysPaymentRows.mockResolvedValue([ROW]);
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it("returns the demo shop's payments for today, uncached", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    await expect(res.json()).resolves.toEqual({ merchantId: "m-1", rows: [ROW] });
    expect(getTodaysPaymentRows).toHaveBeenCalledWith("m-1");
  });

  it("is 404 when there's no shop", async () => {
    merchantImpl = async () => null;
    expect((await GET()).status).toBe(404);
    expect(getTodaysPaymentRows).not.toHaveBeenCalled();
  });

  it("is 502 when the database errors, without leaking the error", async () => {
    getTodaysPaymentRows.mockRejectedValue(new Error("Could not load payments: PGRST000"));
    const res = await GET();
    expect(res.status).toBe(502);
    expect(JSON.stringify(await res.json())).not.toMatch(/PGRST/);
  });

  it("is 500 when Supabase isn't configured", async () => {
    merchantImpl = async () => {
      throw new SupabaseConfigError("SUPABASE_SECRET_KEY");
    };
    expect((await GET()).status).toBe(500);
  });
});
