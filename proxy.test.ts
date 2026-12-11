import { NextRequest } from "next/server";
import { getRedirectUrl, unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import nextConfig from "./next.config";

// The Supabase server client is replaced: each test says what getClaims returns
// and which cookies a token refresh would write.
type Claims = { data: { claims: { sub: string } } | null; error: unknown };
let claimsResult: Claims;
let refreshCookies: { name: string; value: string; options: object }[];

vi.mock("@supabase/ssr", () => ({
  createServerClient: (
    _url: string,
    _key: string,
    opts: { cookies: { setAll: (c: typeof refreshCookies, h: Record<string, string>) => void } },
  ) => ({
    auth: {
      getClaims: async () => {
        if (refreshCookies.length) {
          opts.cookies.setAll(refreshCookies, { "Cache-Control": "private, no-store" });
        }
        return claimsResult;
      },
    },
  }),
}));

const { config, proxy } = await import("./proxy");

const signedIn: Claims = { data: { claims: { sub: "user-1" } }, error: null };
const signedOut: Claims = { data: null, error: null };

const request = (path: string) => new NextRequest(`http://localhost:3000${path}`);

describe("proxy matcher", () => {
  it.each(["/", "/login", "/dashboard", "/dashboard/settings", "/api/payments"])(
    "runs on %s",
    (url) => expect(unstable_doesMiddlewareMatch({ config, nextConfig, url })).toBe(true),
  );

  it.each(["/api/pay", "/_next/static/chunk.js", "/_next/image", "/icon.svg", "/logo.png"])(
    "skips %s",
    (url) => expect(unstable_doesMiddlewareMatch({ config, nextConfig, url })).toBe(false),
  );
});

describe("proxy session refresh and redirects", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
    claimsResult = signedOut;
    refreshCookies = [];
  });
  afterEach(() => vi.unstubAllEnvs());

  it("sends a signed-out visitor from /dashboard to /login", async () => {
    const res = await proxy(request("/dashboard"));
    expect(getRedirectUrl(res)).toBe("http://localhost:3000/login");
  });

  it("sends a signed-in merchant from /login to /dashboard", async () => {
    claimsResult = signedIn;
    const res = await proxy(request("/login"));
    expect(getRedirectUrl(res)).toBe("http://localhost:3000/dashboard");
  });

  it("lets a signed-in merchant through to /dashboard with refreshed cookies", async () => {
    claimsResult = signedIn;
    refreshCookies = [{ name: "sb-test-auth-token", value: "fresh", options: { path: "/", httpOnly: true } }];
    const res = await proxy(request("/dashboard"));
    expect(getRedirectUrl(res)).toBeNull();
    expect(res.cookies.get("sb-test-auth-token")?.value).toBe("fresh");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });

  it("carries cleared auth cookies onto the redirect", async () => {
    // An expired session whose refresh failed: the client clears the cookie.
    refreshCookies = [{ name: "sb-test-auth-token", value: "", options: { path: "/", maxAge: 0 } }];
    const res = await proxy(request("/dashboard"));
    expect(getRedirectUrl(res)).toBe("http://localhost:3000/login");
    const cleared = res.cookies.get("sb-test-auth-token");
    expect(cleared?.value).toBe("");
    expect(cleared?.maxAge).toBe(0);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });

  it("doesn't redirect when Supabase can't be reached", async () => {
    const { AuthRetryableFetchError } = await import("@supabase/supabase-js");
    claimsResult = { data: null, error: new AuthRetryableFetchError("fetch failed", 0) };
    const res = await proxy(request("/dashboard"));
    expect(getRedirectUrl(res)).toBeNull();
  });

  it("treats a missing Supabase config as signed out", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    const res = await proxy(request("/dashboard"));
    expect(getRedirectUrl(res)).toBe("http://localhost:3000/login");
    expect(getRedirectUrl(await proxy(request("/login")))).toBeNull();
  });
});
