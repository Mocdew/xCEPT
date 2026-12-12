import { describe, expect, it } from "vitest";

import { checkEnv, ENV_VARS, naira, parseArgs, paymentsLeft, summarizePayments } from "./demo-lib.mjs";

const ID = "1279a95a-e79b-4737-adc0-fa3828ce0b13";

describe("parseArgs", () => {
  it("is a dry run unless --yes is given", () => {
    expect(parseArgs(["--merchant", ID])).toMatchObject({ merchant: ID, yes: false, errors: [] });
    expect(parseArgs(["--merchant", ID, "--yes"]).yes).toBe(true);
    expect(parseArgs([`--merchant=${ID}`, "-y"])).toMatchObject({ merchant: ID, yes: true });
  });

  it("refuses anything it doesn't understand", () => {
    expect(parseArgs(["--merchant", ID, "--all"]).errors).toEqual(["Unknown option --all"]);
    expect(parseArgs(["--merchant", "abc"]).errors).toContain("--merchant must be a merchant id (a UUID)");
    expect(parseArgs(["--merchant"]).errors).toContain("--merchant needs a value");
    expect(parseArgs(["--merchant", "--yes"]).errors).toContain("--merchant needs a value");
    expect(parseArgs(["--merchant", ID, "--email", "a@b.ng"]).errors).toContain("Give --merchant or --email, not both");
  });

  it("normalises an email", () => {
    expect(parseArgs(["--email", " Ade@Shop.NG "]).email).toBe("ade@shop.ng");
  });
});

describe("checkEnv", () => {
  const good = {
    PAYER_PRIVATE_KEY: "ab".repeat(32),
    CNGN_TOKEN_ADDRESS: "0x9538F41EE9f9d5B5A9f3154f355B88f4B1372E89",
    CNGN_DECIMALS: "6",
    RPC_URL: "https://data-seed-prebsc-1-s1.bnbchain.org:8545",
    MAX_AMOUNT_NAIRA: "500",
    NEXT_PUBLIC_SITE_URL: "https://xcept.ng",
    NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_sample",
    SUPABASE_SECRET_KEY: "sb_secret_sample",
    UPSTASH_REDIS_REST_URL: "https://x.upstash.io",
    UPSTASH_REDIS_REST_TOKEN: "AXq9-upstash-sample",
    NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID: "0123456789abcdef0123456789abcdef",
  };

  it("passes a complete setup and covers every variable", () => {
    const report = checkEnv(good);
    expect(report.map((r) => r.name)).toEqual(ENV_VARS.map((v) => v.name));
    expect(report.every((r) => r.level === "ok")).toBe(true);
  });

  it("never puts a value in a note", () => {
    const secretish = { ...good, PAYER_PRIVATE_KEY: "nothex", NEXT_PUBLIC_SITE_URL: "http://localhost:3001" };
    const values = ENV_VARS.filter((v) => v.secret || v.name.endsWith("_KEY") || v.name === "NEXT_PUBLIC_SITE_URL").map(
      (v) => secretish[v.name as keyof typeof secretish],
    );
    for (const r of checkEnv(secretish)) {
      for (const value of values) expect(r.note).not.toContain(value);
    }
  });

  it("flags empty, malformed and phone-unfriendly values", () => {
    const by = (env: Record<string, string>) => Object.fromEntries(checkEnv(env).map((r) => [r.name, r.level]));
    expect(by({ ...good, NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID: "" }).NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID).toBe("warn");
    expect(by({ ...good, NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID: "abc" }).NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID).toBe("fail");
    expect(by({ ...good, NEXT_PUBLIC_SITE_URL: "http://localhost:3001" }).NEXT_PUBLIC_SITE_URL).toBe("warn");
    expect(by({ ...good, NEXT_PUBLIC_SITE_URL: "https://xcept.ng/" }).NEXT_PUBLIC_SITE_URL).toBe("warn");
    expect(by({ ...good, NEXT_PUBLIC_SITE_URL: "http://xcept.ng" }).NEXT_PUBLIC_SITE_URL).toBe("warn");
    expect(by({ ...good, CNGN_TOKEN_ADDRESS: "0x" + "1".repeat(40) }).CNGN_TOKEN_ADDRESS).toBe("warn");
    expect(by({ ...good, PAYER_PRIVATE_KEY: "0x" + "ab".repeat(32) }).PAYER_PRIVATE_KEY).toBe("ok");
    expect(by({}).UPSTASH_REDIS_REST_TOKEN).toBe("fail");
  });
});

describe("paymentsLeft", () => {
  const base = { decimals: 6, capNaira: 500, gasPerPayment: 65_000, gasPriceWei: BigInt(100_000_000) };

  it("is the smaller of what the cNGN and the gas cover", () => {
    const r = paymentsLeft({ ...base, cngnUnits: BigInt(4_700e6), tbnbWei: BigInt(1e17) });
    expect(r.byCngn).toBe(9);
    expect(r.byGas).toBe(15_384);
    expect(r.left).toBe(9);
    expect(paymentsLeft({ ...base, cngnUnits: BigInt(5_000e6), tbnbWei: BigInt(0) }).left).toBe(0);
  });

  it("rounds down: ₦499 is not a ₦500 payment", () => {
    expect(paymentsLeft({ ...base, cngnUnits: BigInt(499e6), tbnbWei: BigInt(1e18) }).left).toBe(0);
  });
});

describe("summarizePayments", () => {
  it("counts by status and totals the confirmed ones", () => {
    const s = summarizePayments([
      { status: "confirmed", amount_kobo: 50_000, created_at: "2026-12-11T10:00:00Z" },
      { status: "confirmed", amount_kobo: 10_000, created_at: "2026-12-11T12:00:00Z" },
      { status: "failed", amount_kobo: 20_000, created_at: "2026-12-11T09:00:00Z" },
      { status: "pending", amount_kobo: 20_000, created_at: "2026-12-11T11:00:00Z" },
    ]);
    expect(s).toMatchObject({ total: 4, confirmed: 2, failed: 1, pending: 1, confirmedKobo: 60_000 });
    expect(s.first).toBe("2026-12-11T09:00:00Z");
    expect(s.last).toBe("2026-12-11T12:00:00Z");
    expect(naira(s.confirmedKobo)).toBe("₦600.00");
  });
});
