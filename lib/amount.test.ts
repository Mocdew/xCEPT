import { describe, expect, it } from "vitest";

import { amountSchema, isOverCap, nairaSchema, payRequestSchema } from "./amount";

const schema = amountSchema("500");
const ok = (v: unknown) => schema.safeParse(v).success;

describe("amountSchema", () => {
  it.each(["100", "1", "0.01", "0.5", "99.50", "500", "500.00", "12.3"])(
    "accepts %s",
    (v) => expect(ok(v)).toBe(true),
  );

  it.each(["0", "0.0", "0.00"])("rejects zero: %s", (v) => expect(ok(v)).toBe(false));

  it.each(["-1", "-0.01", "-100"])("rejects negative: %s", (v) =>
    expect(ok(v)).toBe(false),
  );

  it.each(["1.001", "0.005", "99.999"])("rejects more than 2 decimals: %s", (v) =>
    expect(ok(v)).toBe(false),
  );

  it.each(["500.01", "501", "1000000", "99999999999999999999"])(
    "rejects over the cap: %s",
    (v) => expect(ok(v)).toBe(false),
  );

  it.each(["1e3", "1E2", "1e-2"])("rejects exponent notation: %s", (v) =>
    expect(ok(v)).toBe(false),
  );

  it("rejects empty", () => expect(ok("")).toBe(false));

  it.each(["abc", "₦100", "100 naira", " 100", "100 ", "1,000", "0x10", ".5", "5.", "007", "NaN", "Infinity"])(
    "rejects non-numeric: %j",
    (v) => expect(ok(v)).toBe(false),
  );

  it.each([100, null, undefined, true, ["100"]])("rejects non-strings: %j", (v) =>
    expect(ok(v)).toBe(false),
  );

  it("compares the cap exactly, without floating point", () => {
    const cap = amountSchema("0.3");
    expect(cap.safeParse("0.30").success).toBe(true);
    expect(cap.safeParse("0.31").success).toBe(false);
  });

  it("refuses a malformed cap", () => {
    expect(() => amountSchema("5e2")).toThrow();
  });
});

describe("payRequestSchema", () => {
  const merchantId = "1279a95a-e79b-4737-adc0-fa3828ce0b13";
  const idempotencyKey = "6f1c2a9e-1b2c-4d5e-8f90-123456789abc";
  const ok = { merchantId, amount: "100", idempotencyKey };

  it("parses { merchantId, amount, idempotencyKey }", () => {
    expect(payRequestSchema.parse(ok)).toEqual(ok);
  });

  it("drops a leftover pin field: the naira route has no PIN", () => {
    expect(payRequestSchema.parse({ ...ok, pin: "1234" })).toEqual(ok);
  });

  it("normalises the merchant id to lower case", () => {
    expect(payRequestSchema.parse({ ...ok, merchantId: merchantId.toUpperCase() }).merchantId).toBe(
      merchantId,
    );
  });

  it("leaves the cap to isOverCap", () => {
    expect(payRequestSchema.safeParse({ ...ok, amount: "750" }).success).toBe(true);
  });

  it.each([
    ["merchantId", undefined],
    ["merchantId", "mama-t"],
    ["merchantId", 42],
    ["amount", undefined],
    ["amount", 100],
    ["amount", "0"],
    ["amount", "1e3"],
    ["idempotencyKey", undefined],
    ["idempotencyKey", "short"],
    ["idempotencyKey", "has spaces in it"],
    ["idempotencyKey", "x".repeat(201)],
  ])("rejects %s = %s", (field, value) => {
    expect(payRequestSchema.safeParse({ ...ok, [field]: value }).success).toBe(false);
  });
});

describe("nairaSchema and isOverCap", () => {
  it.each(["1", "99.5", "500", "500.00", "750"])("accepts the format of %s", (amount) => {
    expect(nairaSchema.safeParse(amount).success).toBe(true);
  });

  it.each([
    ["500", false],
    ["500.00", false],
    ["500.01", true],
    ["501", true],
    ["100", false],
  ])("%s over a ₦500 cap: %s", (amount, over) => {
    expect(isOverCap(amount, "500")).toBe(over);
  });

  it("refuses a malformed cap", () => {
    expect(() => isOverCap("1", "5e2")).toThrow();
  });
});
