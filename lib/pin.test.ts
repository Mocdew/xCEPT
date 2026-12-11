import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { pinMatches, readDemoPin } = await import("./pin");

describe("readDemoPin", () => {
  it("reads four digits", () => {
    expect(readDemoPin({ DEMO_PIN: " 4821 " })).toBe("4821");
  });

  it.each([undefined, "", "  "])("names DEMO_PIN when it is %j", (value) => {
    expect(() => readDemoPin({ DEMO_PIN: value })).toThrow("DEMO_PIN is not set");
  });

  it.each(["123", "12345", "12a4", "١٢٣٤"])("refuses %s without echoing it", (value) => {
    let message = "";
    try {
      readDemoPin({ DEMO_PIN: value });
    } catch (err) {
      message = (err as Error).message;
    }
    expect(message).toBe("DEMO_PIN must be exactly four digits");
    expect(message).not.toContain(value);
  });
});

describe("pinMatches", () => {
  it("matches the same PIN", () => {
    expect(pinMatches("4821", "4821")).toBe(true);
  });

  it.each(["4820", "0000", "482", "48210", ""])("rejects %j", (given) => {
    expect(pinMatches(given, "4821")).toBe(false);
  });
});
