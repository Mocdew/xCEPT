import { after, connection } from "next/server";
import { z } from "zod";

import { syncChainPayments } from "@/lib/chain-payments";
import type { PaymentRow } from "@/lib/payment-view";
import { getTodaysPaymentRows } from "@/lib/payments";
import { SupabaseConfigError } from "@/lib/supabase/env";

/**
 * GET /api/payments?merchant={id}: one shop's payments since midnight in
 * Lagos, newest first. The dashboard polls it every couple of seconds for the
 * shop the merchant signed in with, to keep the ledger live and land new
 * payments. Shop ids are random UUIDs, the same id the shop's QR code carries.
 *
 * Each poll also brings the shop's payments up to date with the chain (at most
 * every few seconds; see lib/chain-sync.ts): test cNGN sent straight to the
 * shop's wallet, from any wallet app, is saved as a payment and lands like
 * one made on the pay page. The answer waits up to SYNC_WAIT_MS for that
 * search; a slower one finishes after the response, for the next poll.
 *
 * 200 { merchantId, rows }, 400 no valid id, 500 server misconfigured,
 * 502 the database didn't answer.
 */

export type PaymentsResponse = { merchantId: string; rows: PaymentRow[] };

const merchantIdSchema = z.uuid();

/** How long a poll waits for the chain search before answering with what's saved. */
const SYNC_WAIT_MS = 1500;

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(request: Request) {
  // Never prerender: these rows change with every payment.
  await connection();
  const parsed = merchantIdSchema.safeParse(new URL(request.url).searchParams.get("merchant"));
  if (!parsed.success) return json({ error: "Which shop? Pass ?merchant={id}" }, 400);
  const merchantId = parsed.data;

  const sync = syncChainPayments(merchantId);
  after(() => sync);
  await Promise.race([sync, new Promise((resolve) => setTimeout(resolve, SYNC_WAIT_MS))]);

  try {
    const rows = await getTodaysPaymentRows(merchantId);
    const body: PaymentsResponse = { merchantId, rows };
    return json(body);
  } catch (err) {
    if (err instanceof SupabaseConfigError) {
      console.error(`[api/payments] config: ${err.message}`);
      return json({ error: "Server is misconfigured" }, 500);
    }
    console.error(`[api/payments] ${err instanceof Error ? err.message : "read failed"}`);
    return json({ error: "Couldn't reach the database" }, 502);
  }
}
