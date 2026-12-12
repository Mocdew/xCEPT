import { isHash, type Hash } from "viem";
import { z } from "zod";

import { chargeIdSchema, merchantIdSchema } from "@/lib/amount";
import { ConfigError, EXPLORER_TX_URL, getReadChain } from "@/lib/chain";
import { linkTransfer } from "@/lib/charges";
import { formatConfirmDuration } from "@/lib/format";
import { PAY_ERRORS, type PayErrorBody, type PayErrorCode } from "@/lib/pay-errors";
import { findPayee, type PayeeLookup } from "@/lib/payee";
import { recordWalletPayment } from "@/lib/payment-record";
import { getAdminClient } from "@/lib/supabase/admin";
import { SupabaseConfigError } from "@/lib/supabase/env";
import { checkWalletTransfer, startedAt } from "@/lib/wallet-payment";

/**
 * POST /api/pay/wallet: the customer paid from their own wallet; record it.
 *
 * Body: `{ merchantId, hash, sentAt?, chargeId? }`. The page sends the hash its wallet
 * returned. The server waits for the transaction on BSC Testnet, checks it
 * sent test cNGN into this shop's saved wallet, and saves it as a confirmed
 * payment, so it lands on the dashboard and gets a receipt. The amount saved
 * is what the chain says arrived. Reporting the same hash again returns the
 * same payment. With `chargeId` (a counter charge), the payment is tied to
 * that charge; without it, to the shop's open charge for exactly the amount
 * sent, if there is one. Either way the charge's reference comes back, and a
 * note when it wasn't paid exactly (underpaid, overpaid, duplicate, late).
 *
 * Nothing is signed or sent here: no keys, no PIN, no demo wallet.
 *
 * 200 `{ paymentId, hash, explorer, blockNumber, confirmedIn }`, or
 * `{ code, error }` (see lib/pay-errors.ts): 400 INVALID_REQUEST,
 * 404 UNKNOWN_MERCHANT, 409 NO_WALLET, 422 NOT_A_PAYMENT, 502 TX_FAILED,
 * 504 NOT_CONFIRMED (try again: it may still confirm), 502 CHAIN_UNAVAILABLE,
 * 502 DB_UNAVAILABLE, 500 MISCONFIGURED.
 */

export const maxDuration = 60;

/** How long to wait for the transaction to be mined before answering NOT_CONFIRMED. */
const WAIT_MS = 30_000;

const bodySchema = z.object({
  merchantId: merchantIdSchema,
  hash: z.string().refine((h) => isHash(h), "hash must be a 0x transaction hash"),
  sentAt: z.number().optional(),
  chargeId: chargeIdSchema.optional(),
});

export type WalletPaySuccess = {
  paymentId: string;
  hash: string;
  explorer: string;
  blockNumber: string;
  confirmedIn: string | null;
  /** The counter charge it paid ("X7K2"), if any. */
  reference: string | null;
  chargeNote: string | null;
};

const NO_STORE = { "Cache-Control": "no-store" };

function errorResponse(code: PayErrorCode, extra: Omit<PayErrorBody, "code" | "error"> = {}) {
  const body: PayErrorBody = { code, error: PAY_ERRORS[code].message, ...extra };
  return Response.json(body, { status: PAY_ERRORS[code].status, headers: NO_STORE });
}

function logError(stage: string, err: unknown) {
  const name = err instanceof Error ? err.name : "unknown";
  const message = err instanceof Error ? (("shortMessage" in err && String(err.shortMessage)) || err.message) : "";
  console.error(`[api/pay/wallet] ${stage}: ${name}${message ? `: ${message}` : ""}`);
}

export async function POST(request: Request) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return errorResponse("INVALID_REQUEST");
  }
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) return errorResponse("INVALID_REQUEST");
  const { merchantId, sentAt, chargeId } = parsed.data;
  const hash = parsed.data.hash.toLowerCase() as Hash;
  const explorer = `${EXPLORER_TX_URL}${hash}`;

  // The shop and the wallet it takes payments in.
  let admin;
  let payee: PayeeLookup;
  try {
    admin = getAdminClient();
    payee = await findPayee(admin, merchantId);
  } catch (err) {
    logError("merchant", err);
    if (err instanceof SupabaseConfigError) return errorResponse("MISCONFIGURED");
    return errorResponse("DB_UNAVAILABLE");
  }
  if (payee.kind === "not_found") return errorResponse("UNKNOWN_MERCHANT");
  if (payee.kind === "no_wallet") return errorResponse("NO_WALLET");

  let chain;
  try {
    chain = getReadChain();
  } catch (err) {
    logError("config", err instanceof ConfigError ? err : new Error("chain setup failed"));
    return errorResponse("MISCONFIGURED");
  }

  // What the chain says happened.
  let check;
  try {
    check = await checkWalletTransfer(chain.publicClient, {
      hash,
      token: chain.token,
      to: payee.walletAddress,
      decimals: chain.decimals,
      waitMs: WAIT_MS,
    });
  } catch (err) {
    logError("chain", err);
    return errorResponse("CHAIN_UNAVAILABLE", { hash, explorer });
  }
  if (check.kind === "pending") return errorResponse("NOT_CONFIRMED", { hash, explorer });
  if (check.kind === "reverted") return errorResponse("TX_FAILED", { hash, explorer });
  if (check.kind === "not_a_payment") return errorResponse("NOT_A_PAYMENT", { hash, explorer });

  const { transfer } = check;
  let payment;
  try {
    const result = await recordWalletPayment(admin, {
      merchantId,
      amountKobo: Number(transfer.amountKobo),
      hash,
      blockNumber: transfer.blockNumber,
      startedAt: startedAt(sentAt, transfer.blockTime),
      confirmedAt: transfer.blockTime,
    });
    payment = result.payment;
  } catch (err) {
    logError("record", err);
    return errorResponse("DB_UNAVAILABLE", { hash, explorer });
  }

  // A hash already recorded for another shop (two shops on one wallet) stays with that shop.
  if (payment.merchant_id !== merchantId) return errorResponse("NOT_A_PAYMENT", { hash, explorer });

  // The counter charge it paid. The money arrived either way, so a failure here
  // doesn't fail the payment: it shows without the charge's reference.
  try {
    payment = await linkTransfer(admin, {
      payment,
      merchantId,
      chargeId,
      units: transfer.value,
      at: transfer.blockTime,
    });
  } catch (err) {
    logError("link charge", err);
  }

  const body: WalletPaySuccess = {
    paymentId: payment.id,
    hash,
    explorer,
    blockNumber: transfer.blockNumber.toString(),
    confirmedIn: formatConfirmDuration(payment.created_at, payment.confirmed_at),
    reference: payment.reference,
    chargeNote: payment.charge_note,
  };
  return Response.json(body, { headers: NO_STORE });
}
