import { beforeEach, describe, expect, it, vi } from "vitest";

const redirect = vi.fn((to: string) => {
  throw new Error(`REDIRECT ${to}`);
});
vi.mock("next/navigation", () => ({ redirect: (to: string) => redirect(to) }));

let origin: string | null = "http://localhost:3001";
vi.mock("next/headers", () => ({ headers: async () => new Headers(origin ? { origin } : {}) }));

let signUpResult: { data: { session: object | null; user: object | null }; error: unknown };
const signUpCall = vi.fn(async (args: unknown) => (void args, signUpResult));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { signUp: (args: unknown) => signUpCall(args) } }),
}));
vi.mock("@/lib/supabase/env", () => ({ getSupabasePublicEnv: () => ({ url: "https://x.supabase.co", publishableKey: "pk" }) }));

const { signUp } = await import("./actions");

const idle = { status: "idle" as const, error: null, values: { name: "", area: "", email: "" } };
function form(values: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
}
const GOOD = { name: "  Mama T's Kitchen ", area: "Yaba, Lagos", email: "ade@shop.ng", password: "correct horse" };

describe("signUp", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    origin = "http://localhost:3001";
    signUpResult = { data: { session: null, user: { id: "u1" } }, error: null };
  });

  it("puts the shop name and area in the metadata the trigger reads, and comes back to this origin", async () => {
    await signUp(idle, form(GOOD));
    expect(signUpCall).toHaveBeenCalledWith({
      email: "ade@shop.ng",
      password: "correct horse",
      options: {
        data: { name: "Mama T's Kitchen", area: "Yaba, Lagos" },
        emailRedirectTo: "http://localhost:3001/auth/callback",
      },
    });
  });

  it("leaves the area out when it's empty", async () => {
    await signUp(idle, form({ ...GOOD, area: " " }));
    expect(signUpCall.mock.calls[0][0]).toMatchObject({ options: { data: { name: "Mama T's Kitchen" } } });
    expect((signUpCall.mock.calls[0][0] as { options: { data: object } }).options.data).not.toHaveProperty("area");
  });

  it("with email confirmation off, signs the merchant in and opens the dashboard", async () => {
    signUpResult = { data: { session: { access_token: "t" }, user: { id: "u1" } }, error: null };
    await expect(signUp(idle, form(GOOD))).rejects.toThrow("REDIRECT /dashboard");
  });

  it("with email confirmation on, says to check email and keeps what was typed (never the password)", async () => {
    const state = await signUp(idle, form(GOOD));
    expect(state).toEqual({
      status: "check-email",
      error: null,
      values: { name: "Mama T's Kitchen", area: "Yaba, Lagos", email: "ade@shop.ng" },
    });
    expect(JSON.stringify(state)).not.toContain("correct horse");
  });

  it("checks the form before asking Supabase", async () => {
    const state = await signUp(idle, form({ ...GOOD, password: "short" }));
    expect(state.error).toEqual({ field: "password", message: "Use at least 8 characters." });
    expect(signUpCall).not.toHaveBeenCalled();
  });

  it("explains Supabase's refusals", async () => {
    signUpResult = { data: { session: null, user: null }, error: { code: "signup_disabled", status: 422, name: "AuthApiError" } };
    expect((await signUp(idle, form(GOOD))).error?.message).toMatch(/can't sign up on this demo/);
    signUpResult = { data: { session: null, user: null }, error: { code: "user_already_exists", status: 422, name: "AuthApiError" } };
    expect((await signUp(idle, form(GOOD))).error).toEqual({ field: "email", message: "That email already has a shop. Sign in instead." });
  });

  it("falls back to the site URL when the request has no usable origin", async () => {
    origin = null;
    await signUp(idle, form(GOOD));
    expect((signUpCall.mock.calls[0][0] as { options: { emailRedirectTo: string } }).options.emailRedirectTo).toMatch(
      /\/auth\/callback$/,
    );
  });
});
