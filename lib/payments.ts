import "server-only";

import { lagosDayStart } from "@/lib/format";
import { toPaymentView, type PaymentView } from "@/lib/payment-view";
import { createClient } from "@/lib/supabase/server";

/** Most rows the ledger shows; a demo till won't get near it in a day. */
const LEDGER_LIMIT = 100;

/**
 * The signed-in merchant's payments since midnight in Lagos, newest first.
 * Runs as the user, so row-level security limits it to their own payments;
 * the merchant filter only makes that explicit. Throws on a database error.
 */
export async function getTodaysPayments(merchantId: string): Promise<PaymentView[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("payments")
    .select("id, number, amount_kobo, status, tx_hash, block_number, created_at, confirmed_at")
    .eq("merchant_id", merchantId)
    .gte("created_at", lagosDayStart())
    .order("number", { ascending: false })
    .limit(LEDGER_LIMIT);
  if (error) throw new Error(`Could not load payments: ${error.code ?? "unknown"}`);
  return (data ?? []).map(toPaymentView);
}
