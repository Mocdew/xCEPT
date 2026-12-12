import { after } from "next/server";
import {
  BaseError,
  encodeFunctionData,
  keccak256,
  parseUnits,
  TransactionReceiptNotFoundError,
  type Address,
  type Hex,
} from "viem";

import { isOverCap, payRequestSchema, toKobo, type PayRequest } from "@/lib/amount";
import { ConfigError, EXPLORER_TX_URL, erc20Abi, getChain } from "@/lib/chain";
import { findCharge, isPayable, linkTransfer } from "@/lib/charges";
import { formatConfirmDuration } from "@/lib/format";
import {
  NDJSON,
  PAY_ERRORS,
  type PayErrorBody,
  type PayErrorCode,
  type PayEvent,
  type PaySuccessBody,
} from "@/lib/pay-errors";
import { findPayee, type PayeeLookup } from "@/lib/payee";
import {
  acquirePayerLock,
  findPaymentByKey,
  insertPendingPayment,
  markConfirmed,
  markFailed,
  recordHash,
  releasePayerLock,
} from "@/lib/payment-record";
import { checkRateLimit } from "@/lib/rate-limit";
import { getAdminClient, type AdminClient } from "@/lib/supabase/admin";
import type { ChargeRecord, PaymentRecord } from "@/lib/supabase/database.types";
import { SupabaseConfigError } from "@/lib/supabase/env";

// Waiting for the lock, sending and one BSC Testnet block normally take a few
// seconds; leave room for a slow RPC before the platform cuts the request off.
export const maxDuration = 60;

/** Everything must be finished by then, inside maxDuration. */
const BUDGET_MS = 55_000;
/** How long a payment waits for the one before it to finish. */
const LOCK_WAIT_MS = 15_000;
/** Never wait less than this for a receipt once something is sent. */
const MIN_RECEIPT_WAIT_MS = 5_000;
const RECEIPT_POLL_MS = 500;

type Chain = ReturnType<typeof getChain>;

/** The counter charge a naira payment pays: its id and the exact units it sends. */
type ChargeLink = { id: string; units: bigint } | null;

type Outcome =
  | ({ kind: "confirmed"; blockNumber: string; confirmedIn: string | null } & PaySuccessBody)
  | ({ kind: "error" } & PayErrorBody);

const NO_STORE = { "Cache-Control": "no-store" };

function fail(code: PayErrorCode, extra: Omit<PayErrorBody, "code" | "error"> = {}): Outcome {
  return { kind: "error", code, error: PAY_ERRORS[code].message, ...extra };
}

function errorResponse(code: PayErrorCode, extra: Omit<PayErrorBody, "code" | "error"> = {}, headers = {}) {
  const body: PayErrorBody = { code, error: PAY_ERRORS[code].message, ...extra };
  return Response.json(body, { status: PAY_ERRORS[code].status, headers: { ...NO_STORE, ...headers } });
}

function outcomeResponse(outcome: Outcome) {
  if (outcome.kind === "confirmed") {
    const body: PaySuccessBody = { paymentId: outcome.paymentId, hash: outcome.hash, explorer: outcome.explorer };
    return Response.json(body, { headers: NO_STORE });
  }
  const { paymentId, hash, explorer } = outcome;
  return errorResponse(outcome.code, { paymentId, hash, explorer });
}

/** Log an error by stage, name and short message only: never the body, env or keys. */
function logError(stage: string, err: unknown) {
  if (err instanceof BaseError) {
    console.error(`[api/pay] ${stage}: ${err.name}: ${err.shortMessage}`);
  } else if (err instanceof Error) {
    console.error(`[api/pay] ${stage}: ${err.name}: ${err.message}`);
  } else {
    console.error(`[api/pay] ${stage}: unknown error`);
  }
}

const explorerUrl = (hash: string) => `${EXPLORER_TX_URL}${hash}`;

/**
 * The naira route. The customer pays in naira (simulated: no money moves in
 * this demo), and the naira route's wallet (the Demo payer, standing in for an
 * on-ramp partner) sends the shop `amount` naira of test cNGN. Success is
 * reported only once the transfer is confirmed on chain.
 *
 * Body: `{ merchantId, amount, idempotencyKey, chargeId? }`. With `chargeId`
 * (a counter charge), the amount must be the charge's, the charge must still
 * be open, and the exact units sent are the charge's (with its tail), so the
 * payment is tied to it. In order: validate,
 * rate-limit the visitor, check the cap, look up the merchant, answer a repeated key from its payment, check the demo
 * wallet, record a `pending` payment, take the payer lock, sign, save the hash,
 * send, wait for the receipt, then mark the payment `confirmed` or `failed`.
 *
 * Answers `{ paymentId, hash, explorer }` on success, or `{ code, error }` with
 * the status in lib/pay-errors.ts. With `Accept: application/x-ndjson` a new
 * payment answers 200 with a stream of PayEvent lines instead (accepted, sent,
 * then confirmed or error), so the pay screen can show each step as it happens.
 */
export async function POST(request: Request) {
  const started = Date.now();

  // 1. Parse and validate. Never log the body.
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return errorResponse("INVALID_REQUEST");
  }
  const parsed = payRequestSchema.safeParse(raw);
  if (!parsed.success) return errorResponse("INVALID_REQUEST");
  const input = parsed.data;

  // 2. Rate limit, per visitor. Every attempt counts.
  const limit = await checkRateLimit(request.headers);
  if (limit.kind === "limited") {
    return errorResponse("RATE_LIMITED", {}, { "Retry-After": String(limit.retryAfterSeconds) });
  }
  if (limit.kind === "unavailable") {
    console.error("[api/pay] rate limit: Upstash unavailable");
    return errorResponse("RATE_LIMIT_UNAVAILABLE");
  }
  if (limit.kind === "misconfigured") {
    console.error("[api/pay] config: UPSTASH_REDIS_REST_URL or UPSTASH_REDIS_REST_TOKEN is not set");
    return errorResponse("MISCONFIGURED");
  }

  // 3. The cap: the naira route spends the demo's own test cNGN.
  const maxNaira = process.env.MAX_AMOUNT_NAIRA?.trim() || "500";
  try {
    if (isOverCap(input.amount, maxNaira)) return errorResponse("OVER_CAP");
  } catch (err) {
    logError("config", err);
    return errorResponse("MISCONFIGURED");
  }

  // 4. The merchant to pay: their saved wallet, read with the secret key.
  let admin: AdminClient;
  let payee: PayeeLookup;
  try {
    admin = getAdminClient();
    payee = await findPayee(admin, input.merchantId);
  } catch (err) {
    logError("merchant", err);
    if (err instanceof SupabaseConfigError) return errorResponse("MISCONFIGURED");
    return errorResponse("DB_UNAVAILABLE");
  }
  if (payee.kind === "not_found") return errorResponse("UNKNOWN_MERCHANT");
  if (payee.kind === "no_wallet") return errorResponse("NO_WALLET");
  const to = payee.walletAddress;

  let chain: Chain;
  try {
    chain = getChain();
  } catch (err) {
    logError("config", err instanceof ConfigError ? err : new Error("chain setup failed"));
    return errorResponse("MISCONFIGURED");
  }
  const amountKobo = Number(toKobo(input.amount)); // at most the cap: a small integer

  // A counter charge: this shop's, for this amount.
  let charge: ChargeRecord | null = null;
  if (input.chargeId) {
    try {
      charge = await findCharge(admin, input.chargeId);
    } catch (err) {
      logError("charge", err);
      return errorResponse("DB_UNAVAILABLE");
    }
    if (!charge || charge.merchant_id !== input.merchantId) return errorResponse("UNKNOWN_CHARGE");
    if (charge.amount_kobo !== amountKobo) return errorResponse("INVALID_REQUEST");
  }
  const value = charge ? BigInt(charge.amount_units) : parseUnits(input.amount, chain.decimals);
  const link: ChargeLink = charge ? { id: charge.id, units: value } : null;

  // A repeated key gets the first attempt's result, whatever the wallet holds now.
  let existing: PaymentRecord | null;
  try {
    existing = await findPaymentByKey(admin, input.idempotencyKey);
  } catch (err) {
    logError("payment", err);
    return errorResponse("DB_UNAVAILABLE");
  }
  if (existing) return outcomeResponse(await resumePayment(admin, chain, existing, input, amountKobo, link));

  // Only a new payment needs the charge to be payable (a repeat above may be the one that paid it).
  if (charge && !isPayable(charge, Date.now())) {
    return errorResponse(charge.status === "open" || charge.status === "expired" ? "CHARGE_EXPIRED" : "CHARGE_PAID");
  }

  // 5. Can the naira route's wallet cover it (test cNGN, and tBNB for gas)?
  try {
    const check = await checkPayer(chain, to, value);
    if (!check.ok) return errorResponse("NAIRA_ROUTE_EMPTY");
  } catch (err) {
    logError("preflight", err);
    return errorResponse("CHAIN_UNAVAILABLE");
  }

  // 6. Record the payment as pending before anything is signed.
  let payment: PaymentRecord;
  try {
    const inserted = await insertPendingPayment(admin, {
      merchantId: input.merchantId,
      amountKobo,
      idempotencyKey: input.idempotencyKey,
    });
    if (inserted.kind === "duplicate") {
      return outcomeResponse(await resumePayment(admin, chain, inserted.payment, input, amountKobo, link));
    }
    payment = inserted.payment;
  } catch (err) {
    logError("record", err);
    return errorResponse("DB_UNAVAILABLE");
  }

  // 7–9 run in sendPayment. Plain JSON waits for the outcome; the stream
  // reports each step. Either way the work finishes even if the visitor leaves.
  const run = (emit: (event: PayEvent) => void) =>
    sendPayment({ admin, chain, payment, to, value, link, started, emit });

  if (!(request.headers.get("accept") ?? "").includes(NDJSON)) {
    return outcomeResponse(await run(() => {}));
  }

  const encoder = new TextEncoder();
  let work: Promise<void> | undefined;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let open = true;
      const emit = (event: PayEvent) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          open = false; // the visitor went away; keep paying, stop writing
        }
      };
      emit({ type: "accepted", paymentId: payment.id });
      work = run(emit).then((outcome) => {
        emit(toEvent(outcome));
        if (open) controller.close();
      });
    },
  });
  keepAlive(() => work);
  return new Response(stream, {
    headers: { ...NO_STORE, "Content-Type": `${NDJSON}; charset=utf-8`, "X-Accel-Buffering": "no" },
  });
}

function toEvent(outcome: Outcome): PayEvent {
  if (outcome.kind === "confirmed") {
    const { paymentId, hash, explorer, blockNumber, confirmedIn } = outcome;
    return { type: "confirmed", paymentId, hash, explorer, blockNumber, confirmedIn };
  }
  const { code, error, paymentId, hash, explorer } = outcome;
  return { type: "error", code, error, paymentId, hash, explorer };
}

/** Ask the platform to let the payment finish even if the visitor disconnects. */
function keepAlive(task: () => Promise<void> | undefined) {
  try {
    after(async () => {
      await task();
    });
  } catch {
    // Outside a request scope (tests): nothing to extend.
  }
}

type CheckResult = { ok: true; gas: bigint } | { ok: false };

/** Enough test cNGN for `value`, and enough tBNB for the transfer's gas. Throws on RPC trouble. */
async function checkPayer(chain: Chain, to: Address, value: bigint): Promise<CheckResult> {
  const { account, token, publicClient } = chain;
  const [cngn, tbnb] = await Promise.all([
    publicClient.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [account.address] }),
    publicClient.getBalance({ address: account.address }),
  ]);
  if (cngn < value || tbnb === BigInt(0)) return { ok: false };

  const [gas, gasPrice] = await Promise.all([
    publicClient.estimateContractGas({
      account,
      address: token,
      abi: erc20Abi,
      functionName: "transfer",
      args: [to, value],
    }),
    publicClient.getGasPrice(),
  ]);
  if (tbnb < gas * gasPrice) return { ok: false };
  return { ok: true, gas };
}

async function markFailedQuietly(admin: AdminClient, paymentId: string) {
  try {
    await markFailed(admin, paymentId);
  } catch (err) {
    logError("mark failed", err);
  }
}

async function confirm(
  admin: AdminClient,
  payment: PaymentRecord,
  hash: string,
  blockNumber: bigint,
  link: ChargeLink,
): Promise<Outcome> {
  const confirmedAt = new Date();
  let row: PaymentRecord;
  try {
    row = await markConfirmed(admin, payment.id, { hash, blockNumber, confirmedAt });
  } catch (err) {
    // The transfer confirmed but the record didn't update. Don't call it a
    // success the receipt can't show; a retry with the same key fixes the row.
    logError("mark confirmed", err);
    return fail("DB_UNAVAILABLE", { paymentId: payment.id, hash, explorer: explorerUrl(hash) });
  }
  if (link) {
    // The money arrived either way: a failed link only leaves the payment without the charge's reference.
    try {
      row = await linkTransfer(admin, {
        payment: row,
        merchantId: row.merchant_id,
        chargeId: link.id,
        units: link.units,
        at: confirmedAt,
      });
    } catch (err) {
      logError("link charge", err);
    }
  }
  return {
    kind: "confirmed",
    paymentId: row.id,
    hash,
    explorer: explorerUrl(hash),
    blockNumber: blockNumber.toString(),
    confirmedIn: formatConfirmDuration(row.created_at, row.confirmed_at),
  };
}

/** 7–9: lock, re-check, sign, record the hash, send, wait, settle the row. */
async function sendPayment(args: {
  admin: AdminClient;
  chain: Chain;
  payment: PaymentRecord;
  to: Address;
  value: bigint;
  link: ChargeLink;
  started: number;
  emit: (event: PayEvent) => void;
}): Promise<Outcome> {
  const { admin, chain, payment, to, value, link, started, emit } = args;
  const { account, token, publicClient, walletClient } = chain;
  const paymentId = payment.id;

  // 7. One payment signs at a time, across every server instance.
  let locked: boolean;
  try {
    locked = await acquirePayerLock(admin, paymentId, LOCK_WAIT_MS);
  } catch (err) {
    logError("lock", err);
    await markFailedQuietly(admin, paymentId);
    return fail("DB_UNAVAILABLE", { paymentId });
  }
  if (!locked) {
    await markFailedQuietly(admin, paymentId);
    return fail("BUSY", { paymentId });
  }

  try {
    // The payment before this one may have spent what we checked earlier.
    let check: CheckResult;
    try {
      check = await checkPayer(chain, to, value);
    } catch (err) {
      logError("preflight", err);
      await markFailedQuietly(admin, paymentId);
      return fail("CHAIN_UNAVAILABLE", { paymentId });
    }
    if (!check.ok) {
      await markFailedQuietly(admin, paymentId);
      return fail("NAIRA_ROUTE_EMPTY", { paymentId });
    }

    // 8. Sign first, so the hash is on record before anything is broadcast.
    let signed: Hex;
    try {
      const prepared = await walletClient.prepareTransactionRequest({
        account,
        to: token,
        data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [to, value] }),
        gas: check.gas,
      });
      signed = await walletClient.signTransaction(prepared);
    } catch (err) {
      logError("sign", err);
      await markFailedQuietly(admin, paymentId);
      return fail("TX_FAILED", { paymentId });
    }
    const hash = keccak256(signed);

    try {
      await recordHash(admin, paymentId, hash);
    } catch (err) {
      logError("record hash", err);
      await markFailedQuietly(admin, paymentId);
      return fail("DB_UNAVAILABLE", { paymentId });
    }

    try {
      await publicClient.sendRawTransaction({ serializedTransaction: signed });
    } catch (err) {
      logError("send", err);
      // A node can take the transaction and still error (a dropped reply).
      // Only call it not sent if the network has never heard of it.
      const seen = await publicClient.getTransaction({ hash }).then(
        () => true,
        () => false,
      );
      if (!seen) {
        await markFailedQuietly(admin, paymentId);
        return fail("TX_FAILED", { paymentId });
      }
    }
    emit({ type: "sent", paymentId, hash, explorer: explorerUrl(hash) });

    // 9. Success only once the receipt is in.
    try {
      const receipt = await publicClient.waitForTransactionReceipt({
        hash,
        timeout: Math.max(MIN_RECEIPT_WAIT_MS, started + BUDGET_MS - Date.now()),
        pollingInterval: RECEIPT_POLL_MS,
      });
      if (receipt.status !== "success") {
        await markFailedQuietly(admin, paymentId);
        return fail("TX_FAILED", { paymentId, hash, explorer: explorerUrl(hash) });
      }
      return await confirm(admin, payment, hash, receipt.blockNumber, link);
    } catch (err) {
      logError("receipt", err);
      // Sent but not confirmed in time. The row stays pending with its hash;
      // a retry with the same key checks the chain again.
      return fail("NOT_CONFIRMED", { paymentId, hash, explorer: explorerUrl(hash) });
    }
  } finally {
    try {
      await releasePayerLock(admin, paymentId);
    } catch (err) {
      // The lease runs out on its own.
      logError("unlock", err);
    }
  }
}

/** The answer for a payment that already exists under this idempotency key. */
async function resumePayment(
  admin: AdminClient,
  chain: Chain,
  payment: PaymentRecord,
  input: PayRequest,
  amountKobo: number,
  link: ChargeLink,
): Promise<Outcome> {
  if (payment.merchant_id !== input.merchantId || payment.amount_kobo !== amountKobo) {
    return fail("KEY_REUSED");
  }
  const paymentId = payment.id;
  const hash = payment.tx_hash;
  const proof = hash ? { hash, explorer: explorerUrl(hash) } : {};

  if (payment.status === "confirmed" && hash) {
    return {
      kind: "confirmed",
      paymentId,
      hash,
      explorer: explorerUrl(hash),
      blockNumber: String(payment.block_number ?? ""),
      confirmedIn: formatConfirmDuration(payment.created_at, payment.confirmed_at),
    };
  }
  if (payment.status === "failed") return fail("TX_FAILED", { paymentId, ...proof });
  // Pending with no hash: the first request is still before its send.
  if (!hash) return fail("IN_PROGRESS", { paymentId });

  // Pending with a hash: ask the chain how it ended.
  try {
    const receipt = await chain.publicClient.getTransactionReceipt({ hash: hash as Hex });
    if (receipt.status !== "success") {
      await markFailedQuietly(admin, paymentId);
      return fail("TX_FAILED", { paymentId, ...proof });
    }
    return await confirm(admin, payment, hash, receipt.blockNumber, link);
  } catch (err) {
    if (err instanceof TransactionReceiptNotFoundError) {
      return fail("NOT_CONFIRMED", { paymentId, ...proof });
    }
    logError("receipt", err);
    return fail("CHAIN_UNAVAILABLE", { paymentId, ...proof });
  }
}
