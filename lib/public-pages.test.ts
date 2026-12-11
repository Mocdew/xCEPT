import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { lookUpPublicMerchant, lookUpReceipt } = await import("./public-pages");

const MERCHANT_ID = "1279a95a-e79b-4737-adc0-fa3828ce0b13";
const PAYMENT_ID = "8e1f0c4a-2b3d-4e5f-8a9b-0c1d2e3f4a5b";
const HASH = `0x8f2c${"a".repeat(56)}9b1e`;

function client(result: { data: unknown; error: { code?: string } | null }) {
  const rpc = vi.fn(async () => result);
  return { client: { rpc } as never, rpc };
}

describe("lookUpPublicMerchant", () => {
  it("returns the safe fields", async () => {
    const { client: c, rpc } = client({
      data: [{ id: MERCHANT_ID, name: "Mama T's Kitchen", area: "Yaba, Lagos", has_wallet: true }],
      error: null,
    });
    expect(await lookUpPublicMerchant(c, MERCHANT_ID.toUpperCase())).toEqual({
      kind: "found",
      merchant: { id: MERCHANT_ID, name: "Mama T's Kitchen", area: "Yaba, Lagos", hasWallet: true },
    });
    expect(rpc).toHaveBeenCalledWith("get_public_merchant", { merchant_id: MERCHANT_ID });
  });

  it("treats a malformed id as not found without asking the database", async () => {
    const { client: c, rpc } = client({ data: [], error: null });
    expect(await lookUpPublicMerchant(c, "mama-t")).toEqual({ kind: "not_found" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("is not found when no row comes back, unavailable on an error", async () => {
    expect(await lookUpPublicMerchant(client({ data: [], error: null }).client, MERCHANT_ID)).toEqual({
      kind: "not_found",
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(
      await lookUpPublicMerchant(client({ data: null, error: { code: "PGRST202" } }).client, MERCHANT_ID),
    ).toEqual({ kind: "unavailable" });
  });

  it("is unavailable (not 'no wallet') when the phase 5 migration hasn't run", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const old = client({ data: [{ id: MERCHANT_ID, name: "Mama T's Kitchen" }], error: null });
    expect(await lookUpPublicMerchant(old.client, MERCHANT_ID)).toEqual({ kind: "unavailable" });
    expect(vi.mocked(console.error).mock.calls.flat().join(" ")).toContain("20261211150000_customer_flow.sql");
  });
});

describe("lookUpReceipt", () => {
  it("formats a confirmed payment for the receipt", async () => {
    const { client: c } = client({
      data: [
        {
          id: PAYMENT_ID,
          number: 459,
          merchant_id: MERCHANT_ID,
          merchant_name: "Mama T's Kitchen",
          amount_kobo: 50000,
          tx_hash: HASH,
          block_number: 147805431,
          created_at: "2026-12-11T13:42:57.600Z",
          confirmed_at: "2026-12-11T13:43:05.900Z",
        },
      ],
      error: null,
    });
    expect(await lookUpReceipt(c, PAYMENT_ID)).toEqual({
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
  });

  it("is not found for a bad id or a payment that isn't confirmed", async () => {
    const empty = client({ data: [], error: null });
    expect(await lookUpReceipt(empty.client, "../etc")).toEqual({ kind: "not_found" });
    expect(empty.rpc).not.toHaveBeenCalled();
    expect(await lookUpReceipt(empty.client, PAYMENT_ID)).toEqual({ kind: "not_found" });
  });
});
