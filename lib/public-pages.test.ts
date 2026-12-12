import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { lookUpReceipt } = await import("./public-pages");

const MERCHANT_ID = "1279a95a-e79b-4737-adc0-fa3828ce0b13";
const PAYMENT_ID = "8e1f0c4a-2b3d-4e5f-8a9b-0c1d2e3f4a5b";
const HASH = `0x8f2c${"a".repeat(56)}9b1e`;

type Result = { data: unknown; error: { code?: string } | null };

function client(result: Result) {
  const maybeSingle = vi.fn(async () => result);
  const eqStatus = vi.fn(() => ({ maybeSingle }));
  const eqId = vi.fn(() => ({ eq: eqStatus }));
  const select = vi.fn(() => ({ eq: eqId }));
  const from = vi.fn(() => ({ select }));
  return { client: { from } as never, from, eqId, eqStatus };
}

describe("lookUpReceipt", () => {
  it("formats a confirmed payment for the receipt", async () => {
    const { client: c, from, eqId, eqStatus } = client({
      data: {
        id: PAYMENT_ID,
        number: 459,
        merchant_id: MERCHANT_ID,
        merchants: { name: "Mama T's Kitchen" },
        amount_kobo: 50000,
        tx_hash: HASH,
        block_number: 147805431,
        created_at: "2026-12-11T13:42:57.600Z",
        confirmed_at: "2026-12-11T13:43:05.900Z",
      },
      error: null,
    });
    expect(await lookUpReceipt(c, PAYMENT_ID.toUpperCase())).toEqual({
      kind: "found",
      receipt: {
        paymentId: PAYMENT_ID,
        merchantId: MERCHANT_ID,
        merchantName: "Mama T's Kitchen",
        amount: "₦500.00",
        number: "0459",
        time: "11 Dec 2026, 2:43 PM",
        confirmedIn: "8.3s",
        block: "147,805,431",
        hash: HASH,
        explorer: `https://testnet.bscscan.com/tx/${HASH}`,
      },
    });
    expect(from).toHaveBeenCalledWith("payments");
    expect(eqId).toHaveBeenCalledWith("id", PAYMENT_ID);
    expect(eqStatus).toHaveBeenCalledWith("status", "confirmed");
  });

  it("is not found for a bad id or a payment that isn't confirmed", async () => {
    const empty = client({ data: null, error: null });
    expect(await lookUpReceipt(empty.client, "../etc")).toEqual({ kind: "not_found" });
    expect(empty.from).not.toHaveBeenCalled();
    expect(await lookUpReceipt(empty.client, PAYMENT_ID)).toEqual({ kind: "not_found" });
  });

  it("is unavailable when the database errors", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = client({ data: null, error: { code: "PGRST000" } });
    expect(await lookUpReceipt(broken.client, PAYMENT_ID)).toEqual({ kind: "unavailable" });
  });
});
