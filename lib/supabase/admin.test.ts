import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

describe("getAdminClient", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("names the missing secret key without inventing a value", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_SECRET_KEY", "");
    const { getAdminClient } = await import("./admin");
    expect(() => getAdminClient()).toThrow("SUPABASE_SECRET_KEY is not set");
  });

  it("names the missing project URL", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("SUPABASE_SECRET_KEY", "sb_secret_test");
    const { getAdminClient } = await import("./admin");
    expect(() => getAdminClient()).toThrow("NEXT_PUBLIC_SUPABASE_URL is not set");
  });

  it("builds one shared client once configured", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_SECRET_KEY", "sb_secret_test");
    const { getAdminClient } = await import("./admin");
    expect(getAdminClient()).toBe(getAdminClient());
  });
});
