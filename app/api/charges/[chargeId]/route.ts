import { connection } from "next/server";

import { chargeIdSchema } from "@/lib/amount";
import { findCharge, findChargePayment, isPayable } from "@/lib/charges";
import { PAY_ERRORS, type PayErrorBody, type PayErrorCode } from "@/lib/pay-errors";
import { getAdminClient } from "@/lib/supabase/admin";
import type { ChargeStatus } from "@/lib/supabase/database.types";
import { SupabaseConfigError } from "@/lib/supabase/env";

/**
 * GET /api/charges/{id}: can this counter charge still be paid? The pay page
 * asks just before the customer's wallet sends, so a charge paid or expired
 * meanwhile stops with "nothing was sent".
 *
 * 200 `{ id, merchantId, reference, status, payable, paymentId }` (`payable`:
 * open and not expired; `paymentId`: the payment that paid it, if any),
 * 404 UNKNOWN_CHARGE, 502 DB_UNAVAILABLE, 500 MISCONFIGURED.
 */

export type ChargeState = {
  id: string;
  merchantId: string;
  reference: string;
  status: ChargeStatus;
  payable: boolean;
  paymentId: string | null;
};

const NO_STORE = { "Cache-Control": "no-store" };

function errorResponse(code: PayErrorCode) {
  const body: PayErrorBody = { code, error: PAY_ERRORS[code].message };
  return Response.json(body, { status: PAY_ERRORS[code].status, headers: NO_STORE });
}

export async function GET(_request: Request, ctx: RouteContext<"/api/charges/[chargeId]">) {
  await connection();
  const parsed = chargeIdSchema.safeParse((await ctx.params).chargeId);
  if (!parsed.success) return errorResponse("UNKNOWN_CHARGE");
  try {
    const admin = getAdminClient();
    const charge = await findCharge(admin, parsed.data);
    if (!charge) return errorResponse("UNKNOWN_CHARGE");
    const payable = isPayable(charge, Date.now());
    const payment = payable ? null : await findChargePayment(admin, charge.id);
    const body: ChargeState = {
      id: charge.id,
      merchantId: charge.merchant_id,
      reference: charge.reference,
      status: payable ? "open" : charge.status === "open" ? "expired" : charge.status,
      payable,
      paymentId: payment?.id ?? null,
    };
    return Response.json(body, { headers: NO_STORE });
  } catch (err) {
    console.error(`[api/charges] read: ${err instanceof Error ? `${err.name}: ${err.message}` : "unknown error"}`);
    return errorResponse(err instanceof SupabaseConfigError ? "MISCONFIGURED" : "DB_UNAVAILABLE");
  }
}
