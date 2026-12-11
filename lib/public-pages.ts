import "server-only";

import { merchantIdSchema } from "@/lib/amount";
import { EXPLORER_TX_URL } from "@/lib/explorer";
import {
  formatConfirmDuration,
  formatDateTime,
  formatInteger,
  formatNairaKobo,
  formatPaymentNo,
} from "@/lib/format";
import type { PublicClient } from "@/lib/supabase/public";

/**
 * Reads for the customer's pages, through security-definer functions that
 * return only safe fields. Pure mapping from rows to what the screens show;
 * every function takes the client, so tests pass a stub.
 */

export type PublicMerchant = { id: string; name: string; area: string | null; hasWallet: boolean };

export type MerchantLookup =
  | { kind: "found"; merchant: PublicMerchant }
  | { kind: "not_found" }
  | { kind: "unavailable" };

export async function lookUpPublicMerchant(client: PublicClient, rawId: string): Promise<MerchantLookup> {
  const id = merchantIdSchema.safeParse(rawId);
  if (!id.success) return { kind: "not_found" };
  const { data, error } = await client.rpc("get_public_merchant", { merchant_id: id.data });
  if (error) {
    console.error(`[pay] merchant lookup failed: ${error.code ?? "unknown"}`);
    return { kind: "unavailable" };
  }
  const row = data?.[0];
  if (!row) return { kind: "not_found" };
  if (typeof row.has_wallet !== "boolean") {
    // The phase 3 version of the function: it has no has_wallet column.
    console.error("[pay] get_public_merchant is out of date: run supabase/migrations/20261211150000_customer_flow.sql");
    return { kind: "unavailable" };
  }
  return {
    kind: "found",
    merchant: { id: row.id, name: row.name, area: row.area, hasWallet: row.has_wallet },
  };
}

/** Everything the receipt shows, already formatted. */
export type ReceiptView = {
  paymentId: string;
  merchantId: string;
  merchantName: string;
  amount: string;
  number: string;
  time: string;
  confirmedIn: string | null;
  block: string;
  hash: string;
  explorer: string;
};

export type ReceiptLookup = { kind: "found"; receipt: ReceiptView } | { kind: "not_found" } | { kind: "unavailable" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A confirmed payment's receipt. Pending, failed and unknown payments are all "not_found". */
export async function lookUpReceipt(client: PublicClient, rawId: string): Promise<ReceiptLookup> {
  if (!UUID.test(rawId)) return { kind: "not_found" };
  const { data, error } = await client.rpc("get_public_receipt", { payment_id: rawId.toLowerCase() });
  if (error) {
    // PGRST202: the function doesn't exist yet, i.e. the phase 5 migration hasn't run.
    const hint = error.code === "PGRST202" ? " (run supabase/migrations/20261211150000_customer_flow.sql)" : "";
    console.error(`[receipt] lookup failed: ${error.code ?? "unknown"}${hint}`);
    return { kind: "unavailable" };
  }
  const row = data?.[0];
  if (!row) return { kind: "not_found" };
  return {
    kind: "found",
    receipt: {
      paymentId: row.id,
      merchantId: row.merchant_id,
      merchantName: row.merchant_name,
      amount: formatNairaKobo(row.amount_kobo),
      number: formatPaymentNo(row.number),
      time: formatDateTime(row.confirmed_at),
      confirmedIn: formatConfirmDuration(row.created_at, row.confirmed_at),
      block: formatInteger(row.block_number),
      hash: row.tx_hash,
      explorer: `${EXPLORER_TX_URL}${row.tx_hash}`,
    },
  };
}
