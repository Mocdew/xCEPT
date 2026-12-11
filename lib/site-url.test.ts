import { describe, expect, it } from "vitest";

import { getSiteUrl, payUrl } from "./site-url";

describe("getSiteUrl", () => {
  it("uses NEXT_PUBLIC_SITE_URL, without a trailing slash", () => {
    expect(getSiteUrl({ NEXT_PUBLIC_SITE_URL: "https://xcept.example/", NODE_ENV: "production" })).toBe(
      "https://xcept.example",
    );
  });

  it("keeps a base path but drops query and hash", () => {
    expect(getSiteUrl({ NEXT_PUBLIC_SITE_URL: "https://example.com/demo/?a=1#x" })).toBe(
      "https://example.com/demo",
    );
  });

  it("falls back to the Vercel production domain", () => {
    expect(
      getSiteUrl({ VERCEL_PROJECT_PRODUCTION_URL: "xcept.vercel.app", NODE_ENV: "production" }),
    ).toBe("https://xcept.vercel.app");
  });

  it("defaults to localhost:3000 in development", () => {
    expect(getSiteUrl({ NODE_ENV: "development" })).toBe("http://localhost:3000");
    expect(getSiteUrl({ NEXT_PUBLIC_SITE_URL: "  ", NODE_ENV: "development" })).toBe("http://localhost:3000");
  });

  it("is null in production with nothing set, or a bad value", () => {
    expect(getSiteUrl({ NODE_ENV: "production" })).toBeNull();
    expect(getSiteUrl({ NEXT_PUBLIC_SITE_URL: "not a url", NODE_ENV: "production" })).toBeNull();
    expect(getSiteUrl({ NEXT_PUBLIC_SITE_URL: "javascript:alert(1)", NODE_ENV: "production" })).toBeNull();
  });
});

describe("payUrl", () => {
  it("builds /pay/{merchantId}", () => {
    expect(payUrl("http://localhost:3000", "1279a95a-e79b-4737-adc0-fa3828ce0b13")).toBe(
      "http://localhost:3000/pay/1279a95a-e79b-4737-adc0-fa3828ce0b13",
    );
  });
});
