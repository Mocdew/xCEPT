import { describe, expect, it } from "vitest";

import { feedView, mergeRows, rowFromChange, STALE_LANDING_MS } from "./live-payments";
import type { PaymentRow } from "./payment-view";

const NOW = Date.parse("2026-12-11T13:41:01.000Z");
const DAY_START = "2026-12-10T23:00:00.000Z";
const HASH = `0x${"ab".repeat(32)}`;

function row(number: number, status: PaymentRow["status"], extra: Partial<PaymentRow> = {}): PaymentRow {
  const confirmed = status === "confirmed";
  return {
    id: `p-${number}`,
    number,
    amount_kobo: 50_000,
    status,
    tx_hash: confirmed ? HASH : null,
    block_number: confirmed ? 147_805_420 : null,
    created_at: "2026-12-11T13:41:00.000Z",
    confirmed_at: confirmed ? "2026-12-11T13:41:00.400Z" : null,
    reference: null,
    charge_note: null,
    ...extra,
  };
}

const empty = new Map<string, PaymentRow>();
const none = { held: new Set<string>(), finding: new Set<string>(), fresh: new Set<string>() };

describe("rowFromChange", () => {
  it("reads INSERT and UPDATE records", () => {
    expect(rowFromChange({ eventType: "INSERT", new: { ...row(1, "pending"), merchant_id: "m", idempotency_key: "k" } }))
      .toEqual(row(1, "pending"));
    expect(rowFromChange({ eventType: "UPDATE", new: row(1, "confirmed") })).toEqual(row(1, "confirmed"));
  });

  it("ignores deletes and malformed records", () => {
    expect(rowFromChange({ eventType: "DELETE", new: {} })).toBeNull();
    expect(rowFromChange({ eventType: "UPDATE", new: { ...row(1, "confirmed"), status: "refunded" } })).toBeNull();
    expect(rowFromChange({ eventType: "UPDATE", new: { ...row(1, "confirmed"), amount_kobo: "500" } })).toBeNull();
    expect(rowFromChange({ eventType: "INSERT", new: null })).toBeNull();
  });
});

describe("mergeRows: what lands", () => {
  it("does not land a pending INSERT: it joins the ledger as sending", () => {
    const { rows, landed } = mergeRows(empty, [row(459, "pending")], "live", NOW);
    expect(landed).toEqual([]);
    expect(rows.get("p-459")?.status).toBe("pending");
  });

  it("lands the UPDATE to confirmed", () => {
    const pending = mergeRows(empty, [row(459, "pending")], "live", NOW).rows;
    const { rows, landed } = mergeRows(pending, [row(459, "confirmed")], "live", NOW);
    expect(landed.map((r) => r.id)).toEqual(["p-459"]);
    expect(rows.get("p-459")?.status).toBe("confirmed");
  });

  it("does not land a pending row that only gained its hash", () => {
    const pending = mergeRows(empty, [row(459, "pending")], "live", NOW).rows;
    const { landed } = mergeRows(pending, [row(459, "pending", { tx_hash: HASH })], "live", NOW);
    expect(landed).toEqual([]);
  });

  it("does not land a failed payment", () => {
    const pending = mergeRows(empty, [row(459, "pending")], "live", NOW).rows;
    const { rows, landed } = mergeRows(pending, [row(459, "failed")], "live", NOW);
    expect(landed).toEqual([]);
    expect(rows.get("p-459")?.status).toBe("failed");
  });

  it("lands a confirmed row it never saw pending (the INSERT was missed)", () => {
    const { landed } = mergeRows(empty, [row(459, "confirmed")], "live", NOW);
    expect(landed).toHaveLength(1);
  });

  it("lands a confirmation only once, whether Realtime or a refetch sees it first", () => {
    const pending = mergeRows(empty, [row(459, "pending")], "live", NOW).rows;
    const first = mergeRows(pending, [row(459, "confirmed")], "live", NOW);
    const again = mergeRows(first.rows, [row(459, "confirmed")], "refetch", NOW);
    expect(again.landed).toEqual([]);
  });

  it("never lets a late, older copy undo a confirmation", () => {
    const confirmed = mergeRows(empty, [row(459, "confirmed")], "baseline", NOW).rows;
    const { rows, landed } = mergeRows(confirmed, [row(459, "pending")], "refetch", NOW);
    expect(rows.get("p-459")?.status).toBe("confirmed");
    expect(landed).toEqual([]);
  });

  it("lands nothing from the baseline (the page's first read)", () => {
    const { rows, landed } = mergeRows(empty, [row(458, "confirmed"), row(459, "pending")], "baseline", NOW);
    expect(landed).toEqual([]);
    expect(rows.size).toBe(2);
  });

  it("lands what a refetch finds confirmed that was pending (missed while disconnected)", () => {
    const base = mergeRows(empty, [row(458, "confirmed"), row(459, "pending")], "baseline", NOW).rows;
    const { landed } = mergeRows(base, [row(460, "confirmed"), row(459, "confirmed"), row(458, "confirmed")], "refetch", NOW);
    expect(landed.map((r) => r.id).sort()).toEqual(["p-459", "p-460"]);
  });

  it("doesn't land a confirmation from long ago (a tab that slept)", () => {
    const old = row(459, "confirmed", { confirmed_at: new Date(NOW - STALE_LANDING_MS - 1).toISOString() });
    const { rows, landed } = mergeRows(empty, [old], "refetch", NOW);
    expect(landed).toEqual([]);
    expect(rows.has("p-459")).toBe(true);
  });
});

describe("feedView: the pair and the ledger agree", () => {
  const rows = [row(458, "confirmed", { amount_kobo: 35_000 }), row(459, "confirmed")];

  it("shows the latest confirmed payment in the pair, newest row first", () => {
    const v = feedView(rows, none, DAY_START);
    expect(v.rows.map((r) => r.no)).toEqual(["0459", "0458"]);
    expect(v.latest?.no).toBe("0459");
    expect(v.latestFinding).toBe(false);
    expect(v.summary).toBe("2 payments · ₦850.00");
  });

  it("first beat: the pair and the new row both read finding", () => {
    const v = feedView(rows, { ...none, finding: new Set(["p-459"]), fresh: new Set(["p-459"]) }, DAY_START);
    expect(v.latestFinding).toBe(true);
    expect(v.rows[0]).toMatchObject({ no: "0459", finding: true, isNew: true });
    expect(v.rows[1]).toMatchObject({ no: "0458", finding: false, isNew: false });
  });

  it("second beat: both resolve together, the row keeps its tint", () => {
    const v = feedView(rows, { ...none, fresh: new Set(["p-459"]) }, DAY_START);
    expect(v.latestFinding).toBe(false);
    expect(v.rows[0]).toMatchObject({ finding: false, isNew: true, status: "confirmed", hashShort: "0xabab…abab" });
  });

  it("keeps a held payment looking as it did (sending) and the pair on the previous one", () => {
    const v = feedView(rows, { ...none, held: new Set(["p-459"]) }, DAY_START);
    expect(v.latest?.no).toBe("0458");
    expect(v.rows[0]).toMatchObject({ no: "0459", status: "pending", explorerUrl: null, finding: false });
    expect(v.summary).toBe("1 payment · ₦350.00");
  });

  it("drops rows from before today", () => {
    const v = feedView([...rows, row(400, "confirmed", { created_at: "2026-12-10T22:59:59.000Z" })], none, DAY_START);
    expect(v.rows.map((r) => r.no)).toEqual(["0459", "0458"]);
  });

  it("has no pair with no confirmed payments", () => {
    const v = feedView([row(459, "pending")], none, DAY_START);
    expect(v.latest).toBeNull();
    expect(v.summary).toBe("");
  });
});
