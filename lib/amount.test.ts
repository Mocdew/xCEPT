import { describe, expect, it } from "vitest";

import { amountSchema, payBodySchema } from "./amount";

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

describe("payBodySchema", () => {
  const body = payBodySchema("500");
  const merchantId = "1279a95a-e79b-4737-adc0-fa3828ce0b13";

  it("parses { merchantId, amount }", () => {
    expect(body.parse({ merchantId, amount: "100" })).toEqual({ merchantId, amount: "100" });
  });

  it("normalises the merchant id to lower case", () => {
    expect(body.parse({ merchantId: merchantId.toUpperCase(), amount: "1" }).merchantId).toBe(
      merchantId,
    );
  });

  it("rejects a missing amount", () => {
    expect(body.safeParse({ merchantId }).success).toBe(false);
  });

  it.each([undefined, "", "mama-t", "1279a95a-e79b-4737-adc0", 42])(
    "rejects merchantId %s",
    (id) => {
      expect(body.safeParse({ merchantId: id, amount: "100" }).success).toBe(false);
    },
  );
});
