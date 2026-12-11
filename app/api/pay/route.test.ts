import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// `server-only` throws outside a React Server environment; the route itself is
// what we're testing here, so stub it.
vi.mock("server-only", () => ({}));

const { POST } = await import("./route");

function post(body: string) {
  return POST(
    new Request("http://localhost/api/pay", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    }),
  );
}

// These cases all stop before any network call: no key, no RPC traffic.
describe("POST /api/pay (no chain access)", () => {
  beforeEach(() => {
    vi.stubEnv("PAYER_PRIVATE_KEY", "");
    vi.stubEnv("DEMO_MERCHANT_ADDRESS", "");
    vi.stubEnv("MAX_AMOUNT_NAIRA", "500");
    vi.stubEnv("CNGN_DECIMALS", "6");
    vi.stubEnv("CNGN_TOKEN_ADDRESS", "0x9538F41EE9f9d5B5A9f3154f355B88f4B1372E89");
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("rejects a non-JSON body with 400", async () => {
    const res = await post("amount=100");
    expect(res.status).toBe(400);
  });

  it.each(['{"amount":"1e3"}', '{"amount":"0"}', '{"amount":"501"}', '{"amount":100}', "{}"])(
    "rejects %s with 400",
    async (body) => {
      const res = await post(body);
      expect(res.status).toBe(400);
      expect(await res.json()).toHaveProperty("error");
    },
  );

  it("answers 500 without leaking config when the payer key is missing", async () => {
    const res = await post('{"amount":"100"}');
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Server is misconfigured" });
    const logged = vi.mocked(console.error).mock.calls.flat().join(" ");
    expect(logged).toContain("PAYER_PRIVATE_KEY is not set");
    expect(logged).not.toContain('"amount"');
  });

  it("refuses a malformed private key without echoing it", async () => {
    const bogus = "not-a-key-but-secret-looking-1234";
    vi.stubEnv("PAYER_PRIVATE_KEY", bogus);
    const res = await post('{"amount":"100"}');
    expect(res.status).toBe(500);
    const logged = vi.mocked(console.error).mock.calls.flat().join(" ");
    expect(logged).toContain("PAYER_PRIVATE_KEY is not a 32-byte hex private key");
    expect(logged).not.toContain(bogus);
    expect(JSON.stringify(await res.json())).not.toContain(bogus);
  });
});
