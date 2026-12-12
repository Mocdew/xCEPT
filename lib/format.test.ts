import { describe, expect, it } from "vitest";

import {
  formatAge,
  formatClock,
  formatConfirmDuration,
  formatDateTime,
  formatInteger,
  formatNairaKobo,
  formatNairaUnits,
  formatNairaWhole,
  formatPaymentNo,
  formatWholeNaira,
  lagosDayStart,
  shortHex,
} from "./format";

const units = (s: string) => BigInt(s);

describe("formatNairaUnits", () => {
  it("formats 6-decimal test cNGN as naira with kobo", () => {
    expect(formatNairaUnits(units("12500000000"), 6)).toBe("₦12,500.00");
    expect(formatNairaUnits(units("500000000"), 6)).toBe("₦500.00");
    expect(formatNairaUnits(units("0"), 6)).toBe("₦0.00");
  });

  it("truncates below a kobo instead of rounding up", () => {
    expect(formatNairaUnits(units("1999999"), 6)).toBe("₦1.99");
    expect(formatNairaUnits(units("10000"), 6)).toBe("₦0.01");
    expect(formatNairaUnits(units("9999"), 6)).toBe("₦0.00");
  });

  it("keeps precision past Number.MAX_SAFE_INTEGER", () => {
    expect(formatNairaUnits(units("123456789012345678901"), 6)).toBe("₦123,456,789,012,345.67");
  });

  it("handles tokens with fewer than two decimals", () => {
    expect(formatNairaUnits(units("5"), 0)).toBe("₦5.00");
    expect(formatNairaUnits(units("55"), 1)).toBe("₦5.50");
  });

  it("marks a negative amount", () => {
    expect(formatNairaUnits(units("-1500000"), 6)).toBe("−₦1.50");
  });
});

describe("formatNairaKobo / formatWholeNaira / formatInteger", () => {
  it("formats kobo", () => {
    expect(formatNairaKobo(50000)).toBe("₦500.00");
    expect(formatNairaKobo(165000)).toBe("₦1,650.00");
    expect(formatNairaKobo(1)).toBe("₦0.01");
  });

  it("formats whole naira for the meter", () => {
    expect(formatWholeNaira(units("3850999999"), 6)).toBe("3,850");
  });

  it("groups block numbers", () => {
    expect(formatInteger(147805402)).toBe("147,805,402");
    expect(formatInteger(units("147805402"))).toBe("147,805,402");
  });
});

describe("shortHex and formatPaymentNo", () => {
  it("keeps the first 6 and last 4 characters", () => {
    expect(shortHex("0x8f2c00000000000000000000000000000000000000000000000000000000009b1e")).toBe("0x8f2c…9b1e");
    expect(shortHex("0x7A3C5e1D9b2F4a6C8E0d2B4f6A8c0E2d4F6aF19E")).toBe("0x7A3C…F19E");
  });

  it("leaves short strings alone", () => {
    expect(shortHex("0x1234")).toBe("0x1234");
  });

  it("pads payment numbers to four digits", () => {
    expect(formatPaymentNo(458)).toBe("0458");
    expect(formatPaymentNo(1)).toBe("0001");
    expect(formatPaymentNo(12345)).toBe("12345");
  });
});

describe("formatClock", () => {
  it("shows Lagos time (UTC+1) whatever the machine's zone", () => {
    expect(formatClock("2026-12-11T13:41:00Z")).toBe("2:41 PM");
    expect(formatClock("2026-12-11T23:05:00Z")).toBe("12:05 AM");
  });
});

describe("formatConfirmDuration", () => {
  const at = (ms: number) => new Date(Date.UTC(2026, 11, 11, 12) + ms).toISOString();

  it("uses one decimal under ten seconds", () => {
    expect(formatConfirmDuration(at(0), at(400))).toBe("0.4s");
    expect(formatConfirmDuration(at(0), at(8340))).toBe("8.3s");
    expect(formatConfirmDuration(at(0), at(20))).toBe("0.1s");
  });

  it("uses whole seconds, then minutes", () => {
    expect(formatConfirmDuration(at(0), at(12_400))).toBe("12s");
    expect(formatConfirmDuration(at(0), at(65_000))).toBe("1m 05s");
  });

  it("returns null for missing or backwards times", () => {
    expect(formatConfirmDuration(at(0), null)).toBeNull();
    expect(formatConfirmDuration(null, at(0))).toBeNull();
    expect(formatConfirmDuration(at(1000), at(0))).toBeNull();
    // Found on the chain: one timestamp for both, so no duration to claim.
    expect(formatConfirmDuration(at(1000), at(1000))).toBeNull();
    expect(formatConfirmDuration("nonsense", at(0))).toBeNull();
  });
});

describe("formatAge", () => {
  it("reads like the concept's proof line", () => {
    expect(formatAge(0)).toBe("just now");
    expect(formatAge(1999)).toBe("just now");
    expect(formatAge(-500)).toBe("just now");
    expect(formatAge(4000)).toBe("4s ago");
    expect(formatAge(185_000)).toBe("3m ago");
    expect(formatAge(2 * 3600_000)).toBe("2h ago");
  });
});

describe("lagosDayStart", () => {
  it("is 23:00 UTC the day before", () => {
    expect(lagosDayStart(new Date("2026-12-11T12:00:00Z"))).toBe("2026-12-10T23:00:00.000Z");
  });

  it("rolls over at Lagos midnight, not UTC midnight", () => {
    expect(lagosDayStart(new Date("2026-12-11T22:59:59Z"))).toBe("2026-12-10T23:00:00.000Z");
    expect(lagosDayStart(new Date("2026-12-11T23:00:00Z"))).toBe("2026-12-11T23:00:00.000Z");
  });
});

describe("formatDateTime and formatNairaWhole", () => {
  it("writes the receipt time in Lagos", () => {
    expect(formatDateTime("2026-12-11T13:43:05Z")).toBe("11 Dec 2026, 2:43 PM");
    expect(formatDateTime("2026-12-31T23:30:00Z")).toBe("1 Jan 2027, 12:30 AM");
  });

  it("groups whole naira", () => {
    expect(formatNairaWhole(0)).toBe("₦0");
    expect(formatNairaWhole(12500)).toBe("₦12,500");
  });
});
