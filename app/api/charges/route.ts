import { connection } from "next/server";
import { z } from "zod";

import { merchantIdSchema } from "@/lib/amount";
import { ConfigError, getReadChain } from "@/lib/chain";
import { createCharge, MAX_CHARGE_NAIRA, type CreateChargeResult } from "@/lib/charges";
import { exactTokenAmount } from "@/lib/format";
import { PAY_ERRORS, type PayErrorBody, type PayErrorCode } from "@/lib/pay-errors";
import { findPayee, type PayeeLookup } from "@/lib/payee";
import { getAdminClient } from "@/lib/supabase/admin";
import { SupabaseConfigError } from "@/lib/supabase/env";

/**
 * POST /api/charges: the counter asks for an amount. Body `{ merchantId,
 * amount }`, where `amount` is whole naira ("2350"), 1 to 99,999.
 *
 * Answers 201 with the charge (see `ChargeCreated`): its id (for the QR
 * code's `/pay/{shop}?c={id}`), the reference to show ("X7K2"), the amount, and
 * the exact test cNGN to send from any wallet app (with its tail). It can be
 * paid for 15 minutes.
 *
 * Public, like the dashboard's reads: shop ids are random UUIDs, a charge
 * moves no money, and a shop can have at most 20 open at once.
 *
 * Errors `{ code, error }`: 400 INVALID_REQUEST, 404 UNKNOWN_MERCHANT,
 * 409 NO_WALLET, 429 TOO_MANY_CHARGES, 502 DB_UNAVAILABLE, 500 MISCONFIGURED.
 */

export type ChargeCreated = {
  id: string;
  reference: string;
  amountKobo: number;
  /** Exact base units to send, as a decimal string (it's a bigint). */
  units: string;
  /** "500.000137": the exact test cNGN, for a wallet app's amount field. */
  exactAmount: string;
  expiresAt: string;
};

const bodySchema = z.object({
  merchantId: merchantIdSchema,
  amount: z
    .string()
    .regex(/^[1-9]\d{0,4}$/)
    .refine((s) => Number(s) <= MAX_CHARGE_NAIRA),
});

const NO_STORE = { "Cache-Control": "no-store" };

function errorResponse(code: PayErrorCode) {
  const body: PayErrorBody = { code, error: PAY_ERRORS[code].message };
  return Response.json(body, { status: PAY_ERRORS[code].status, headers: NO_STORE });
}

function logError(stage: string, err: unknown) {
  console.error(`[api/charges] ${stage}: ${err instanceof Error ? `${err.name}: ${err.message}` : "unknown error"}`);
}

export async function POST(request: Request) {
  await connection();
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return errorResponse("INVALID_REQUEST");
  }
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) return errorResponse("INVALID_REQUEST");
  const { merchantId, amount } = parsed.data;

  let decimals: number;
  try {
    decimals = getReadChain().decimals;
  } catch (err) {
    logError("config", err instanceof ConfigError ? err : new Error("chain setup failed"));
    return errorResponse("MISCONFIGURED");
  }

  let payee: PayeeLookup;
  let result: CreateChargeResult;
  try {
    const admin = getAdminClient();
    payee = await findPayee(admin, merchantId);
    if (payee.kind === "not_found") return errorResponse("UNKNOWN_MERCHANT");
    if (payee.kind === "no_wallet") return errorResponse("NO_WALLET");
    result = await createCharge(admin, { merchantId, amountKobo: Number(amount) * 100, decimals });
  } catch (err) {
    logError("create", err);
    if (err instanceof SupabaseConfigError) return errorResponse("MISCONFIGURED");
    return errorResponse("DB_UNAVAILABLE");
  }
  if (result.kind === "too_many") return errorResponse("TOO_MANY_CHARGES");

  const { charge } = result;
  const units = BigInt(charge.amount_units);
  const body: ChargeCreated = {
    id: charge.id,
    reference: charge.reference,
    amountKobo: charge.amount_kobo,
    units: units.toString(),
    exactAmount: exactTokenAmount(units, decimals),
    expiresAt: charge.expires_at,
  };
  return Response.json(body, { status: 201, headers: NO_STORE });
}
