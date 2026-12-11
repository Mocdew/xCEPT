import { AuthApiError, AuthRetryableFetchError } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

// redirect() throws in Next.js; mimic that so code after it never runs.
const redirect = vi.fn((to: string) => {
  throw new Error(`NEXT_REDIRECT ${to}`);
});
vi.mock("next/navigation", () => ({ redirect: (to: string) => redirect(to) }));

let claims: { data: { claims: { sub: string } } | null; error: unknown };
let row: { data: unknown; error: unknown };
const eq = vi.fn(() => ({ maybeSingle: async () => row }));
const select = vi.fn(() => ({ eq }));
const from = vi.fn(() => ({ select }));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getClaims: async () => claims }, from }),
}));

const { getSignedInMerchant } = await import("./merchant");

describe("getSignedInMerchant", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    claims = { data: { claims: { sub: "user-1" } }, error: null };
    row = {
      data: { id: "m-1", name: "Mama T's Kitchen", area: "Yaba, Lagos", wallet_address: null },
      error: null,
    };
  });

  it("returns the signed-in user's own merchant row", async () => {
    await expect(getSignedInMerchant()).resolves.toEqual({
      id: "m-1",
      name: "Mama T's Kitchen",
      area: "Yaba, Lagos",
      walletAddress: null,
    });
    expect(from).toHaveBeenCalledWith("merchants");
    expect(select).toHaveBeenCalledWith("id, name, area, wallet_address");
    expect(eq).toHaveBeenCalledWith("owner", "user-1");
  });

  it("redirects to /login when nobody is signed in", async () => {
    claims = { data: null, error: null };
    await expect(getSignedInMerchant()).rejects.toThrow("NEXT_REDIRECT /login");
    expect(from).not.toHaveBeenCalled();
  });

  it("redirects to /login when the session is invalid", async () => {
    claims = { data: null, error: new AuthApiError("JWT expired", 401, "bad_jwt") };
    await expect(getSignedInMerchant()).rejects.toThrow("NEXT_REDIRECT /login");
  });

  it("throws instead of signing the merchant out when Supabase can't be reached", async () => {
    claims = { data: null, error: new AuthRetryableFetchError("fetch failed", 0) };
    await expect(getSignedInMerchant()).rejects.toThrow("Could not reach Supabase auth");
    expect(redirect).not.toHaveBeenCalled();
  });

  it("returns null when the user has no merchant row", async () => {
    row = { data: null, error: null };
    await expect(getSignedInMerchant()).resolves.toBeNull();
  });

  it("throws with the error code only when the query fails", async () => {
    row = { data: null, error: { code: "PGRST301", message: "details" } };
    await expect(getSignedInMerchant()).rejects.toThrow("Could not load the merchant: PGRST301");
  });
});
