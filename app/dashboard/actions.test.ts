import { AuthRetryableFetchError } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
vi.mock("next/cache", () => ({ refresh: () => refresh() }));

let claims: { data: { claims: { sub: string } } | null; error: unknown };
let updateResult: { data: { id: string }[] | null; error: { code: string } | null };
const select = vi.fn(async () => updateResult);
const eq = vi.fn(() => ({ select }));
const update = vi.fn(() => ({ eq }));
const from = vi.fn(() => ({ update }));
let createClientImpl: () => Promise<unknown>;

vi.mock("@/lib/supabase/server", () => ({ createClient: () => createClientImpl() }));

const { saveWalletAddress } = await import("./actions");

const CHECKSUMMED = "0x52908400098527886E0F7030069857D2E4169EE7";

describe("saveWalletAddress", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    claims = { data: { claims: { sub: "user-1" } }, error: null };
    updateResult = { data: [{ id: "m-1" }], error: null };
    createClientImpl = async () => ({ auth: { getClaims: async () => claims }, from });
  });

  it("saves the checksummed address on the user's own row and re-renders", async () => {
    await expect(saveWalletAddress(CHECKSUMMED.toLowerCase())).resolves.toEqual({
      ok: true,
      address: CHECKSUMMED,
    });
    expect(from).toHaveBeenCalledWith("merchants");
    expect(update).toHaveBeenCalledWith({ wallet_address: CHECKSUMMED });
    expect(eq).toHaveBeenCalledWith("owner", "user-1");
    expect(refresh).toHaveBeenCalledOnce();
  });

  it.each([["0x1234"], [42], [null], [`0x${"0".repeat(40)}`], ["robert'); drop table merchants;--"]])(
    "refuses %s before touching the database",
    async (input) => {
      await expect(saveWalletAddress(input)).resolves.toEqual({ ok: false, error: "invalid" });
      expect(from).not.toHaveBeenCalled();
      expect(refresh).not.toHaveBeenCalled();
    },
  );

  it("refuses when nobody is signed in", async () => {
    claims = { data: null, error: null };
    await expect(saveWalletAddress(CHECKSUMMED)).resolves.toEqual({ ok: false, error: "signed-out" });
    expect(update).not.toHaveBeenCalled();
  });

  it("reports a failure when auth can't be reached", async () => {
    claims = { data: null, error: new AuthRetryableFetchError("down", 0) };
    await expect(saveWalletAddress(CHECKSUMMED)).resolves.toEqual({ ok: false, error: "failed" });
  });

  it("reports no-shop when no row was updated", async () => {
    updateResult = { data: [], error: null };
    await expect(saveWalletAddress(CHECKSUMMED)).resolves.toEqual({ ok: false, error: "no-shop" });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("reports a database error without detail", async () => {
    updateResult = { data: null, error: { code: "23514" } };
    await expect(saveWalletAddress(CHECKSUMMED)).resolves.toEqual({ ok: false, error: "failed" });
  });

  it("reports a failure when Supabase isn't configured", async () => {
    createClientImpl = async () => {
      throw new Error("NEXT_PUBLIC_SUPABASE_URL is not set");
    };
    await expect(saveWalletAddress(CHECKSUMMED)).resolves.toEqual({ ok: false, error: "failed" });
  });
});
