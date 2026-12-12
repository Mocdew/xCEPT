import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ChargeRecord, PaymentRecord } from "@/lib/supabase/database.types";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/lib/supabase/admin", () => ({ getAdminClient: () => ({}) }));

let found: ChargeRecord | null | Error;
let paidBy: Partial<PaymentRecord> | null;
vi.mock("@/lib/charges", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/charges")>();
  return {
    ...real,
    findCharge: async () => {
      if (found instanceof Error) throw found;
      return found;
    },
    findChargePayment: async () => paidBy,
  };
});

const { GET } = await import("./route");

const ID = "6b1d2f0e-6a43-4c1b-9b8e-2f0d8c7a5e11";
const get = (id: string) =>
  GET(new Request(`http://localhost/api/charges/${id}`), { params: Promise.resolve({ chargeId: id }) });

function charge(over: Partial<ChargeRecord> = {}): ChargeRecord {
  return {
    id: ID,
    merchant_id: "1279a95a-e79b-4737-adc0-fa3828ce0b13",
    reference: "X7K2",
    amount_kobo: 50_000,
    amount_units: 500_000_137,
    status: "open",
    created_at: new Date(Date.now() - 60_000).toISOString(),
    expires_at: new Date(Date.now() + 14 * 60_000).toISOString(),
    paid_at: null,
    ...over,
  };
}

describe("GET /api/charges/{id}", () => {
  beforeEach(() => {
    found = charge();
    paidBy = null;
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it("says an open charge can be paid", async () => {
    const res = await get(ID);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      id: ID,
      merchantId: "1279a95a-e79b-4737-adc0-fa3828ce0b13",
      reference: "X7K2",
      status: "open",
      payable: true,
      paymentId: null,
    });
  });

  it("calls an open charge past its time expired", async () => {
    found = charge({ expires_at: new Date(Date.now() - 1000).toISOString() });
    expect(await (await get(ID)).json()).toMatchObject({ status: "expired", payable: false });
  });

  it("names the payment that paid it", async () => {
    found = charge({ status: "paid" });
    paidBy = { id: "p-9" };
    expect(await (await get(ID)).json()).toMatchObject({ status: "paid", payable: false, paymentId: "p-9" });
  });

  it("answers 404 for a bad or unknown id", async () => {
    expect((await get("not-a-uuid")).status).toBe(404);
    found = null;
    const res = await get(ID);
    expect(res.status).toBe(404);
    expect((await res.json()).code).toBe("UNKNOWN_CHARGE");
  });

  it("answers 502 when the database fails", async () => {
    found = new Error("down");
    expect((await get(ID)).status).toBe(502);
  });
});
