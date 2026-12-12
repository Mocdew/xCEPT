import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database, PaymentRecord } from "@/lib/supabase/database.types";

/**
 * The server's writes to `payments` and the payer lock, through the admin
 * client (secret key). Every function takes the client, so tests pass a stub.
 * Errors carry the Postgres/PostgREST code only, never row data.
 */

type Client = SupabaseClient<Database>;

export class PaymentStoreError extends Error {
  constructor(stage: string, code: string | undefined) {
    super(`${stage} failed: ${code ?? "unknown"}`);
    this.name = "PaymentStoreError";
  }
}

const COLUMNS =
  "id, number, merchant_id, amount_kobo, status, tx_hash, block_number, idempotency_key, created_at, confirmed_at, charge_id, reference, charge_note";

/** The payment made with this idempotency key, if any. */
export async function findPaymentByKey(client: Client, key: string): Promise<PaymentRecord | null> {
  const { data, error } = await client.from("payments").select(COLUMNS).eq("idempotency_key", key).maybeSingle();
  if (error) throw new PaymentStoreError("find payment", error.code);
  return data;
}

export type InsertResult =
  | { kind: "created"; payment: PaymentRecord }
  /** Another request with the same key got there first. */
  | { kind: "duplicate"; payment: PaymentRecord };

/**
 * Write the `pending` row BEFORE anything is signed: a transfer never leaves
 * the demo wallet without a record, and the unique idempotency key makes a
 * repeat request find this row instead of paying twice.
 */
export async function insertPendingPayment(
  client: Client,
  input: { merchantId: string; amountKobo: number; idempotencyKey: string; createdAt?: Date },
): Promise<InsertResult> {
  const { data, error } = await client
    .from("payments")
    .insert({
      merchant_id: input.merchantId,
      amount_kobo: input.amountKobo,
      idempotency_key: input.idempotencyKey,
      status: "pending",
      // The server's clock, the same one that stamps confirmed_at, so
      // "confirmed in Xs" never mixes two clocks.
      created_at: (input.createdAt ?? new Date()).toISOString(),
    })
    .select(COLUMNS)
    .single();
  if (!error && data) return { kind: "created", payment: data };

  // 23505: unique violation. The only unique column we write is the key.
  if (error?.code === "23505") {
    const existing = await findPaymentByKey(client, input.idempotencyKey);
    if (existing) return { kind: "duplicate", payment: existing };
  }
  throw new PaymentStoreError("insert payment", error?.code);
}

/**
 * Save the transaction hash while the row is still `pending`, right after
 * signing and BEFORE broadcasting, so even a crash mid-send leaves the hash
 * on record to check later.
 */
export async function recordHash(client: Client, paymentId: string, hash: string): Promise<void> {
  const { error } = await client
    .from("payments")
    .update({ tx_hash: hash })
    .eq("id", paymentId)
    .eq("status", "pending");
  if (error) throw new PaymentStoreError("record hash", error.code);
}

export async function markConfirmed(
  client: Client,
  paymentId: string,
  proof: { hash: string; blockNumber: bigint; confirmedAt: Date },
): Promise<PaymentRecord> {
  const { data, error } = await client
    .from("payments")
    .update({
      status: "confirmed",
      tx_hash: proof.hash,
      // Safe: BSC Testnet block heights are far below 2^53.
      block_number: Number(proof.blockNumber),
      confirmed_at: proof.confirmedAt.toISOString(),
    })
    .eq("id", paymentId)
    .select(COLUMNS)
    .single();
  if (error || !data) throw new PaymentStoreError("mark confirmed", error?.code);
  return data;
}

/** Only a payment that hasn't confirmed can be marked failed. */
export async function markFailed(client: Client, paymentId: string): Promise<void> {
  const { error } = await client
    .from("payments")
    .update({ status: "failed" })
    .eq("id", paymentId)
    .eq("status", "pending");
  if (error) throw new PaymentStoreError("mark failed", error.code);
}

// ---------------------------------------------------------------------------
// Payer lock: a single-row lease in Postgres (see the phase 5 migration).
// Without that migration, a lease in this server's memory instead: enough for
// one server (local and single-instance demos), not for several at once.
// ---------------------------------------------------------------------------

/** Longer than the route's maxDuration, so a live holder never loses it. */
export const LOCK_TTL_SECONDS = 75;
const LOCK_POLL_MS = 400;
/** PostgREST: no such function (the phase 5 migration hasn't been run). */
const NO_FUNCTION = "PGRST202";

let memoryLock: { holder: string; until: number } | null = null;
let useMemoryLock = false;

function takeMemoryLock(holder: string): boolean {
  const now = Date.now();
  if (memoryLock && memoryLock.until > now && memoryLock.holder !== holder) return false;
  memoryLock = { holder, until: now + LOCK_TTL_SECONDS * 1000 };
  return true;
}

/** For tests: forget the in-memory lease and go back to trying the database first. */
export function resetPayerLockForTests() {
  memoryLock = null;
  useMemoryLock = false;
}

/**
 * Wait up to `waitMs` for the Demo payer lock. True once `holder` has it.
 * While one payment signs, sends and confirms, the next one waits here.
 */
export async function acquirePayerLock(
  client: Client,
  holder: string,
  waitMs: number,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
): Promise<boolean> {
  const deadline = Date.now() + waitMs;
  for (;;) {
    let got: boolean;
    if (useMemoryLock) got = takeMemoryLock(holder);
    else {
      const { data, error } = await client.rpc("acquire_payer_lock", {
        holder,
        ttl_seconds: LOCK_TTL_SECONDS,
      });
      if (error?.code === NO_FUNCTION) {
        console.warn("[payer lock] the database has no payer lock (run the phase 5 migration); using this server's memory");
        useMemoryLock = true;
        continue;
      }
      if (error) throw new PaymentStoreError("acquire lock", error.code);
      got = data === true;
    }
    if (got) return true;
    if (Date.now() + LOCK_POLL_MS > deadline) return false;
    await sleep(LOCK_POLL_MS);
  }
}

export async function releasePayerLock(client: Client, holder: string): Promise<void> {
  if (useMemoryLock) {
    if (memoryLock?.holder === holder) memoryLock = null;
    return;
  }
  const { error } = await client.rpc("release_payer_lock", { holder });
  if (error) throw new PaymentStoreError("release lock", error.code);
}

// ---------------------------------------------------------------------------
// Payments the customer sent from their own wallet (already checked on-chain).
// ---------------------------------------------------------------------------

/** The payment recorded for this transaction hash, if any. */
export async function findPaymentByHash(client: Client, hash: string): Promise<PaymentRecord | null> {
  const { data, error } = await client
    .from("payments")
    .select(COLUMNS)
    .eq("tx_hash", hash.toLowerCase())
    .maybeSingle();
  if (error) throw new PaymentStoreError("find payment by hash", error.code);
  return data;
}

/**
 * Save a wallet payment as `confirmed` in one write: the chain has already
 * confirmed it, so there's no pending stage. The hash is unique in the table,
 * so reporting the same transaction twice returns the first row, whoever
 * saved it first: the pay page (`via: "wallet"`, key `wallet:{hash}`), or the
 * dashboard's search of the chain (`via: "chain"`, key `chain:{hash}`).
 */
export async function recordWalletPayment(
  client: Client,
  input: {
    merchantId: string;
    amountKobo: number;
    hash: string;
    blockNumber: bigint;
    startedAt: Date;
    confirmedAt: Date;
    via?: "wallet" | "chain";
  },
): Promise<InsertResult> {
  const hash = input.hash.toLowerCase();
  const { data, error } = await client
    .from("payments")
    .insert({
      merchant_id: input.merchantId,
      amount_kobo: input.amountKobo,
      idempotency_key: `${input.via ?? "wallet"}:${hash}`,
      status: "confirmed",
      tx_hash: hash,
      // Safe: BSC Testnet block heights are far below 2^53.
      block_number: Number(input.blockNumber),
      created_at: input.startedAt.toISOString(),
      confirmed_at: input.confirmedAt.toISOString(),
    })
    .select(COLUMNS)
    .single();
  if (!error && data) return { kind: "created", payment: data };

  if (error?.code === "23505") {
    const existing = await findPaymentByHash(client, hash);
    if (existing) return { kind: "duplicate", payment: existing };
  }
  throw new PaymentStoreError("record wallet payment", error?.code);
}
