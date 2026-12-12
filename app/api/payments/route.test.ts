import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SupabaseConfigError } from "@/lib/supabase/env";

vi.mock("server-only", () => ({}));
const afterTasks: (() => unknown)[] = [];
vi.mock("next/server", () => ({ connection: async () => {}, after: (task: () => unknown) => afterTasks.push(task) }));

const syncChainPayments = vi.fn();
vi.mock("@/lib/chain-payments", () => ({ syncChainPayments: (id: string) => syncChainPayments(id) }));

const getTodaysPaymentRows = vi.fn();
vi.mock("@/lib/payments", () => ({ getTodaysPaymentRows: (id: string) => getTodaysPaymentRows(id) }));

const { GET } = await import("./route");

const SHOP = "c91068db-7ec1-43a8-81e2-2245c211cf59";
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
const get = (merchant?: string) =>
  GET(new Request(`http://localhost/api/payments${merchant === undefined ? "" : `?merchant=${merchant}`}`));

describe("GET /api/payments", () => {
  beforeEach(() => {
    getTodaysPaymentRows.mockResolvedValue([ROW]);
    syncChainPayments.mockResolvedValue({ kind: "synced", recorded: 0, next: BigInt(1) });
    afterTasks.length = 0;
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it("returns the shop's payments for today, uncached", async () => {
    const res = await get(SHOP);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    await expect(res.json()).resolves.toEqual({ merchantId: SHOP, rows: [ROW] });
    expect(getTodaysPaymentRows).toHaveBeenCalledWith(SHOP);
  });

  it("is 400 without a shop id", async () => {
    expect((await get()).status).toBe(400);
    expect((await get("not-a-uuid")).status).toBe(400);
    expect(getTodaysPaymentRows).not.toHaveBeenCalled();
  });

  it("is 502 when the database errors, without leaking the error", async () => {
    getTodaysPaymentRows.mockRejectedValue(new Error("Could not load payments: PGRST000"));
    const res = await get(SHOP);
    expect(res.status).toBe(502);
    expect(JSON.stringify(await res.json())).not.toMatch(/PGRST/);
  });

  it("is 500 when Supabase isn't configured", async () => {
    getTodaysPaymentRows.mockRejectedValue(new SupabaseConfigError("SUPABASE_SECRET_KEY"));
    expect((await get(SHOP)).status).toBe(500);
  });

  it("brings the shop's payments up to date with the chain before reading them", async () => {
    const order: string[] = [];
    syncChainPayments.mockImplementation(async () => {
      order.push("sync");
      return { kind: "synced", recorded: 1, next: BigInt(2) };
    });
    getTodaysPaymentRows.mockImplementation(async () => {
      order.push("read");
      return [ROW];
    });
    expect((await get(SHOP)).status).toBe(200);
    expect(syncChainPayments).toHaveBeenCalledWith(SHOP);
    expect(order).toEqual(["sync", "read"]);
    // Kept alive past the response, in case it was slow.
    expect(afterTasks).toHaveLength(1);
  });

  it("doesn't wait long for a slow chain search", async () => {
    vi.useFakeTimers();
    try {
      syncChainPayments.mockReturnValue(new Promise(() => {}));
      const res = get(SHOP);
      await vi.advanceTimersByTimeAsync(1600);
      expect((await res).status).toBe(200);
      expect(getTodaysPaymentRows).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("doesn't search the chain for a bad shop id", async () => {
    expect((await get("not-a-uuid")).status).toBe(400);
    expect(syncChainPayments).not.toHaveBeenCalled();
  });
});
