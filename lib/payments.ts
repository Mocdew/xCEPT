import "server-only";

import { lagosDayStart } from "@/lib/format";
import { PAYMENT_COLUMNS } from "@/lib/live-payments";
import type { PaymentRow } from "@/lib/payment-view";
import { createClient } from "@/lib/supabase/server";

/** Most rows the ledger shows; a demo till won't get near it in a day. */
const LEDGER_LIMIT = 100;

/**
 * The signed-in merchant's payments since midnight in Lagos, newest first:
 * the live feed's starting point (Realtime keeps it current from there).
 * Runs as the user, so row-level security limits it to their own payments;
 * the merchant filter only makes that explicit. Throws on a database error.
 */
export async function getTodaysPaymentRows(merchantId: string): Promise<PaymentRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("payments")
    .select(PAYMENT_COLUMNS)
    .eq("merchant_id", merchantId)
    .gte("created_at", lagosDayStart())
    .order("number", { ascending: false })
    .limit(LEDGER_LIMIT);
  if (error) throw new Error(`Could not load payments: ${error.code ?? "unknown"}`);
  return data ?? [];
}
