import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SupabaseConfigError } from "@/lib/supabase/env";

// `server-only` throws outside a React Server environment; the route itself is
// what we're testing here, so stub it.
vi.mock("server-only", () => ({}));

// The admin client is replaced by a stub that answers the merchant lookup.
const getAdminClient = vi.fn();
vi.mock("@/lib/supabase/admin", () => ({ getAdminClient: () => getAdminClient() }));

const { POST } = await import("./route");

const MERCHANT_ID = "1279a95a-e79b-4737-adc0-fa3828ce0b13";
const WALLET = "0xf3f4a6b1c2d3e4f5a6b7c8d9e0f1a2b3c4d58c96";

type Row = { id: string; name: string; wallet_address: string | null } | null;

/** A stub of `from("merchants").select(…).eq("id", …).maybeSingle()`. */
function merchantsReturning(data: Row, error: { code?: string; message: string } | null = null) {
  const maybeSingle = vi.fn(async () => ({ data, error }));
  const eq = vi.fn(() => ({ maybeSingle }));
  const select = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ select }));
  return { client: { from }, from, select, eq };
}

function post(body: string) {
  return POST(
    new Request("http://localhost/api/pay", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    }),
  );
}

const pay = (amount = "100", merchantId = MERCHANT_ID) => post(JSON.stringify({ merchantId, amount }));

// These cases all stop before any network call: no key, no RPC traffic.
describe("POST /api/pay (no chain access)", () => {
  beforeEach(() => {
    vi.stubEnv("PAYER_PRIVATE_KEY", "");
    vi.stubEnv("MAX_AMOUNT_NAIRA", "500");
    vi.stubEnv("CNGN_DECIMALS", "6");
    vi.stubEnv("CNGN_TOKEN_ADDRESS", "0x9538F41EE9f9d5B5A9f3154f355B88f4B1372E89");
    vi.spyOn(console, "error").mockImplementation(() => {});
    getAdminClient.mockReturnValue(
      merchantsReturning({ id: MERCHANT_ID, name: "Mama T's Kitchen", wallet_address: WALLET }).client,
    );
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    getAdminClient.mockReset();
  });

  it("rejects a non-JSON body with 400", async () => {
    const res = await post("amount=100");
    expect(res.status).toBe(400);
  });

  it.each([
    `{"merchantId":"${MERCHANT_ID}","amount":"1e3"}`,
    `{"merchantId":"${MERCHANT_ID}","amount":"0"}`,
    `{"merchantId":"${MERCHANT_ID}","amount":"501"}`,
    `{"merchantId":"${MERCHANT_ID}","amount":100}`,
    `{"merchantId":"${MERCHANT_ID}"}`,
    '{"amount":"100"}',
    '{"merchantId":"mama-t","amount":"100"}',
    "{}",
  ])("rejects %s with 400 before looking anything up", async (body) => {
    const res = await post(body);
    expect(res.status).toBe(400);
    expect(await res.json()).toHaveProperty("error");
    expect(getAdminClient).not.toHaveBeenCalled();
  });

  it("looks the merchant up by id", async () => {
    const stub = merchantsReturning(null);
    getAdminClient.mockReturnValue(stub.client);
    await pay("100", MERCHANT_ID.toUpperCase());
    expect(stub.from).toHaveBeenCalledWith("merchants");
    expect(stub.select).toHaveBeenCalledWith("id, name, wallet_address");
    expect(stub.eq).toHaveBeenCalledWith("id", MERCHANT_ID);
  });

  it("answers 404 for an unknown merchant", async () => {
    getAdminClient.mockReturnValue(merchantsReturning(null).client);
    const res = await pay();
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Unknown merchant" });
  });

  it("answers 409 when the merchant has no wallet saved yet", async () => {
    getAdminClient.mockReturnValue(
      merchantsReturning({ id: MERCHANT_ID, name: "Mama T's Kitchen", wallet_address: null }).client,
    );
    const res = await pay();
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "This merchant hasn't connected a wallet yet" });
  });

  it("answers 502 when the database can't be read", async () => {
    getAdminClient.mockReturnValue(merchantsReturning(null, { code: "PGRST000", message: "down" }).client);
    const res = await pay();
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "Could not look up the merchant, try again" });
  });

  it("answers 500 without leaking config when the Supabase secret key is missing", async () => {
    getAdminClient.mockImplementation(() => {
      throw new SupabaseConfigError("SUPABASE_SECRET_KEY");
    });
    const res = await pay();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Server is misconfigured" });
    const logged = vi.mocked(console.error).mock.calls.flat().join(" ");
    expect(logged).toContain("SUPABASE_SECRET_KEY is not set");
  });

  it("answers 500 without leaking config when the payer key is missing", async () => {
    const res = await pay();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Server is misconfigured" });
    const logged = vi.mocked(console.error).mock.calls.flat().join(" ");
    expect(logged).toContain("PAYER_PRIVATE_KEY is not set");
    expect(logged).not.toContain('"amount"');
  });

  it("refuses a malformed private key without echoing it", async () => {
    const bogus = "not-a-key-but-secret-looking-1234";
    vi.stubEnv("PAYER_PRIVATE_KEY", bogus);
    const res = await pay();
    expect(res.status).toBe(500);
    const logged = vi.mocked(console.error).mock.calls.flat().join(" ");
    expect(logged).toContain("PAYER_PRIVATE_KEY is not a 32-byte hex private key");
    expect(logged).not.toContain(bogus);
    expect(JSON.stringify(await res.json())).not.toContain(bogus);
  });
});
