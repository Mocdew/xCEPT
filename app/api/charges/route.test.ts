import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CreateChargeResult } from "@/lib/charges";
import type { PayeeLookup } from "@/lib/payee";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/lib/supabase/admin", () => ({ getAdminClient: () => ({}) }));

let payee: PayeeLookup | Error;
vi.mock("@/lib/payee", () => ({
  findPayee: async () => {
    if (payee instanceof Error) throw payee;
    return payee;
  },
}));

const getReadChain = vi.fn();
vi.mock("@/lib/chain", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/chain")>();
  return { ...real, getReadChain: () => getReadChain() };
});

let created: CreateChargeResult | Error;
const createCharge = vi.fn(async () => {
  if (created instanceof Error) throw created;
  return created;
});
vi.mock("@/lib/charges", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/charges")>();
  return { ...real, createCharge: (...a: unknown[]) => createCharge(...(a as [])) };
});

const { POST } = await import("./route");

const MERCHANT_ID = "1279a95a-e79b-4737-adc0-fa3828ce0b13";
const post = (body: unknown) =>
  POST(new Request("http://localhost/api/charges", { method: "POST", body: JSON.stringify(body) }));

describe("POST /api/charges", () => {
  beforeEach(() => {
    payee = { kind: "found", merchantId: MERCHANT_ID, name: "Mama T's Kitchen", area: null, walletAddress: "0xf3f4" };
    getReadChain.mockReturnValue({ publicClient: {}, token: "0x9538", decimals: 6 });
    created = {
      kind: "created",
      charge: {
        id: "6b1d2f0e-6a43-4c1b-9b8e-2f0d8c7a5e11",
        merchant_id: MERCHANT_ID,
        reference: "X7K2",
        amount_kobo: 235_000,
        amount_units: 2_350_000_137,
        status: "open",
        created_at: "2026-12-12T10:00:00.000Z",
        expires_at: "2026-12-12T10:15:00.000Z",
        paid_at: null,
      },
    };
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it("makes a charge and answers with its code details", async () => {
    const res = await post({ merchantId: MERCHANT_ID, amount: "2350" });
    expect(res.status).toBe(201);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({
      id: "6b1d2f0e-6a43-4c1b-9b8e-2f0d8c7a5e11",
      reference: "X7K2",
      amountKobo: 235_000,
      units: "2350000137",
      exactAmount: "2350.000137",
      expiresAt: "2026-12-12T10:15:00.000Z",
    });
    expect(createCharge).toHaveBeenCalledWith({}, { merchantId: MERCHANT_ID, amountKobo: 235_000, decimals: 6 });
  });

  it.each([["0"], ["0500"], ["100000"], ["12.50"], [""], [2350]])("refuses the amount %j", async (amount) => {
    const res = await post({ merchantId: MERCHANT_ID, amount });
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe("INVALID_REQUEST");
    expect(createCharge).not.toHaveBeenCalled();
  });

  it("takes the largest amount the keypad allows", async () => {
    expect((await post({ merchantId: MERCHANT_ID, amount: "99999" })).status).toBe(201);
  });

  it("refuses a body that isn't JSON", async () => {
    const res = await POST(new Request("http://localhost/api/charges", { method: "POST", body: "{" }));
    expect(res.status).toBe(400);
  });

  it("answers 404 for an unknown shop and 409 for one with no wallet", async () => {
    payee = { kind: "not_found" };
    expect((await post({ merchantId: MERCHANT_ID, amount: "500" })).status).toBe(404);
    payee = { kind: "no_wallet", merchantId: MERCHANT_ID, name: "Mama T's Kitchen", area: null };
    const res = await post({ merchantId: MERCHANT_ID, amount: "500" });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("NO_WALLET");
    expect(createCharge).not.toHaveBeenCalled();
  });

  it("answers 429 when the shop has too many open codes", async () => {
    created = { kind: "too_many" };
    const res = await post({ merchantId: MERCHANT_ID, amount: "500" });
    expect(res.status).toBe(429);
    expect((await res.json()).code).toBe("TOO_MANY_CHARGES");
  });

  it("answers 502 when the database fails, and 500 when the chain isn't set up", async () => {
    created = new Error("boom");
    expect((await post({ merchantId: MERCHANT_ID, amount: "500" })).status).toBe(502);
    getReadChain.mockImplementation(() => {
      throw new Error("no token");
    });
    expect((await post({ merchantId: MERCHANT_ID, amount: "500" })).status).toBe(500);
  });
});
