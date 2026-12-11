import { beforeEach, describe, expect, it, vi } from "vitest";

const redirect = vi.fn((to: string) => {
  throw new Error(`REDIRECT ${to}`);
});
vi.mock("next/navigation", () => ({ redirect: (to: string) => redirect(to) }));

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
    signUpResult = { data: { session: null, user: { id: "u1" } }, error: null };
  });

  it("puts the shop name and area in the metadata the trigger reads", async () => {
    await signUp(idle, form(GOOD));
    expect(signUpCall).toHaveBeenCalledWith({
      email: "ade@shop.ng",
      password: "correct horse",
      options: { data: { name: "Mama T's Kitchen", area: "Yaba, Lagos" } },
    });
  });

  it("leaves the area out when it's empty", async () => {
    await signUp(idle, form({ ...GOOD, area: " " }));
    expect(signUpCall.mock.calls[0][0]).toMatchObject({ options: { data: { name: "Mama T's Kitchen" } } });
    expect((signUpCall.mock.calls[0][0] as { options: { data: object } }).options.data).not.toHaveProperty("area");
  });

  it("signs the new merchant in and opens the dashboard", async () => {
    signUpResult = { data: { session: { access_token: "t" }, user: { id: "u1" } }, error: null };
    await expect(signUp(idle, form(GOOD))).rejects.toThrow("REDIRECT /dashboard");
  });

  it("without a session (Confirm email on in Supabase), says sign-up isn't finished and keeps what was typed", async () => {
    const state = await signUp(idle, form(GOOD));
    expect(state.status).toBe("error");
    expect(state.error?.field).toBe("form");
    expect(state.error?.message).toMatch(/isn't finished/);
    expect(state.values).toEqual({ name: "Mama T's Kitchen", area: "Yaba, Lagos", email: "ade@shop.ng" });
    expect(JSON.stringify(state)).not.toContain("correct horse");
    expect(redirect).not.toHaveBeenCalled();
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
});
