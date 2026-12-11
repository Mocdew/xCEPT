import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

// Two limiters are built (minute, day); each test sets what they answer.
const limit = vi.fn();
vi.mock("@upstash/redis", () => ({ Redis: class {} }));
vi.mock("@upstash/ratelimit", () => {
  class Ratelimit {
    static slidingWindow = () => ({});
    static fixedWindow = () => ({});
    limit = limit;
  }
  return { Ratelimit };
});

const UPSTASH = { UPSTASH_REDIS_REST_URL: "https://example.upstash.io", UPSTASH_REDIS_REST_TOKEN: "t" };

async function load() {
  vi.resetModules();
  return import("./rate-limit");
}

beforeEach(() => {
  limit.mockReset();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("clientIp and visitorKey", async () => {
  const { clientIp, visitorKey } = await load();

  it("takes the first x-forwarded-for entry", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }))).toBe("203.0.113.7");
  });

  it("falls back to x-real-ip, then 'unknown'", () => {
    expect(clientIp(new Headers({ "x-real-ip": "198.51.100.2" }))).toBe("198.51.100.2");
    expect(clientIp(new Headers())).toBe("unknown");
  });

  it("stores a hash, not the address", () => {
    const key = visitorKey("203.0.113.7");
    expect(key).toMatch(/^[0-9a-f]{32}$/);
    expect(key).not.toContain("203");
    expect(visitorKey("203.0.113.7")).toBe(key);
    expect(visitorKey("203.0.113.8")).not.toBe(key);
  });
});

describe("checkRateLimit", () => {
  const headers = new Headers({ "x-forwarded-for": "203.0.113.7" });

  it("skips with one warning in development when Upstash isn't set", async () => {
    const { checkRateLimit } = await load();
    expect(await checkRateLimit(headers, { NODE_ENV: "development" })).toEqual({ kind: "skipped" });
    await checkRateLimit(headers, { NODE_ENV: "development" });
    expect(console.warn).toHaveBeenCalledTimes(1);
  });

  it("refuses to run unlimited in production", async () => {
    const { checkRateLimit } = await load();
    expect(await checkRateLimit(headers, { NODE_ENV: "production" })).toEqual({ kind: "misconfigured" });
  });

  it("lets a visitor under both limits through", async () => {
    const { checkRateLimit } = await load();
    limit.mockResolvedValue({ success: true, reset: Date.now() + 60_000 });
    expect(await checkRateLimit(headers, UPSTASH)).toEqual({ kind: "ok" });
    expect(limit).toHaveBeenCalledTimes(2);
  });

  it("limits a visitor over either window, with the wait in seconds", async () => {
    const { checkRateLimit } = await load();
    limit
      .mockResolvedValueOnce({ success: true, reset: Date.now() + 60_000 })
      .mockResolvedValueOnce({ success: false, reset: Date.now() + 3_600_000 });
    const result = await checkRateLimit(headers, UPSTASH);
    expect(result.kind).toBe("limited");
    expect(result.kind === "limited" && result.retryAfterSeconds).toBeGreaterThan(3500);
  });

  it("stops when Redis times out (the library would let it through)", async () => {
    const { checkRateLimit } = await load();
    limit.mockResolvedValue({ success: true, reset: 0, reason: "timeout" });
    expect(await checkRateLimit(headers, UPSTASH)).toEqual({ kind: "unavailable" });
  });

  it("stops when Redis errors", async () => {
    const { checkRateLimit } = await load();
    limit.mockRejectedValue(new Error("ECONNRESET"));
    expect(await checkRateLimit(headers, UPSTASH)).toEqual({ kind: "unavailable" });
  });
});
