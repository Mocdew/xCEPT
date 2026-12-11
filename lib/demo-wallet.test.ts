import { describe, expect, it } from "vitest";

import { capNairaFromEnv, demoWalletMeter } from "./demo-wallet";

describe("demoWalletMeter", () => {
  it("matches the concept's healthy meter", () => {
    const m = demoWalletMeter(3850, 500);
    expect(m.text).toBe("3,850 of 5,000 test cNGN");
    expect(m.percent).toBeCloseTo(77);
    expect(m.low).toBe(false);
    expect(m.note).toBeNull();
    expect(m.capNaira).toBe(500);
  });

  it("is low under two full payments, and says how many are left", () => {
    expect(demoWalletMeter(1000, 500).low).toBe(false);
    const m = demoWalletMeter(650, 500);
    expect(m.low).toBe(true);
    expect(m.note).toBe("Running low: enough for one more ₦500 payment. Top it up from the cNGN faucet.");
  });

  it("says when not even one payment fits", () => {
    expect(demoWalletMeter(300, 500).note).toBe(
      "Not enough for a ₦500 payment. Top it up from the cNGN faucet before the next demo.",
    );
  });

  it("follows the configured cap", () => {
    expect(demoWalletMeter(350, 100).low).toBe(false);
    expect(demoWalletMeter(150, 100).note).toBe(
      "Running low: enough for one more ₦100 payment. Top it up from the cNGN faucet.",
    );
  });

  it("stretches the scale when the wallet holds more than the float", () => {
    const m = demoWalletMeter(6200.9, 500);
    expect(m.value).toBe(6200);
    expect(m.max).toBe(6200);
    expect(m.percent).toBe(100);
  });

  it("never goes below zero", () => {
    const m = demoWalletMeter(-5, 500);
    expect(m.value).toBe(0);
    expect(m.percent).toBe(0);
  });
});

describe("capNairaFromEnv", () => {
  it("reads MAX_AMOUNT_NAIRA, defaulting to 500", () => {
    expect(capNairaFromEnv("500")).toBe(500);
    expect(capNairaFromEnv(" 250 ")).toBe(250);
    expect(capNairaFromEnv(undefined)).toBe(500);
    expect(capNairaFromEnv("nope")).toBe(500);
    expect(capNairaFromEnv("0")).toBe(500);
  });
});
