import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PayeeLookup } from "@/lib/payee";
import type { TransferCheck } from "@/lib/wallet-payment";

vi.mock("server-only", () => ({}));

const getAdminClient = vi.fn(() => ({}));
vi.mock("@/lib/supabase/admin", () => ({ getAdminClient: () => getAdminClient() }));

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

let check: TransferCheck | Error;
const checkWalletTransfer = vi.fn(async () => {
  if (check instanceof Error) throw check;
  return check;
});
vi.mock("@/lib/wallet-payment", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/wallet-payment")>();
  return { ...real, checkWalletTransfer: (...a: unknown[]) => checkWalletTransfer(...(a as [])) };
});

const recordWalletPayment = vi.fn();
vi.mock("@/lib/payment-record", () => ({
  recordWalletPayment: (...a: unknown[]) => recordWalletPayment(...a),
}));

const linkTransfer = vi.fn(async (_c: unknown, input: { payment: unknown }) => input.payment);
vi.mock("@/lib/charges", () => ({
  linkTransfer: (...a: unknown[]) => linkTransfer(...(a as [unknown, { payment: unknown }])),
}));

const { POST } = await import("./route");

const MERCHANT_ID = "1279a95a-e79b-4737-adc0-fa3828ce0b13";
const SHOP = "0xf3f4a6b1c2d3e4f5a6b7c8d9e0f1a2b3c4d58c96";
const CUSTOMER = "0x0293dc38fab846f4ba5ff9203df641d4e6dafae9";
const TOKEN = "0x9538F41EE9f9d5B5A9f3154f355B88f4B1372E89";
const HASH = `0x${"ab".repeat(32)}`;
const BLOCK_TIME = new Date("2026-12-12T10:00:10Z");

const post = (body: unknown) =>
  POST(new Request("http://localhost/api/pay/wallet", { method: "POST", body: JSON.stringify(body) }));

describe("POST /api/pay/wallet", () => {
  beforeEach(() => {
    payee = { kind: "found", merchantId: MERCHANT_ID, name: "Mama T's Kitchen", area: null, walletAddress: SHOP };
    getReadChain.mockReturnValue({ publicClient: {}, token: TOKEN, decimals: 6 });
    check = {
      kind: "ok",
      transfer: {
        hash: HASH as `0x${string}`,
        from: CUSTOMER,
        value: BigInt(500_000_000),
        amountKobo: BigInt(50_000),
        blockNumber: BigInt(147805431),
        blockTime: BLOCK_TIME,
      },
    };
    recordWalletPayment.mockImplementation(async (_c, input) => ({
      kind: "created",
      payment: {
        id: "p-1",
        merchant_id: input.merchantId,
        created_at: input.startedAt.toISOString(),
        confirmed_at: input.confirmedAt.toISOString(),
      },
    }));
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it("checks the transfer on-chain, records it, and answers with the receipt id", async () => {
    const res = await post({ merchantId: MERCHANT_ID, hash: HASH.toUpperCase().replace("0X", "0x"), sentAt: BLOCK_TIME.getTime() - 3200 });
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      paymentId: "p-1",
      hash: HASH,
      explorer: `https://testnet.bscscan.com/tx/${HASH}`,
      blockNumber: "147805431",
      confirmedIn: "3.2s",
    });
    expect(linkTransfer).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ merchantId: MERCHANT_ID, chargeId: undefined, units: BigInt(500_000_000), at: BLOCK_TIME }),
    );
    expect(checkWalletTransfer).toHaveBeenCalledWith({}, expect.objectContaining({ hash: HASH, token: TOKEN, to: SHOP }));
    expect(recordWalletPayment).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ merchantId: MERCHANT_ID, amountKobo: 50_000, hash: HASH }),
    );
  });

  it("ties the payment to the counter charge it names, and answers with its reference", async () => {
    const CHARGE = "6b1d2f0e-6a43-4c1b-9b8e-2f0d8c7a5e11";
    linkTransfer.mockImplementationOnce(async (_c, input) => ({
      ...(input.payment as object),
      charge_id: CHARGE,
      reference: "X7K2",
      charge_note: "overpaid",
    }));
    const res = await post({ merchantId: MERCHANT_ID, hash: HASH, chargeId: CHARGE.toUpperCase() });
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({ paymentId: "p-1", reference: "X7K2", chargeNote: "overpaid" });
    expect(linkTransfer).toHaveBeenCalledWith({}, expect.objectContaining({ chargeId: CHARGE }));
  });

  it("still answers with the receipt when tying it to a charge fails", async () => {
    linkTransfer.mockRejectedValueOnce(new Error("PGRST000"));
    const res = await post({ merchantId: MERCHANT_ID, hash: HASH });
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({ paymentId: "p-1" });
  });

  it.each([
    [{}],
    [{ merchantId: MERCHANT_ID }],
    [{ merchantId: MERCHANT_ID, hash: "0x123" }],
    [{ merchantId: "nope", hash: HASH }],
    [{ merchantId: MERCHANT_ID, hash: HASH, chargeId: "X7K2" }],
  ])("is 400 for a body it can't read %#", async (body) => {
    const res = await post(body);
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({ code: "INVALID_REQUEST" });
  });

  it("is 404 for an unknown shop and 409 for a shop without a wallet", async () => {
    payee = { kind: "not_found" };
    expect((await post({ merchantId: MERCHANT_ID, hash: HASH })).status).toBe(404);
    payee = { kind: "no_wallet", merchantId: MERCHANT_ID, name: "Shop", area: null };
    expect((await post({ merchantId: MERCHANT_ID, hash: HASH })).status).toBe(409);
    expect(checkWalletTransfer).not.toHaveBeenCalled();
  });

  it("is 504 NOT_CONFIRMED while the transaction isn't mined, with the hash to check again", async () => {
    check = { kind: "pending" };
    const res = await post({ merchantId: MERCHANT_ID, hash: HASH });
    expect(res.status).toBe(504);
    await expect(res.json()).resolves.toMatchObject({ code: "NOT_CONFIRMED", hash: HASH });
    expect(recordWalletPayment).not.toHaveBeenCalled();
  });

  it("refuses a reverted transaction and one that didn't pay this shop", async () => {
    check = { kind: "reverted" };
    await expect((await post({ merchantId: MERCHANT_ID, hash: HASH })).json()).resolves.toMatchObject({ code: "TX_FAILED" });
    check = { kind: "not_a_payment" };
    const res = await post({ merchantId: MERCHANT_ID, hash: HASH });
    expect(res.status).toBe(422);
    await expect(res.json()).resolves.toMatchObject({ code: "NOT_A_PAYMENT" });
    expect(recordWalletPayment).not.toHaveBeenCalled();
  });

  it("returns the first payment when the same hash is reported again", async () => {
    recordWalletPayment.mockResolvedValue({
      kind: "duplicate",
      payment: { id: "p-1", merchant_id: MERCHANT_ID, created_at: null, confirmed_at: null },
    });
    const res = await post({ merchantId: MERCHANT_ID, hash: HASH });
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({ paymentId: "p-1" });
  });

  it("won't hand another shop's recorded payment to this one", async () => {
    recordWalletPayment.mockResolvedValue({
      kind: "duplicate",
      payment: { id: "p-9", merchant_id: "9e1f0c4a-2b3d-4e5f-8a9b-0c1d2e3f4a5b", created_at: null, confirmed_at: null },
    });
    expect((await post({ merchantId: MERCHANT_ID, hash: HASH })).status).toBe(422);
  });

  it("is 502 when the chain or database fails, without leaking details", async () => {
    check = new Error("https://rpc.example/?key=secret");
    const chainDown = await post({ merchantId: MERCHANT_ID, hash: HASH });
    expect(chainDown.status).toBe(502);
    expect(JSON.stringify(await chainDown.json())).not.toMatch(/secret/);

    check = { kind: "pending" };
    payee = new Error("PGRST000");
    await expect((await post({ merchantId: MERCHANT_ID, hash: HASH })).json()).resolves.toMatchObject({
      code: "DB_UNAVAILABLE",
    });
  });
});
