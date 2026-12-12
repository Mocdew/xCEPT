import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const {
  chargeUnits,
  createCharge,
  isPayable,
  linkPaymentToCharge,
  linkTransfer,
  makeReference,
  MAX_OPEN_CHARGES,
  REFERENCE_ALPHABET,
  settleOutcome,
  unitsPerKobo,
} = await import("./charges");
import type { ChargeRecord, PaymentRecord } from "./supabase/database.types";

const SHOP = "1279a95a-e79b-4737-adc0-fa3828ce0b13";
const OTHER_SHOP = "f9e2391a-981b-4aa9-9982-dd4200aa9887";
const NOW = new Date("2026-12-12T10:00:00.000Z");

/** One query the code under test ran, as the fake client saw it. */
type Query = {
  table: string;
  op: "select" | "insert" | "update";
  payload?: unknown;
  filters: [string, string, unknown][];
  head?: boolean;
};
type Result = { data?: unknown; error?: { code: string } | null; count?: number | null };

/**
 * A stand-in for the Supabase client: every builder method chains, and the
 * query resolves (awaited, `.single()` or `.maybeSingle()`) to what `answer`
 * returns for it. Every query is kept in `queries`.
 */
function fakeClient(answer: (q: Query) => Result) {
  const queries: Query[] = [];
  const client = {
    from(table: string) {
      const q: Query = { table, op: "select", filters: [] };
      queries.push(q);
      const settle = () => {
        const r = answer(q);
        return Promise.resolve({ data: r.data ?? null, error: r.error ?? null, count: r.count ?? null });
      };
      const builder: Record<string, unknown> = {
        select(_cols: string, opts?: { head?: boolean }) {
          if (opts?.head) q.head = true;
          return builder;
        },
        insert(payload: unknown) {
          q.op = "insert";
          q.payload = payload;
          return builder;
        },
        update(payload: unknown) {
          q.op = "update";
          q.payload = payload;
          return builder;
        },
        single: settle,
        maybeSingle: settle,
        then(resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) {
          return settle().then(resolve, reject);
        },
      };
      for (const m of ["eq", "in", "lt", "gte", "is", "order", "limit"]) {
        builder[m] = (col: string, value: unknown) => {
          q.filters.push([m, col, value]);
          return builder;
        };
      }
      return builder;
    },
  };
  // The fake covers only what lib/charges.ts calls.
  return { client: client as unknown as Parameters<typeof createCharge>[0], queries };
}

function charge(over: Partial<ChargeRecord> = {}): ChargeRecord {
  return {
    id: "c-1",
    merchant_id: SHOP,
    reference: "X7K2",
    amount_kobo: 50_000,
    amount_units: 500_000_137,
    status: "open",
    created_at: "2026-12-12T09:55:00.000Z",
    expires_at: "2026-12-12T10:10:00.000Z",
    paid_at: null,
    ...over,
  };
}

function payment(over: Partial<PaymentRecord> = {}): PaymentRecord {
  return {
    id: "p-1",
    number: 458,
    merchant_id: SHOP,
    amount_kobo: 50_000,
    status: "confirmed",
    tx_hash: `0x${"ab".repeat(32)}`,
    block_number: 147_805_431,
    idempotency_key: "wallet:0xab",
    created_at: "2026-12-12T09:59:59.000Z",
    confirmed_at: "2026-12-12T10:00:00.000Z",
    charge_id: null,
    reference: null,
    charge_note: null,
    ...over,
  } as PaymentRecord;
}

describe("references and exact amounts", () => {
  it("draws four characters from the read-aloud alphabet", () => {
    expect(makeReference(() => 0)).toBe("AAAA");
    expect(makeReference((n) => n - 1)).toBe("9999");
    const ref = makeReference();
    expect(ref).toMatch(/^[A-HJ-NP-Z2-9]{4}$/);
    expect(REFERENCE_ALPHABET).not.toMatch(/[01IO]/);
  });

  it("adds a tail under one kobo, so the amount still reads the same", () => {
    expect(unitsPerKobo(6)).toBe(BigInt(10_000));
    expect(unitsPerKobo(2)).toBe(BigInt(1));
    const low = chargeUnits(BigInt(50_000), 6, () => 0);
    const high = chargeUnits(BigInt(50_000), 6, (n) => n - 1);
    expect(low).toBe(BigInt(500_000_001));
    expect(high).toBe(BigInt(500_009_999));
    expect(high / unitsPerKobo(6)).toBe(BigInt(50_000));
  });

  it("has no tail for a token with two decimals", () => {
    expect(chargeUnits(BigInt(50_000), 2, () => 5)).toBe(BigInt(50_000));
  });

  it("is payable only while open and before it expires", () => {
    const c = charge();
    expect(isPayable(c, NOW.getTime())).toBe(true);
    expect(isPayable(c, Date.parse(c.expires_at) + 1)).toBe(false);
    expect(isPayable(charge({ status: "paid" }), NOW.getTime())).toBe(false);
  });
});

describe("settleOutcome", () => {
  const c = charge();
  const want = BigInt(c.amount_units);

  it("pays exactly, in time, with no note", () => {
    expect(settleOutcome(c, want, NOW)).toEqual({ status: "paid", note: null });
  });

  it("notes less or more than asked", () => {
    expect(settleOutcome(c, want - BigInt(1), NOW)).toEqual({ status: "underpaid", note: "underpaid" });
    expect(settleOutcome(c, want + BigInt(10_000), NOW)).toEqual({ status: "overpaid", note: "overpaid" });
  });

  it("notes a payment after the code expired", () => {
    const late = new Date(Date.parse(c.expires_at) + 60_000);
    expect(settleOutcome(c, want, late)).toEqual({ status: "paid", note: "late" });
    expect(settleOutcome(charge({ status: "expired" }), want, late)).toEqual({ status: "paid", note: "late" });
  });

  it("calls a second payment of a settled charge a duplicate, and leaves the charge as it was", () => {
    expect(settleOutcome(charge({ status: "paid" }), want, NOW)).toEqual({ status: "paid", note: "duplicate" });
    expect(settleOutcome(charge({ status: "underpaid" }), want, NOW)).toEqual({
      status: "underpaid",
      note: "duplicate",
    });
  });
});

describe("createCharge", () => {
  it("expires stale charges, then makes one for 15 minutes", async () => {
    const { client, queries } = fakeClient((q) => {
      if (q.op === "select" && q.head) return { count: 2 };
      if (q.op === "insert") return { data: { ...charge(), ...(q.payload as object), id: "c-new" } };
      return {};
    });
    const result = await createCharge(client, { merchantId: SHOP, amountKobo: 50_000, decimals: 6, now: NOW, random: () => 0 });
    expect(result.kind).toBe("created");
    if (result.kind !== "created") return;
    expect(result.charge).toMatchObject({
      id: "c-new",
      reference: "AAAA",
      amount_kobo: 50_000,
      amount_units: 500_000_001,
      status: "open",
      expires_at: "2026-12-12T10:15:00.000Z",
    });
    const expire = queries[0];
    expect(expire.op).toBe("update");
    expect(expire.payload).toEqual({ status: "expired" });
    expect(expire.filters).toContainEqual(["lt", "expires_at", NOW.toISOString()]);
  });

  it("refuses when the shop already has 20 open", async () => {
    const { client, queries } = fakeClient((q) => (q.head ? { count: MAX_OPEN_CHARGES } : {}));
    expect(await createCharge(client, { merchantId: SHOP, amountKobo: 50_000, decimals: 6, now: NOW })).toEqual({
      kind: "too_many",
    });
    expect(queries.some((q) => q.op === "insert")).toBe(false);
  });

  it("draws again when the reference or exact amount is taken", async () => {
    let inserts = 0;
    const { client } = fakeClient((q) => {
      if (q.head) return { count: 0 };
      if (q.op === "insert") {
        inserts++;
        return inserts < 3 ? { error: { code: "23505" } } : { data: { ...charge(), ...(q.payload as object) } };
      }
      return {};
    });
    const result = await createCharge(client, { merchantId: SHOP, amountKobo: 50_000, decimals: 6, now: NOW });
    expect(result.kind).toBe("created");
    expect(inserts).toBe(3);
  });

  it("throws on any other database error", async () => {
    const { client } = fakeClient((q) => {
      if (q.head) return { count: 0 };
      if (q.op === "insert") return { error: { code: "08006" } };
      return {};
    });
    await expect(createCharge(client, { merchantId: SHOP, amountKobo: 50_000, decimals: 6, now: NOW })).rejects.toThrow(
      "create charge failed: 08006",
    );
  });
});

describe("linkPaymentToCharge", () => {
  it("settles the charge and copies its reference onto the payment", async () => {
    const { client, queries } = fakeClient((q) => {
      if (q.table === "charges" && q.op === "update") return { data: [{ id: "c-1" }] };
      if (q.table === "payments" && q.op === "update") return { data: { ...payment(), ...(q.payload as object) } };
      return {};
    });
    const linked = await linkPaymentToCharge(client, {
      payment: payment(),
      charge: charge(),
      units: BigInt(500_000_137),
      at: NOW,
    });
    expect(linked).toMatchObject({ charge_id: "c-1", reference: "X7K2", charge_note: null });
    const settle = queries.find((q) => q.table === "charges")!;
    expect(settle.payload).toEqual({ status: "paid", paid_at: NOW.toISOString() });
    expect(settle.filters).toContainEqual(["in", "status", ["open", "expired"]]);
    const link = queries.find((q) => q.table === "payments")!;
    expect(link.filters).toContainEqual(["is", "charge_id", null]);
  });

  it("marks the payment a duplicate when another settled the charge first", async () => {
    const { client } = fakeClient((q) => {
      if (q.table === "charges" && q.op === "update") return { data: [] };
      if (q.table === "payments" && q.op === "update") return { data: { ...payment(), ...(q.payload as object) } };
      return {};
    });
    const linked = await linkPaymentToCharge(client, {
      payment: payment({ id: "p-2" }),
      charge: charge(),
      units: BigInt(500_000_137),
      at: NOW,
    });
    expect(linked.charge_note).toBe("duplicate");
  });

  it("leaves a payment that is already linked as it is", async () => {
    const { client, queries } = fakeClient(() => ({}));
    const already = payment({ charge_id: "c-9", reference: "H3PD" });
    expect(await linkPaymentToCharge(client, { payment: already, charge: charge(), units: BigInt(1), at: NOW })).toBe(
      already,
    );
    expect(queries).toHaveLength(0);
  });

  it("reads the payment back when another request linked it a moment ago", async () => {
    const { client } = fakeClient((q) => {
      if (q.table === "charges") return { data: [{ id: "c-1" }] };
      if (q.op === "update") return { data: null };
      return { data: payment({ charge_id: "c-1", reference: "X7K2" }) };
    });
    const linked = await linkPaymentToCharge(client, {
      payment: payment(),
      charge: charge(),
      units: BigInt(500_000_137),
      at: NOW,
    });
    expect(linked.reference).toBe("X7K2");
  });
});

describe("linkTransfer", () => {
  function shopClient(charges: ChargeRecord[]) {
    return fakeClient((q) => {
      if (q.table === "charges" && q.op === "select") {
        const byId = q.filters.find(([, col]) => col === "id");
        if (byId) return { data: charges.find((c) => c.id === byId[2]) ?? null };
        const units = q.filters.find(([, col]) => col === "amount_units")?.[2];
        const shop = q.filters.find(([, col]) => col === "merchant_id")?.[2];
        return { data: charges.filter((c) => c.amount_units === units && c.merchant_id === shop) };
      }
      if (q.table === "charges" && q.op === "update") return { data: [{ id: "x" }] };
      if (q.table === "payments" && q.op === "update") return { data: { ...payment(), ...(q.payload as object) } };
      return {};
    });
  }

  it("links the charge the pay page named", async () => {
    const { client } = shopClient([charge({ id: "c-7", reference: "Q4MZ" })]);
    const linked = await linkTransfer(client, {
      payment: payment(),
      merchantId: SHOP,
      chargeId: "c-7",
      units: BigInt(500_000_137),
      at: NOW,
    });
    expect(linked).toMatchObject({ charge_id: "c-7", reference: "Q4MZ" });
  });

  it("matches a transfer from any wallet app by its exact amount", async () => {
    const { client } = shopClient([charge({ id: "c-3", amount_units: 350_004_211, reference: "H3PD" })]);
    const linked = await linkTransfer(client, { payment: payment(), merchantId: SHOP, units: BigInt(350_004_211), at: NOW });
    expect(linked.reference).toBe("H3PD");
  });

  it("ignores another shop's charge, and links nothing when no amount matches", async () => {
    const { client } = shopClient([charge({ id: "c-8", merchant_id: OTHER_SHOP })]);
    const p = payment();
    expect(
      await linkTransfer(client, { payment: p, merchantId: SHOP, chargeId: "c-8", units: BigInt(123), at: NOW }),
    ).toBe(p);
  });

  it("leaves a payment that isn't confirmed alone", async () => {
    const { client, queries } = shopClient([charge()]);
    const p = payment({ status: "pending" });
    expect(await linkTransfer(client, { payment: p, merchantId: SHOP, units: BigInt(500_000_137), at: NOW })).toBe(p);
    expect(queries).toHaveLength(0);
  });
});
