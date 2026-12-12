import { describe, expect, it } from "vitest";

import { latestConfirmed, ledgerSummary, toPaymentView, type PaymentRow } from "./payment-view";

const HASH = `0x8f2c${"0".repeat(56)}9b1e`;

function row(over: Partial<PaymentRow> = {}): PaymentRow {
  return {
    id: "p-1",
    number: 458,
    amount_kobo: 50_000,
    status: "confirmed",
    tx_hash: HASH,
    block_number: 147_805_402,
    created_at: "2026-12-11T13:41:00.000Z",
    confirmed_at: "2026-12-11T13:41:00.400Z",
    reference: null,
    charge_note: null,
    ...over,
  };
}

describe("toPaymentView", () => {
  it("formats a confirmed payment for the pair and the ledger", () => {
    expect(toPaymentView(row())).toEqual({
      id: "p-1",
      no: "0458",
      amount: "₦500.00",
      amountKobo: 50_000,
      status: "confirmed",
      time: "2:41 PM",
      confirmIn: "0.4s",
      hash: HASH,
      hashShort: "0x8f2c…9b1e",
      block: "147,805,402",
      explorerUrl: `https://testnet.bscscan.com/tx/${HASH}`,
      reference: null,
      note: null,
    });
  });

  it("numbers a counter payment by its reference and labels how it met the charge", () => {
    const v = toPaymentView(row({ reference: "X7K2", charge_note: "duplicate" }));
    expect(v.no).toBe("X7K2");
    expect(v.reference).toBe("X7K2");
    expect(v.note).toBe("Paid twice");
  });

  it("gives a pending payment no confirm time and no link without a hash", () => {
    const v = toPaymentView(row({ status: "pending", tx_hash: null, block_number: null, confirmed_at: null }));
    expect(v.confirmIn).toBeNull();
    expect(v.explorerUrl).toBeNull();
    expect(v.block).toBeNull();
  });

  it("links a failed payment's hash if it has one, but no confirm time", () => {
    const v = toPaymentView(row({ status: "failed" }));
    expect(v.confirmIn).toBeNull();
    expect(v.explorerUrl).toContain(HASH);
  });

  it("never links a malformed hash", () => {
    const v = toPaymentView(row({ tx_hash: "javascript:alert(1)" }));
    expect(v.hash).toBeNull();
    expect(v.explorerUrl).toBeNull();
  });
});

describe("ledgerSummary and latestConfirmed", () => {
  const views = [
    toPaymentView(row({ id: "a", number: 460, status: "pending", tx_hash: null })),
    toPaymentView(row({ id: "b", number: 459, status: "failed", amount_kobo: 30_000 })),
    toPaymentView(row({ id: "c", number: 458, amount_kobo: 50_000 })),
    toPaymentView(row({ id: "d", number: 457, amount_kobo: 35_000 })),
  ];

  it("counts and sums confirmed payments only", () => {
    expect(ledgerSummary(views)).toBe("2 payments · ₦850.00");
    expect(ledgerSummary(views.slice(2, 3))).toBe("1 payment · ₦500.00");
    expect(ledgerSummary(views.slice(0, 2))).toBe("");
    expect(ledgerSummary([])).toBe("");
  });

  it("picks the newest confirmed payment for the pair", () => {
    expect(latestConfirmed(views)?.id).toBe("c");
    expect(latestConfirmed(views.slice(0, 2))).toBeNull();
  });
});
