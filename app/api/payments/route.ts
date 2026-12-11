import { connection } from "next/server";

import { getDemoMerchant } from "@/lib/merchant";
import type { PaymentRow } from "@/lib/payment-view";
import { getTodaysPaymentRows } from "@/lib/payments";
import { SupabaseConfigError } from "@/lib/supabase/env";

/**
 * GET /api/payments: the demo shop's payments since midnight in Lagos, newest
 * first. The dashboard polls it every couple of seconds to keep the ledger live
 * and land new payments (there's no sign-in, so browser Realtime can't read them).
 *
 * 200 { merchantId, rows }, 404 no shop yet, 500 server misconfigured,
 * 502 the database didn't answer.
 */

export type PaymentsResponse = { merchantId: string; rows: PaymentRow[] };

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET() {
  // Never prerender: these rows change with every payment.
  await connection();
  try {
    const merchant = await getDemoMerchant();
    if (!merchant) return json({ error: "No shop" }, 404);
    const rows = await getTodaysPaymentRows(merchant.id);
    const body: PaymentsResponse = { merchantId: merchant.id, rows };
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
