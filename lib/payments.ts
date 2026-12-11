import "server-only";

import { lagosDayStart } from "@/lib/format";
import { PAYMENT_COLUMNS } from "@/lib/live-payments";
import type { PaymentRow } from "@/lib/payment-view";
import { getAdminClient } from "@/lib/supabase/admin";

/** Most rows the ledger shows; a demo till won't get near it in a day. */
const LEDGER_LIMIT = 100;

/**
 * A merchant's payments since midnight in Lagos, newest first: the ledger's
 * starting point, and what the dashboard polls to stay live. Read with the
 * secret key (there's no sign-in), so callers pass only the demo shop's id.
 * Throws on a database error.
 */
export async function getTodaysPaymentRows(merchantId: string): Promise<PaymentRow[]> {
  const { data, error } = await getAdminClient()
    .from("payments")
    .select(PAYMENT_COLUMNS)
    .eq("merchant_id", merchantId)
    .gte("created_at", lagosDayStart())
    .order("number", { ascending: false })
    .limit(LEDGER_LIMIT);
  if (error) throw new Error(`Could not load payments: ${error.code ?? "unknown"}`);
  return data ?? [];
}
