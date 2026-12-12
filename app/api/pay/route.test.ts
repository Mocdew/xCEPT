import { getAddress, keccak256, TransactionReceiptNotFoundError, WaitForTransactionReceiptTimeoutError } from "viem";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PayEvent } from "@/lib/pay-errors";
import type { RateLimitResult } from "@/lib/rate-limit";
import { SupabaseConfigError } from "@/lib/supabase/env";

// `server-only` throws outside a React Server environment; stub it.
vi.mock("server-only", () => ({}));

// Supabase: an in-memory stand-in for the admin client (see fakeDb below).
const getAdminClient = vi.fn();
vi.mock("@/lib/supabase/admin", () => ({ getAdminClient: () => getAdminClient() }));

// Upstash: the route only sees checkRateLimit's answer.
const checkRateLimit = vi.fn<() => Promise<RateLimitResult>>();
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: () => checkRateLimit() }));

// The chain: keep the real constants and errors, replace the clients.
const getChain = vi.fn();
vi.mock("@/lib/chain", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/chain")>();
  return { ...real, getChain: () => getChain() };
});

// Counter charges: the real checks, with the lookups and the linking replaced.
const findCharge = vi.fn();
const linkTransfer = vi.fn(async (_c: unknown, input: { payment: unknown }) => input.payment);
vi.mock("@/lib/charges", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/charges")>();
  return {
    ...real,
    findCharge: (...a: unknown[]) => findCharge(...a),
    linkTransfer: (...a: unknown[]) => linkTransfer(...(a as [unknown, { payment: unknown }])),
  };
});

const { POST } = await import("./route");
const { resetPayerLockForTests } = await import("@/lib/payment-record");

const MERCHANT_ID = "1279a95a-e79b-4737-adc0-fa3828ce0b13";
const WALLET = "0xf3f4a6b1c2d3e4f5a6b7c8d9e0f1a2b3c4d58c96";
const PAYER = "0x9848000000000000000000000000000000006fa7";
const TOKEN = "0x9538F41EE9f9d5B5A9f3154f355B88f4B1372E89";
const KEY = "6f1c2a9e-1b2c-4d5e-8f90-123456789abc";
const SIGNED = "0x02f86b61018203e8843b9aca0083010000949538f41ee9f9d5b5a9f3154f355b88f4b1372e8980b844a9059cbb" as const;
const HASH = keccak256(SIGNED);
const BLOCK = BigInt(147805431);
const B = (n: number | string) => BigInt(n);

// ---------------------------------------------------------------------------
// Fake Supabase: just enough of the query builder for the route.
// ---------------------------------------------------------------------------

type Payment = {
  id: string;
  number: number;
  merchant_id: string;
  amount_kobo: number;
  status: "pending" | "confirmed" | "failed";
  tx_hash: string | null;
  block_number: number | null;
  idempotency_key: string;
  created_at: string;
  confirmed_at: string | null;
};
type Merchant = { id: string; name: string; wallet_address: string | null };
type DbError = { code: string; message: string };

function fakeDb() {
  const merchants: Merchant[] = [{ id: MERCHANT_ID, name: "Mama T's Kitchen", wallet_address: WALLET }];
  const payments: Payment[] = [];
  const lock = { holder: null as string | null };
  const failures = new Map<string, DbError>(); // "merchants.select", "payments.insert", "rpc.acquire_payer_lock", …
  const calls: string[] = [];
  let nextNo = 459;
  let nextId = 1;

  function from(table: "merchants" | "payments") {
    let op: "select" | "insert" | "update" = "select";
    let patch: Partial<Payment> = {};
    let row: Partial<Payment> = {};
    const filters: [string, unknown][] = [];

    const match = (r: Record<string, unknown>) => filters.every(([col, v]) => r[col] === v);

    async function exec(mode: "maybe" | "single" | "many") {
      const name = `${table}.${op}`;
      calls.push(name);
      const failure = failures.get(name);
      if (failure) return { data: null, error: failure };

      if (table === "merchants") {
        const found = merchants.find(match) ?? null;
        return { data: found ? { ...found } : null, error: null };
      }
      if (op === "insert") {
        if (payments.some((p) => p.idempotency_key === row.idempotency_key)) {
          return { data: null, error: { code: "23505", message: "duplicate key" } };
        }
        const created: Payment = {
          id: `00000000-0000-4000-8000-${String(nextId++).padStart(12, "0")}`,
          number: nextNo++,
          tx_hash: null,
          block_number: null,
          confirmed_at: null,
          status: "pending",
          created_at: new Date().toISOString(),
          ...(row as Pick<Payment, "merchant_id" | "amount_kobo" | "idempotency_key">),
        };
        payments.push(created);
        return { data: { ...created }, error: null };
      }
      if (op === "update") {
        const hit = payments.filter(match);
        for (const p of hit) Object.assign(p, patch);
        return { data: mode === "many" ? null : hit[0] ? { ...hit[0] } : null, error: null };
      }
      const found = payments.find(match) ?? null;
      return { data: found ? { ...found } : null, error: null };
    }

    const builder = {
      select: () => builder,
      insert: (r: Partial<Payment>) => ((op = "insert"), (row = r), builder),
      update: (p: Partial<Payment>) => ((op = "update"), (patch = p), builder),
      eq: (col: string, v: unknown) => (filters.push([col, v]), builder),
      maybeSingle: () => exec("maybe"),
      single: () => exec("single"),
      then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
        exec("many").then(resolve, reject),
    };
    return builder;
  }

  async function rpc(fn: string, args: Record<string, unknown>) {
    calls.push(`rpc.${fn}`);
    const failure = failures.get(`rpc.${fn}`);
    if (failure) return { data: null, error: failure };
    if (fn === "acquire_payer_lock") {
      if (lock.holder === null || lock.holder === args.holder) {
        lock.holder = args.holder as string;
        return { data: true, error: null };
      }
      return { data: false, error: null };
    }
    if (fn === "release_payer_lock") {
      if (lock.holder === args.holder) lock.holder = null;
      return { data: null, error: null };
    }
    throw new Error(`unexpected rpc ${fn}`);
  }

  return { client: { from, rpc }, merchants, payments, lock, failures, calls };
}

// ---------------------------------------------------------------------------
// Fake chain: balances, gas, signing, sending and receipts.
// ---------------------------------------------------------------------------

function fakeChain() {
  const order: string[] = [];
  const publicClient = {
    readContract: vi.fn(async () => B(4700) * B(10) ** B(6)), // 4,700 test cNGN
    getBalance: vi.fn(async () => B(10) ** B(17)), // 0.1 tBNB
    estimateContractGas: vi.fn(async () => B(52000)),
    getGasPrice: vi.fn(async () => B(1_000_000_000)),
    sendRawTransaction: vi.fn(async () => {
      order.push("send");
      return HASH;
    }),
    getTransaction: vi.fn(async () => {
      throw new Error("not found");
    }),
    waitForTransactionReceipt: vi.fn(async () => {
      order.push("receipt");
      return { status: "success", blockNumber: BLOCK };
    }),
    getTransactionReceipt: vi.fn(async () => ({ status: "success", blockNumber: BLOCK })),
  };
  const walletClient = {
    prepareTransactionRequest: vi.fn(async (r: object) => ({ ...r, nonce: 7 })),
    signTransaction: vi.fn(async () => {
      order.push("sign");
      return SIGNED;
    }),
  };
  return {
    chain: { account: { address: PAYER }, token: TOKEN, decimals: 6, publicClient, walletClient },
    publicClient,
    walletClient,
    order,
  };
}

// ---------------------------------------------------------------------------

let db: ReturnType<typeof fakeDb>;
let chain: ReturnType<typeof fakeChain>;

function post(body: string, accept = "application/json") {
  return POST(
    new Request("http://localhost/api/pay", {
      method: "POST",
      headers: { "content-type": "application/json", accept, "x-forwarded-for": "203.0.113.7" },
      body,
    }),
  );
}

type Body = { merchantId?: unknown; amount?: unknown; idempotencyKey?: unknown; [extra: string]: unknown };
const body = (over: Body = {}) => JSON.stringify({ merchantId: MERCHANT_ID, amount: "100", idempotencyKey: KEY, ...over });
const pay = (over: Body = {}, accept?: string) => post(body(over), accept);

function logged() {
  return [console.error, console.warn, console.log, console.info]
    .flatMap((fn) => vi.mocked(fn).mock.calls.flat())
    .map(String)
    .join("\n");
}

beforeEach(() => {
  vi.stubEnv("MAX_AMOUNT_NAIRA", "500");
  resetPayerLockForTests();
  for (const fn of ["error", "warn", "log", "info"] as const) vi.spyOn(console, fn).mockImplementation(() => {});
  db = fakeDb();
  chain = fakeChain();
  getAdminClient.mockReturnValue(db.client);
  getChain.mockReturnValue(chain.chain);
  checkRateLimit.mockResolvedValue({ kind: "ok" });
});

afterEach(() => {
  // Whatever happened, the request body never reaches the logs.
  expect(logged()).not.toContain(KEY);
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  getAdminClient.mockReset();
  getChain.mockReset();
  checkRateLimit.mockReset();
  findCharge.mockReset();
  linkTransfer.mockClear();
});

describe("POST /api/pay: a counter charge", () => {
  const CHARGE_ID = "6b1d2f0e-6a43-4c1b-9b8e-2f0d8c7a5e11";
  const charge = (over: Record<string, unknown> = {}) => ({
    id: CHARGE_ID,
    merchant_id: MERCHANT_ID,
    reference: "X7K2",
    amount_kobo: 10_000,
    amount_units: 100_000_137,
    status: "open",
    created_at: new Date(Date.now() - 60_000).toISOString(),
    expires_at: new Date(Date.now() + 14 * 60_000).toISOString(),
    paid_at: null,
    ...over,
  });

  it("sends the charge's exact units and ties the payment to it", async () => {
    findCharge.mockResolvedValue(charge());
    const res = await pay({ chargeId: CHARGE_ID });
    expect(res.status).toBe(200);
    expect(chain.publicClient.estimateContractGas).toHaveBeenCalledWith(
      expect.objectContaining({ args: [getAddress(WALLET), B(100_000_137)] }),
    );
    expect(linkTransfer).toHaveBeenCalledWith(
      db.client,
      expect.objectContaining({ chargeId: CHARGE_ID, units: B(100_000_137), merchantId: MERCHANT_ID }),
    );
  });

  it("doesn't look for a charge without one", async () => {
    expect((await pay()).status).toBe(200);
    expect(findCharge).not.toHaveBeenCalled();
    expect(linkTransfer).not.toHaveBeenCalled();
  });

  it("is 404 UNKNOWN_CHARGE for a missing charge or another shop's", async () => {
    findCharge.mockResolvedValue(null);
    await expect((await pay({ chargeId: CHARGE_ID })).json()).resolves.toMatchObject({ code: "UNKNOWN_CHARGE" });
    findCharge.mockResolvedValue(charge({ merchant_id: "f9e2391a-981b-4aa9-9982-dd4200aa9887" }));
    const res = await pay({ chargeId: CHARGE_ID });
    expect(res.status).toBe(404);
    expect(db.payments).toHaveLength(0);
  });

  it("is 400 when the amount isn't the charge's", async () => {
    findCharge.mockResolvedValue(charge());
    expect((await pay({ chargeId: CHARGE_ID, amount: "99" })).status).toBe(400);
    expect(db.payments).toHaveLength(0);
  });

  it("sends nothing for a charge already paid (409) or expired (410)", async () => {
    findCharge.mockResolvedValue(charge({ status: "paid" }));
    const paid = await pay({ chargeId: CHARGE_ID });
    expect(paid.status).toBe(409);
    await expect(paid.json()).resolves.toMatchObject({ code: "CHARGE_PAID" });

    findCharge.mockResolvedValue(charge({ expires_at: new Date(Date.now() - 1000).toISOString() }));
    const expired = await pay({ chargeId: CHARGE_ID });
    expect(expired.status).toBe(410);
    await expect(expired.json()).resolves.toMatchObject({ code: "CHARGE_EXPIRED" });
    expect(chain.walletClient.signTransaction).not.toHaveBeenCalled();
    expect(db.payments).toHaveLength(0);
  });

  it("still answers 200 when tying it to the charge fails", async () => {
    findCharge.mockResolvedValue(charge());
    linkTransfer.mockRejectedValueOnce(new Error("PGRST000"));
    expect((await pay({ chargeId: CHARGE_ID })).status).toBe(200);
  });
});

describe("POST /api/pay: the happy path", () => {
  it("records, locks, signs, records the hash, sends, confirms, and only then answers", async () => {
    const res = await pay();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const json = await res.json();
    expect(json).toEqual({
      paymentId: db.payments[0].id,
      hash: HASH,
      explorer: `https://testnet.bscscan.com/tx/${HASH}`,
    });

    expect(db.payments).toHaveLength(1);
    expect(db.payments[0]).toMatchObject({
      merchant_id: MERCHANT_ID,
      amount_kobo: 10000,
      idempotency_key: KEY,
      status: "confirmed",
      tx_hash: HASH,
      block_number: Number(BLOCK),
    });
    expect(db.payments[0].confirmed_at).toEqual(expect.any(String));

    // Pending row, then lock, then the hash on record before the broadcast.
    const at = (name: string) => db.calls.indexOf(name);
    expect(at("payments.insert")).toBeGreaterThan(-1);
    expect(at("payments.insert")).toBeLessThan(at("rpc.acquire_payer_lock"));
    expect(chain.order).toEqual(["sign", "send", "receipt"]);
    expect(db.calls.filter((c) => c === "payments.update")).toHaveLength(2); // hash, then confirmed
    expect(db.calls.at(-1)).toBe("rpc.release_payer_lock");
    expect(db.lock.holder).toBeNull();

    // The transfer goes to the merchant's saved wallet, for 100 cNGN in base units.
    const prepared = chain.walletClient.prepareTransactionRequest.mock.calls[0][0] as { to: string; data: string };
    expect(prepared.to).toBe(TOKEN);
    expect(prepared.data.toLowerCase()).toContain(WALLET.slice(2).toLowerCase());
    expect(prepared.data).toContain((B(100) * B(10) ** B(6)).toString(16));
  });

  it("checks the hash was saved before the transaction was broadcast", async () => {
    chain.publicClient.sendRawTransaction.mockImplementation(async () => {
      expect(db.payments[0]).toMatchObject({ status: "pending", tx_hash: HASH });
      return HASH;
    });
    expect((await pay()).status).toBe(200);
  });

  it("streams each step with Accept: application/x-ndjson, success only at the end", async () => {
    const res = await pay({}, "application/x-ndjson");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/x-ndjson");
    const events = (await res.text())
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as PayEvent);
    expect(events.map((e) => e.type)).toEqual(["accepted", "sent", "confirmed"]);
    expect(events[2]).toMatchObject({
      paymentId: db.payments[0].id,
      hash: HASH,
      blockNumber: BLOCK.toString(),
    });
  });

  it("streams a failure as the last line, never a success", async () => {
    chain.publicClient.waitForTransactionReceipt.mockResolvedValue({ status: "reverted", blockNumber: BLOCK });
    const res = await pay({}, "application/x-ndjson");
    const events = (await res.text()).trim().split("\n").map((l) => JSON.parse(l) as PayEvent);
    expect(events.map((e) => e.type)).toEqual(["accepted", "sent", "error"]);
    expect(events[2]).toMatchObject({ code: "TX_FAILED", hash: HASH });
  });

  it("never lets two payments sign at once", async () => {
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    let first = true;
    chain.publicClient.waitForTransactionReceipt.mockImplementation(async () => {
      if (first) {
        first = false;
        await held; // the first payment is waiting for its block…
      }
      return { status: "success", blockNumber: BLOCK };
    });

    const a = pay({ idempotencyKey: "key-aaaaaaaa" });
    await vi.waitFor(() => expect(chain.walletClient.signTransaction).toHaveBeenCalledTimes(1));
    const b = pay({ idempotencyKey: "key-bbbbbbbb" });
    // …so the second one waits at the lock and has not signed.
    await new Promise((r) => setTimeout(r, 900));
    expect(chain.walletClient.signTransaction).toHaveBeenCalledTimes(1);

    release();
    expect((await a).status).toBe(200);
    expect((await b).status).toBe(200);
    expect(chain.walletClient.signTransaction).toHaveBeenCalledTimes(2);
  });

  it("without the database lock (migration not run), still one at a time, in this server's memory", async () => {
    db.failures.set("rpc.acquire_payer_lock", { code: "PGRST202", message: "no function" });
    db.failures.set("rpc.release_payer_lock", { code: "PGRST202", message: "no function" });
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    let first = true;
    chain.publicClient.waitForTransactionReceipt.mockImplementation(async () => {
      if (first) {
        first = false;
        await held;
      }
      return { status: "success", blockNumber: BLOCK };
    });

    const a = pay({ idempotencyKey: "key-cccccccc" });
    await vi.waitFor(() => expect(chain.walletClient.signTransaction).toHaveBeenCalledTimes(1));
    const b = pay({ idempotencyKey: "key-dddddddd" });
    await new Promise((r) => setTimeout(r, 900));
    expect(chain.walletClient.signTransaction).toHaveBeenCalledTimes(1);

    release();
    expect((await a).status).toBe(200);
    expect((await b).status).toBe(200);
    expect(chain.walletClient.signTransaction).toHaveBeenCalledTimes(2);
    expect(logged()).toContain("using this server's memory");
  });
});

describe("POST /api/pay: validation", () => {
  it("answers 400 to a body that isn't JSON, before the rate limit", async () => {
    const res = await post("amount=100");
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ code: "INVALID_REQUEST" });
    expect(checkRateLimit).not.toHaveBeenCalled();
  });

  it.each([
    [{ amount: "1e3" }],
    [{ amount: "0" }],
    [{ amount: 100 }],
    [{ merchantId: "mama-t" }],
    [{ idempotencyKey: "short" }],
    [{ idempotencyKey: undefined }],
  ])("answers 400 to %j and looks nothing up", async (over) => {
    const res = await pay(over);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ code: "INVALID_REQUEST" });
    expect(getAdminClient).not.toHaveBeenCalled();
  });
});

describe("POST /api/pay: every failure path", () => {
  it("answers 429 when the visitor is rate limited, with Retry-After", async () => {
    checkRateLimit.mockResolvedValue({ kind: "limited", retryAfterSeconds: 42 });
    const res = await pay();
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("42");
    expect(await res.json()).toMatchObject({ code: "RATE_LIMITED" });
    expect(getAdminClient).not.toHaveBeenCalled();
  });

  it("stops (503) when the rate limiter can't be reached, rather than run unlimited", async () => {
    checkRateLimit.mockResolvedValue({ kind: "unavailable" });
    const res = await pay();
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ code: "RATE_LIMIT_UNAVAILABLE" });
  });

  it("answers 500 when Upstash isn't configured in production", async () => {
    checkRateLimit.mockResolvedValue({ kind: "misconfigured" });
    expect((await pay()).status).toBe(500);
  });

  it("goes on when the rate limit is skipped in development", async () => {
    checkRateLimit.mockResolvedValue({ kind: "skipped" });
    expect((await pay()).status).toBe(200);
  });

  it("needs no PIN: an old body that still carries one pays the same", async () => {
    const res = await pay({ pin: "1234" });
    expect(res.status).toBe(200);
  });

  it("answers 422 over the cap", async () => {
    const res = await pay({ amount: "500.01" });
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ code: "OVER_CAP" });
    expect(db.payments).toHaveLength(0);
  });

  it("accepts exactly the cap", async () => {
    expect((await pay({ amount: "500" })).status).toBe(200);
  });

  it("answers 404 for an unknown merchant", async () => {
    db.merchants.length = 0;
    const res = await pay();
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ code: "UNKNOWN_MERCHANT" });
  });

  it("answers 409 when the merchant has no wallet yet", async () => {
    db.merchants[0].wallet_address = null;
    const res = await pay();
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "NO_WALLET" });
    expect(db.payments).toHaveLength(0);
  });

  it("answers 502 when the merchant can't be read", async () => {
    db.failures.set("merchants.select", { code: "PGRST000", message: "down" });
    const res = await pay();
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ code: "DB_UNAVAILABLE" });
  });

  it("answers 500 when the Supabase secret key is missing", async () => {
    getAdminClient.mockImplementation(() => {
      throw new SupabaseConfigError("SUPABASE_SECRET_KEY");
    });
    const res = await pay();
    expect(res.status).toBe(500);
    expect(logged()).toContain("SUPABASE_SECRET_KEY is not set");
  });

  it.each([
    ["too little test cNGN", () => chain.publicClient.readContract.mockResolvedValue(B(99) * B(10) ** B(6))],
    ["no tBNB", () => chain.publicClient.getBalance.mockResolvedValue(B(0))],
    ["not enough tBNB for gas", () => chain.publicClient.getBalance.mockResolvedValue(B(1000))],
  ])("answers 503 when the demo wallet is empty (%s) and records nothing", async (_name, setup) => {
    setup();
    const res = await pay();
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ code: "NAIRA_ROUTE_EMPTY" });
    expect(db.payments).toHaveLength(0);
    expect(chain.walletClient.signTransaction).not.toHaveBeenCalled();
  });

  it("answers 502 when BSC Testnet can't be reached before sending", async () => {
    chain.publicClient.readContract.mockRejectedValue(new Error("fetch failed"));
    const res = await pay();
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ code: "CHAIN_UNAVAILABLE" });
    expect(db.payments).toHaveLength(0);
  });

  it("answers 502 when the pending row can't be written, and sends nothing", async () => {
    db.failures.set("payments.insert", { code: "PGRST000", message: "down" });
    const res = await pay();
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ code: "DB_UNAVAILABLE" });
    expect(chain.walletClient.signTransaction).not.toHaveBeenCalled();
  });

  it("marks the payment failed when the wallet was emptied by the payment before it", async () => {
    // Enough at the first check, not after waiting for the lock.
    chain.publicClient.readContract
      .mockResolvedValueOnce(B(4700) * B(10) ** B(6))
      .mockResolvedValueOnce(B(50) * B(10) ** B(6));
    const res = await pay();
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ code: "NAIRA_ROUTE_EMPTY" });
    expect(db.payments[0].status).toBe("failed");
    expect(chain.walletClient.signTransaction).not.toHaveBeenCalled();
    expect(db.lock.holder).toBeNull();
  });

  it("answers 503 BUSY and marks the payment failed when the lock stays taken", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "Date"] });
    db.lock.holder = "someone-else";
    const res = pay();
    await vi.advanceTimersByTimeAsync(16_000);
    const done = await res;
    expect(done.status).toBe(503);
    expect(await done.json()).toMatchObject({ code: "BUSY" });
    expect(db.payments[0].status).toBe("failed");
    expect(chain.walletClient.signTransaction).not.toHaveBeenCalled();
    expect(db.lock.holder).toBe("someone-else");
  });

  it("answers 502 when the transfer reverts, marks it failed and frees the lock", async () => {
    chain.publicClient.waitForTransactionReceipt.mockResolvedValue({ status: "reverted", blockNumber: BLOCK });
    const res = await pay();
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ code: "TX_FAILED", hash: HASH, paymentId: db.payments[0].id });
    expect(db.payments[0]).toMatchObject({ status: "failed", tx_hash: HASH });
    expect(db.lock.holder).toBeNull();
  });

  it("answers 502 and marks it failed when the send is refused and the network never saw it", async () => {
    chain.publicClient.sendRawTransaction.mockRejectedValue(new Error("nonce too low"));
    const res = await pay();
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ code: "TX_FAILED" });
    expect(db.payments[0].status).toBe("failed");
  });

  it("keeps going when the send errors but the network has the transaction", async () => {
    chain.publicClient.sendRawTransaction.mockRejectedValue(new Error("socket hang up"));
    chain.publicClient.getTransaction.mockResolvedValue({ hash: HASH } as never);
    const res = await pay();
    expect(res.status).toBe(200);
    expect(db.payments[0].status).toBe("confirmed");
  });

  it("answers 504 when the receipt doesn't come in time, and leaves the row pending with its hash", async () => {
    chain.publicClient.waitForTransactionReceipt.mockRejectedValue(
      new WaitForTransactionReceiptTimeoutError({ hash: HASH }),
    );
    const res = await pay();
    expect(res.status).toBe(504);
    expect(await res.json()).toMatchObject({ code: "NOT_CONFIRMED", hash: HASH });
    expect(db.payments[0]).toMatchObject({ status: "pending", tx_hash: HASH });
    expect(db.lock.holder).toBeNull();
  });

  it("answers 502 when signing fails, and marks the payment failed", async () => {
    chain.walletClient.signTransaction.mockRejectedValue(new Error("bad key"));
    const res = await pay();
    expect(res.status).toBe(502);
    expect(db.payments[0].status).toBe("failed");
    expect(chain.publicClient.sendRawTransaction).not.toHaveBeenCalled();
  });

  it("answers 500 when the payer key is missing", async () => {
    getChain.mockImplementation(() => {
      throw new (class ConfigError extends Error {
        name = "ConfigError";
      })("PAYER_PRIVATE_KEY is not set");
    });
    expect((await pay()).status).toBe(500);
  });
});

describe("POST /api/pay: the idempotency key", () => {
  it("answers a repeat of a confirmed payment with the same result, without paying again", async () => {
    const first = await (await pay()).json();
    const again = await pay();
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual(first);
    expect(chain.walletClient.signTransaction).toHaveBeenCalledTimes(1);
    expect(db.payments).toHaveLength(1);
  });

  it("answers a repeat even after the demo wallet ran dry", async () => {
    await pay();
    chain.publicClient.readContract.mockResolvedValue(B(0));
    expect((await pay()).status).toBe(200);
  });

  it("answers 409 IN_PROGRESS while the first attempt hasn't sent yet", async () => {
    db.payments.push(pending({ tx_hash: null }));
    const res = await pay();
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "IN_PROGRESS" });
    expect(chain.walletClient.signTransaction).not.toHaveBeenCalled();
  });

  it("finishes a pending payment whose transfer already confirmed on chain", async () => {
    db.payments.push(pending({ tx_hash: HASH }));
    const res = await pay();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ paymentId: db.payments[0].id, hash: HASH });
    expect(db.payments[0]).toMatchObject({ status: "confirmed", block_number: Number(BLOCK) });
    expect(chain.walletClient.signTransaction).not.toHaveBeenCalled();
  });

  it("answers 504 for a pending payment whose transfer isn't mined yet", async () => {
    db.payments.push(pending({ tx_hash: HASH }));
    chain.publicClient.getTransactionReceipt.mockRejectedValue(new TransactionReceiptNotFoundError({ hash: HASH }));
    const res = await pay();
    expect(res.status).toBe(504);
    expect(db.payments[0].status).toBe("pending");
  });

  it("answers a repeat of a failed payment with the failure", async () => {
    db.payments.push(pending({ status: "failed" }));
    const res = await pay();
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ code: "TX_FAILED" });
  });

  it("refuses the same key for a different amount (422)", async () => {
    await pay();
    const res = await pay({ amount: "200" });
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ code: "KEY_REUSED" });
    expect(chain.walletClient.signTransaction).toHaveBeenCalledTimes(1);
  });

  it("resolves a race where another request inserted the same key first", async () => {
    // The early lookup misses; the insert then hits the unique key.
    const realFrom = db.client.from;
    let lookups = 0;
    db.client.from = ((table: "merchants" | "payments") => {
      const b = realFrom(table);
      if (table !== "payments") return b;
      const maybeSingle = b.maybeSingle;
      b.maybeSingle = async () => {
        if (lookups++ === 0) {
          db.payments.push(pending({ status: "confirmed", tx_hash: HASH, block_number: Number(BLOCK), confirmed_at: new Date().toISOString() }));
          return { data: null, error: null };
        }
        return maybeSingle();
      };
      return b;
    }) as typeof db.client.from;
    const res = await pay();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ hash: HASH });
    expect(chain.walletClient.signTransaction).not.toHaveBeenCalled();
  });
});

function pending(over: Partial<Payment>): Payment {
  return {
    id: "00000000-0000-4000-8000-0000000000aa",
    number: 458,
    merchant_id: MERCHANT_ID,
    amount_kobo: 10000,
    status: "pending",
    tx_hash: null,
    block_number: null,
    idempotency_key: KEY,
    created_at: new Date(Date.now() - 5000).toISOString(),
    confirmed_at: null,
    ...over,
  };
}
